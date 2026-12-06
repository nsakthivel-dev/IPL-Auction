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

export type RequirementStatus =
  | "CRITICAL"
  | "HIGH"
  | "MEDIUM"
  | "LOW"
  | "FILLED"
  | "CLOSED";

export interface DynamicRequirementEntry {
  key: string;
  label: string;
  status: RequirementStatus;
  priorityScore: number; // 0-100
}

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
    indianFastBowlers: number;
    overseasFastBowlers: number;
    indianSpinners: number;
    overseasSpinners: number;
    indianOpeners: number;
    overseasOpeners: number;
    overseasFinishers: number;
    paceAllRounders: number;
  };
  strengths: {
    overall: number;
    batting: number;
    bowling: number;
    indian: number;
    overseas: number;
  };
  requirements: Record<string, DynamicRequirementEntry>;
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
  priceOrBaseCr: number | null | undefined,
  specialism?: string | null
): SubRole[] {
  const norm = normalizeRole(role);
  const bowl = (bowlingStyle || "").toLowerCase();
  const spec = (specialism || "").toLowerCase();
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
  // Batter — check specialism/lower-order cues before defaulting
  if (spec.includes("finisher") || spec.includes("lower")) {
    return ["finisher", "middleOrder"];
  }
  if (spec.includes("opener") || spec.includes("top")) {
    return ["opener", "middleOrder"];
  }
  return highTier ? ["opener", "middleOrder"] : ["middleOrder", "finisher"];
}

function statusToScore(status: RequirementStatus): number {
  switch (status) {
    case "CRITICAL":
      return 96;
    case "HIGH":
      return 78;
    case "MEDIUM":
      return 58;
    case "LOW":
      return 36;
    case "FILLED":
      return 12;
    case "CLOSED":
      return 0;
  }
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
    indianFastBowlers: 0,
    overseasFastBowlers: 0,
    indianSpinners: 0,
    overseasSpinners: 0,
    indianOpeners: 0,
    overseasOpeners: 0,
    overseasFinishers: 0,
    paceAllRounders: 0,
  };

  // Track auction-acquired counts separately so retained baseline + auction additions update requirements accurately
  const auctionAcquired = {
    indianFastBowlers: 0,
    overseasFastBowlers: 0,
    indianSpinners: 0,
    overseasSpinners: 0,
    anySpinners: 0,
    indianOpeners: 0,
    overseasOpeners: 0,
    indianMiddleOrder: 0,
    overseasFinishers: 0,
    anyFinishers: 0,
    paceAllRounders: 0,
    wicketkeepers: 0,
  };

  const accumulate = (
    id: string,
    role: string,
    isOverseas: boolean,
    bowlingStyle: string | null | undefined,
    valCr: number,
    isAuctionBuy: boolean
  ) => {
    if (isOverseas) counts.overseasPlayers++;
    else counts.indianPlayers++;

    const norm = normalizeRole(role);
    const bowl = (bowlingStyle || "").toLowerCase();
    const isSpin = bowl.includes("spin") || bowl.includes("orthodox") || bowl.includes("wrist");
    const isPace = bowl.includes("fast") || bowl.includes("medium") || bowl.includes("seam");

    if (norm === "Batter") counts.batters++;
    if (norm === "Wicketkeeper") {
      counts.wicketkeepers++;
      if (isAuctionBuy) auctionAcquired.wicketkeepers++;
    }

    const subs = inferPlayerSubRoles(role, bowlingStyle ?? statsMap?.[id]?.bowlingStyle, valCr);
    for (const sr of subs) {
      if (sr === "opener") {
        counts.openers++;
        if (isOverseas) counts.overseasOpeners++;
        else counts.indianOpeners++;
        if (isAuctionBuy) {
          if (isOverseas) auctionAcquired.overseasOpeners++;
          else auctionAcquired.indianOpeners++;
        }
      } else if (sr === "middleOrder") {
        counts.middleOrder++;
        if (isAuctionBuy && !isOverseas) auctionAcquired.indianMiddleOrder++;
      } else if (sr === "finisher") {
        counts.finishers++;
        if (isOverseas) counts.overseasFinishers++;
        if (isAuctionBuy) {
          auctionAcquired.anyFinishers++;
          if (isOverseas) auctionAcquired.overseasFinishers++;
        }
      } else if (sr === "fastBowler") {
        counts.fastBowlers++;
        if (isOverseas) counts.overseasFastBowlers++;
        else counts.indianFastBowlers++;
        if (isAuctionBuy) {
          if (isOverseas) auctionAcquired.overseasFastBowlers++;
          else auctionAcquired.indianFastBowlers++;
        }
      } else if (sr === "deathBowler") {
        counts.deathSpecialists++;
      } else if (sr === "spinBowler") {
        counts.spinBowlers++;
        if (isOverseas) counts.overseasSpinners++;
        else counts.indianSpinners++;
        if (isAuctionBuy) {
          auctionAcquired.anySpinners++;
          if (isOverseas) auctionAcquired.overseasSpinners++;
          else auctionAcquired.indianSpinners++;
        }
      } else if (sr === "bowlingAllRounder") {
        counts.bowlingAllRounders++;
        if (isPace || !isSpin) {
          counts.paceAllRounders++;
          if (isAuctionBuy) auctionAcquired.paceAllRounders++;
        }
      } else if (sr === "battingAllRounder") {
        counts.battingAllRounders++;
      }
    }
  };

  for (const p of state.retained as RetainedPlayer[]) {
    accumulate(p.id, p.role, p.isOverseas, statsMap?.[p.id]?.bowlingStyle, p.salaryCr, false);
  }
  for (const p of state.purchased as PurchasedPlayer[]) {
    accumulate(p.id, p.role, p.isOverseas, p.bowlingStyle, p.soldPriceCr, true);
  }

  // Dynamic 6-level Requirement Assessment per Franchise (starts from verified squad situation, updates after every buy)
  const osClosed = state.overseasSlots <= 0;
  const fullClosed = state.availableSlots <= 0;

  const makeReq = (
    key: string,
    label: string,
    status: RequirementStatus
  ): DynamicRequirementEntry => {
    const finalStatus: RequirementStatus = fullClosed ? "CLOSED" : status;
    return { key, label, status: finalStatus, priorityScore: statusToScore(finalStatus) };
  };

  const requirements: Record<string, DynamicRequirementEntry> = {};
  const setReq = (key: string, label: string, status: RequirementStatus) => {
    requirements[key] = makeReq(key, label, status);
  };

  if (teamId === "CHE") {
    setReq("indianFastBowler", "Indian Frontline Pace", auctionAcquired.indianFastBowlers >= 1 ? "FILLED" : "CRITICAL");
    setReq("overseasDeathBowler", "Overseas Death Bowler", osClosed ? "CLOSED" : auctionAcquired.overseasFastBowlers >= 1 ? "FILLED" : "CRITICAL");
    setReq("finisher", "Lower-Order Finisher", auctionAcquired.anyFinishers >= 1 ? "FILLED" : "MEDIUM");
    setReq("wicketkeeper", "Wicketkeeper", counts.wicketkeepers >= 2 ? "FILLED" : "LOW");
    setReq("specialistSpinner", "Specialist Spinner", "CLOSED");
    setReq("topOrderBatter", "Top-Order Batter", "CLOSED");
  } else if (teamId === "DEL") {
    setReq("overseasFastBowler", "Overseas Frontline Pacer", osClosed ? "CLOSED" : auctionAcquired.overseasFastBowlers >= 1 ? "FILLED" : "CRITICAL");
    setReq("specialistSpinner", "Specialist Wrist-Spinner", auctionAcquired.anySpinners >= 1 ? "FILLED" : "CRITICAL");
    setReq("indianFastBowler", "Indian Frontline Pacer", auctionAcquired.indianFastBowlers >= 1 ? "FILLED" : "HIGH");
    setReq("opener", "Opening Batter", auctionAcquired.indianOpeners + auctionAcquired.overseasOpeners >= 1 ? "FILLED" : "MEDIUM");
    setReq("wicketkeeper", "Wicketkeeper", "CLOSED");
  } else if (teamId === "GUJ") {
    setReq("finisher", "Affordable Finisher", auctionAcquired.anyFinishers >= 1 ? "FILLED" : "MEDIUM");
    setReq("indianFastBowler", "Indian Pace Backup", auctionAcquired.indianFastBowlers >= 1 ? "FILLED" : "LOW");
    setReq("overseasStar", "Overseas Specialist", osClosed ? "CLOSED" : "LOW");
    setReq("wicketkeeper", "Wicketkeeper", "CLOSED");
  } else if (teamId === "KOL") {
    setReq("overseasFastBowler", "Overseas Frontline Pacer", osClosed ? "CLOSED" : auctionAcquired.overseasFastBowlers >= 1 ? "FILLED" : "CRITICAL");
    setReq("indianTopOrder", "Indian Top-Order Batter", auctionAcquired.indianOpeners >= 1 ? "FILLED" : "HIGH");
    setReq("indianFastBowler", "Indian Pace Depth", auctionAcquired.indianFastBowlers >= 1 ? "FILLED" : "MEDIUM");
    setReq("wicketkeeper", "Backup Wicketkeeper", counts.wicketkeepers >= 2 ? "FILLED" : "MEDIUM");
    setReq("specialistSpinner", "Specialist Spinner", "CLOSED");
  } else if (teamId === "LKO") {
    setReq("indianFastBowler", "Indian Frontline Pacers (x2)", auctionAcquired.indianFastBowlers >= 2 ? "FILLED" : auctionAcquired.indianFastBowlers === 1 ? "HIGH" : "CRITICAL");
    setReq("indianMiddleOrder", "Indian Middle-Order Batter", auctionAcquired.indianMiddleOrder >= 1 ? "FILLED" : "HIGH");
    setReq("specialistSpinner", "Second Quality Spinner", auctionAcquired.anySpinners >= 1 ? "FILLED" : "MEDIUM");
    setReq("overseasTopOrder", "Overseas Top-Order", "CLOSED");
  } else if (teamId === "MUM") {
    setReq("overseasFastBowler", "Overseas Pace Specialist", osClosed ? "CLOSED" : auctionAcquired.overseasFastBowlers >= 1 ? "FILLED" : "CRITICAL");
    setReq("indianFastBowler", "Indian Pace Depth", auctionAcquired.indianFastBowlers >= 1 ? "FILLED" : "CRITICAL");
    setReq("paceAllRounder", "Pace All-Rounder", auctionAcquired.paceAllRounders >= 1 ? "FILLED" : "HIGH");
    setReq("specialistSpinner", "Specialist Spinner", auctionAcquired.anySpinners >= 1 ? "FILLED" : "MEDIUM");
    setReq("wicketkeeper", "Wicketkeeper", "CLOSED");
    setReq("topOrderBatter", "Top-Order Batter", "CLOSED");
  } else if (teamId === "PUN") {
    setReq("indianFastBowler", "Indian Frontline Pacer", auctionAcquired.indianFastBowlers >= 2 ? "FILLED" : auctionAcquired.indianFastBowlers === 1 ? "MEDIUM" : "CRITICAL");
    setReq("specialistSpinner", "Second Specialist Spinner", auctionAcquired.anySpinners >= 1 ? "FILLED" : "HIGH");
    setReq("paceAllRounder", "Extra All-Rounder", "CLOSED");
    setReq("wicketkeeper", "Wicketkeeper", "CLOSED");
  } else if (teamId === "RAJ") {
    setReq("overseasFinisher", "Overseas Middle-Order Finisher", osClosed ? "CLOSED" : auctionAcquired.overseasFinishers >= 1 ? "FILLED" : "CRITICAL");
    setReq("indianFastBowler", "Indian Pace Depth", auctionAcquired.indianFastBowlers >= 1 ? "FILLED" : "HIGH");
    setReq("specialistSpinner", "Spin Backup", auctionAcquired.anySpinners >= 1 ? "FILLED" : "MEDIUM");
    setReq("opener", "Opening Batter", "CLOSED");
    setReq("wicketkeeper", "Wicketkeeper", "CLOSED");
  } else if (teamId === "BLR") {
    setReq("indianSpinner", "Indian Specialist Spinner", auctionAcquired.indianSpinners >= 1 ? "FILLED" : "MEDIUM");
    setReq("indianFastBowler", "Indian Pace Backup", auctionAcquired.indianFastBowlers >= 1 ? "FILLED" : "MEDIUM");
    setReq("overseasStar", "Overseas Option", osClosed ? "CLOSED" : "LOW");
    setReq("wicketkeeper", "Wicketkeeper", "CLOSED");
    setReq("topOrderBatter", "Top-Order Batter", "CLOSED");
  } else if (teamId === "HYD") {
    setReq("overseasOpener", "Overseas Attacking Opener", osClosed ? "CLOSED" : auctionAcquired.overseasOpeners >= 1 ? "FILLED" : "CRITICAL");
    setReq("specialistSpinner", "Quality Specialist Spinner", auctionAcquired.anySpinners >= 1 ? "FILLED" : "CRITICAL");
    setReq("indianOpenerBackup", "Indian Opening Backup", auctionAcquired.indianOpeners >= 1 ? "FILLED" : auctionAcquired.overseasOpeners >= 1 ? "LOW" : "MEDIUM");
    setReq("indianMiddleOverBowler", "Indian Middle-Over Bowler", auctionAcquired.indianFastBowlers >= 1 ? "FILLED" : "MEDIUM");
    setReq("wicketkeeper", "Wicketkeeper", "CLOSED");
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
    if (weight <= 0.45) {
      severity = "covered";
      coveredPositions.push(sr);
    } else if ((cur === 0 && weight >= 1.0) || (deficit >= 2 && weight >= 1.15)) {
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

    const rawScore =
      weight <= 0.45 || deficit === 0
        ? 10
        : Math.min(100, Math.round((deficit / ideal) * 70 * weight + 20));
    subRoleAnalyses[sr] = {
      subRole: sr,
      label: SUB_ROLE_LABELS[sr],
      currentCount: cur,
      idealCount: ideal,
      severity,
      priorityScore: rawScore,
    };
  });

  const byPriority = (a: SubRole, b: SubRole) =>
    subRoleAnalyses[b].priorityScore - subRoleAnalyses[a].priorityScore;
  criticalWeaknesses.sort(byPriority);
  importantWeaknesses.sort(byPriority);
  optionalImprovements.sort(byPriority);

  const rankedReqs = Object.values(requirements).sort(
    (a, b) => b.priorityScore - a.priorityScore
  );
  const primaryFocus = rankedReqs[0]?.label ?? SUB_ROLE_LABELS[criticalWeaknesses[0] ?? "fastBowler"];
  const secondaryFocus = rankedReqs[1]?.label ?? SUB_ROLE_LABELS[importantWeaknesses[0] ?? "middleOrder"];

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
    requirements,
    subRoleAnalyses,
    criticalWeaknesses,
    importantWeaknesses,
    optionalImprovements,
    coveredPositions,
    primaryFocus,
    secondaryFocus,
    spendingApproach: profile?.spendingApproach ?? "Balanced",
    dynamicStrategyNote: `${profile?.tacticalSummary ?? ""} Active state: ${slotsNote}.`,
  };
}

export function getAuctionPlayerSubRoles(player: AuctionPlayer): SubRole[] {
  return inferPlayerSubRoles(
    player.role,
    player.bowlingStyle,
    player.reservePriceCr,
    player.specialism
  );
}

/**
 * Matches a candidate player against a franchise's dynamic requirement entries
 * and returns the strongest matching requirement status & whether it is duplicated.
 */
export function matchPlayerToRequirements(
  analysis: FranchiseSquadAnalysis,
  player: AuctionPlayer,
  subRoles: SubRole[]
): {
  bestStatus: RequirementStatus;
  bestScore: number;
  hasUnfilledCriticalElsewhere: boolean;
  isDuplicatedRole: boolean;
} {
  const norm = normalizeRole(player.role);
  const bowl = (player.bowlingStyle || "").toLowerCase();
  const isSpin = bowl.includes("spin") || bowl.includes("orthodox") || bowl.includes("wrist");
  const isPace = bowl.includes("fast") || bowl.includes("medium") || bowl.includes("seam");

  const matchedKeys: string[] = [];
  if (norm === "Wicketkeeper") {
    matchedKeys.push("wicketkeeper");
  } else if (norm === "Bowler") {
    if (isSpin || subRoles.includes("spinBowler")) {
      matchedKeys.push("specialistSpinner", "indianSpinner");
    } else {
      if (player.isOverseas) {
        matchedKeys.push("overseasFastBowler", "overseasDeathBowler", "overseasStar");
      } else {
        matchedKeys.push("indianFastBowler", "indianMiddleOverBowler");
      }
    }
  } else if (norm === "All-Rounder") {
    if (isSpin || subRoles.includes("spinBowler")) {
      matchedKeys.push("specialistSpinner", "indianSpinner");
    } else if (isPace || subRoles.includes("bowlingAllRounder")) {
      matchedKeys.push("paceAllRounder", "indianFastBowler");
    } else {
      matchedKeys.push("finisher", "indianMiddleOrder");
    }
  } else {
    // Batter
    if (player.isOverseas) {
      if (subRoles.includes("opener")) matchedKeys.push("overseasOpener", "overseasTopOrder", "overseasStar");
      if (subRoles.includes("finisher")) matchedKeys.push("overseasFinisher", "finisher");
      if (!subRoles.includes("opener") && !subRoles.includes("finisher")) {
        matchedKeys.push("overseasFinisher", "overseasStar");
      }
    } else {
      if (subRoles.includes("opener")) matchedKeys.push("indianTopOrder", "indianOpenerBackup", "opener", "topOrderBatter");
      if (subRoles.includes("middleOrder")) matchedKeys.push("indianMiddleOrder");
      if (subRoles.includes("finisher")) matchedKeys.push("finisher");
    }
  }

  let bestStatus: RequirementStatus = "LOW";
  let bestScore = 25;
  let foundAny = false;

  for (const key of matchedKeys) {
    const req = analysis.requirements[key];
    if (!req) continue;
    foundAny = true;
    if (req.priorityScore > bestScore || (!foundAny && req.priorityScore >= 0)) {
      bestScore = req.priorityScore;
      bestStatus = req.status;
    }
  }

  const allMatchingClosedOrFilled =
    foundAny &&
    matchedKeys.every((k) => {
      const r = analysis.requirements[k];
      return !r || r.status === "FILLED" || r.status === "CLOSED";
    });

  const hasUnfilledCriticalElsewhere = Object.values(analysis.requirements).some(
    (r) => r.status === "CRITICAL" && !matchedKeys.includes(r.key)
  );

  return {
    bestStatus: allMatchingClosedOrFilled ? "FILLED" : bestStatus,
    bestScore: allMatchingClosedOrFilled ? 10 : bestScore,
    hasUnfilledCriticalElsewhere,
    isDuplicatedRole: allMatchingClosedOrFilled,
  };
}
