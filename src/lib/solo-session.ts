import type { AuctionFeedItem, AuctionStatePhase, LotMachineState } from "./ai/state-machine";
import { normalizeTeamCode } from "./team-config";

export const SOLO_ACTIVE_SESSION_ID_KEY = "ipl_2027_solo_active_session_id";
export const SOLO_ACTIVE_NORMAL_SESSION_ID_KEY = "ipl_2027_solo_active_session_id_normal";
export const SOLO_ACTIVE_MEGA_SESSION_ID_KEY = "ipl_2027_solo_active_session_id_mega";
export const SOLO_SESSION_PREFIX = "ipl_2027_solo_session_";
export const LEGACY_SOLO_STATE_KEY = "ipl_2027_auction_state_v1";

export interface SoloLotSnapshot {
  lot: LotMachineState;
  countdownMs: number;
  phaseDurationMs: number;
  deadlineAt?: number;
  feed: AuctionFeedItem[];
  isPaused: boolean;
}

export interface SoloAuctionSession {
  sessionId: string;
  auctionType?: "normal" | "mega";
  teamId: string;
  version?: number;
  auctionEnded?: boolean;
  createdAt: number;
  updatedAt: number;
  auctionStarted: boolean;
  round: "initial" | "accelerated";
  queueIds: string[];
  currentIndex: number;
  purchased: Array<{
    playerId: string;
    teamId: string;
    priceCr: number;
    round: "initial" | "accelerated";
  }>;
  unsoldIds: string[];
  lotSnapshot?: SoloLotSnapshot;
}

export function createNewSoloSessionId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `solo_${Date.now()}_${rand}`;
}

export function getSoloSessionStorageKey(sessionId: string): string {
  return `${SOLO_SESSION_PREFIX}${sessionId}`;
}

/**
 * Clears only Solo Auction session storage (never touches Multiplayer room sessions).
 */
export function clearSoloSessionStorage(targetSessionId?: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(LEGACY_SOLO_STATE_KEY);
    if (targetSessionId) {
      window.localStorage.removeItem(getSoloSessionStorageKey(targetSessionId));
      const active = window.localStorage.getItem(SOLO_ACTIVE_SESSION_ID_KEY);
      if (active === targetSessionId) {
        window.localStorage.removeItem(SOLO_ACTIVE_SESSION_ID_KEY);
      }
      return;
    }

    window.localStorage.removeItem(SOLO_ACTIVE_SESSION_ID_KEY);
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(SOLO_SESSION_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getActiveSessionKeyForMode(mode: "normal" | "mega"): string {
  return mode === "mega" ? SOLO_ACTIVE_MEGA_SESSION_ID_KEY : SOLO_ACTIVE_NORMAL_SESSION_ID_KEY;
}

export function saveSoloSession(session: SoloAuctionSession): void {
  if (typeof window === "undefined") return;
  try {
    const mode: "normal" | "mega" = session.auctionType === "mega" ? "mega" : "normal";
    const key = getSoloSessionStorageKey(session.sessionId);
    const existingRaw = window.localStorage.getItem(key);
    if (existingRaw) {
      try {
        const existing = JSON.parse(existingRaw) as SoloAuctionSession;
        const existingMode = existing.auctionType === "mega" ? "mega" : "normal";
        if (existingMode !== mode) {
          return;
        }
        if (
          typeof existing.version === "number" &&
          typeof session.version === "number" &&
          existing.version > session.version
        ) {
          return;
        }
      } catch {
        // Ignore parse error on overwrite
      }
    }
    window.localStorage.setItem(getActiveSessionKeyForMode(mode), session.sessionId);
    window.localStorage.setItem(SOLO_ACTIVE_SESSION_ID_KEY, session.sessionId);
    window.localStorage.setItem(key, JSON.stringify({ ...session, auctionType: mode }));
  } catch {
    // Ignore storage quota errors
  }
}

export function activateNewSoloSession(sessionId: string, mode: "normal" | "mega" = "normal"): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(LEGACY_SOLO_STATE_KEY);
    window.localStorage.setItem(getActiveSessionKeyForMode(mode), sessionId);
    window.localStorage.setItem(SOLO_ACTIVE_SESSION_ID_KEY, sessionId);
  } catch {
    // Ignore storage errors
  }
}

export function loadSoloSessionById(sessionId: string): SoloAuctionSession | null {
  if (typeof window === "undefined" || !sessionId) return null;
  try {
    const raw = window.localStorage.getItem(getSoloSessionStorageKey(sessionId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SoloAuctionSession;
    if (!parsed || parsed.sessionId !== sessionId || !Array.isArray(parsed.queueIds)) {
      return null;
    }
    parsed.teamId = normalizeTeamCode(parsed.teamId);
    if (Array.isArray(parsed.purchased)) {
      parsed.purchased = parsed.purchased.map((p) => ({
        ...p,
        teamId: normalizeTeamCode(p.teamId),
      }));
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getLatestResumableSoloSession(mode?: "normal" | "mega"): SoloAuctionSession | null {
  if (typeof window === "undefined") return null;
  try {
    const activeId = mode
      ? window.localStorage.getItem(getActiveSessionKeyForMode(mode))
      : window.localStorage.getItem(SOLO_ACTIVE_SESSION_ID_KEY);
    if (!activeId) return null;
    const session = loadSoloSessionById(activeId);
    if (!session) return null;
    if (mode && (session.auctionType === "mega" ? "mega" : "normal") !== mode) {
      return null;
    }
    if (!session.auctionStarted || session.auctionEnded) return null;
    if (session.currentIndex >= session.queueIds.length && session.unsoldIds.length === 0) {
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export async function persistSoloSessionToServer(
  session: SoloAuctionSession,
  expectedVersion?: number
): Promise<{ ok: boolean; version?: number; conflict?: boolean; error?: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`/api/solo/sessions/${encodeURIComponent(session.sessionId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session, expectedVersion }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        conflict: res.status === 409,
        error: data?.error || `HTTP ${res.status}`,
      };
    }
    return { ok: true, version: data?.record?.version };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Network timeout" };
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchSoloSessionFromServer(
  sessionId: string
): Promise<{ ok: boolean; record?: { sessionId: string; auctionMode: "normal" | "mega"; version: number; state: SoloAuctionSession }; notFound?: boolean; error?: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`/api/solo/sessions/${encodeURIComponent(sessionId)}`, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (res.status === 404) {
      return { ok: false, notFound: true };
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data?.error || `HTTP ${res.status}` };
    }
    return { ok: true, record: data?.record };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Network timeout" };
  } finally {
    clearTimeout(timeout);
  }
}

export type { AuctionStatePhase };
