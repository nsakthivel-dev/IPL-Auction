import { normalizeRole } from "@/lib/auction-engine";
import type {
  AuctionPlayer,
  FranchiseRuntimeState,
  PlayerStatistics,
  RetainedPlayer,
  PurchasedPlayer,
} from "@/lib/types";
import { FRANCHISE_TACTICAL_PROFILES, type SubRole } from "./franchise-profiles";

export type WeaknessSeverity = "critical" | "important" | "optional" | "covered";

export interface SubRoleAnalysis {
  subRole: SubRole;
  label: string;
  currentCount: number;
  idealCount: number;
  severity: WeaknessSeverity;
  priorityScore: number; // 0-100
}

export interface FranchiseSquadAnalysis {
  teamId: string;
  counts: {
    batters: number;
    openers: number;
    middleOrder: number;
    finishers: number;
    wicketkeepers: number;
    fastBowlers: number;
    deathSpecialists: number;
    spinBowlers: number;
    bowlingAllRounders: number;
    battingAllRounders: number;
    indianPlayers: number;
    overseasPlayers: number;
  };
  strengths: {
    overall: number;
    batting: number;
    bowling: number;
    indian: number;
    overseas: number;
  };
  subRoleAnalyses: Record<SubRole, SubRoleAnalysis>;
  criticalWeaknesses: SubRole[];
  importantWeaknesses: SubRole[];
  optionalImprovements: SubRole[];
  coveredPositions: SubRole[];
  primaryFocus: string;
  secondaryFocus: string;
  spendingApproach: string;
  dynamicStrategyNote: string;
}

const SUB_ROLE_LABELS: Record<SubRole, string> = {
  opener: "Top-Order / Opening Batting",
  middleOrder: "Indian / Core Middle Order",
  finisher: "Finishing Power",
  wicketkeeper: "Wicketkeeping Depth",
  fastBowler: "Fast-Bowling Depth",
  deathBowler: "Death-Over Bowling",
  spinBowler: "Spin-Bowling Depth",
  bowlingAllRounder: "Bowling All-Rounders",
  battingAllRounder: "Batting All-Rounders",
};

const IDEAL_SUBROLE_TARGETS: Record<SubRole, number> = {
  opener: 3,
  middleOrder: 3,
  finisher: 2,
  wicketkeeper: 2,
  fastBowler: 5,
  deathBowler: 2,
  spinBowler: 3,
  bowlingAllRounder: 3,
  battingAllRounder: 2,
};

/**
 * Infers granular cricket sub-roles from verified role, bowling style, and price/experience.
 */
export function inferPlayerSubRoles(
  role: string,
  bowlingStyle: string | null | undefined,
  priceOrBaseCr: number | null | undefined
): SubRole[] {
  const norm = normalizeRole(role);
  const bowl = (bowlingStyle || "").toLowerCase();
  const isSpin = bowl.includes("spin") || bowl.includes("orthodox") || bowl.includes("wrist");
  const isPace = bowl.includes("fast") || bowl.includes("medium") || bowl.includes("seam");
  const highTier = (priceOrBaseCr ?? 0) >= 1.5;

  if (norm === "Wicketkeeper") {
    return highTier ? ["wicketkeeper", "middleOrder"] : ["wicketkeeper"];
  }
  if (norm === "Bowler") {
    if (isSpin) return ["spinBowler"];
    if (isPace) return highTier ? ["fastBowler", "deathBowler"] : ["fastBowler"];
    return ["fastBowler"];
  }
  if (norm === "All-Rounder") {
    if (isSpin) return ["bowlingAllRounder", "spinBowler"];
    if (isPace) return ["bowlingAllRounder", "finisher"];
    return ["battingAllRounder", "middleOrder"];
  }
  // Batter
  return highTier ? ["opener", "middleOrder"] : ["middleOrder", "finisher"];
}

export function analyzeFranchiseSquad(
  state: FranchiseRuntimeState,
  statsMap?: Record<string, PlayerStatistics>
): FranchiseSquadAnalysis {
  const teamId = state.franchise.shortName;
  const profile = FRANCHISE_TACTICAL_PROFILES[teamId];

  const counts = {
    batters: 0,
    openers: 0,
    middleOrder: 0,
    finishers: 0,
    wicketkeepers: 0,
    fastBowlers: 0,
    deathSpecialists: 0,
    spinBowlers: 0,
    bowlingAllRounders: 0,
    battingAllRounders: 0,
    indianPlayers: 0,
    overseasPlayers: 0,
  };

  const accumulate = (
    id: string,
    role: string,
    isOverseas: boolean,
    bowlingStyle: string | null | undefined,
    valCr: number
  ) => {
    if (isOverseas) counts.overseasPlayers++;
    else counts.indianPlayers++;

    const norm = normalizeRole(role);
    if (norm === "Batter") counts.batters++;
    if (norm === "Wicketkeeper") counts.wicketkeepers++;

    const subs = inferPlayerSubRoles(role, bowlingStyle ?? statsMap?.[id]?.bowlingStyle, valCr);
    for (const sr of subs) {
      if (sr === "opener") counts.openers++;
      else if (sr === "middleOrder") counts.middleOrder++;
      else if (sr === "finisher") counts.finishers++;
      else if (sr === "fastBowler") counts.fastBowlers++;
      else if (sr === "deathBowler") counts.deathSpecialists++;
      else if (sr === "spinBowler") counts.spinBowlers++;
      else if (sr === "bowlingAllRounder") counts.bowlingAllRounders++;
      else if (sr === "battingAllRounder") counts.battingAllRounders++;
    }
  };

  for (const p of state.retained as RetainedPlayer[]) {
    accumulate(p.id, p.role, p.isOverseas, statsMap?.[p.id]?.bowlingStyle, p.salaryCr);
  }
  for (const p of state.purchased as PurchasedPlayer[]) {
    accumulate(p.id, p.role, p.isOverseas, p.bowlingStyle, p.soldPriceCr);
  }

  const subCountMap: Record<SubRole, number> = {
    opener: counts.openers,
    middleOrder: counts.middleOrder,
    finisher: counts.finishers,
    wicketkeeper: counts.wicketkeepers,
    fastBowler: counts.fastBowlers,
    deathBowler: counts.deathSpecialists,
    spinBowler: counts.spinBowlers,
    bowlingAllRounder: counts.bowlingAllRounders,
    battingAllRounder: counts.battingAllRounders,
  };

  const subRoleAnalyses = {} as Record<SubRole, SubRoleAnalysis>;
  const criticalWeaknesses: SubRole[] = [];
  const importantWeaknesses: SubRole[] = [];
  const optionalImprovements: SubRole[] = [];
  const coveredPositions: SubRole[] = [];

  (Object.keys(IDEAL_SUBROLE_TARGETS) as SubRole[]).forEach((sr) => {
    const cur = subCountMap[sr];
    const ideal = IDEAL_SUBROLE_TARGETS[sr];
    const weight = profile?.subRoleWeights[sr] ?? 1.0;
    const deficit = Math.max(0, ideal - cur);

    let severity: WeaknessSeverity = "covered";
    if (cur === 0 || (deficit >= 2 && weight >= 1.1)) {
      severity = "critical";
      criticalWeaknesses.push(sr);
    } else if (deficit >= 1 && weight >= 1.05) {
      severity = "important";
      importantWeaknesses.push(sr);
    } else if (deficit >= 1) {
      severity = "optional";
      optionalImprovements.push(sr);
    } else {
      severity = "covered";
      coveredPositions.push(sr);
    }

    // Priority automatically drops when a weakness is solved
    const rawScore = deficit === 0 ? 15 : Math.min(100, Math.round((deficit / ideal) * 70 * weight + 20));
    subRoleAnalyses[sr] = {
      subRole: sr,
      label: SUB_ROLE_LABELS[sr],
      currentCount: cur,
      idealCount: ideal,
      severity,
      priorityScore: rawScore,
    };
  });

  // Sort weaknesses by priorityScore desc
  const byPriority = (a: SubRole, b: SubRole) =>
    subRoleAnalyses[b].priorityScore - subRoleAnalyses[a].priorityScore;
  criticalWeaknesses.sort(byPriority);
  importantWeaknesses.sort(byPriority);
  optionalImprovements.sort(byPriority);

  const rankedAll = (Object.keys(subRoleAnalyses) as SubRole[]).sort(byPriority);
  const primarySr = rankedAll[0];
  const secondarySr = rankedAll[1];

  const batting = Math.min(
    100,
    Math.round(((counts.openers + counts.middleOrder + counts.finishers + counts.wicketkeepers) / 10) * 100)
  );
  const bowling = Math.min(
    100,
    Math.round(((counts.fastBowlers + counts.spinBowlers + counts.bowlingAllRounders) / 9) * 100)
  );
  const indian = Math.min(100, Math.round((counts.indianPlayers / 17) * 100));
  const overseas = Math.min(100, Math.round((counts.overseasPlayers / 8) * 100));
  const overall = Math.round(batting * 0.3 + bowling * 0.35 + indian * 0.2 + overseas * 0.15);

  const slotsNote =
    state.availableSlots > 0
      ? `${state.availableSlots} squad slots (${state.overseasSlots} OS) open`
      : "Squad full (25/25)";

  return {
    teamId,
    counts,
    strengths: { overall, batting, bowling, indian, overseas },
    subRoleAnalyses,
    criticalWeaknesses,
    importantWeaknesses,
    optionalImprovements,
    coveredPositions,
    primaryFocus: SUB_ROLE_LABELS[primarySr],
    secondaryFocus: SUB_ROLE_LABELS[secondarySr],
    spendingApproach: profile?.spendingApproach ?? "Balanced",
    dynamicStrategyNote: `${profile?.tacticalSummary ?? ""} Active state: ${slotsNote}.`,
  };
}

export function getAuctionPlayerSubRoles(player: AuctionPlayer): SubRole[] {
  return inferPlayerSubRoles(player.role, player.bowlingStyle, player.reservePriceCr);
}
