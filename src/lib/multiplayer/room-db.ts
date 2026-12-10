import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";
import type { SimulationPace } from "../ai/state-machine";
import type {
  FinalAuctionResultsPayload,
  MultiplayerAuctionState,
  RoomBot,
  RoomChatMessage,
  RoomParticipant,
  RoomStatus,
} from "./types";

export interface StoredParticipant extends RoomParticipant {
  sessionToken: string;
}

export interface StoredRoomRecord {
  roomId: string;
  roomCode: string;
  auctionType?: "normal" | "mega";
  hostUserId: string;
  status: RoomStatus;
  maxHumans: number;
  visibility: "PRIVATE";
  paceMode: SimulationPace;
  auctionState: MultiplayerAuctionState | null;
  createdAt: number;
  updatedAt: number;
  participants: StoredParticipant[];
  bots: RoomBot[];
  chat: RoomChatMessage[];
}

class MultiplayerRoomDatabase {
  private db: DatabaseSync;

  constructor(dbPath?: string) {
    const resolved =
      dbPath ||
      process.env.AUCTION_DB_PATH ||
      path.join(process.cwd(), "data", "multiplayer.db");

    const dir = path.dirname(resolved);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    this.db = new DatabaseSync(resolved);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.initSchema();
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS rooms (
        room_id TEXT PRIMARY KEY,
        room_code TEXT UNIQUE NOT NULL,
        host_user_id TEXT NOT NULL,
        status TEXT NOT NULL,
        max_humans INTEGER NOT NULL DEFAULT 8,
        visibility TEXT NOT NULL DEFAULT 'PRIVATE',
        pace_mode TEXT NOT NULL DEFAULT 'realistic',
        auction_type TEXT NOT NULL DEFAULT 'normal',
        state_json TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS room_participants (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        session_token TEXT NOT NULL,
        display_name TEXT NOT NULL,
        avatar TEXT NOT NULL,
        franchise_id TEXT,
        is_host INTEGER NOT NULL DEFAULT 0,
        is_ready INTEGER NOT NULL DEFAULT 0,
        is_connected INTEGER NOT NULL DEFAULT 1,
        joined_at INTEGER NOT NULL,
        FOREIGN KEY (room_id) REFERENCES rooms(room_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS room_bots (
        room_id TEXT NOT NULL,
        franchise_id TEXT NOT NULL,
        added_at INTEGER NOT NULL,
        PRIMARY KEY (room_id, franchise_id),
        FOREIGN KEY (room_id) REFERENCES rooms(room_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS room_chat (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        user_id TEXT,
        display_name TEXT,
        type TEXT NOT NULL,
        message TEXT NOT NULL,
        mentions_json TEXT,
        timestamp INTEGER NOT NULL,
        FOREIGN KEY (room_id) REFERENCES rooms(room_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS auction_results (
        auction_id TEXT PRIMARY KEY,
        room_code TEXT NOT NULL,
        completed_at INTEGER NOT NULL,
        total_players_sold INTEGER NOT NULL,
        total_unsold INTEGER NOT NULL,
        total_skipped INTEGER NOT NULL,
        total_spend_cr REAL NOT NULL,
        results_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS auction_game_integrations (
        id TEXT PRIMARY KEY,
        auction_room_id TEXT UNIQUE NOT NULL,
        room_code TEXT NOT NULL,
        cricket_league_id TEXT NOT NULL,
        cricket_room_code TEXT NOT NULL,
        host_user_id TEXT NOT NULL,
        import_status TEXT NOT NULL,
        error_message TEXT,
        data_version TEXT NOT NULL DEFAULT '1.0',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS auction_game_invites (
        id TEXT PRIMARY KEY,
        auction_room_id TEXT NOT NULL,
        auction_user_id TEXT NOT NULL,
        display_name TEXT NOT NULL,
        franchise_id TEXT NOT NULL,
        invite_token TEXT NOT NULL,
        join_url TEXT NOT NULL,
        notified_at INTEGER,
        UNIQUE(auction_room_id, auction_user_id)
      );
    `);

    try {
      this.db.exec("ALTER TABLE room_chat ADD COLUMN mentions_json TEXT");
    } catch {
      // Column already exists
    }
    try {
      this.db.exec("ALTER TABLE rooms ADD COLUMN auction_type TEXT NOT NULL DEFAULT 'normal'");
    } catch {
      // Column already exists
    }
  }

  saveAuctionResultOnce(result: FinalAuctionResultsPayload) {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO auction_results (
          auction_id, room_code, completed_at, total_players_sold, total_unsold, total_skipped, total_spend_cr, results_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        result.auctionId,
        result.roomCode,
        result.completedAt,
        result.summary.totalPlayersSold,
        result.summary.totalUnsold,
        result.summary.totalSkipped,
        result.summary.totalSpendCr,
        JSON.stringify(result)
      );
  }

  getAuctionResult(auctionId: string): FinalAuctionResultsPayload | null {
    const row = this.db
      .prepare("SELECT results_json FROM auction_results WHERE auction_id = ?")
      .get(auctionId) as { results_json: string } | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.results_json) as FinalAuctionResultsPayload;
    } catch {
      return null;
    }
  }

  saveRoom(room: StoredRoomRecord) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare(
          `INSERT INTO rooms (
            room_id, room_code, host_user_id, status, max_humans, visibility, pace_mode, auction_type, state_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(room_id) DO UPDATE SET
            room_code = excluded.room_code,
            host_user_id = excluded.host_user_id,
            status = excluded.status,
            max_humans = excluded.max_humans,
            visibility = excluded.visibility,
            pace_mode = excluded.pace_mode,
            auction_type = excluded.auction_type,
            state_json = excluded.state_json,
            updated_at = excluded.updated_at`
        )
        .run(
          room.roomId,
          room.roomCode,
          room.hostUserId,
          room.status,
          room.maxHumans,
          room.visibility,
          room.paceMode,
          room.auctionType ?? "normal",
          room.auctionState ? JSON.stringify(room.auctionState) : null,
          room.createdAt,
          room.updatedAt
        );

      this.db.prepare("DELETE FROM room_participants WHERE room_id = ?").run(room.roomId);
      const insertPart = this.db.prepare(
        `INSERT INTO room_participants (
          id, room_id, user_id, session_token, display_name, avatar, franchise_id, is_host, is_ready, is_connected, joined_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const p of room.participants) {
        insertPart.run(
          `${room.roomId}:${p.userId}`,
          room.roomId,
          p.userId,
          p.sessionToken,
          p.displayName,
          p.avatar,
          p.franchiseId,
          p.isHost ? 1 : 0,
          p.isReady ? 1 : 0,
          p.isConnected ? 1 : 0,
          p.joinedAt
        );
      }

      this.db.prepare("DELETE FROM room_bots WHERE room_id = ?").run(room.roomId);
      const insertBot = this.db.prepare(
        `INSERT INTO room_bots (room_id, franchise_id, added_at) VALUES (?, ?, ?)`
      );
      for (const b of room.bots) {
        insertBot.run(room.roomId, b.franchiseId, b.addedAt);
      }

      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  appendChat(msg: RoomChatMessage) {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO room_chat (id, room_id, user_id, display_name, type, message, mentions_json, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        msg.id,
        msg.roomId,
        msg.userId ?? null,
        msg.displayName ?? null,
        msg.type,
        msg.message,
        msg.mentions && msg.mentions.length > 0 ? JSON.stringify(msg.mentions) : null,
        msg.timestamp
      );
  }

  loadAllRooms(): StoredRoomRecord[] {
    const roomRows = this.db
      .prepare("SELECT * FROM rooms ORDER BY updated_at DESC")
      .all() as Array<{
      room_id: string;
      room_code: string;
      host_user_id: string;
      status: RoomStatus;
      max_humans: number;
      visibility: "PRIVATE";
      pace_mode: SimulationPace;
      auction_type?: string | null;
      state_json: string | null;
      created_at: number;
      updated_at: number;
    }>;

    return roomRows.map((row) => {
      const partRows = this.db
        .prepare("SELECT * FROM room_participants WHERE room_id = ? ORDER BY joined_at ASC")
        .all(row.room_id) as Array<{
        user_id: string;
        session_token: string;
        display_name: string;
        avatar: string;
        franchise_id: string | null;
        is_host: number;
        is_ready: number;
        is_connected: number;
        joined_at: number;
      }>;

      const botRows = this.db
        .prepare("SELECT * FROM room_bots WHERE room_id = ? ORDER BY added_at ASC")
        .all(row.room_id) as Array<{
        franchise_id: string;
        added_at: number;
      }>;

      const chatRows = (
        this.db
          .prepare(
            "SELECT * FROM room_chat WHERE room_id = ? ORDER BY timestamp DESC LIMIT 2000"
          )
          .all(row.room_id) as Array<{
          id: string;
          room_id: string;
          user_id: string | null;
          display_name: string | null;
          type: "CHAT" | "SYSTEM";
          message: string;
          mentions_json: string | null;
          timestamp: number;
        }>
      ).reverse();

      const parsedState = row.state_json
        ? (JSON.parse(row.state_json) as MultiplayerAuctionState)
        : null;
      const inferredMega = Boolean(
        parsedState &&
          (parsedState.queueIds?.some((id) => id.startsWith("legend-")) ||
            (parsedState.queueIds?.length ?? 0) > 400 ||
            parsedState.purchased?.some((p) => p.isLegend || p.poolType === "LEGEND_POOL"))
      );
      const auctionType: "normal" | "mega" =
        row.auction_type === "mega" || inferredMega ? "mega" : "normal";

      return {
        roomId: row.room_id,
        roomCode: row.room_code,
        auctionType,
        hostUserId: row.host_user_id,
        status: row.status,
        maxHumans: row.max_humans,
        visibility: row.visibility,
        paceMode: row.pace_mode,
        auctionState: parsedState,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        participants: partRows.map((p) => ({
          userId: p.user_id,
          sessionToken: p.session_token,
          displayName: p.display_name,
          avatar: p.avatar,
          franchiseId: p.franchise_id,
          isHost: Boolean(p.is_host),
          isReady: Boolean(p.is_ready),
          isConnected: false, // On server boot, sockets reconnect fresh
          joinedAt: p.joined_at,
        })),
        bots: botRows.map((b) => ({
          franchiseId: b.franchise_id,
          addedAt: b.added_at,
        })),
        chat: chatRows.map((c) => ({
          id: c.id,
          roomId: c.room_id,
          userId: c.user_id ?? undefined,
          displayName: c.display_name ?? undefined,
          type: c.type,
          message: c.message,
          mentions: c.mentions_json ? JSON.parse(c.mentions_json) : undefined,
          timestamp: c.timestamp,
        })),
      };
    });
  }

  getGameIntegration(auctionRoomId: string): {
    id: string;
    auctionRoomId: string;
    roomCode: string;
    cricketLeagueId: string;
    cricketRoomCode: string;
    hostUserId: string;
    importStatus: string;
    errorMessage: string | null;
    dataVersion: string;
    createdAt: number;
    updatedAt: number;
  } | null {
    const row = this.db
      .prepare("SELECT * FROM auction_game_integrations WHERE auction_room_id = ?")
      .get(auctionRoomId) as any;
    if (!row) return null;
    return {
      id: row.id,
      auctionRoomId: row.auction_room_id,
      roomCode: row.room_code,
      cricketLeagueId: row.cricket_league_id,
      cricketRoomCode: row.cricket_room_code,
      hostUserId: row.host_user_id,
      importStatus: row.import_status,
      errorMessage: row.error_message ?? null,
      dataVersion: row.data_version,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  saveGameIntegration(record: {
    id: string;
    auctionRoomId: string;
    roomCode: string;
    cricketLeagueId: string;
    cricketRoomCode: string;
    hostUserId: string;
    importStatus: string;
    errorMessage?: string | null;
    dataVersion?: string;
  }) {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO auction_game_integrations (
          id, auction_room_id, room_code, cricket_league_id, cricket_room_code, host_user_id, import_status, error_message, data_version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(auction_room_id) DO UPDATE SET
          cricket_league_id = excluded.cricket_league_id,
          cricket_room_code = excluded.cricket_room_code,
          import_status = excluded.import_status,
          error_message = excluded.error_message,
          updated_at = excluded.updated_at`
      )
      .run(
        record.id,
        record.auctionRoomId,
        record.roomCode,
        record.cricketLeagueId,
        record.cricketRoomCode,
        record.hostUserId,
        record.importStatus,
        record.errorMessage ?? null,
        record.dataVersion || "1.0",
        now,
        now
      );
  }

  saveGameInvites(
    invites: Array<{
      id: string;
      auctionRoomId: string;
      auctionUserId: string;
      displayName: string;
      franchiseId: string;
      inviteToken: string;
      joinUrl: string;
      notifiedAt?: number | null;
    }>
  ) {
    const stmt = this.db.prepare(
      `INSERT INTO auction_game_invites (
        id, auction_room_id, auction_user_id, display_name, franchise_id, invite_token, join_url, notified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(auction_room_id, auction_user_id) DO UPDATE SET
        display_name = excluded.display_name,
        franchise_id = excluded.franchise_id,
        invite_token = excluded.invite_token,
        join_url = excluded.join_url,
        notified_at = COALESCE(excluded.notified_at, auction_game_invites.notified_at)`
    );
    for (const inv of invites) {
      stmt.run(
        inv.id,
        inv.auctionRoomId,
        inv.auctionUserId,
        inv.displayName,
        inv.franchiseId,
        inv.inviteToken,
        inv.joinUrl,
        inv.notifiedAt ?? null
      );
    }
  }

  getGameInvites(auctionRoomId: string): Array<{
    id: string;
    auctionRoomId: string;
    auctionUserId: string;
    displayName: string;
    franchiseId: string;
    inviteToken: string;
    joinUrl: string;
    notifiedAt: number | null;
  }> {
    const rows = this.db
      .prepare("SELECT * FROM auction_game_invites WHERE auction_room_id = ?")
      .all(auctionRoomId) as any[];
    return rows.map((r) => ({
      id: r.id,
      auctionRoomId: r.auction_room_id,
      auctionUserId: r.auction_user_id,
      displayName: r.display_name,
      franchiseId: r.franchise_id,
      inviteToken: r.invite_token,
      joinUrl: r.join_url,
      notifiedAt: r.notified_at ?? null,
    }));
  }
}

let dbInstance: MultiplayerRoomDatabase | null = null;

export function getRoomDatabase(): MultiplayerRoomDatabase {
  if (!dbInstance) {
    dbInstance = new MultiplayerRoomDatabase();
  }
  return dbInstance;
}
