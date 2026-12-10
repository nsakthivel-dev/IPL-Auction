import { normalizeRole, roundCr } from "@/lib/auction-engine";
import type { AuctionPlayer, FranchiseRuntimeState, PlayerStatistics } from "@/lib/types";
import {
  FRANCHISE_TACTICAL_PROFILES,
  RIVALRY_GROUPS,
  type RivalryCategory,
  type SubRole,
} from "./franchise-profiles";
import { buildFranchisePursePlan } from "./purse-manager";
import {
  getAuctionPlayerSubRoles,
  matchPlayerToRequirements,
  type FranchiseSquadAnalysis,
} from "./squad-analyzer";

export type TargetTier =
  | "primary"
  | "secondary"
  | "emergency"
  | "opportunistic"
  | "avoid";

export interface PlayerEvaluation {
  teamId: string;
  playerId: string;
  suitabilityScore: number; // 0-100
  squadRequirementScore: number; // 0-100
  hungerScore: number; // 0-10
  targetTier: TargetTier;
  rivalryActive: boolean;
  isDisruptiveCandidate: boolean;
  tacticalPriority: "critical" | "important" | "optional" | "low";
  expectedImprovement: number; // 0-100
  maxAffordableBidCr: number;
  maxStrategicBidCr: number;
  alternativesCount: number;
  purchasePriority: number; // 0-100
  reasonSummary: string;
}

export function classifyPlayerRivalryCategories(
  player: AuctionPlayer,
  subRoles: SubRole[]
): RivalryCategory[] {
  const cats: RivalryCategory[] = [];
  const norm = normalizeRole(player.role);
  const bowl = (player.bowlingStyle || "").toLowerCase();
  const isSpin = bowl.includes("spin") || bowl.includes("orthodox") || bowl.includes("wrist");
  const isPace = bowl.includes("fast") || bowl.includes("medium") || bowl.includes("seam");

  if (norm === "Bowler") {
    if (isSpin || subRoles.includes("spinBowler")) {
      cats.push("specialistSpinner");
    } else if (isPace || subRoles.includes("fastBowler") || subRoles.includes("deathBowler")) {
      cats.push(player.isOverseas ? "overseasFastBowler" : "indianFastBowler");
    }
  } else if (norm === "All-Rounder") {
    if (isSpin || subRoles.includes("spinBowler")) {
      cats.push("specialistSpinner");
    } else if (!player.isOverseas && (isPace || subRoles.includes("bowlingAllRounder"))) {
      cats.push("indianPaceAllRounder");
    } else if (player.isOverseas && subRoles.includes("finisher")) {
      cats.push("overseasFinisher");
    }
  } else if (norm === "Batter") {
    if (player.isOverseas) {
      if (subRoles.includes("opener")) cats.push("overseasAttackingOpener");
      if (subRoles.includes("finisher") || player.reservePriceCr <= 1.5) {
        cats.push("overseasFinisher");
      }
    } else if (subRoles.includes("opener") || player.reservePriceCr >= 1.5) {
      cats.push("indianTopOrder");
    }
  }

  return cats;
}

function getProfileHungerMultiplier(
  teamId: string,
  player: AuctionPlayer,
  subRoles: SubRole[]
): number {
  const profile = FRANCHISE_TACTICAL_PROFILES[teamId];
  if (!profile) return 1.0;

  const hw = profile.hungerWeights;
  const norm = normalizeRole(player.role);
  const bowl = (player.bowlingStyle || "").toLowerCase();
  const isSpin = bowl.includes("spin") || bowl.includes("orthodox") || bowl.includes("wrist");
  const isPace = bowl.includes("fast") || bowl.includes("medium") || bowl.includes("seam");

  if (norm === "Wicketkeeper") {
    return hw.wicketkeeper;
  }

  const candidates: number[] = [];
  if (norm === "Bowler") {
    if (isSpin || subRoles.includes("spinBowler")) {
      candidates.push(hw.specialistSpinner);
    } else {
      candidates.push(player.isOverseas ? hw.overseasFastBowler : hw.indianFastBowler);
      if (subRoles.includes("deathBowler")) candidates.push(hw.deathBowler);
    }
  } else if (norm === "All-Rounder") {
    if (isSpin || subRoles.includes("spinBowler")) {
      candidates.push(hw.spinAllRounder);
    } else if (isPace || subRoles.includes("bowlingAllRounder")) {
      candidates.push(hw.paceAllRounder);
    } else {
      candidates.push(hw.affordableFinisher, hw.indianMiddleOrder);
    }
  } else {
    // Batter
    if (player.isOverseas) {
      if (subRoles.includes("opener")) candidates.push(hw.overseasTopOrder);
      candidates.push(hw.overseasFinisher);
    } else {
      if (subRoles.includes("opener")) candidates.push(hw.indianTopOrder);
      if (subRoles.includes("middleOrder")) candidates.push(hw.indianMiddleOrder);
      if (subRoles.includes("finisher")) candidates.push(hw.affordableFinisher);
    }
  }

  if (candidates.length === 0) return 0.9;
  return Math.max(...candidates);
}

/**
 * Evaluates a candidate auction player for a specific franchise using squad needs,
 * dynamic hunger (0-10), franchise personality parameters, scarcity, and rivalry.
 */
export function evaluatePlayerForFranchise(
  state: FranchiseRuntimeState,
  analysis: FranchiseSquadAnalysis,
  player: AuctionPlayer,
  remainingPool: AuctionPlayer[],
  _statsMap?: Record<string, PlayerStatistics>,
  allAnalyses?: Record<string, FranchiseSquadAnalysis>,
  allRuntimeStates?: Record<string, FranchiseRuntimeState>,
  leaderTeamId?: string | null
): PlayerEvaluation {
  const teamId = state.franchise.shortName;
  const profile = FRANCHISE_TACTICAL_PROFILES[teamId];
  const pursePlan = buildFranchisePursePlan(state, analysis, remainingPool);

  const playerSubRoles = getAuctionPlayerSubRoles(player);
  const playerNormRole = normalizeRole(player.role);
  const rivalryCategories = classifyPlayerRivalryCategories(player, playerSubRoles);

  // 1. Dynamic Squad Role Requirement (30%)
  let bestSubScore = 15;
  let bestSeverity: "critical" | "important" | "optional" | "covered" = "covered";
  for (const sr of playerSubRoles) {
    const subAnalysis = analysis.subRoleAnalyses[sr];
    if (subAnalysis && subAnalysis.priorityScore > bestSubScore) {
      bestSubScore = subAnalysis.priorityScore;
      bestSeverity = subAnalysis.severity;
    }
  }
  const reqMatch = matchPlayerToRequirements(analysis, player, playerSubRoles);
  const squadRequirementScore = Math.min(
    100,
    Math.round(bestSubScore * 0.45 + reqMatch.bestScore * 0.55)
  );

  // 2. Player Quality, Age, Capabilities & Statistics (25%)
  const iplCaps = player.caps.ipl ?? 0;
  const t20Caps = player.caps.t20 ?? 0;
  const odiCaps = player.caps.odi ?? 0;
  const testCaps = player.caps.test ?? 0;
  let qualityScore = 18;
  if (player.cappedStatus === "Capped") qualityScore += 20;
  else if (player.cappedStatus === "Uncapped" && player.age <= 24) qualityScore += 12;

  if (player.age >= 22 && player.age <= 29) qualityScore += 6;
  else if (player.age >= 34 && iplCaps < 40) qualityScore -= 6;

  if (player.battingHand && player.bowlingStyle && playerNormRole === "All-Rounder") {
    qualityScore += 6;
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
      originScore = Math.round(38 * (profile?.overseasPreference ?? 0.8));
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

  // 5. Player Scarcity & Opportunity Comparison ("Secure now or wait?")
  const sameRoleOriginPool = remainingPool.filter(
    (p) =>
      p.id !== player.id &&
      normalizeRole(p.role) === playerNormRole &&
      p.isOverseas === player.isOverseas
  );
  const alternativesCount = sameRoleOriginPool.length;
  const qualityAlternativesCount = sameRoleOriginPool.filter(
    (p) =>
      p.cappedStatus === "Capped" ||
      (p.caps.ipl ?? 0) >= 15 ||
      p.reservePriceCr >= player.reservePriceCr * 0.75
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

  // Dynamic Hunger Score (0-10)
  const hungerMult = getProfileHungerMultiplier(teamId, player, playerSubRoles);
  const isRivalryMember = rivalryCategories.some((c) =>
    RIVALRY_GROUPS[c].includes(teamId)
  );
  const leaderIsRival = Boolean(
    leaderTeamId &&
      leaderTeamId !== teamId &&
      rivalryCategories.some(
        (c) => RIVALRY_GROUPS[c].includes(teamId) && RIVALRY_GROUPS[c].includes(leaderTeamId)
      )
  );

  let rawHunger =
    (squadRequirementScore / 100) * 4.4 +
    (qualityScore / 100) * 2.2 +
    (scarcityScore / 100) * 1.4 +
    (originScore / 100) * 1.5;

  rawHunger *= hungerMult;
  if (isRivalryMember) rawHunger += 0.7;
  if (leaderIsRival) rawHunger += 0.45;
  if (state.availableSlots <= 2 && bestSeverity === "critical") rawHunger += 1.0;
  if (player.isOverseas && state.overseasSlots <= 0) rawHunger = 0;
  if (state.availableSlots <= 0) rawHunger = 0;

  const hungerScore = Math.max(0, Math.min(10, Number(rawHunger.toFixed(1))));

  // Target classification: Primary / Secondary / Emergency / Opportunistic / Avoid
  let targetTier: TargetTier = "avoid";
  const unexpectedScore = profile?.params.unexpectedBidding ?? 5;
  if (
    hungerMult === 0 ||
    (player.isOverseas && state.overseasSlots <= 0) ||
    state.availableSlots <= 0 ||
    (reqMatch.isDuplicatedRole && !(state.availableSlots <= 2 && remainingPool.length <= 12))
  ) {
    targetTier = "avoid";
  } else if (
    reqMatch.bestStatus === "CRITICAL" ||
    (hungerScore >= 7.5 && (bestSeverity === "critical" || hungerMult >= 1.3))
  ) {
    targetTier = "primary";
  } else if (reqMatch.bestStatus === "HIGH" || hungerScore >= 5.5) {
    targetTier = "secondary";
  } else if (state.availableSlots <= 2 && remainingPool.length <= 12) {
    targetTier = "emergency";
  } else if (
    hungerScore >= 3.8 &&
    qualityScore >= 55 &&
    unexpectedScore >= 4 &&
    pursePlan.remainingPurseCr >= Math.max(2.0, player.reservePriceCr * 2)
  ) {
    targetTier = "opportunistic";
  } else if (hungerScore >= 3.2) {
    targetTier = "secondary";
  }

  const tacticalPriority: "critical" | "important" | "optional" | "low" =
    targetTier === "primary"
      ? "critical"
      : targetTier === "secondary"
      ? "important"
      : targetTier === "opportunistic" || targetTier === "emergency"
      ? "optional"
      : "low";

  // Competing franchise demand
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

  // Dynamic Maximum Bid Calculation (never a fixed multiplier)
  const isLowCapUncapped =
    player.cappedStatus !== "Capped" && iplCaps < 5 && t20Caps < 3 && recent2026 < 3;
  let baseValuation = player.reservePriceCr;

  if (isLowCapUncapped) {
    baseValuation += (qualityScore / 100) * 0.65;
    baseValuation += (hungerScore / 10) * 0.95;
  } else {
    baseValuation += Math.pow(qualityScore / 100, 1.35) * 5.4;
    baseValuation += (hungerScore / 10) * 4.2;
    baseValuation += (recentScore / 100) * 1.1;
  }

  if (scarcityScore >= 75 && targetTier !== "avoid") {
    baseValuation *= 1.16;
  }
  if (competingDemandCount >= 3 && targetTier !== "avoid") {
    baseValuation *= Math.min(1.28, 1 + competingDemandCount * 0.05);
  }

  // Opportunity comparison: secure now when quality alternatives are scarce, or wait when abundant
  const waitRiskHigh = qualityAlternativesCount <= 2 || competingDemandCount >= 3;
  const patience = profile?.params.patience ?? 5;
  const riskTolerance = profile?.params.riskTolerance ?? 5;

  if (targetTier === "primary") {
    baseValuation *= 1 + ((profile?.params.targetCommitment ?? 7) - 5) * 0.035;
    if (waitRiskHigh) {
      baseValuation *= 1.1; // Secure scarce priority target now
    }
  } else if (targetTier === "opportunistic") {
    baseValuation *= 0.88;
  } else if (!waitRiskHigh && patience >= 8) {
    baseValuation *= 0.88; // Patient teams cap non-primary bids when good alternatives remain
  }

  // Realistic competitive stretch (may cause aggressive teams to overpay in heated rivalries)
  if (riskTolerance >= 8 && (leaderIsRival || competingDemandCount >= 2) && targetTier !== "avoid") {
    baseValuation *= 1.1;
  }

  // Financial pressure response: tighten valuations when purse becomes constrained
  if (pursePlan.financialPressure >= 0.65 && targetTier !== "primary") {
    baseValuation *= 1 - (pursePlan.financialPressure - 0.5) * 0.35;
  }

  // Deterministic per-(team, player) valuation variance
  let seedHash = 0;
  const seedStr = `${teamId}:${player.id}`;
  for (let i = 0; i < seedStr.length; i++) {
    seedHash = (seedHash * 31 + seedStr.charCodeAt(i)) | 0;
  }
  const teamVariance = 0.83 + (Math.abs(seedHash) % 36) / 100; // 0.83 to 1.18
  baseValuation *= teamVariance;

  const aggression = profile?.aggressionMultiplier ?? 1.0;
  const riskMult = 0.88 + (riskTolerance / 10) * 0.24;
  const criticalProtectionCap =
    reqMatch.hasUnfilledCriticalElsewhere && reqMatch.bestStatus !== "CRITICAL"
      ? roundCr(pursePlan.deployablePurseCr * 0.35)
      : pursePlan.priorityBudgetCr;

  const budgetCapByBucket = Math.min(
    criticalProtectionCap,
    tacticalPriority === "critical"
      ? pursePlan.priorityBudgetCr
      : tacticalPriority === "important"
      ? Math.max(pursePlan.backupBudgetCr, pursePlan.priorityBudgetCr * 0.65)
      : pursePlan.backupBudgetCr * 0.55
  );

  const shareCap = roundCr(
    pursePlan.remainingPurseCr * (profile?.maxSinglePlayerPurseShare ?? 0.45)
  );

  let strategicMax = roundCr(baseValuation * aggression * riskMult);

  if (targetTier === "avoid" || hungerScore < 2.0 || (player.isOverseas && state.overseasSlots <= 0)) {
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

  if (player.isLegend) {
    const legCount = state.legendCount ?? 0;
    if (legCount >= 2 || (player.isOverseas && state.overseasSlots <= 0)) {
      strategicMax = 0;
      targetTier = "avoid";
    } else {
      const ovr = player.ovr ?? 88;
      const baseLegendVal = 6 + Math.max(0, ovr - 84) * 1.4;
      const needBoost = legCount === 0 ? 1.15 : 1.0;
      const purseScale = Math.min(1.2, Math.max(0.5, state.purseRemainingCr / 115));
      strategicMax = roundCr(
        Math.min(
          baseLegendVal * needBoost * purseScale * teamVariance,
          pursePlan.maxAffordableBidCr
        )
      );
      if (strategicMax < player.reservePriceCr && pursePlan.maxAffordableBidCr >= player.reservePriceCr) {
        strategicMax = player.reservePriceCr;
      }
      targetTier = "primary";
    }
  }

  if (strategicMax < player.reservePriceCr) {
    strategicMax = 0;
  }

  const isDisruptiveCandidate =
    Boolean(leaderIsRival) &&
    strategicMax >= player.reservePriceCr &&
    (profile?.params.pricePressureTendency ?? 0) >= 5 &&
    targetTier !== "avoid";

  const purchasePriority = Math.min(
    100,
    Math.round(
      hungerScore * 6.5 +
        suitabilityScore * 0.25 +
        (targetTier === "primary" ? 15 : targetTier === "secondary" ? 8 : 0)
    )
  );

  // Strictly neutral public summary (never exposes internal AI reasoning or valuations)
  const reasonSummary =
    strategicMax === 0
      ? player.isOverseas && state.overseasSlots <= 0
        ? "Overseas limit reached"
        : "Withdrew"
      : "Active";

  return {
    teamId,
    playerId: player.id,
    suitabilityScore,
    squadRequirementScore,
    hungerScore,
    targetTier,
    rivalryActive: isRivalryMember || leaderIsRival,
    isDisruptiveCandidate,
    tacticalPriority,
    expectedImprovement,
    maxAffordableBidCr: pursePlan.maxAffordableBidCr,
    maxStrategicBidCr: strategicMax,
    alternativesCount,
    purchasePriority,
    reasonSummary,
  };
}
