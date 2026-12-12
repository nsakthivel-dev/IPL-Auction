import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";
import type { SoloAuctionSession } from "./solo-session";

export type SoloAuctionMode = "normal" | "mega";
export type SoloAuctionStatus = "created" | "in_progress" | "paused" | "completed" | "abandoned";

export interface PersistedSoloSessionRecord {
  sessionId: string;
  auctionMode: SoloAuctionMode;
  auctionStatus: SoloAuctionStatus;
  teamId: string;
  version: number;
  state: SoloAuctionSession;
  createdAt: number;
  updatedAt: number;
}

export interface SoloSessionSaveResult {
  ok: boolean;
  conflict?: boolean;
  modeMismatch?: boolean;
  error?: string;
  record?: PersistedSoloSessionRecord;
}

class SoloSessionDatabase {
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
    this.db.exec("PRAGMA busy_timeout = 5000;");
    this.initSchema();
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS solo_sessions (
        session_id TEXT PRIMARY KEY,
        auction_mode TEXT NOT NULL CHECK (auction_mode IN ('normal', 'mega')),
        auction_status TEXT NOT NULL DEFAULT 'created',
        team_id TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        state_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_solo_sessions_mode_updated
        ON solo_sessions(auction_mode, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_solo_sessions_status_updated
        ON solo_sessions(auction_status, updated_at DESC);
    `);
  }

  private parseRow(row: {
    session_id: string;
    auction_mode: string;
    auction_status: string;
    team_id: string;
    version: number;
    state_json: string;
    created_at: number;
    updated_at: number;
  }): PersistedSoloSessionRecord | null {
    try {
      const parsed = JSON.parse(row.state_json) as SoloAuctionSession;
      const mode: SoloAuctionMode = row.auction_mode === "mega" ? "mega" : "normal";
      return {
        sessionId: row.session_id,
        auctionMode: mode,
        auctionStatus: row.auction_status as SoloAuctionStatus,
        teamId: row.team_id,
        version: row.version,
        state: {
          ...parsed,
          sessionId: row.session_id,
          auctionType: mode,
          version: row.version,
        },
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    } catch {
      return null;
    }
  }

  getSession(sessionId: string): PersistedSoloSessionRecord | null {
    if (!sessionId) return null;
    const row = this.db
      .prepare("SELECT * FROM solo_sessions WHERE session_id = ?")
      .get(sessionId) as
      | {
          session_id: string;
          auction_mode: string;
          auction_status: string;
          team_id: string;
          version: number;
          state_json: string;
          created_at: number;
          updated_at: number;
        }
      | undefined;
    if (!row) return null;
    return this.parseRow(row);
  }

  listResumableSessions(modeFilter?: SoloAuctionMode): PersistedSoloSessionRecord[] {
    const rows = (
      modeFilter
        ? this.db
            .prepare(
              "SELECT * FROM solo_sessions WHERE auction_mode = ? AND auction_status IN ('created', 'in_progress', 'paused') ORDER BY updated_at DESC LIMIT 20"
            )
            .all(modeFilter)
        : this.db
            .prepare(
              "SELECT * FROM solo_sessions WHERE auction_status IN ('created', 'in_progress', 'paused') ORDER BY updated_at DESC LIMIT 20"
            )
            .all()
    ) as Array<{
      session_id: string;
      auction_mode: string;
      auction_status: string;
      team_id: string;
      version: number;
      state_json: string;
      created_at: number;
      updated_at: number;
    }>;

    const out: PersistedSoloSessionRecord[] = [];
    for (const r of rows) {
      const parsed = this.parseRow(r);
      if (parsed && parsed.state.auctionStarted) {
        out.push(parsed);
      }
    }
    return out;
  }

  saveSession(
    session: SoloAuctionSession,
    options?: { expectedVersion?: number; status?: SoloAuctionStatus }
  ): SoloSessionSaveResult {
    const mode: SoloAuctionMode = session.auctionType === "mega" ? "mega" : "normal";
    const now = Date.now();
    const derivedStatus: SoloAuctionStatus =
      options?.status ??
      (session.auctionEnded
        ? "completed"
        : session.lotSnapshot?.isPaused
          ? "paused"
          : session.auctionStarted
            ? "in_progress"
            : "created");

    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const existing = this.db
        .prepare("SELECT session_id, auction_mode, version, created_at FROM solo_sessions WHERE session_id = ?")
        .get(session.sessionId) as
        | { session_id: string; auction_mode: string; version: number; created_at: number }
        | undefined;

      if (existing) {
        if (existing.auction_mode !== mode) {
          this.db.exec("ROLLBACK;");
          return {
            ok: false,
            modeMismatch: true,
            error: `Session ${session.sessionId} is ${existing.auction_mode}; cannot overwrite with ${mode}.`,
          };
        }

        if (
          typeof options?.expectedVersion === "number" &&
          existing.version > options.expectedVersion
        ) {
          this.db.exec("ROLLBACK;");
          const latest = this.getSession(session.sessionId) ?? undefined;
          return {
            ok: false,
            conflict: true,
            error: `Stale write rejected for ${session.sessionId}: expected version ${options.expectedVersion}, found ${existing.version}.`,
            record: latest,
          };
        }

        const nextVersion = existing.version + 1;
        const payload: SoloAuctionSession = {
          ...session,
          auctionType: mode,
          version: nextVersion,
          updatedAt: now,
        };
        this.db
          .prepare(
            "UPDATE solo_sessions SET auction_status = ?, team_id = ?, version = ?, state_json = ?, updated_at = ? WHERE session_id = ? AND auction_mode = ?"
          )
          .run(
            derivedStatus,
            session.teamId,
            nextVersion,
            JSON.stringify(payload),
            now,
            session.sessionId,
            mode
          );
        this.db.exec("COMMIT;");
        return {
          ok: true,
          record: this.getSession(session.sessionId) ?? undefined,
        };
      }

      const initialVersion = 1;
      const createdAt = session.createdAt || now;
      const payload: SoloAuctionSession = {
        ...session,
        auctionType: mode,
        version: initialVersion,
        createdAt,
        updatedAt: now,
      };
      this.db
        .prepare(
          "INSERT INTO solo_sessions (session_id, auction_mode, auction_status, team_id, version, state_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        )
        .run(
          session.sessionId,
          mode,
          derivedStatus,
          session.teamId,
          initialVersion,
          JSON.stringify(payload),
          createdAt,
          now
        );
      this.db.exec("COMMIT;");
      return {
        ok: true,
        record: this.getSession(session.sessionId) ?? undefined,
      };
    } catch (err: any) {
      try {
        this.db.exec("ROLLBACK;");
      } catch {
        // Ignore rollback error
      }
      return {
        ok: false,
        error: err?.message || "Failed to persist solo auction session",
      };
    }
  }

  updateStatus(sessionId: string, status: SoloAuctionStatus): boolean {
    const res = this.db
      .prepare("UPDATE solo_sessions SET auction_status = ?, updated_at = ? WHERE session_id = ?")
      .run(status, Date.now(), sessionId);
    return Number(res.changes ?? 0) > 0;
  }
}

const globalForSoloDb = globalThis as unknown as {
  __iplSoloSessionDb?: SoloSessionDatabase;
};

export function getSoloSessionDb(customPath?: string): SoloSessionDatabase {
  if (customPath) {
    return new SoloSessionDatabase(customPath);
  }
  if (!globalForSoloDb.__iplSoloSessionDb) {
    globalForSoloDb.__iplSoloSessionDb = new SoloSessionDatabase();
  }
  return globalForSoloDb.__iplSoloSessionDb;
}
