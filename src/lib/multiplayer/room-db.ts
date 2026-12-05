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
    `);

    try {
      this.db.exec("ALTER TABLE room_chat ADD COLUMN mentions_json TEXT");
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
            room_id, room_code, host_user_id, status, max_humans, visibility, pace_mode, state_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(room_id) DO UPDATE SET
            room_code = excluded.room_code,
            host_user_id = excluded.host_user_id,
            status = excluded.status,
            max_humans = excluded.max_humans,
            visibility = excluded.visibility,
            pace_mode = excluded.pace_mode,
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

      return {
        roomId: row.room_id,
        roomCode: row.room_code,
        hostUserId: row.host_user_id,
        status: row.status,
        maxHumans: row.max_humans,
        visibility: row.visibility,
        paceMode: row.pace_mode,
        auctionState: row.state_json ? JSON.parse(row.state_json) : null,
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
}

let dbInstance: MultiplayerRoomDatabase | null = null;

export function getRoomDatabase(): MultiplayerRoomDatabase {
  if (!dbInstance) {
    dbInstance = new MultiplayerRoomDatabase();
  }
  return dbInstance;
}
