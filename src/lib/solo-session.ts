import type { AuctionFeedItem, AuctionStatePhase, LotMachineState } from "./ai/state-machine";
import { normalizeTeamCode } from "./team-config";

export const SOLO_ACTIVE_SESSION_ID_KEY = "ipl_2027_solo_active_session_id";
export const SOLO_SESSION_PREFIX = "ipl_2027_solo_session_";
export const LEGACY_SOLO_STATE_KEY = "ipl_2027_auction_state_v1";

export interface SoloLotSnapshot {
  lot: LotMachineState;
  countdownMs: number;
  phaseDurationMs: number;
  feed: AuctionFeedItem[];
  isPaused: boolean;
}

export interface SoloAuctionSession {
  sessionId: string;
  auctionType?: "normal" | "mega";
  teamId: string;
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

export function saveSoloSession(session: SoloAuctionSession): void {
  if (typeof window === "undefined") return;
  try {
    const active = window.localStorage.getItem(SOLO_ACTIVE_SESSION_ID_KEY);
    // Prevent stale tabs or old sessions from overwriting a newer active session
    if (active && active !== session.sessionId) {
      return;
    }
    window.localStorage.setItem(SOLO_ACTIVE_SESSION_ID_KEY, session.sessionId);
    window.localStorage.setItem(
      getSoloSessionStorageKey(session.sessionId),
      JSON.stringify(session)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function activateNewSoloSession(sessionId: string): void {
  if (typeof window === "undefined") return;
  try {
    clearSoloSessionStorage();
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

export function getLatestResumableSoloSession(): SoloAuctionSession | null {
  if (typeof window === "undefined") return null;
  try {
    const activeId = window.localStorage.getItem(SOLO_ACTIVE_SESSION_ID_KEY);
    if (!activeId) return null;
    const session = loadSoloSessionById(activeId);
    if (!session) return null;
    // Only offer resume if auction was actually started and not yet finished
    if (!session.auctionStarted) return null;
    if (session.currentIndex >= session.queueIds.length && session.unsoldIds.length === 0) {
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export type { AuctionStatePhase };
