import { normalizeRole, roundCr } from "@/lib/auction-engine";
import type { AuctionPlayer, FranchiseRuntimeState, PlayerStatistics } from "@/lib/types";
import { FRANCHISE_TACTICAL_PROFILES } from "./franchise-profiles";
import { buildFranchisePursePlan } from "./purse-manager";
import {
  getAuctionPlayerSubRoles,
  type FranchiseSquadAnalysis,
} from "./squad-analyzer";

export interface PlayerEvaluation {
  teamId: string;
  playerId: string;
  suitabilityScore: number; // 0-100
  squadRequirementScore: number; // 0-100
  tacticalPriority: "critical" | "important" | "optional" | "low";
  expectedImprovement: number; // 0-100
  maxAffordableBidCr: number;
  maxStrategicBidCr: number;
  alternativesCount: number;
  purchasePriority: number; // 0-100
  reasonSummary: string;
}

/**
 * Evaluates a candidate auction player for a specific franchise using the 6 weighted factors:
 * - Squad role requirement (30%)
 * - Player quality and statistics (25%)
 * - Indian/overseas requirement (15%)
 * - Squad balance improvement (15%)
 * - Player scarcity (10%)
 * - Recent performance (5%)
 */
export function evaluatePlayerForFranchise(
  state: FranchiseRuntimeState,
  analysis: FranchiseSquadAnalysis,
  player: AuctionPlayer,
  remainingPool: AuctionPlayer[],
  _statsMap?: Record<string, PlayerStatistics>,
  allAnalyses?: Record<string, FranchiseSquadAnalysis>,
  allRuntimeStates?: Record<string, FranchiseRuntimeState>
): PlayerEvaluation {
  const teamId = state.franchise.shortName;
  const profile = FRANCHISE_TACTICAL_PROFILES[teamId];
  const pursePlan = buildFranchisePursePlan(state, analysis);

  const playerSubRoles = getAuctionPlayerSubRoles(player);
  const playerNormRole = normalizeRole(player.role);

  // 1. Squad Role Requirement (30%)
  let bestSubScore = 15;
  let bestSeverity: "critical" | "important" | "optional" | "covered" = "covered";
  for (const sr of playerSubRoles) {
    const subAnalysis = analysis.subRoleAnalyses[sr];
    if (subAnalysis && subAnalysis.priorityScore > bestSubScore) {
      bestSubScore = subAnalysis.priorityScore;
      bestSeverity = subAnalysis.severity;
    }
  }
  const squadRequirementScore = Math.min(100, bestSubScore);

  // 2. Player Quality, Age, Capabilities & Statistics (25%)
  const iplCaps = player.caps.ipl ?? 0;
  const t20Caps = player.caps.t20 ?? 0;
  const odiCaps = player.caps.odi ?? 0;
  const testCaps = player.caps.test ?? 0;
  let qualityScore = 18;
  if (player.cappedStatus === "Capped") qualityScore += 20;
  else if (player.cappedStatus === "Uncapped" && player.age <= 24) qualityScore += 12;

  // Age curve: prime 22-29 gets boost, 34+ gets slight discount unless high-cap star
  if (player.age >= 22 && player.age <= 29) qualityScore += 6;
  else if (player.age >= 34 && iplCaps < 40) qualityScore -= 6;

  // Batting & bowling dual-capability credit
  if (player.battingHand && player.bowlingStyle && playerNormRole === "All-Rounder") {
    qualityScore += 5;
  }

  qualityScore += Math.min(30, iplCaps * 0.45);
  qualityScore += Math.min(18, t20Caps * 0.28);
  qualityScore += Math.min(10, (odiCaps + testCaps) * 0.12);
  qualityScore = Math.max(10, Math.min(100, Math.round(qualityScore)));

  // 3. Indian / Overseas Requirement (15%)
  let originScore = 60;
  if (!player.isOverseas) {
    originScore = Math.min(100, Math.round(72 * (profile?.indianPreference ?? 1.2)));
  } else {
    if (state.overseasSlots <= 0) {
      originScore = 0;
    } else if (state.overseasSlots === 1) {
      originScore = Math.round(40 * (profile?.overseasPreference ?? 0.8));
    } else {
      originScore = Math.min(100, Math.round(62 * (profile?.overseasPreference ?? 0.9)));
    }
  }

  // 4. Squad Balance Improvement (15%)
  const currentRoleCount = state.roleCounts[playerNormRole];
  const balanceScore =
    currentRoleCount === 0
      ? 95
      : currentRoleCount <= 2
      ? 80
      : currentRoleCount <= 4
      ? 62
      : 35;
  const expectedImprovement = Math.round(
    squadRequirementScore * 0.6 + balanceScore * 0.4
  );

  // 5. Player Scarcity (10%) — count remaining alternatives of same role & origin
  const alternativesCount = remainingPool.filter(
    (p) =>
      p.id !== player.id &&
      normalizeRole(p.role) === playerNormRole &&
      p.isOverseas === player.isOverseas
  ).length;
  const scarcityScore =
    alternativesCount <= 3
      ? 95
      : alternativesCount <= 8
      ? 75
      : alternativesCount <= 16
      ? 55
      : 35;

  // 6. Recent Performance (5%)
  const recent2026 = player.caps.ipl2026 ?? 0;
  const recentScore = Math.min(
    100,
    25 + recent2026 * 6 + (player.ipl2026Team ? 15 : 0)
  );

  // Weighted Total Suitability Score (100%)
  const suitabilityScore = Math.round(
    squadRequirementScore * 0.3 +
      qualityScore * 0.25 +
      originScore * 0.15 +
      expectedImprovement * 0.15 +
      scarcityScore * 0.1 +
      recentScore * 0.05
  );

  const tacticalPriority: "critical" | "important" | "optional" | "low" =
    bestSeverity === "covered" ? "low" : bestSeverity;

  // Competing franchise demand: count other eligible franchises needing this player's sub-roles
  let competingDemandCount = 0;
  if (allAnalyses && allRuntimeStates) {
    for (const [otherId, otherState] of Object.entries(allRuntimeStates)) {
      if (otherId === teamId) continue;
      if (otherState.availableSlots <= 0) continue;
      if (player.isOverseas && otherState.overseasSlots <= 0) continue;
      if (otherState.purseRemainingCr < player.reservePriceCr) continue;
      const otherAnalysis = allAnalyses[otherId];
      if (!otherAnalysis) continue;
      const otherNeeds = playerSubRoles.some((sr) => {
        const sub = otherAnalysis.subRoleAnalyses[sr];
        return sub && (sub.severity === "critical" || sub.severity === "important");
      });
      if (otherNeeds) competingDemandCount++;
    }
  }

  // Dynamic Strategic Maximum Bid Calculation (never a fixed multiplier)
  const isLowCapUncapped =
    player.cappedStatus !== "Capped" && iplCaps < 5 && t20Caps < 3 && recent2026 < 3;
  let baseValuation = player.reservePriceCr;

  if (isLowCapUncapped) {
    // Uncapped domestic players with minimal caps stay grounded near base price unless critical need
    baseValuation += (qualityScore / 100) * 0.65;
    baseValuation += (squadRequirementScore / 100) * 0.85;
  } else {
    // Established stars & proven performers scale with quality, squad need, and recent form
    baseValuation += Math.pow(qualityScore / 100, 1.35) * 5.2;
    baseValuation += (squadRequirementScore / 100) * 3.6;
    baseValuation += (recentScore / 100) * 1.1;
  }

  if (scarcityScore >= 75 && tacticalPriority !== "low") {
    baseValuation *= 1.18;
  }

  // Competing franchise demand pressure (when multiple teams need the same role)
  if (competingDemandCount >= 3 && tacticalPriority !== "low") {
    baseValuation *= Math.min(1.32, 1 + competingDemandCount * 0.06);
  }

  // Deterministic per-(team, player) valuation variance so teams don't share identical ceilings
  let seedHash = 0;
  const seedStr = `${teamId}:${player.id}`;
  for (let i = 0; i < seedStr.length; i++) {
    seedHash = (seedHash * 31 + seedStr.charCodeAt(i)) | 0;
  }
  const teamVariance = 0.84 + (Math.abs(seedHash) % 35) / 100; // 0.84 to 1.18
  baseValuation *= teamVariance;

  // Scale by personality & available purse share
  const aggression = profile?.aggressionMultiplier ?? 1.0;
  const budgetCapByBucket =
    tacticalPriority === "critical"
      ? pursePlan.priorityBudgetCr
      : tacticalPriority === "important"
      ? Math.max(pursePlan.backupBudgetCr, pursePlan.priorityBudgetCr * 0.65)
      : pursePlan.backupBudgetCr * 0.45;

  const shareCap = roundCr(
    pursePlan.remainingPurseCr * (profile?.maxSinglePlayerPurseShare ?? 0.45)
  );

  let strategicMax = roundCr(baseValuation * aggression);

  // If suitability is low and not a priority, skip or cap near base price
  if (suitabilityScore < 46 || (player.isOverseas && state.overseasSlots <= 0)) {
    strategicMax = 0;
  } else if (tacticalPriority === "low") {
    strategicMax = Math.min(strategicMax, roundCr(player.reservePriceCr + 0.15));
  }

  strategicMax = Math.min(
    strategicMax,
    Math.max(player.reservePriceCr, budgetCapByBucket),
    shareCap,
    pursePlan.maxAffordableBidCr
  );

  if (strategicMax < player.reservePriceCr) {
    strategicMax = 0;
  }

  const purchasePriority = Math.min(
    100,
    Math.round(suitabilityScore * 0.75 + (tacticalPriority === "critical" ? 25 : tacticalPriority === "important" ? 15 : 0))
  );

  const reasonSummary =
    strategicMax === 0
      ? player.isOverseas && state.overseasSlots <= 0
        ? "Overseas quota full"
        : "Role already covered / outside tactical fit"
      : `${tacticalPriority.toUpperCase()} fit (${suitabilityScore}/100) • ${alternativesCount} alternatives left`;

  return {
    teamId,
    playerId: player.id,
    suitabilityScore,
    squadRequirementScore,
    tacticalPriority,
    expectedImprovement,
    maxAffordableBidCr: pursePlan.maxAffordableBidCr,
    maxStrategicBidCr: roundCr(strategicMax),
    alternativesCount,
    purchasePriority,
    reasonSummary,
  };
}
