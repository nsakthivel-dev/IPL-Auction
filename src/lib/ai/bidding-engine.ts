import { canFranchiseBid, getNextBidAmount } from "@/lib/auction-engine";
import type { AuctionPlayer, FranchiseRuntimeState, PlayerStatistics } from "@/lib/types";
import { FRANCHISE_TACTICAL_PROFILES } from "./franchise-profiles";
import { evaluatePlayerForFranchise, type PlayerEvaluation } from "./player-evaluator";
import { analyzeFranchiseSquad, type FranchiseSquadAnalysis } from "./squad-analyzer";

export type AiDecisionAction = "BID" | "WAIT" | "WITHDRAW";

export type AuctionRoomPhase =
  | "PLAYER_INTRODUCTION"
  | "BIDDING_OPEN"
  | "FRANCHISE_EVALUATING"
  | "BID_ACCEPTED"
  | "COMPETITIVE_BIDDING"
  | "FRANCHISE_WITHDRAWN"
  | "FINAL_COUNTDOWN"
  | "SOLD"
  | "UNSOLD";

export type InternalBiddingDecision =
  | "WAIT"
  | "ENTER"
  | "RAISE"
  | "WITHDRAW"
  | "OPPORTUNISTIC_BID";

export interface FranchiseDecision {
  teamId: string;
  action: AiDecisionAction;
  internalDecision?: InternalBiddingDecision;
  evaluation: PlayerEvaluation;
  reason: string;
  suggestedDelayMs: number;
}

export interface AuctionStepResult {
  winningBid: { teamId: string; amountCr: number; delayMs: number } | null;
  newlyWithdrawn: Array<{ teamId: string; reason: string }>;
  waitingTeams: string[];
  decisions: Record<string, FranchiseDecision>;
}

/**
 * Runs independent BID / WAIT / WITHDRAW evaluation for all AI franchises
 * against the authoritative auction state, returning the next sequential bidder (if any).
 */
export function evaluateAllAiFranchises(
  runtimeMap: Record<string, FranchiseRuntimeState>,
  userTeamId: string,
  player: AuctionPlayer,
  remainingPool: AuctionPlayer[],
  currentBidCr: number | null,
  leaderTeamId: string | null,
  withdrawnTeams: Set<string>,
  statsMap?: Record<string, PlayerStatistics>,
  analysesCache?: Record<string, FranchiseSquadAnalysis>,
  currentPhase?: string,
  excludedTeamIds?: Set<string>
): AuctionStepResult {
  const nextBidCr = getNextBidAmount(currentBidCr, player.reservePriceCr);
  const decisions: Record<string, FranchiseDecision> = {};
  const newlyWithdrawn: Array<{ teamId: string; reason: string }> = [];
  const waitingTeams: string[] = [];
  const bidCandidates: Array<{
    teamId: string;
    headroom: number;
    priority: number;
    delayMs: number;
    personalityBoost: number;
  }> = [];

  const resolvedAnalyses: Record<string, FranchiseSquadAnalysis> = {};
  for (const [tid, st] of Object.entries(runtimeMap)) {
    resolvedAnalyses[tid] = analysesCache?.[tid] ?? analyzeFranchiseSquad(st, statsMap);
  }

  const isLateCall =
    currentPhase === "GOING_ONCE" ||
    currentPhase === "GOING_TWICE" ||
    currentPhase === "FINAL_CALL";

  for (const [teamId, state] of Object.entries(runtimeMap)) {
    if (teamId === userTeamId) continue;
    if (excludedTeamIds?.has(teamId)) continue;

    const analysis = resolvedAnalyses[teamId];
    const evaluation = evaluatePlayerForFranchise(
      state,
      analysis,
      player,
      remainingPool,
      statsMap,
      resolvedAnalyses,
      runtimeMap,
      leaderTeamId
    );
    const profile = FRANCHISE_TACTICAL_PROFILES[teamId];

    if (withdrawnTeams.has(teamId)) {
      decisions[teamId] = {
        teamId,
        action: "WITHDRAW",
        evaluation,
        reason: "Already withdrawn",
        suggestedDelayMs: 0,
      };
      continue;
    }

    if (teamId === leaderTeamId) {
      decisions[teamId] = {
        teamId,
        action: "WAIT",
        evaluation,
        reason: "Currently holding highest bid",
        suggestedDelayMs: 0,
      };
      continue;
    }

    const validation = canFranchiseBid(state, player, nextBidCr);
    if (!validation.allowed) {
      const reason = validation.reason || "Constraint limit reached";
      newlyWithdrawn.push({ teamId, reason });
      decisions[teamId] = {
        teamId,
        action: "WITHDRAW",
        evaluation,
        reason,
        suggestedDelayMs: 0,
      };
      continue;
    }

    // Strategic ceiling check -> WITHDRAW
    if (nextBidCr > evaluation.maxStrategicBidCr) {
      const reason =
        evaluation.maxStrategicBidCr === 0 ? evaluation.reasonSummary : "Withdrew";
      newlyWithdrawn.push({ teamId, reason });
      decisions[teamId] = {
        teamId,
        action: "WITHDRAW",
        internalDecision: "WITHDRAW",
        evaluation,
        reason,
        suggestedDelayMs: 0,
      };
      continue;
    }

    // Personality-driven entry timing, patience, and rival price pressure
    const isOpening = currentBidCr === null;
    const patience = profile?.params.patience ?? 5;
    const aggression = profile?.params.aggression ?? 5;
    const pressureTendency = profile?.params.pricePressureTendency ?? 5;
    const isHighPatience = patience >= 8;
    const isAggressive = aggression >= 8;
    const isConservative = (profile?.params.riskTolerance ?? 5) <= 3;

    const [minD, maxD] = profile?.delayRangeMs ?? [2500, 5500];
    const delayMs = Math.round(
      (minD + Math.random() * (maxD - minD)) * (isAggressive ? 0.78 : 1.0)
    );

    // High-patience teams (CSK, GT, RCB, RR) observe early and strike later
    const canWaitEarly =
      !isLateCall &&
      isHighPatience &&
      evaluation.targetTier !== "primary" &&
      Object.keys(runtimeMap).length > 2;

    const waitProb = isOpening
      ? Math.min(0.65, patience * 0.055)
      : Math.min(0.35, patience * 0.025);

    if (canWaitEarly && Math.random() < waitProb) {
      waitingTeams.push(teamId);
      decisions[teamId] = {
        teamId,
        action: "WAIT",
        internalDecision: "WAIT",
        evaluation,
        reason: "Observing bidding",
        suggestedDelayMs: delayMs,
      };
      continue;
    }

    const headroom = evaluation.maxStrategicBidCr - nextBidCr;
    // Conservative teams (GT, RCB) withdraw/hold if headroom is razor-thin on non-primary targets
    if (
      isConservative &&
      !isLateCall &&
      headroom < 0.15 &&
      evaluation.targetTier !== "primary" &&
      Math.random() < 0.35
    ) {
      waitingTeams.push(teamId);
      decisions[teamId] = {
        teamId,
        action: "WAIT",
        internalDecision: "WAIT",
        evaluation,
        reason: "Evaluating value margin",
        suggestedDelayMs: delayMs,
      };
      continue;
    }

    // Rival Price Pressure boost (genuine willingness to buy — never exceeds maxStrategicBidCr)
    const rivalPressureBoost =
      evaluation.isDisruptiveCandidate && headroom >= 0.25
        ? Math.round(pressureTendency * 1.1)
        : 0;

    const personalityBoost =
      (isAggressive ? 10 : 0) +
      (isLateCall && isHighPatience ? 14 : 0) +
      (evaluation.targetTier === "primary" ? 10 : 0) +
      rivalPressureBoost;

    const internalDecision: InternalBiddingDecision =
      evaluation.targetTier === "opportunistic"
        ? "OPPORTUNISTIC_BID"
        : isOpening
        ? "ENTER"
        : "RAISE";

    bidCandidates.push({
      teamId,
      headroom,
      priority: evaluation.purchasePriority,
      delayMs,
      personalityBoost,
    });
    decisions[teamId] = {
      teamId,
      action: "BID",
      internalDecision,
      evaluation,
      reason: evaluation.reasonSummary,
      suggestedDelayMs: delayMs,
    };
  }

  if (bidCandidates.length === 0) {
    return { winningBid: null, newlyWithdrawn, waitingTeams, decisions };
  }

  // Sort by purchase priority + headroom + personality, with natural variation among top 3 contenders
  bidCandidates.sort(
    (a, b) =>
      b.priority + b.headroom * 5 + b.personalityBoost -
      (a.priority + a.headroom * 5 + a.personalityBoost)
  );
  const pool = bidCandidates.slice(0, Math.min(3, bidCandidates.length));
  const chosen = pool[Math.floor(Math.random() * pool.length)];

  return {
    winningBid: {
      teamId: chosen.teamId,
      amountCr: nextBidCr,
      delayMs: chosen.delayMs,
    },
    newlyWithdrawn,
    waitingTeams,
    decisions,
  };
}

/**
 * Fast-forward / instant resolution using the full franchise-specific AI engine.
 */
export function simulateIntelligentPlayerAuction(
  runtimeMap: Record<string, FranchiseRuntimeState>,
  userTeamId: string | null,
  player: AuctionPlayer,
  remainingPool: AuctionPlayer[],
  statsMap?: Record<string, PlayerStatistics>
): { soldToTeam: string | null; soldPriceCr: number | null } {
  let currentBid: number | null = null;
  let leader: string | null = null;
  const withdrawn = new Set<string>();

  const analysesCache: Record<string, FranchiseSquadAnalysis> = {};
  for (const [tid, st] of Object.entries(runtimeMap)) {
    analysesCache[tid] = analyzeFranchiseSquad(st, statsMap);
  }

  for (let step = 0; step < 75; step++) {
    const res = evaluateAllAiFranchises(
      runtimeMap,
      userTeamId ?? "",
      player,
      remainingPool,
      currentBid,
      leader,
      withdrawn,
      statsMap,
      analysesCache
    );
    for (const w of res.newlyWithdrawn) {
      withdrawn.add(w.teamId);
    }
    if (!res.winningBid) break;
    currentBid = res.winningBid.amountCr;
    leader = res.winningBid.teamId;
  }

  return { soldToTeam: leader, soldPriceCr: currentBid };
}
