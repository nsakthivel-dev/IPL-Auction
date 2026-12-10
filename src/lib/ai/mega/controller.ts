import { canFranchiseBid, getNextBidAmount, roundCr } from "@/lib/auction-engine";
import { validatePurchase } from "@/lib/squad-rules";
import type {
  AuctionPlayer,
  Franchise,
  FranchiseRuntimeState,
  PlayerStatistics,
} from "@/lib/types";
import type {
  AiDecisionAction,
  AuctionStepResult,
  FranchiseDecision,
} from "../bidding-engine";
import {
  MegaAuctionBudgetManager,
  type MegaBidCeiling,
} from "./budget-manager";
import {
  MegaAuctionPersonalityEngine,
  normalizeMegaTeamCode,
} from "./personalities";
import {
  MegaAuctionPlayerEvaluator,
  type CachedMegaPlayerProfile,
} from "./player-evaluator";
import {
  MAX_MEGA_SQUAD_SIZE,
  MIN_MEGA_SQUAD_SIZE,
  MegaAuctionSquadPlanner,
  type MegaSquadPlanSnapshot,
} from "./squad-planner";
import {
  MegaAuctionBackupManager,
  MegaAuctionTargetManager,
} from "./target-manager";

export interface MegaPerformanceMetrics {
  prepared: boolean;
  preparationDurationMs: number;
  playersAnalyzed: number;
  franchisesPrepared: number;
  totalLiveDecisions: number;
  avgDecisionLatencyMs: number;
  maxDecisionLatencyMs: number;
  backupSwitchCount: number;
}

export interface MegaPrivateStrategyReport {
  teamId: string;
  personalityCode: string;
  personalityTitle: string;
  squadCount: number;
  legendCount: number;
  overseasCount: number;
  xiReadinessScore: number;
  marketInflationFactor: number;
  activeTargets: Array<{
    requirement: string;
    activePlayerId: string | null;
    backups: string[];
    switchCount: number;
    lastSwitchReason?: string;
  }>;
  missingRolePriorities: Record<string, number>;
}

export class MegaAuctionAdaptiveEngine {
  private soldCount = 0;
  private unsoldCount = 0;
  private cumulativePriceToBaseRatio = 0;

  reset(): void {
    this.soldCount = 0;
    this.unsoldCount = 0;
    this.cumulativePriceToBaseRatio = 0;
  }

  recordSale(priceCr: number, basePriceCr: number): void {
    this.soldCount += 1;
    const ratio = priceCr / Math.max(0.3, basePriceCr);
    this.cumulativePriceToBaseRatio += Math.min(8, ratio);
  }

  recordUnsold(): void {
    this.unsoldCount += 1;
  }

  /**
   * Mild market-adaptive multiplier (0.90 - 1.14) based on observed clearing prices vs base.
   */
  getMarketInflationFactor(): number {
    if (this.soldCount < 5) return 1.0;
    const avgRatio = this.cumulativePriceToBaseRatio / this.soldCount;
    if (avgRatio > 3.2) return 1.1;
    if (avgRatio < 1.6) return 0.92;
    return 1.0;
  }

  getStats(): { soldCount: number; unsoldCount: number; inflationFactor: number } {
    return {
      soldCount: this.soldCount,
      unsoldCount: this.unsoldCount,
      inflationFactor: this.getMarketInflationFactor(),
    };
  }
}

export class MegaAuctionPerformanceManager {
  private prepDurationMs = 0;
  private playersAnalyzed = 0;
  private franchisesPrepared = 0;
  private totalDecisions = 0;
  private totalLatencyMs = 0;
  private maxLatencyMs = 0;
  private backupSwitches = 0;

  reset(): void {
    this.prepDurationMs = 0;
    this.playersAnalyzed = 0;
    this.franchisesPrepared = 0;
    this.totalDecisions = 0;
    this.totalLatencyMs = 0;
    this.maxLatencyMs = 0;
    this.backupSwitches = 0;
  }

  recordPreparation(durationMs: number, playersAnalyzed: number, franchisesPrepared: number): void {
    this.prepDurationMs = Math.round(durationMs * 100) / 100;
    this.playersAnalyzed = playersAnalyzed;
    this.franchisesPrepared = franchisesPrepared;
  }

  recordDecisionLatency(latencyMs: number): void {
    this.totalDecisions += 1;
    this.totalLatencyMs += latencyMs;
    if (latencyMs > this.maxLatencyMs) this.maxLatencyMs = latencyMs;
  }

  recordBackupSwitches(count: number): void {
    this.backupSwitches += count;
  }

  getMetrics(prepared: boolean): MegaPerformanceMetrics {
    return {
      prepared,
      preparationDurationMs: this.prepDurationMs,
      playersAnalyzed: this.playersAnalyzed,
      franchisesPrepared: this.franchisesPrepared,
      totalLiveDecisions: this.totalDecisions,
      avgDecisionLatencyMs:
        this.totalDecisions > 0
          ? Math.round((this.totalLatencyMs / this.totalDecisions) * 1000) / 1000
          : 0,
      maxDecisionLatencyMs: Math.round(this.maxLatencyMs * 1000) / 1000,
      backupSwitchCount: this.backupSwitches,
    };
  }
}

export class MegaAuctionBiddingStrategist {
  static decideForFranchise(params: {
    teamId: string;
    state: FranchiseRuntimeState;
    snapshot: MegaSquadPlanSnapshot;
    profile: CachedMegaPlayerProfile;
    suitabilityScore: number;
    estimatedFairValueCr: number;
    ceiling: MegaBidCeiling;
    targetTier: "PRIMARY" | "BACKUP_1" | "BACKUP_2" | "BACKUP_3" | "POOL";
    nextBidCr: number;
    currentBidCr: number | null;
    leaderTeamId: string | null;
    isLateCall: boolean;
    alreadyWithdrawn: boolean;
    allOwnedPlayerIds: Set<string>;
  }): {
    action: AiDecisionAction;
    priority: number;
    delayMs: number;
    reason: string;
    internalDecision: "WAIT" | "ENTER" | "RAISE" | "WITHDRAW" | "OPPORTUNISTIC_BID";
  } {
    const {
      teamId,
      state,
      snapshot,
      profile,
      suitabilityScore,
      ceiling,
      targetTier,
      nextBidCr,
      currentBidCr,
      leaderTeamId,
      isLateCall,
      alreadyWithdrawn,
      allOwnedPlayerIds,
    } = params;

    if (alreadyWithdrawn) {
      return {
        action: "WITHDRAW",
        priority: 0,
        delayMs: 0,
        reason: "Already withdrawn from lot",
        internalDecision: "WITHDRAW",
      };
    }

    if (leaderTeamId === teamId) {
      return {
        action: "WAIT",
        priority: 0,
        delayMs: 0,
        reason: "Currently holding highest bid",
        internalDecision: "WAIT",
      };
    }

    // Hard squad / rules / purse validation (Mega Auction strict constraints)
    const validation = validatePurchase(
      state,
      profile.player,
      nextBidCr,
      allOwnedPlayerIds,
      "mega"
    );
    if (!validation.allowed || !canFranchiseBid(state, profile.player, nextBidCr, allOwnedPlayerIds)) {
      return {
        action: "WITHDRAW",
        priority: 0,
        delayMs: 0,
        reason: validation.reason ?? "Squad or purse constraint",
        internalDecision: "WITHDRAW",
      };
    }

    if (nextBidCr > ceiling.maxAffordableBidCr) {
      return {
        action: "WITHDRAW",
        priority: 0,
        delayMs: 0,
        reason: `Exceeds mandatory reserve ceiling (max ₹${ceiling.maxAffordableBidCr} Cr)`,
        internalDecision: "WITHDRAW",
      };
    }

    const personality = MegaAuctionPersonalityEngine.getPersonality(teamId);
    const tierBoost =
      targetTier === "PRIMARY"
        ? 18
        : targetTier === "BACKUP_1"
          ? 12
          : targetTier === "BACKUP_2"
            ? 8
            : targetTier === "BACKUP_3"
              ? 5
              : 0;

    // Emergency completion: if team needs players to hit MIN_MEGA_SQUAD_SIZE (19) and price is near base
    const needsMinimumFill =
      snapshot.slotsToMin > 0 &&
      !profile.isLegend &&
      nextBidCr <= Math.max(profile.player.reservePriceCr + 0.5, 1.5) &&
      state.totalPlayers < MAX_MEGA_SQUAD_SIZE;

    const legendUrgency = profile.isLegend && snapshot.legendsRemaining > 0;

    // Effective willingness cap (bounded by market valuation & reserve constraints)
    let effectiveCapCr = ceiling.maxStrategicBidCr;
    if (targetTier === "PRIMARY") {
      effectiveCapCr = roundCr(
        Math.min(
          ceiling.maxAffordableBidCr,
          profile.marketValuation.maxCr * 1.08,
          effectiveCapCr * 1.08
        )
      );
    } else if (legendUrgency && currentBidCr === null) {
      effectiveCapCr = Math.max(effectiveCapCr, profile.player.reservePriceCr);
    } else if (needsMinimumFill) {
      effectiveCapCr = Math.max(
        effectiveCapCr,
        Math.min(ceiling.maxAffordableBidCr, profile.player.reservePriceCr + 0.5)
      );
    }

    // Overvaluation caution: disciplined franchises withdraw early above market mid unless PRIMARY
    if (
      nextBidCr > profile.marketValuation.midCr * 1.1 &&
      targetTier !== "PRIMARY" &&
      personality.ratings.budgetDiscipline >= 8 &&
      !needsMinimumFill
    ) {
      return {
        action: "WITHDRAW",
        priority: 0,
        delayMs: 0,
        reason: `Disciplined withdrawal above market mid (₹${profile.marketValuation.midCr} Cr)`,
        internalDecision: "WITHDRAW",
      };
    }

    if (nextBidCr > effectiveCapCr) {
      return {
        action: "WITHDRAW",
        priority: 0,
        delayMs: 0,
        reason: `Price ₹${nextBidCr} Cr exceeds strategic cap ₹${effectiveCapCr} Cr`,
        internalDecision: "WITHDRAW",
      };
    }

    // Disciplined teams (CSK/GT/DC/LSG) wait briefly on opening call unless primary/urgent
    const shouldPatienceWait =
      currentBidCr === null &&
      !isLateCall &&
      !legendUrgency &&
      targetTier === "POOL" &&
      personality.ratings.budgetDiscipline >= 8 &&
      suitabilityScore < 72;

    if (shouldPatienceWait) {
      return {
        action: "WAIT",
        priority: 0,
        delayMs: 320,
        reason: "Patient evaluation before opening bid",
        internalDecision: "WAIT",
      };
    }

    const headroomRatio =
      effectiveCapCr > 0 ? Math.max(0, (effectiveCapCr - nextBidCr) / effectiveCapCr) : 0;
    const priority = Math.round(
      suitabilityScore * 0.65 + tierBoost + headroomRatio * 22 + (legendUrgency ? 15 : 0)
    );

    const baseDelay =
      personality.ratings.aggression >= 8
        ? 220
        : personality.ratings.aggression >= 6
          ? 360
          : 480;
    const delayMs = isLateCall ? Math.min(240, baseDelay) : baseDelay;

    return {
      action: "BID",
      priority,
      delayMs,
      reason:
        targetTier !== "POOL"
          ? `${personality.personalityCode} ${targetTier} target (cap ₹${effectiveCapCr} Cr)`
          : `${personality.personalityCode} value fit (cap ₹${effectiveCapCr} Cr)`,
      internalDecision:
        currentBidCr === null
          ? "ENTER"
          : targetTier === "POOL"
            ? "OPPORTUNISTIC_BID"
            : "RAISE",
    };
  }
}

export class MegaAuctionAIController {
  readonly evaluator = new MegaAuctionPlayerEvaluator();
  readonly targetManager = new MegaAuctionTargetManager();
  readonly adaptiveEngine = new MegaAuctionAdaptiveEngine();
  readonly performanceManager = new MegaAuctionPerformanceManager();

  private prepared = false;
  private prepPromise: Promise<void> | null = null;
  private unavailablePlayerIds = new Set<string>();
  private snapshotCache = new Map<string, MegaSquadPlanSnapshot>();

  reset(): void {
    this.prepared = false;
    this.prepPromise = null;
    this.unavailablePlayerIds.clear();
    this.snapshotCache.clear();
    this.evaluator.clear();
    this.targetManager.clear();
    this.adaptiveEngine.reset();
    this.performanceManager.reset();
  }

  isPrepared(): boolean {
    return this.prepared;
  }

  /**
   * Asynchronous background preparation for all AI franchises before live bidding starts.
   * Safe to call multiple times; deduplicates concurrent preparation calls.
   */
  async prepareAsync(
    franchises: Franchise[],
    allPlayers: AuctionPlayer[],
    statsMap?: Record<string, PlayerStatistics>,
    excludedTeamIds?: Set<string>
  ): Promise<MegaPerformanceMetrics> {
    if (this.prepared) {
      return this.performanceManager.getMetrics(true);
    }
    if (this.prepPromise) {
      await this.prepPromise;
      return this.performanceManager.getMetrics(this.prepared);
    }

    this.prepPromise = (async () => {
      const start = performance.now();

      // 1. Analyze and cache every player profile once
      const profiles = allPlayers.map((p) => this.evaluator.analyzePlayer(p, statsMap?.[p.id]));

      // 2. Parallel async evaluation & target book generation per AI franchise
      const activeFranchises = franchises.filter((f) => !excludedTeamIds?.has(f.id));
      await Promise.all(
        activeFranchises.map(async (franchise) => {
          const code = normalizeMegaTeamCode(franchise.id);
          for (const prof of profiles) {
            this.evaluator.evaluateForFranchise(code, prof.player, statsMap?.[prof.playerId]);
          }
          this.targetManager.buildTargetBookForFranchise(
            code,
            profiles,
            this.evaluator,
            this.unavailablePlayerIds
          );
        })
      );

      this.prepared = true;
      const elapsed = performance.now() - start;
      this.performanceManager.recordPreparation(
        elapsed,
        profiles.length,
        activeFranchises.length
      );
    })();

    await this.prepPromise;
    return this.performanceManager.getMetrics(this.prepared);
  }

  /**
   * Fast synchronous fallback if live bidding begins before prepareAsync was awaited.
   */
  ensurePreparedSync(
    runtimeMap: Record<string, FranchiseRuntimeState>,
    remainingPool: AuctionPlayer[],
    currentPlayer: AuctionPlayer,
    statsMap?: Record<string, PlayerStatistics>
  ): void {
    if (this.prepared) return;
    const start = performance.now();
    const seenIds = new Set<string>();
    const allPlayers: AuctionPlayer[] = [];
    const pushUnique = (p: AuctionPlayer) => {
      if (!seenIds.has(p.id)) {
        seenIds.add(p.id);
        allPlayers.push(p);
      }
    };
    pushUnique(currentPlayer);
    for (const p of remainingPool) pushUnique(p);
    for (const st of Object.values(runtimeMap)) {
      for (const p of st.purchased) pushUnique(p);
    }

    const profiles = allPlayers.map((p) => this.evaluator.analyzePlayer(p, statsMap?.[p.id]));
    const teamIds = Object.keys(runtimeMap);
    for (const tid of teamIds) {
      const code = normalizeMegaTeamCode(tid);
      for (const prof of profiles) {
        this.evaluator.evaluateForFranchise(code, prof.player, statsMap?.[prof.playerId]);
      }
      this.targetManager.buildTargetBookForFranchise(
        code,
        profiles,
        this.evaluator,
        this.unavailablePlayerIds
      );
    }
    this.prepared = true;
    this.performanceManager.recordPreparation(
      performance.now() - start,
      profiles.length,
      teamIds.length
    );
  }

  /**
   * Incremental update when a player is sold: marks unavailable, refreshes buyer snapshot,
   * records market data, and switches primary -> backup 1/2/3 for any affected AI franchise.
   */
  onPlayerSold(
    player: AuctionPlayer,
    buyerTeamId: string,
    priceCr: number,
    runtimeMap: Record<string, FranchiseRuntimeState>
  ): void {
    this.unavailablePlayerIds.add(player.id);
    this.adaptiveEngine.recordSale(priceCr, player.reservePriceCr);

    for (const [tid, state] of Object.entries(runtimeMap)) {
      const snap = MegaAuctionSquadPlanner.analyzeSquad(state, this.evaluator);
      this.snapshotCache.set(tid, snap);
      const book = this.targetManager.getBook(tid);
      if (book) {
        const switches = MegaAuctionBackupManager.switchUnavailableTargets(
          book,
          this.unavailablePlayerIds,
          this.evaluator,
          state,
          snap,
          tid === buyerTeamId ? "Acquired by self" : `Sold to ${buyerTeamId}`
        );
        if (switches > 0) this.performanceManager.recordBackupSwitches(switches);
      }
    }
  }

  /**
   * Incremental update when a player goes unsold.
   */
  onPlayerUnsold(
    player: AuctionPlayer,
    runtimeMap: Record<string, FranchiseRuntimeState>
  ): void {
    this.unavailablePlayerIds.add(player.id);
    this.adaptiveEngine.recordUnsold();

    for (const [tid, state] of Object.entries(runtimeMap)) {
      const snap =
        this.snapshotCache.get(tid) ??
        MegaAuctionSquadPlanner.analyzeSquad(state, this.evaluator);
      const book = this.targetManager.getBook(tid);
      if (book) {
        const switches = MegaAuctionBackupManager.switchUnavailableTargets(
          book,
          this.unavailablePlayerIds,
          this.evaluator,
          state,
          snap,
          "Player went unsold"
        );
        if (switches > 0) this.performanceManager.recordBackupSwitches(switches);
      }
    }
  }

  /**
   * Zero-wait live bidding step using precomputed profiles, suitability scores,
   * target books, and cached squad snapshots. Returns an AuctionStepResult-compatible object.
   */
  evaluateLiveStep(
    runtimeMap: Record<string, FranchiseRuntimeState>,
    userTeamId: string,
    player: AuctionPlayer,
    remainingPool: AuctionPlayer[],
    currentBidCr: number | null,
    leaderTeamId: string | null,
    withdrawnTeams: Set<string>,
    statsMap?: Record<string, PlayerStatistics>,
    currentPhase?: string,
    excludedTeamIds?: Set<string>
  ): AuctionStepResult {
    const t0 = performance.now();
    this.ensurePreparedSync(runtimeMap, remainingPool, player, statsMap);

    const profile = this.evaluator.analyzePlayer(player, statsMap?.[player.id]);
    const nextBidCr = getNextBidAmount(currentBidCr, player.reservePriceCr, "mega");

    const allOwnedPlayerIds = new Set<string>();
    for (const st of Object.values(runtimeMap)) {
      for (const p of st.retained) allOwnedPlayerIds.add(p.id);
      for (const p of st.purchased) allOwnedPlayerIds.add(p.id);
    }

    const isLateCall =
      currentPhase === "GOING_ONCE" ||
      currentPhase === "GOING_TWICE" ||
      currentPhase === "FINAL_CALL";

    const inflationFactor = this.adaptiveEngine.getMarketInflationFactor();
    const decisions: Record<string, FranchiseDecision> = {};
    const newlyWithdrawn: Array<{ teamId: string; reason: string }> = [];
    const waitingTeams: string[] = [];
    const bidCandidates: Array<{
      teamId: string;
      priority: number;
      headroom: number;
      delayMs: number;
    }> = [];

    for (const [teamId, state] of Object.entries(runtimeMap)) {
      if (teamId === userTeamId) continue;
      if (excludedTeamIds?.has(teamId)) continue;

      let snapshot = this.snapshotCache.get(teamId);
      if (!snapshot || snapshot.squadCount !== state.totalPlayers) {
        snapshot = MegaAuctionSquadPlanner.analyzeSquad(state, this.evaluator);
        this.snapshotCache.set(teamId, snapshot);
      }

      const suitability = this.evaluator.evaluateForFranchise(
        teamId,
        player,
        statsMap?.[player.id]
      );
      const needScore = MegaAuctionSquadPlanner.computeNeedScoreForProfile(snapshot, profile);
      const ceiling = MegaAuctionBudgetManager.computeBidCeiling(
        state,
        snapshot,
        profile,
        suitability,
        needScore,
        inflationFactor
      );
      const { tier } = this.targetManager.getTargetTierForPlayer(
        teamId,
        player.id,
        snapshot
      );

      const decision = MegaAuctionBiddingStrategist.decideForFranchise({
        teamId,
        state,
        snapshot,
        profile,
        suitabilityScore: suitability.suitabilityScore,
        estimatedFairValueCr: suitability.estimatedFairValueCr,
        ceiling,
        targetTier: tier,
        nextBidCr,
        currentBidCr,
        leaderTeamId,
        isLateCall,
        alreadyWithdrawn: withdrawnTeams.has(teamId),
        allOwnedPlayerIds,
      });

      decisions[teamId] = {
        teamId,
        action: decision.action,
        internalDecision: decision.internalDecision,
        evaluation: {
          teamId,
          playerId: player.id,
          suitabilityScore: suitability.suitabilityScore,
          squadRequirementScore: needScore,
          hungerScore: Math.round(needScore / 10),
          targetTier: tier === "PRIMARY" ? "primary" : tier === "POOL" ? "opportunistic" : "secondary",
          rivalryActive: false,
          isDisruptiveCandidate: false,
          tacticalPriority: needScore >= 75 ? "critical" : needScore >= 50 ? "important" : "optional",
          expectedImprovement: Math.max(0, profile.ovr - 70),
          maxAffordableBidCr: ceiling.maxAffordableBidCr,
          maxStrategicBidCr: ceiling.maxStrategicBidCr,
          alternativesCount: 3,
          purchasePriority: decision.priority,
          reasonSummary: decision.reason,
        },
        reason: decision.reason,
        suggestedDelayMs: decision.delayMs,
      };

      if (decision.action === "WITHDRAW" && !withdrawnTeams.has(teamId)) {
        newlyWithdrawn.push({ teamId, reason: decision.reason });
      } else if (decision.action === "WAIT") {
        waitingTeams.push(teamId);
      } else if (decision.action === "BID") {
        bidCandidates.push({
          teamId,
          priority: decision.priority,
          headroom: Math.max(0, ceiling.maxStrategicBidCr - nextBidCr),
          delayMs: decision.delayMs,
        });
      }
    }

    bidCandidates.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return b.headroom - a.headroom;
    });

    const winner = bidCandidates[0] ?? null;
    this.performanceManager.recordDecisionLatency(performance.now() - t0);

    return {
      winningBid: winner
        ? { teamId: winner.teamId, amountCr: nextBidCr, delayMs: winner.delayMs }
        : null,
      newlyWithdrawn,
      waitingTeams,
      decisions,
    };
  }

  getPerformanceMetrics(): MegaPerformanceMetrics {
    return this.performanceManager.getMetrics(this.prepared);
  }

  /**
   * Confidential internal developer strategy report (never exposed to multiplayer opponents).
   */
  getPrivateStrategyReport(
    teamId: string,
    runtimeMap: Record<string, FranchiseRuntimeState>
  ): MegaPrivateStrategyReport | null {
    const state = runtimeMap[teamId];
    if (!state) return null;
    const personality = MegaAuctionPersonalityEngine.getPersonality(teamId);
    const snapshot =
      this.snapshotCache.get(teamId) ??
      MegaAuctionSquadPlanner.analyzeSquad(state, this.evaluator);
    const book = this.targetManager.getBook(teamId);

    const activeTargets = book
      ? Object.values(book.entries).map((e) => ({
          requirement: e.requirement,
          activePlayerId: e.activePlayerId,
          backups: [...e.backupPlayerIds],
          switchCount: e.switchCount,
          lastSwitchReason: e.lastSwitchReason,
        }))
      : [];

    return {
      teamId,
      personalityCode: personality.personalityCode,
      personalityTitle: personality.title,
      squadCount: snapshot.squadCount,
      legendCount: snapshot.legendCount,
      overseasCount: snapshot.overseasCount,
      xiReadinessScore: snapshot.xiReadinessScore,
      marketInflationFactor: this.adaptiveEngine.getMarketInflationFactor(),
      activeTargets,
      missingRolePriorities: { ...snapshot.missingRolePriorities },
    };
  }
}

export const megaAuctionAIController = new MegaAuctionAIController();

export function evaluateMegaAiFranchises(
  runtimeMap: Record<string, FranchiseRuntimeState>,
  userTeamId: string,
  player: AuctionPlayer,
  remainingPool: AuctionPlayer[],
  currentBidCr: number | null,
  leaderTeamId: string | null,
  withdrawnTeams: Set<string>,
  statsMap?: Record<string, PlayerStatistics>,
  currentPhase?: string,
  excludedTeamIds?: Set<string>,
  controller: MegaAuctionAIController = megaAuctionAIController
): AuctionStepResult {
  return controller.evaluateLiveStep(
    runtimeMap,
    userTeamId,
    player,
    remainingPool,
    currentBidCr,
    leaderTeamId,
    withdrawnTeams,
    statsMap,
    currentPhase,
    excludedTeamIds
  );
}

export { MIN_MEGA_SQUAD_SIZE, MAX_MEGA_SQUAD_SIZE };
