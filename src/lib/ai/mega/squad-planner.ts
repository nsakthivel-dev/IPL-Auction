import type { FranchiseRuntimeState } from "@/lib/types";
import {
  MegaAuctionPersonalityEngine,
  normalizeMegaTeamCode,
} from "./personalities";
import type {
  CachedMegaPlayerProfile,
  MegaAuctionPlayerEvaluator,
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
  FAST_BOWLER: number;
  DEATH_BOWLER: number;
  SPIN_BOWLER: number;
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
  roleCounts: MegaSquadRoleCounts;
  roleTargets: MegaSquadRoleCounts;
  missingRolePriorities: Record<MegaRequirementRole, number>; // 0-100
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
  FAST_BOWLER: 4,
  DEATH_BOWLER: 2,
  SPIN_BOWLER: 3,
};

export class MegaAuctionSquadPlanner {
  static getRoleTargets(teamId: string): MegaSquadRoleCounts {
    const p = MegaAuctionPersonalityEngine.getPersonality(normalizeMegaTeamCode(teamId));
    const targets: MegaSquadRoleCounts = { ...DEFAULT_ROLE_TARGETS };
    if (p.personalityCode === "AGGRESSIVE_POWERHOUSE") {
      targets.OPENER = 3;
      targets.FINISHER = 3;
    } else if (p.personalityCode === "TACTICAL_INNOVATOR") {
      targets.BATTING_ALLROUNDER = 3;
      targets.SPIN_BOWLER = 4;
    } else if (p.personalityCode === "ELITE_POWER_BUILDER") {
      targets.FAST_BOWLER = 5;
      targets.DEATH_BOWLER = 3;
    } else if (p.personalityCode === "VERSATILE_PLANNER") {
      targets.BATTING_ALLROUNDER = 3;
      targets.BOWLING_ALLROUNDER = 3;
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
      FAST_BOWLER: 0,
      DEATH_BOWLER: 0,
      SPIN_BOWLER: 0,
    };

    let leftHandBatCount = 0;
    for (const p of state.purchased) {
      const profile = evaluator.analyzePlayer(p);
      if (profile.isLeftHandBat) leftHandBatCount += 1;
      for (const r of profile.requirementRoles) {
        if (r !== "LEGEND") {
          roleCounts[r] = (roleCounts[r] ?? 0) + 1;
        }
      }
    }

    const roleTargets = this.getRoleTargets(state.franchise.id);
    const missingRolePriorities: Record<MegaRequirementRole, number> = {
      LEGEND: 0,
      OPENER: 0,
      MIDDLE_ORDER: 0,
      FINISHER: 0,
      WICKETKEEPER: 0,
      BATTING_ALLROUNDER: 0,
      BOWLING_ALLROUNDER: 0,
      FAST_BOWLER: 0,
      DEATH_BOWLER: 0,
      SPIN_BOWLER: 0,
    };

    const legendsRemaining = Math.max(0, REQUIRED_MEGA_LEGENDS - roleCounts.LEGEND);
    missingRolePriorities.LEGEND = legendsRemaining > 0 ? 100 : 0;

    (Object.keys(roleTargets) as MegaRequirementRole[]).forEach((role) => {
      if (role === "LEGEND") return;
      const current = roleCounts[role] ?? 0;
      const target = roleTargets[role] ?? 2;
      if (current >= target) {
        missingRolePriorities[role] = 10;
      } else {
        const deficitRatio = (target - current) / Math.max(1, target);
        const criticalBoost =
          (role === "WICKETKEEPER" || role === "FAST_BOWLER" || role === "OPENER") && current === 0
            ? 20
            : 0;
        missingRolePriorities[role] = Math.min(100, Math.round(35 + deficitRatio * 55 + criticalBoost));
      }
    });

    const coreFilled =
      Math.min(1, roleCounts.WICKETKEEPER) +
      Math.min(2, roleCounts.OPENER) / 2 +
      Math.min(2, roleCounts.MIDDLE_ORDER) / 2 +
      Math.min(1, roleCounts.FINISHER) +
      Math.min(2, roleCounts.BATTING_ALLROUNDER + roleCounts.BOWLING_ALLROUNDER) / 2 +
      Math.min(2, roleCounts.FAST_BOWLER) / 2 +
      Math.min(1, roleCounts.SPIN_BOWLER) +
      Math.min(2, roleCounts.LEGEND) / 2;
    const xiReadinessScore = Math.min(100, Math.round((coreFilled / 8) * 100));

    const currentSquadCount = state.totalPlayers;
    return {
      teamId: state.franchise.id,
      squadCount: currentSquadCount,
      legendCount: roleCounts.LEGEND,
      legendsRemaining,
      overseasCount: state.overseasCount,
      overseasRemaining: Math.max(0, MAX_MEGA_OVERSEAS - state.overseasCount),
      slotsToMin: Math.max(0, MIN_MEGA_SQUAD_SIZE - currentSquadCount),
      slotsToMax: Math.max(0, MAX_MEGA_SQUAD_SIZE - currentSquadCount),
      leftHandBatCount,
      roleCounts,
      roleTargets,
      missingRolePriorities,
      xiReadinessScore,
    };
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

    let bestNeed = 15;
    for (const r of profile.requirementRoles) {
      const p = snapshot.missingRolePriorities[r] ?? 15;
      if (p > bestNeed) bestNeed = p;
    }

    // Left-hand batting combination bonus if squad lacks left-handers
    if (profile.isLeftHandBat && snapshot.leftHandBatCount < 3) {
      bestNeed = Math.min(100, bestNeed + 8);
    }

    // Urgency boost if squad still needs players to reach MIN_MEGA_SQUAD_SIZE (19)
    if (snapshot.slotsToMin > 0 && snapshot.squadCount >= 14) {
      bestNeed = Math.min(100, bestNeed + 12);
    }

    return bestNeed;
  }
}
