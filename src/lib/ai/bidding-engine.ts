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

export interface FranchiseDecision {
  teamId: string;
  action: AiDecisionAction;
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
      runtimeMap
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
        evaluation.maxStrategicBidCr === 0
          ? evaluation.reasonSummary
          : "Strategic max bid reached";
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

    // Entry style & WAIT behavior: patient/opportunistic/last-minute teams may wait early and enter late
    const isOpening = currentBidCr === null;
    const isPatientStyle =
      profile?.entryStyle === "opportunistic" || profile?.entryStyle === "patient";
    const isAggressive = profile?.personality.includes("aggressive") ?? false;
    const isConservative = profile?.personality.includes("conservative") ?? false;

    const [minD, maxD] = profile?.delayRangeMs ?? [2500, 5500];
    const delayMs = Math.round(
      (minD + Math.random() * (maxD - minD)) * (isAggressive ? 0.8 : 1.0)
    );

    const canWaitEarly =
      !isLateCall &&
      isPatientStyle &&
      evaluation.tacticalPriority !== "critical" &&
      Object.keys(runtimeMap).length > 2;

    if (canWaitEarly && ((isOpening && Math.random() < 0.35) || (!isOpening && Math.random() < 0.18))) {
      waitingTeams.push(teamId);
      decisions[teamId] = {
        teamId,
        action: "WAIT",
        evaluation,
        reason: "Waiting for late entry opportunity",
        suggestedDelayMs: delayMs,
      };
      continue;
    }

    const headroom = evaluation.maxStrategicBidCr - nextBidCr;
    // Conservative teams may hold back if headroom is razor-thin on non-critical targets
    if (
      isConservative &&
      !isLateCall &&
      headroom < 0.15 &&
      evaluation.tacticalPriority !== "critical" &&
      Math.random() < 0.25
    ) {
      waitingTeams.push(teamId);
      decisions[teamId] = {
        teamId,
        action: "WAIT",
        evaluation,
        reason: "Evaluating value margin",
        suggestedDelayMs: delayMs,
      };
      continue;
    }

    const personalityBoost =
      (isAggressive ? 10 : 0) +
      (isLateCall && isPatientStyle ? 12 : 0) +
      (evaluation.tacticalPriority === "critical" ? 8 : 0);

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
