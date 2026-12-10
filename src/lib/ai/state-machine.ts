import { canFranchiseBid, getNextBidAmount, roundCr } from "@/lib/auction-engine";
import { evaluateAllAiFranchises } from "./bidding-engine";
import { analyzeFranchiseSquad, type FranchiseSquadAnalysis } from "./squad-analyzer";
import type {
  AuctionPlayer,
  FranchiseRuntimeState,
  PlayerStatistics,
} from "@/lib/types";

export type AuctionStatePhase =
  | "READY"
  | "PLAYER_INTRODUCTION"
  | "COUNTDOWN"
  | "OPEN_FOR_BIDDING"
  | "BID_PROCESSING"
  | "BID_UPDATE"
  | "GOING_ONCE"
  | "GOING_TWICE"
  | "FINAL_CALL"
  | "SOLD"
  | "UNSOLD"
  | "SKIPPED"
  | "NEXT_PLAYER";

export type SimulationPace = "realistic" | "fast" | "manual";

export type FranchiseLotStatus =
  | "LEADING"
  | "BIDDING"
  | "WATCHING"
  | "WITHDRAWN"
  | "INELIGIBLE";

export interface FranchiseCompetitionInfo {
  status: FranchiseLotStatus;
  isUser: boolean;
  lastBidCr: number | null;
  reason?: string;
}

export interface AuctionFeedItem {
  id: string;
  type:
    | "INTRO"
    | "BID"
    | "WITHDRAW"
    | "GOING_ONCE"
    | "GOING_TWICE"
    | "FINAL_CALL"
    | "SOLD"
    | "UNSOLD"
    | "SKIPPED";
  teamId?: string;
  amountCr?: number;
  incrementCr?: number;
  message: string;
  timestamp: number;
}

export interface LotMachineState {
  phase: AuctionStatePhase;
  player: AuctionPlayer | null;
  currentBidCr: number | null;
  leaderTeamId: string | null;
  /** Tracks highest bid placed per team on this player */
  teamBids: Record<string, number>;
  withdrawnTeams: string[];
  withdrawnReasons: Record<string, string>;
  bidCount: number;
  resolved: boolean;
}

export function createInitialLotState(player: AuctionPlayer | null): LotMachineState {
  return {
    phase: player ? "PLAYER_INTRODUCTION" : "READY",
    player,
    currentBidCr: null,
    leaderTeamId: null,
    teamBids: {},
    withdrawnTeams: [],
    withdrawnReasons: {},
    bidCount: 0,
    resolved: false,
  };
}

/**
 * Computes each franchise's real-time competition status for the current lot:
 * - LEADING: currently holds the highest bid
 * - BIDDING: has bid on this player and is still active
 * - WATCHING: eligible, has not bid yet, has not withdrawn
 * - WITHDRAWN: explicitly exited this player's bidding
 * - INELIGIBLE: blocked by purse, 25/25 squad capacity, or 8/8 overseas limit
 */
export function getFranchiseLotStatuses(
  runtimeMap: Record<string, FranchiseRuntimeState>,
  userTeamId: string,
  player: AuctionPlayer | null,
  currentBidCr: number | null,
  leaderTeamId: string | null,
  teamBids: Record<string, number>,
  withdrawnTeams: Set<string>,
  withdrawnReasons: Record<string, string> = {},
  auctionType: "normal" | "mega" = "normal"
): Record<string, FranchiseCompetitionInfo> {
  const result: Record<string, FranchiseCompetitionInfo> = {};
  const nextBid = player ? getNextBidAmount(currentBidCr, player.reservePriceCr, auctionType) : 0;

  for (const [teamId, state] of Object.entries(runtimeMap)) {
    const isUser = teamId === userTeamId;
    const lastBidCr = teamBids[teamId] ?? null;

    if (leaderTeamId === teamId) {
      result[teamId] = { status: "LEADING", isUser, lastBidCr };
      continue;
    }

    if (withdrawnTeams.has(teamId)) {
      result[teamId] = {
        status: "WITHDRAWN",
        isUser,
        lastBidCr,
        reason: withdrawnReasons[teamId] || "Withdrew from bidding",
      };
      continue;
    }

    if (player) {
      const check = canFranchiseBid(state, player, nextBid);
      if (!check.allowed) {
        result[teamId] = {
          status: "INELIGIBLE",
          isUser,
          lastBidCr,
          reason: check.reason,
        };
        continue;
      }
    }

    if (lastBidCr !== null) {
      result[teamId] = { status: "BIDDING", isUser, lastBidCr };
      continue;
    }

    result[teamId] = { status: "WATCHING", isUser, lastBidCr: null };
  }

  return result;
}

/**
 * Validates and applies a user bid atomically. Prevents duplicate bids,
 * bidding after lot close, bidding after withdrawal, or invalid purse/squad bids.
 */
export function applyUserBid(
  lot: LotMachineState,
  userState: FranchiseRuntimeState,
  userTeamId: string,
  options?: { isPaused?: boolean; auctionStarted?: boolean; auctionType?: "normal" | "mega" }
): { ok: true; nextLot: LotMachineState; amountCr: number; incrementCr: number } | { ok: false; reason: string } {
  if (options?.auctionStarted === false) {
    return { ok: false, reason: "Auction has not started yet" };
  }
  if (options?.isPaused) {
    return { ok: false, reason: "Auction is paused" };
  }
  if (!lot.player || lot.resolved) {
    return { ok: false, reason: "Lot is already closed" };
  }
  if (
    lot.phase === "READY" ||
    lot.phase === "PLAYER_INTRODUCTION" ||
    lot.phase === "COUNTDOWN" ||
    lot.phase === "SOLD" ||
    lot.phase === "UNSOLD" ||
    lot.phase === "NEXT_PLAYER"
  ) {
    return { ok: false, reason: `Cannot bid during ${lot.phase}` };
  }
  if (lot.leaderTeamId === userTeamId) {
    return { ok: false, reason: "Your franchise already holds the highest bid" };
  }
  if (lot.withdrawnTeams.includes(userTeamId)) {
    return { ok: false, reason: "Your franchise withdrew from this lot" };
  }

  const nextBidCr = getNextBidAmount(
    lot.currentBidCr,
    lot.player.reservePriceCr,
    options?.auctionType ?? "normal"
  );
  const check = canFranchiseBid(userState, lot.player, nextBidCr);
  if (!check.allowed) {
    return { ok: false, reason: check.reason || "Ineligible to bid" };
  }

  const incrementCr =
    lot.currentBidCr === null ? nextBidCr : roundCr(nextBidCr - lot.currentBidCr);

  return {
    ok: true,
    amountCr: nextBidCr,
    incrementCr,
    nextLot: {
      ...lot,
      phase: "BID_UPDATE",
      currentBidCr: nextBidCr,
      leaderTeamId: userTeamId,
      teamBids: { ...lot.teamBids, [userTeamId]: nextBidCr },
      bidCount: lot.bidCount + 1,
    },
  };
}

/**
 * Executes one AI evaluation step against the authoritative lot state.
 */
export function stepAiAuction(
  lot: LotMachineState,
  runtimeMap: Record<string, FranchiseRuntimeState>,
  userTeamId: string,
  remainingPool: AuctionPlayer[],
  statsMap?: Record<string, PlayerStatistics>,
  analysesCache?: Record<string, FranchiseSquadAnalysis>
) {
  if (!lot.player || lot.resolved) {
    return null;
  }

  const cache =
    analysesCache ??
    Object.fromEntries(
      Object.entries(runtimeMap).map(([tid, st]) => [
        tid,
        analyzeFranchiseSquad(st, statsMap),
      ])
    );

  const withdrawnSet = new Set(lot.withdrawnTeams);
  return evaluateAllAiFranchises(
    runtimeMap,
    userTeamId,
    lot.player,
    remainingPool,
    lot.currentBidCr,
    lot.leaderTeamId,
    withdrawnSet,
    statsMap,
    cache,
    lot.phase
  );
}
