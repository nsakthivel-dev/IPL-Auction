import type { FranchiseRuntimeState } from "@/lib/types";
import {
  MegaAuctionPersonalityEngine,
  normalizeMegaTeamCode,
} from "./personalities";
import type {
  CachedMegaPlayerProfile,
  MegaAuctionPlayerEvaluator,
  MegaPrimaryCategory,
  MegaRequirementRole,
} from "./player-evaluator";

export const MIN_MEGA_SQUAD_SIZE = 19;
export const MAX_MEGA_SQUAD_SIZE = 25;
export const REQUIRED_MEGA_LEGENDS = 2;
export const MAX_MEGA_OVERSEAS = 8;

export interface MegaSquadRoleCounts {
  LEGEND: number;
  OPENER: number;
  MIDDLE_ORDER: number;
  FINISHER: number;
  WICKETKEEPER: number;
  BATTING_ALLROUNDER: number;
  BOWLING_ALLROUNDER: number;
  GENUINE_ALLROUNDER: number;
  FAST_BOWLER: number;
  DEATH_BOWLER: number;
  SPIN_BOWLER: number;
}

export interface DepartmentRange {
  min: number;
  target: number;
  max: number;
}

export interface DepartmentComposition {
  specialistBatters: number;
  specialistWicketkeepers: number;
  allRounders: number;
  battingAllRounders: number;
  bowlingAllRounders: number;
  genuineAllRounders: number;
  specialistFastBowlers: number;
  specialistSpinners: number;
  deathBowlers: number;
  powerplayBowlers: number;
  middleOverBowlers: number;
  openers: number;
  finishers: number;
  leftHandBatters: number;
}

export interface DepartmentTargets {
  specialistBatters: DepartmentRange;
  specialistWicketkeepers: DepartmentRange;
  allRounders: DepartmentRange;
  specialistFastBowlers: DepartmentRange;
  specialistSpinners: DepartmentRange;
}

export interface MegaSquadPlanSnapshot {
  teamId: string;
  squadCount: number;
  legendCount: number;
  legendsRemaining: number;
  overseasCount: number;
  overseasRemaining: number;
  slotsToMin: number;
  slotsToMax: number;
  leftHandBatCount: number;
  departmentCounts: DepartmentComposition;
  departmentTargets: DepartmentTargets;
  roleCounts: MegaSquadRoleCounts;
  roleTargets: MegaSquadRoleCounts;
  missingRolePriorities: Record<MegaRequirementRole, number>; // 0-100
  missingCategoryPriorities: Record<MegaPrimaryCategory, number>; // 0-100
  criticalSlotsReserved: number;
  xiReadinessScore: number; // 0-100
}

const DEFAULT_ROLE_TARGETS: MegaSquadRoleCounts = {
  LEGEND: 2,
  OPENER: 3,
  MIDDLE_ORDER: 3,
  FINISHER: 2,
  WICKETKEEPER: 2,
  BATTING_ALLROUNDER: 2,
  BOWLING_ALLROUNDER: 2,
  GENUINE_ALLROUNDER: 1,
  FAST_BOWLER: 5,
  DEATH_BOWLER: 2,
  SPIN_BOWLER: 3,
};

export class MegaAuctionSquadPlanner {
  static getDepartmentTargets(teamId: string): DepartmentTargets {
    const p = MegaAuctionPersonalityEngine.getPersonality(normalizeMegaTeamCode(teamId));
    const base: DepartmentTargets = {
      specialistBatters: { min: 5, target: 6, max: 7 },
      specialistWicketkeepers: { min: 2, target: 2, max: 3 },
      allRounders: { min: 3, target: 4, max: 5 },
      specialistFastBowlers: { min: 4, target: 5, max: 7 },
      specialistSpinners: { min: 3, target: 3, max: 5 },
    };

    switch (p.personalityCode) {
      case "EXPERIENCED_ARCHITECT": // CSK: reliable batters + spin depth
        base.specialistSpinners = { min: 3, target: 4, max: 5 };
        base.allRounders = { min: 3, target: 4, max: 5 };
        break;
      case "ELITE_POWER_BUILDER": // MI: pace attack + finishers
        base.specialistFastBowlers = { min: 5, target: 6, max: 7 };
        base.specialistSpinners = { min: 3, target: 3, max: 4 };
        break;
      case "AGGRESSIVE_POWERHOUSE": // RCB: batting firepower + pace
        base.specialistBatters = { min: 5, target: 7, max: 7 };
        base.specialistFastBowlers = { min: 4, target: 5, max: 6 };
        break;
      case "TACTICAL_INNOVATOR": // KKR: spin & versatile all-rounders
        base.specialistSpinners = { min: 3, target: 4, max: 5 };
        base.allRounders = { min: 4, target: 5, max: 5 };
        base.specialistBatters = { min: 5, target: 5, max: 6 };
        break;
      case "EXPLOSIVE_ATTACKER": // SRH: explosive top order & fast bowlers
        base.specialistBatters = { min: 5, target: 6, max: 7 };
        base.specialistFastBowlers = { min: 5, target: 6, max: 7 };
        break;
      case "FUTURE_BUILDER": // RR: balanced youth core
        base.specialistBatters = { min: 5, target: 6, max: 7 };
        base.specialistSpinners = { min: 3, target: 4, max: 5 };
        break;
      case "BALANCED_STRATEGIST": // DC: balanced across all
        break;
      case "FEARLESS_INVESTOR": // PBKS: power hitters & fast bowlers
        base.specialistBatters = { min: 5, target: 6, max: 7 };
        base.specialistFastBowlers = { min: 4, target: 5, max: 6 };
        break;
      case "EFFICIENCY_SPECIALIST": // GT: disciplined bowling + middle order
        base.specialistFastBowlers = { min: 4, target: 5, max: 6 };
        base.specialistSpinners = { min: 3, target: 4, max: 5 };
        break;
      case "VERSATILE_PLANNER": // LSG: multi-dimensional all-rounders
        base.allRounders = { min: 4, target: 5, max: 5 };
        base.specialistBatters = { min: 5, target: 5, max: 6 };
        break;
    }

    return base;
  }

  static getRoleTargets(teamId: string): MegaSquadRoleCounts {
    const dept = this.getDepartmentTargets(teamId);
    const p = MegaAuctionPersonalityEngine.getPersonality(normalizeMegaTeamCode(teamId));
    const targets: MegaSquadRoleCounts = {
      ...DEFAULT_ROLE_TARGETS,
      WICKETKEEPER: dept.specialistWicketkeepers.target,
      FAST_BOWLER: dept.specialistFastBowlers.target,
      SPIN_BOWLER: dept.specialistSpinners.target,
    };
    if (p.personalityCode === "AGGRESSIVE_POWERHOUSE" || p.personalityCode === "EXPLOSIVE_ATTACKER") {
      targets.OPENER = 3;
      targets.FINISHER = 3;
    } else if (p.personalityCode === "TACTICAL_INNOVATOR" || p.personalityCode === "VERSATILE_PLANNER") {
      targets.BATTING_ALLROUNDER = 2;
      targets.BOWLING_ALLROUNDER = 2;
      targets.GENUINE_ALLROUNDER = 1;
    } else if (p.personalityCode === "ELITE_POWER_BUILDER") {
      targets.DEATH_BOWLER = 3;
    }
    return targets;
  }

  static analyzeSquad(
    state: FranchiseRuntimeState,
    evaluator: MegaAuctionPlayerEvaluator
  ): MegaSquadPlanSnapshot {
    const roleCounts: MegaSquadRoleCounts = {
      LEGEND: state.legendCount ?? 0,
      OPENER: 0,
      MIDDLE_ORDER: 0,
      FINISHER: 0,
      WICKETKEEPER: 0,
      BATTING_ALLROUNDER: 0,
      BOWLING_ALLROUNDER: 0,
      GENUINE_ALLROUNDER: 0,
      FAST_BOWLER: 0,
      DEATH_BOWLER: 0,
      SPIN_BOWLER: 0,
    };

    const dept: DepartmentComposition = {
      specialistBatters: 0,
      specialistWicketkeepers: 0,
      allRounders: 0,
      battingAllRounders: 0,
      bowlingAllRounders: 0,
      genuineAllRounders: 0,
      specialistFastBowlers: 0,
      specialistSpinners: 0,
      deathBowlers: 0,
      powerplayBowlers: 0,
      middleOverBowlers: 0,
      openers: 0,
      finishers: 0,
      leftHandBatters: 0,
    };

    const allOwned = [...state.purchased];
    for (const p of allOwned) {
      const profile = evaluator.analyzePlayer(p);
      if (profile.isLeftHandBat) dept.leftHandBatters += 1;
      if (profile.batting.opener) dept.openers += 1;
      if (profile.batting.finisher) dept.finishers += 1;
      if (profile.bowling.death) dept.deathBowlers += 1;
      if (profile.bowling.powerplay) dept.powerplayBowlers += 1;
      if (profile.bowling.middleOvers) dept.middleOverBowlers += 1;

      switch (profile.primaryCategory) {
        case "SPECIALIST_BATTER":
          dept.specialistBatters += 1;
          break;
        case "SPECIALIST_WICKETKEEPER":
          dept.specialistWicketkeepers += 1;
          break;
        case "SPECIALIST_FAST_BOWLER":
          dept.specialistFastBowlers += 1;
          break;
        case "SPECIALIST_SPINNER":
          dept.specialistSpinners += 1;
          break;
        case "BATTING_ALLROUNDER":
          dept.allRounders += 1;
          dept.battingAllRounders += 1;
          break;
        case "BOWLING_ALLROUNDER":
          dept.allRounders += 1;
          dept.bowlingAllRounders += 1;
          break;
        case "GENUINE_ALLROUNDER":
          dept.allRounders += 1;
          dept.genuineAllRounders += 1;
          break;
      }

      for (const r of profile.requirementRoles) {
        if (r !== "LEGEND") {
          roleCounts[r] = (roleCounts[r] ?? 0) + 1;
        }
      }
    }

    const departmentTargets = this.getDepartmentTargets(state.franchise.id);
    const roleTargets = this.getRoleTargets(state.franchise.id);

    const missingCategoryPriorities: Record<MegaPrimaryCategory, number> = {
      SPECIALIST_BATTER: this.computeRangePriority(dept.specialistBatters, departmentTargets.specialistBatters, 0),
      SPECIALIST_WICKETKEEPER: this.computeRangePriority(dept.specialistWicketkeepers, departmentTargets.specialistWicketkeepers, 22),
      SPECIALIST_FAST_BOWLER: this.computeRangePriority(dept.specialistFastBowlers, departmentTargets.specialistFastBowlers, 24),
      SPECIALIST_SPINNER: this.computeRangePriority(dept.specialistSpinners, departmentTargets.specialistSpinners, 20),
      BATTING_ALLROUNDER: this.computeRangePriority(dept.allRounders, departmentTargets.allRounders, 10),
      BOWLING_ALLROUNDER: this.computeRangePriority(dept.allRounders, departmentTargets.allRounders, 12),
      GENUINE_ALLROUNDER: this.computeRangePriority(dept.allRounders, departmentTargets.allRounders, 14),
    };

    const missingRolePriorities: Record<MegaRequirementRole, number> = {
      LEGEND: Math.max(0, REQUIRED_MEGA_LEGENDS - roleCounts.LEGEND) > 0 ? 100 : 0,
      OPENER: Math.min(missingCategoryPriorities.SPECIALIST_BATTER + 15, this.computeSimpleRolePriority(roleCounts.OPENER, roleTargets.OPENER, 12)),
      MIDDLE_ORDER: Math.min(missingCategoryPriorities.SPECIALIST_BATTER + 10, this.computeSimpleRolePriority(roleCounts.MIDDLE_ORDER, roleTargets.MIDDLE_ORDER, 8)),
      FINISHER: Math.min(missingCategoryPriorities.SPECIALIST_BATTER + 15, this.computeSimpleRolePriority(roleCounts.FINISHER, roleTargets.FINISHER, 12)),
      WICKETKEEPER: missingCategoryPriorities.SPECIALIST_WICKETKEEPER,
      BATTING_ALLROUNDER: missingCategoryPriorities.BATTING_ALLROUNDER,
      BOWLING_ALLROUNDER: missingCategoryPriorities.BOWLING_ALLROUNDER,
      GENUINE_ALLROUNDER: missingCategoryPriorities.GENUINE_ALLROUNDER,
      FAST_BOWLER: missingCategoryPriorities.SPECIALIST_FAST_BOWLER,
      DEATH_BOWLER: dept.deathBowlers < 2 ? Math.max(missingCategoryPriorities.SPECIALIST_FAST_BOWLER, 78) : 15,
      SPIN_BOWLER: missingCategoryPriorities.SPECIALIST_SPINNER,
    };

    const criticalSlotsReserved =
      Math.max(0, REQUIRED_MEGA_LEGENDS - roleCounts.LEGEND) +
      Math.max(0, departmentTargets.specialistBatters.min - dept.specialistBatters) +
      Math.max(0, departmentTargets.specialistWicketkeepers.min - dept.specialistWicketkeepers) +
      Math.max(0, departmentTargets.allRounders.min - dept.allRounders) +
      Math.max(0, departmentTargets.specialistFastBowlers.min - dept.specialistFastBowlers) +
      Math.max(0, departmentTargets.specialistSpinners.min - dept.specialistSpinners);

    const coreFilled =
      Math.min(1, dept.specialistWicketkeepers) +
      Math.min(3, dept.specialistBatters) / 3 +
      Math.min(2, dept.allRounders) / 2 +
      Math.min(3, dept.specialistFastBowlers) / 3 +
      Math.min(1, dept.specialistSpinners) +
      Math.min(2, roleCounts.LEGEND) / 2;
    const xiReadinessScore = Math.min(100, Math.round((coreFilled / 6) * 100));

    const currentSquadCount = state.totalPlayers;
    return {
      teamId: state.franchise.id,
      squadCount: currentSquadCount,
      legendCount: roleCounts.LEGEND,
      legendsRemaining: Math.max(0, REQUIRED_MEGA_LEGENDS - roleCounts.LEGEND),
      overseasCount: state.overseasCount,
      overseasRemaining: Math.max(0, MAX_MEGA_OVERSEAS - state.overseasCount),
      slotsToMin: Math.max(0, MIN_MEGA_SQUAD_SIZE - currentSquadCount),
      slotsToMax: Math.max(0, MAX_MEGA_SQUAD_SIZE - currentSquadCount),
      leftHandBatCount: dept.leftHandBatters,
      departmentCounts: dept,
      departmentTargets,
      roleCounts,
      roleTargets,
      missingRolePriorities,
      missingCategoryPriorities,
      criticalSlotsReserved,
      xiReadinessScore,
    };
  }

  private static computeRangePriority(
    current: number,
    range: DepartmentRange,
    zeroBoost: number
  ): number {
    if (current >= range.max) return 0; // Hard strategic stop at max range!
    if (current >= range.target) return 12; // Target met, only opportunistic depth
    if (current >= range.min) {
      // Between min and target
      const ratio = (range.target - current) / Math.max(1, range.target - range.min);
      return Math.round(28 + ratio * 24);
    }
    // Below minimum required! High priority
    const deficitRatio = (range.min - current) / Math.max(1, range.min);
    const boost = current === 0 ? zeroBoost : 0;
    return Math.min(100, Math.round(60 + deficitRatio * 30 + boost));
  }

  private static computeSimpleRolePriority(current: number, target: number, zeroBoost: number): number {
    if (current >= target + 1) return 0;
    if (current >= target) return 15;
    const deficit = (target - current) / Math.max(1, target);
    return Math.min(100, Math.round(35 + deficit * 45 + (current === 0 ? zeroBoost : 0)));
  }

  /**
   * Checks if acquiring a player of `profile.primaryCategory` would leave enough
   * remaining squad slots (up to 25) to satisfy all OTHER minimum department requirements.
   * This is the core mathematical guard that makes the "25 batters, 0 bowlers" bug impossible.
   */
  static canAcceptCategoryWithoutStarvingCore(
    snapshot: MegaSquadPlanSnapshot,
    profile: CachedMegaPlayerProfile,
    remainingPoolCounts?: Record<MegaPrimaryCategory | "LEGEND", number>
  ): { allowed: boolean; reason?: string } {
    if (snapshot.slotsToMax <= 0) {
      return { allowed: false, reason: "Squad full (25/25)" };
    }
    if (profile.isLegend) {
      return snapshot.legendsRemaining > 0
        ? { allowed: true }
        : { allowed: false, reason: "Legend quota full (2/2)" };
    }

    const cat = profile.primaryCategory;
    const dept = snapshot.departmentCounts;
    const targets = snapshot.departmentTargets;

    // Enforce category max cap while other core departments still have unmet minimums
    const hasUnmetCoreElsewhere =
      (cat !== "SPECIALIST_WICKETKEEPER" && dept.specialistWicketkeepers < targets.specialistWicketkeepers.min) ||
      (cat !== "SPECIALIST_FAST_BOWLER" && dept.specialistFastBowlers < targets.specialistFastBowlers.min) ||
      (cat !== "SPECIALIST_SPINNER" && dept.specialistSpinners < targets.specialistSpinners.min) ||
      (!profile.isAllRounder && dept.allRounders < targets.allRounders.min) ||
      (cat !== "SPECIALIST_BATTER" && dept.specialistBatters < targets.specialistBatters.min);

    const catCount =
      cat === "SPECIALIST_BATTER"
        ? dept.specialistBatters
        : cat === "SPECIALIST_WICKETKEEPER"
          ? dept.specialistWicketkeepers
          : cat === "SPECIALIST_FAST_BOWLER"
            ? dept.specialistFastBowlers
            : cat === "SPECIALIST_SPINNER"
              ? dept.specialistSpinners
              : dept.allRounders;

    const catMax =
      cat === "SPECIALIST_BATTER"
        ? targets.specialistBatters.max
        : cat === "SPECIALIST_WICKETKEEPER"
          ? targets.specialistWicketkeepers.max
          : cat === "SPECIALIST_FAST_BOWLER"
            ? targets.specialistFastBowlers.max
            : cat === "SPECIALIST_SPINNER"
              ? targets.specialistSpinners.max
              : targets.allRounders.max;

    if (catCount >= catMax && hasUnmetCoreElsewhere) {
      return {
        allowed: false,
        reason: `${cat} max target (${catMax}) reached while core roles remain unfilled`,
      };
    }

    // Calculate slots remaining AFTER this purchase
    const slotsAfter = snapshot.slotsToMax - 1;
    let neededElsewhere = snapshot.legendsRemaining;

    if (cat !== "SPECIALIST_BATTER") {
      const need = Math.max(0, targets.specialistBatters.min - dept.specialistBatters);
      const avail = remainingPoolCounts ? remainingPoolCounts.SPECIALIST_BATTER : need;
      neededElsewhere += Math.min(need, avail);
    }
    if (cat !== "SPECIALIST_WICKETKEEPER") {
      const need = Math.max(0, targets.specialistWicketkeepers.min - dept.specialistWicketkeepers);
      const avail = remainingPoolCounts ? remainingPoolCounts.SPECIALIST_WICKETKEEPER : need;
      neededElsewhere += Math.min(need, avail);
    }
    if (cat !== "SPECIALIST_FAST_BOWLER") {
      const need = Math.max(0, targets.specialistFastBowlers.min - dept.specialistFastBowlers);
      const avail = remainingPoolCounts ? remainingPoolCounts.SPECIALIST_FAST_BOWLER : need;
      neededElsewhere += Math.min(need, avail);
    }
    if (cat !== "SPECIALIST_SPINNER") {
      const need = Math.max(0, targets.specialistSpinners.min - dept.specialistSpinners);
      const avail = remainingPoolCounts ? remainingPoolCounts.SPECIALIST_SPINNER : need;
      neededElsewhere += Math.min(need, avail);
    }
    if (!profile.isAllRounder) {
      const need = Math.max(0, targets.allRounders.min - dept.allRounders);
      const avail = remainingPoolCounts
        ? remainingPoolCounts.BATTING_ALLROUNDER +
          remainingPoolCounts.BOWLING_ALLROUNDER +
          remainingPoolCounts.GENUINE_ALLROUNDER
        : need;
      neededElsewhere += Math.min(need, avail);
    }

    if (slotsAfter < neededElsewhere) {
      return {
        allowed: false,
        reason: `Must reserve ${neededElsewhere} slots for unfilled core roles (only ${slotsAfter} would remain)`,
      };
    }

    return { allowed: true };
  }

  static computeNeedScoreForProfile(
    snapshot: MegaSquadPlanSnapshot,
    profile: CachedMegaPlayerProfile
  ): number {
    if (profile.isLegend) {
      return snapshot.legendsRemaining > 0 ? 100 : 0;
    }
    if (snapshot.slotsToMax <= 0) return 0;
    if (profile.isOverseas && snapshot.overseasRemaining <= 0) return 0;

    const feasibility = this.canAcceptCategoryWithoutStarvingCore(snapshot, profile);
    if (!feasibility.allowed) return 0;

    let baseNeed = snapshot.missingCategoryPriorities[profile.primaryCategory] ?? 0;

    // Protect bowling minimums: once batting/WK/AR minimums are met, pause surplus purchases
    // while specialist fast bowlers (< min) or specialist spinners (< min) are still unfilled.
    const dept = snapshot.departmentCounts;
    const targets = snapshot.departmentTargets;
    const bowlingMinUnmet =
      dept.specialistFastBowlers < targets.specialistFastBowlers.min ||
      dept.specialistSpinners < targets.specialistSpinners.min;

    if (bowlingMinUnmet) {
      if (profile.isSpecialistBatter && dept.specialistBatters >= targets.specialistBatters.min) {
        return 0;
      }
      if (
        profile.isSpecialistWicketkeeper &&
        dept.specialistWicketkeepers >= targets.specialistWicketkeepers.min
      ) {
        return 0;
      }
      if (profile.isAllRounder && dept.allRounders >= targets.allRounders.min) {
        return 0;
      }
      if (
        profile.isSpecialistSpinner &&
        dept.specialistSpinners >= targets.specialistSpinners.min &&
        dept.specialistFastBowlers < targets.specialistFastBowlers.min
      ) {
        return 0;
      }
      // Preserve overseas slots for bowling, but never block the first mandatory wicketkeeper
      if (
        profile.isOverseas &&
        snapshot.overseasRemaining <= 3 &&
        !profile.isSpecialistFastBowler &&
        !profile.isSpecialistSpinner &&
        !(profile.isSpecialistWicketkeeper && dept.specialistWicketkeepers < targets.specialistWicketkeepers.min)
      ) {
        return 0;
      }
    }

    if (baseNeed === 0) {
      // Only allow emergency minimum-squad fill if all core minimums are already met
      // or we are in the final sets and still under 19 players
      if (snapshot.slotsToMin > 0 && snapshot.criticalSlotsReserved === 0) {
        return 35;
      }
      return 0;
    }

    // Sub-role / tactical boosts within the allowed category
    if (profile.bowling.death && snapshot.departmentCounts.deathBowlers < 2) {
      baseNeed = Math.min(100, baseNeed + 10);
    }
    if (profile.isLeftHandBat && snapshot.leftHandBatCount < 3 && !profile.isSpecialistFastBowler && !profile.isSpecialistSpinner) {
      baseNeed = Math.min(100, baseNeed + 6);
    }

    return baseNeed;
  }
}
