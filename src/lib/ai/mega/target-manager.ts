import type { FranchiseRuntimeState } from "@/lib/types";
import { MegaAuctionPersonalityEngine, normalizeMegaTeamCode } from "./personalities";
import type {
  CachedMegaPlayerProfile,
  MegaAuctionPlayerEvaluator,
  MegaRequirementRole,
} from "./player-evaluator";
import {
  MAX_MEGA_SQUAD_SIZE,
  type MegaSquadPlanSnapshot,
} from "./squad-planner";

export interface MegaTargetCandidate {
  playerId: string;
  role: MegaRequirementRole;
  suitabilityScore: number;
  valuationCr: number;
  auctionSetNo: number;
  reason: string;
}

export interface MegaTargetPlanEntry {
  requirement: MegaRequirementRole;
  primaryPlayerId: string | null;
  backupPlayerIds: string[]; // up to 3 backups
  emergencyPlayerId: string | null;
  activePlayerId: string | null;
  switchCount: number;
  lastSwitchReason?: string;
}

export interface MegaFranchiseTargetBook {
  teamId: string;
  entries: Record<MegaRequirementRole, MegaTargetPlanEntry>;
  rankedPoolIdsByRole: Record<MegaRequirementRole, string[]>;
}

const ALL_REQUIREMENTS: MegaRequirementRole[] = [
  "LEGEND",
  "OPENER",
  "MIDDLE_ORDER",
  "FINISHER",
  "WICKETKEEPER",
  "BATTING_ALLROUNDER",
  "BOWLING_ALLROUNDER",
  "GENUINE_ALLROUNDER",
  "FAST_BOWLER",
  "DEATH_BOWLER",
  "SPIN_BOWLER",
];

export class MegaAuctionTargetManager {
  private books = new Map<string, MegaFranchiseTargetBook>();

  clear(): void {
    this.books.clear();
  }

  getBook(teamId: string): MegaFranchiseTargetBook | undefined {
    return this.books.get(normalizeMegaTeamCode(teamId));
  }

  buildTargetBookForFranchise(
    teamId: string,
    profiles: CachedMegaPlayerProfile[],
    evaluator: MegaAuctionPlayerEvaluator,
    unavailableIds: Set<string>
  ): MegaFranchiseTargetBook {
    const code = normalizeMegaTeamCode(teamId);
    const personality = MegaAuctionPersonalityEngine.getPersonality(code);
    const rankedPoolIdsByRole = {} as Record<MegaRequirementRole, string[]>;
    const entries = {} as Record<MegaRequirementRole, MegaTargetPlanEntry>;

    for (const req of ALL_REQUIREMENTS) {
      const candidates = profiles
        .filter((p) => p.requirementRoles.includes(req) && !unavailableIds.has(p.playerId))
        .map((p) => {
          const suit = evaluator.evaluateForFranchise(code, p.player);
          const roleScore = suit.roleScores[req] ?? suit.suitabilityScore;
          // Differentiate backup ranking by personality backupPreference
          let prefAdj = 0;
          if (personality.backupPreference === "VALUE_REPLACEMENT") {
            prefAdj = p.marketValuation.midCr <= 6.0 ? 4 : -2;
          } else if (personality.backupPreference === "VERSATILE_SWAP") {
            prefAdj = p.versatilityIndex >= 72 ? 5 : 0;
          } else if (personality.backupPreference === "CONSERVATIVE_DEPTH") {
            prefAdj = p.consistencyIndex >= 74 ? 4 : 0;
          } else if (personality.backupPreference === "ELITE_STAR_HUNT") {
            prefAdj = p.starIndex >= 75 ? 5 : 0;
          }
          return {
            playerId: p.playerId,
            score: suit.suitabilityScore * 0.55 + roleScore * 0.45 + prefAdj,
          };
        })
        .sort((a, b) => b.score - a.score);

      const rankedIds = candidates.map((c) => c.playerId);
      rankedPoolIdsByRole[req] = rankedIds;

      const primary = rankedIds[0] ?? null;
      const backups = rankedIds.slice(1, 4);
      const emergency = rankedIds[4] ?? rankedIds[rankedIds.length - 1] ?? null;

      entries[req] = {
        requirement: req,
        primaryPlayerId: primary,
        backupPlayerIds: backups,
        emergencyPlayerId: emergency !== primary ? emergency : null,
        activePlayerId: primary,
        switchCount: 0,
      };
    }

    const book: MegaFranchiseTargetBook = {
      teamId: code,
      entries,
      rankedPoolIdsByRole,
    };
    this.books.set(code, book);
    return book;
  }

  getTargetTierForPlayer(
    teamId: string,
    playerId: string,
    snapshot: MegaSquadPlanSnapshot
  ): {
    tier: "PRIMARY" | "BACKUP_1" | "BACKUP_2" | "BACKUP_3" | "POOL";
    matchedRequirement: MegaRequirementRole | null;
  } {
    const book = this.getBook(teamId);
    if (!book) return { tier: "POOL", matchedRequirement: null };

    let bestTier: "PRIMARY" | "BACKUP_1" | "BACKUP_2" | "BACKUP_3" | "POOL" = "POOL";
    let matchedRequirement: MegaRequirementRole | null = null;

    for (const req of ALL_REQUIREMENTS) {
      if (req === "LEGEND" && snapshot.legendsRemaining <= 0) continue;
      if (req !== "LEGEND" && (snapshot.missingRolePriorities[req] ?? 0) <= 15) continue;

      const entry = book.entries[req];
      if (!entry) continue;

      if (entry.activePlayerId === playerId) {
        return { tier: "PRIMARY", matchedRequirement: req };
      }
      const bIdx = entry.backupPlayerIds.indexOf(playerId);
      if (bIdx === 0 && bestTier === "POOL") {
        bestTier = "BACKUP_1";
        matchedRequirement = req;
      } else if (bIdx === 1 && (bestTier === "POOL" || bestTier === "BACKUP_3")) {
        bestTier = "BACKUP_2";
        matchedRequirement = req;
      } else if (bIdx === 2 && bestTier === "POOL") {
        bestTier = "BACKUP_3";
        matchedRequirement = req;
      }
    }

    return { tier: bestTier, matchedRequirement };
  }
}

export class MegaAuctionBackupManager {
  /**
   * Switches active target -> backup 1 -> backup 2 -> backup 3 -> pool fallback
   * whenever a target becomes unavailable (sold/unsold) or ineligible.
   */
  static switchUnavailableTargets(
    book: MegaFranchiseTargetBook,
    unavailableIds: Set<string>,
    evaluator: MegaAuctionPlayerEvaluator,
    state: FranchiseRuntimeState,
    snapshot: MegaSquadPlanSnapshot,
    reason: string
  ): number {
    let switches = 0;

    for (const req of ALL_REQUIREMENTS) {
      const entry = book.entries[req];
      if (!entry) continue;

      const activeOk =
        entry.activePlayerId !== null &&
        !unavailableIds.has(entry.activePlayerId) &&
        this.isCandidateValidForState(entry.activePlayerId, evaluator, state, snapshot);

      if (activeOk) continue;

      const candidateOrder = [
        ...entry.backupPlayerIds,
        ...(entry.emergencyPlayerId ? [entry.emergencyPlayerId] : []),
        ...book.rankedPoolIdsByRole[req],
      ];

      let nextActive: string | null = null;
      for (const pid of candidateOrder) {
        if (unavailableIds.has(pid)) continue;
        if (!this.isCandidateValidForState(pid, evaluator, state, snapshot)) continue;
        nextActive = pid;
        break;
      }

      if (nextActive !== entry.activePlayerId) {
        entry.activePlayerId = nextActive;
        entry.switchCount += 1;
        entry.lastSwitchReason = reason;
        switches += 1;

        const newBackups: string[] = [];
        for (const pid of book.rankedPoolIdsByRole[req]) {
          if (pid === nextActive || unavailableIds.has(pid)) continue;
          if (!this.isCandidateValidForState(pid, evaluator, state, snapshot)) continue;
          newBackups.push(pid);
          if (newBackups.length >= 3) break;
        }
        entry.backupPlayerIds = newBackups;
      }
    }

    return switches;
  }

  /**
   * Immediately switches away from a primary target when live bidding exceeds max valuation.
   */
  static switchOverpricedTarget(
    book: MegaFranchiseTargetBook,
    overpricedPlayerId: string,
    unavailableIds: Set<string>,
    evaluator: MegaAuctionPlayerEvaluator,
    state: FranchiseRuntimeState,
    snapshot: MegaSquadPlanSnapshot,
    reason: string
  ): number {
    let switches = 0;
    for (const req of ALL_REQUIREMENTS) {
      const entry = book.entries[req];
      if (!entry || entry.activePlayerId !== overpricedPlayerId) continue;

      const candidateOrder = [
        ...entry.backupPlayerIds,
        ...(entry.emergencyPlayerId ? [entry.emergencyPlayerId] : []),
        ...book.rankedPoolIdsByRole[req],
      ];

      let nextActive: string | null = null;
      for (const pid of candidateOrder) {
        if (pid === overpricedPlayerId || unavailableIds.has(pid)) continue;
        if (!this.isCandidateValidForState(pid, evaluator, state, snapshot)) continue;
        nextActive = pid;
        break;
      }

      if (nextActive !== entry.activePlayerId) {
        entry.activePlayerId = nextActive;
        entry.switchCount += 1;
        entry.lastSwitchReason = reason;
        switches += 1;
      }
    }
    return switches;
  }

  private static isCandidateValidForState(
    playerId: string,
    evaluator: MegaAuctionPlayerEvaluator,
    state: FranchiseRuntimeState,
    snapshot: MegaSquadPlanSnapshot
  ): boolean {
    if (state.totalPlayers >= MAX_MEGA_SQUAD_SIZE) return false;
    const profile = evaluator.getProfile(playerId);
    if (!profile) return false;
    if (profile.isLegend && snapshot.legendsRemaining <= 0) return false;
    if (profile.isOverseas && snapshot.overseasRemaining <= 0) return false;
    if ((profile.player.reservePriceCr ?? 0.3) > state.purseRemainingCr) return false;
    return true;
  }
}
