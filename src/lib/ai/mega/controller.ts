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
  MegaDecisionLogger,
  type MegaStrategicDecisionType,
} from "./decision-logger";
import {
  MegaAuctionPersonalityEngine,
  normalizeMegaTeamCode,
} from "./personalities";
import {
  MegaAuctionPlayerEvaluator,
  type CachedMegaPlayerProfile,
  type MegaPrimaryCategory,
} from "./player-evaluator";
import {
  MegaAuctionPoolIntelligence,
  type PlayerFutureOpportunity,
} from "./pool-intelligence";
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

  getMarketInflationFactor(): number {
    if (this.soldCount < 5) return 1.0;
    const avgRatio = this.cumulativePriceToBaseRatio / this.soldCount;
    if (avgRatio > 3.2) return 1.08;
    if (avgRatio < 1.6) return 0.94;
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
    needScore: number;
    ceiling: MegaBidCeiling;
    opportunity: PlayerFutureOpportunity;
    remainingAfterSet: Record<MegaPrimaryCategory | "LEGEND", number>;
    targetTier: "PRIMARY" | "BACKUP_1" | "BACKUP_2" | "BACKUP_3" | "POOL";
    nextBidCr: number;
    currentBidCr: number | null;
    leaderTeamId: string | null;
    isLateCall: boolean;
    alreadyWithdrawn: boolean;
    allOwnedPlayerIds: Set<string>;
  }): {
    action: AiDecisionAction;
    strategicDecision: MegaStrategicDecisionType;
    priority: number;
    delayMs: number;
    reason: string;
    reasons: string[];
    internalDecision: "WAIT" | "ENTER" | "RAISE" | "WITHDRAW" | "OPPORTUNISTIC_BID";
  } {
    const {
      teamId,
      state,
      snapshot,
      profile,
      suitabilityScore,
      needScore,
      ceiling,
      opportunity,
      remainingAfterSet,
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
        strategicDecision: "PASS",
        priority: 0,
        delayMs: 0,
        reason: "Already withdrawn from lot",
        reasons: ["Already withdrawn from lot"],
        internalDecision: "WITHDRAW",
      };
    }

    if (leaderTeamId === teamId) {
      return {
        action: "WAIT",
        strategicDecision: "WAIT",
        priority: 0,
        delayMs: 0,
        reason: "Currently holding highest bid",
        reasons: ["Currently holding highest bid"],
        internalDecision: "WAIT",
      };
    }

    // 1. Authoritative legal validation (purse, squad 25, overseas 8, 2-legend rule, ownership)
    const validation = validatePurchase(
      state,
      profile.player,
      nextBidCr,
      allOwnedPlayerIds,
      "mega"
    );
    if (!validation.allowed || !canFranchiseBid(state, profile.player, nextBidCr, allOwnedPlayerIds, "mega")) {
      const r = validation.reason ?? "Squad or purse constraint";
      return {
        action: "WITHDRAW",
        strategicDecision: "PASS",
        priority: 0,
        delayMs: 0,
        reason: r,
        reasons: [r],
        internalDecision: "WITHDRAW",
      };
    }

    // 2. Core squad completion feasibility guard (prevents 25-batter / missing-bowler bug)
    // Only relax in emergency minimum-19 fill when pool is nearly exhausted or purse is critical
    const totalRemainingPool = Object.values(remainingAfterSet).reduce((a, b) => a + b, 0);
    const isEmergencyMinFill =
      snapshot.slotsToMin > 0 &&
      !profile.isLegend &&
      (snapshot.criticalSlotsReserved === 0 ||
        totalRemainingPool <= 120 ||
        (ceiling.budgetPressure === "CRITICAL" && totalRemainingPool <= 350)) &&
      nextBidCr <= Math.min(ceiling.maxAffordableBidCr, Math.max(profile.player.reservePriceCr + 1.0, 2.5));

    const feasibility = MegaAuctionSquadPlanner.canAcceptCategoryWithoutStarvingCore(
      snapshot,
      profile,
      remainingAfterSet
    );
    if (!feasibility.allowed && !isEmergencyMinFill) {
      const r = feasibility.reason ?? "Must reserve slots for critical unfilled roles";
      return {
        action: "WITHDRAW",
        strategicDecision: "PASS",
        priority: 0,
        delayMs: 0,
        reason: r,
        reasons: [r],
        internalDecision: "WITHDRAW",
      };
    }

    const needsMinimumFill = isEmergencyMinFill;

    if (needScore <= 0 && !needsMinimumFill) {
      const r = `Role requirement (${profile.primaryCategory}) already satisfied`;
      return {
        action: "WITHDRAW",
        strategicDecision: "PASS",
        priority: 0,
        delayMs: 0,
        reason: r,
        reasons: [r],
        internalDecision: "WITHDRAW",
      };
    }

    if (nextBidCr > ceiling.maxAffordableBidCr) {
      const r = `Exceeds mandatory reserve ceiling (max ₹${ceiling.maxAffordableBidCr} Cr)`;
      return {
        action: "WITHDRAW",
        strategicDecision: "PASS",
        priority: 0,
        delayMs: 0,
        reason: r,
        reasons: [r],
        internalDecision: "WITHDRAW",
      };
    }

    const personality = MegaAuctionPersonalityEngine.getPersonality(teamId);
    const tierBoost =
      targetTier === "PRIMARY"
        ? 20
        : targetTier === "BACKUP_1"
          ? 13
          : targetTier === "BACKUP_2"
            ? 8
            : targetTier === "BACKUP_3"
              ? 4
              : 0;

    const legendUrgency = profile.isLegend && snapshot.legendsRemaining > 0;

    // Effective cap bounded by strategic ceiling
    let effectiveCapCr = ceiling.maxStrategicBidCr;
    if (legendUrgency && currentBidCr === null) {
      effectiveCapCr = Math.max(effectiveCapCr, profile.player.reservePriceCr);
    } else if (needsMinimumFill) {
      effectiveCapCr = Math.max(
        effectiveCapCr,
        Math.min(ceiling.maxAffordableBidCr, profile.player.reservePriceCr + 0.4)
      );
    }

    // 3. Overpriced -> SWITCH_TARGET if PRIMARY, else PASS
    if (nextBidCr > effectiveCapCr) {
      const isPrimary = targetTier === "PRIMARY";
      const r = isPrimary
        ? `Primary target price ₹${nextBidCr} Cr exceeds cap ₹${effectiveCapCr} Cr; switching to backup`
        : `Price ₹${nextBidCr} Cr exceeds strategic cap ₹${effectiveCapCr} Cr`;
      return {
        action: "WITHDRAW",
        strategicDecision: isPrimary ? "SWITCH_TARGET" : "PASS",
        priority: 0,
        delayMs: 0,
        reason: r,
        reasons: [r],
        internalDecision: "WITHDRAW",
      };
    }

    // 4. Future-set awareness & selective passing (prevents automatic early-player purchases)
    if (
      !legendUrgency &&
      !needsMinimumFill &&
      targetTier === "POOL" &&
      needScore < 65
    ) {
      // If better/similar options exist in later sets and role isn't urgent, PASS or WAIT
      if (opportunity.waitingIsSafe && suitabilityScore < 70) {
        const r = `${opportunity.similarOrBetterAhead} comparable/better ${profile.primaryCategory} options remain in upcoming sets`;
        return {
          action: "WITHDRAW",
          strategicDecision: "PASS",
          priority: 0,
          delayMs: 0,
          reason: r,
          reasons: [r],
          internalDecision: "WITHDRAW",
        };
      }
      // Disciplined teams pass on low-suitability non-targets
      if (suitabilityScore < 54 && personality.ratings.budgetDiscipline >= 6) {
        const r = `Low suitability (${suitabilityScore}) for non-target ${profile.primaryCategory}`;
        return {
          action: "WITHDRAW",
          strategicDecision: "PASS",
          priority: 0,
          delayMs: 0,
          reason: r,
          reasons: [r],
          internalDecision: "WITHDRAW",
        };
      }
    }

    // 5. Patient WAIT on opening call when waiting is safe and team is patient
    if (
      currentBidCr === null &&
      !isLateCall &&
      !legendUrgency &&
      targetTier === "POOL" &&
      opportunity.waitingIsSafe &&
      personality.ratings.waitingTendency >= 7 &&
      suitabilityScore < 76
    ) {
      return {
        action: "WAIT",
        strategicDecision: "WAIT",
        priority: 0,
        delayMs: 320,
        reason: "Waiting to evaluate market; alternatives available in later sets",
        reasons: ["Waiting to evaluate market; alternatives available in later sets"],
        internalDecision: "WAIT",
      };
    }

    // 6. Decide BID_AGGRESSIVELY vs BID_SELECTIVELY
    const isAggressiveBid =
      (needScore >= 70 && suitabilityScore >= 68 && (opportunity.scarcityScore >= 55 || targetTier === "PRIMARY")) ||
      (legendUrgency && targetTier === "PRIMARY");

    const strategicDecision: MegaStrategicDecisionType = isAggressiveBid
      ? "BID_AGGRESSIVELY"
      : "BID_SELECTIVELY";

    const headroomRatio =
      effectiveCapCr > 0 ? Math.max(0, (effectiveCapCr - nextBidCr) / effectiveCapCr) : 0;
    const priority = Math.round(
      suitabilityScore * 0.55 +
        needScore * 0.2 +
        tierBoost +
        headroomRatio * 20 +
        (opportunity.isRareOpportunity ? 10 : 0) +
        (legendUrgency ? 15 : 0)
    );

    const baseDelay =
      personality.ratings.aggression >= 8
        ? 220
        : personality.ratings.aggression >= 6
          ? 360
          : 480;
    const delayMs = isLateCall ? Math.min(240, baseDelay) : baseDelay;

    const reasons = [
      `${personality.personalityCode} ${strategicDecision}`,
      `Need=${needScore}, Suit=${suitabilityScore}, Tier=${targetTier}, Scarcity=${opportunity.scarcityScore}`,
      `Cap ₹${effectiveCapCr} Cr (Reserve ₹${ceiling.roleReserveCr} Cr)`,
    ];

    return {
      action: "BID",
      strategicDecision,
      priority,
      delayMs,
      reason: reasons[0] + ` (cap ₹${effectiveCapCr} Cr)`,
      reasons,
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
  readonly poolIntelligence = new MegaAuctionPoolIntelligence();
  readonly targetManager = new MegaAuctionTargetManager();
  readonly adaptiveEngine = new MegaAuctionAdaptiveEngine();
  readonly performanceManager = new MegaAuctionPerformanceManager();
  readonly decisionLogger = new MegaDecisionLogger(2000, true);

  private prepared = false;
  private prepPromise: Promise<void> | null = null;
  private unavailablePlayerIds = new Set<string>();
  private snapshotCache = new Map<string, MegaSquadPlanSnapshot>();
  private sessionId = "mega-session";

  setSessionId(sessionId: string): void {
    this.sessionId = sessionId;
  }

  reset(): void {
    this.prepared = false;
    this.prepPromise = null;
    this.unavailablePlayerIds.clear();
    this.snapshotCache.clear();
    this.evaluator.clear();
    this.targetManager.clear();
    this.adaptiveEngine.reset();
    this.performanceManager.reset();
    this.decisionLogger.clear();
  }

  isPrepared(): boolean {
    return this.prepared;
  }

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
      const profiles = allPlayers.map((p) => this.evaluator.analyzePlayer(p, statsMap?.[p.id]));
      this.poolIntelligence.initialize(profiles, this.unavailablePlayerIds);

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
    this.poolIntelligence.initialize(profiles, this.unavailablePlayerIds);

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

  onPlayerSold(
    player: AuctionPlayer,
    buyerTeamId: string,
    priceCr: number,
    runtimeMap: Record<string, FranchiseRuntimeState>
  ): void {
    this.unavailablePlayerIds.add(player.id);
    this.poolIntelligence.markUnavailable(player.id);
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

  onPlayerUnsold(
    player: AuctionPlayer,
    runtimeMap: Record<string, FranchiseRuntimeState>
  ): void {
    this.unavailablePlayerIds.add(player.id);
    this.poolIntelligence.markUnavailable(player.id);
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
   * Re-activates previously unsold players when an unsold / accelerated re-entry round begins.
   */
  onPlayersReentry(
    players: AuctionPlayer[],
    runtimeMap: Record<string, FranchiseRuntimeState>
  ): void {
    for (const p of players) {
      this.unavailablePlayerIds.delete(p.id);
      this.poolIntelligence.markAvailableForReentry(p.id);
    }
    for (const [tid, state] of Object.entries(runtimeMap)) {
      const snap = MegaAuctionSquadPlanner.analyzeSquad(state, this.evaluator);
      this.snapshotCache.set(tid, snap);
    }
  }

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

    // Refresh snapshots & compute league-wide demand for this player's category
    let leagueDemand = 0;
    const snapshotsByTeam = new Map<string, MegaSquadPlanSnapshot>();
    for (const [tid, state] of Object.entries(runtimeMap)) {
      let snap = this.snapshotCache.get(tid);
      if (!snap || snap.squadCount !== state.totalPlayers) {
        snap = MegaAuctionSquadPlanner.analyzeSquad(state, this.evaluator);
        this.snapshotCache.set(tid, snap);
      }
      snapshotsByTeam.set(tid, snap);
      if (profile.isLegend) {
        leagueDemand += snap.legendsRemaining;
      } else {
        const p = snap.missingCategoryPriorities[profile.primaryCategory] ?? 0;
        if (p >= 50) leagueDemand += 1;
      }
    }

    const currentSetNo = player.setNo ?? 0;
    const remainingAfterSetAll = this.poolIntelligence.getRemainingAfterSet(currentSetNo, true);
    const remainingAfterSetDom = this.poolIntelligence.getRemainingAfterSet(currentSetNo, false);

    const opportunityAll = this.poolIntelligence.analyzeOpportunity(profile, true, leagueDemand);
    const opportunityDom = this.poolIntelligence.analyzeOpportunity(profile, false, leagueDemand);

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

      const snapshot = snapshotsByTeam.get(teamId)!;
      const suitability = this.evaluator.evaluateForFranchise(
        teamId,
        player,
        statsMap?.[player.id]
      );
      const needScore = MegaAuctionSquadPlanner.computeNeedScoreForProfile(snapshot, profile);
      const { tier } = this.targetManager.getTargetTierForPlayer(
        teamId,
        player.id,
        snapshot
      );

      const opp = snapshot.overseasRemaining > 0 ? opportunityAll : opportunityDom;
      const remAfter = snapshot.overseasRemaining > 0 ? remainingAfterSetAll : remainingAfterSetDom;

      const ceiling = MegaAuctionBudgetManager.computeBidCeiling(
        state,
        snapshot,
        profile,
        suitability,
        needScore,
        inflationFactor,
        tier,
        opp.scarcityScore
      );

      const decision = MegaAuctionBiddingStrategist.decideForFranchise({
        teamId,
        state,
        snapshot,
        profile,
        suitabilityScore: suitability.suitabilityScore,
        estimatedFairValueCr: suitability.estimatedFairValueCr,
        needScore,
        ceiling,
        opportunity: opp,
        remainingAfterSet: remAfter,
        targetTier: tier,
        nextBidCr,
        currentBidCr,
        leaderTeamId,
        isLateCall,
        alreadyWithdrawn: withdrawnTeams.has(teamId),
        allOwnedPlayerIds,
      });

      // Handle live SWITCH_TARGET when a primary target exceeds max valuation
      if (decision.strategicDecision === "SWITCH_TARGET") {
        const book = this.targetManager.getBook(teamId);
        if (book) {
          const switches = MegaAuctionBackupManager.switchOverpricedTarget(
            book,
            player.id,
            this.unavailablePlayerIds,
            this.evaluator,
            state,
            snapshot,
            `Overpriced at ₹${nextBidCr} Cr (cap ₹${ceiling.maxStrategicBidCr} Cr)`
          );
          if (switches > 0) this.performanceManager.recordBackupSwitches(switches);
        }
      }

      if (!withdrawnTeams.has(teamId) && leaderTeamId !== teamId) {
        const missingRoles = Object.entries(snapshot.missingCategoryPriorities)
          .filter(([, v]) => v >= 50)
          .map(([k]) => k);
        this.decisionLogger.log({
          timestamp: Date.now(),
          auctionSessionId: this.sessionId,
          franchiseId: teamId,
          playerId: player.id,
          playerName: player.name,
          playerRole: profile.isLegend ? "LEGEND" : profile.primaryCategory,
          setNo: currentSetNo,
          currentSquadSize: snapshot.squadCount,
          remainingSlots: snapshot.slotsToMax,
          remainingPurseCr: state.purseRemainingCr,
          departmentCounts: snapshot.departmentCounts,
          missingRoles,
          targetTier: tier,
          playerValuationCr: suitability.estimatedFairValueCr,
          maxBidCr: ceiling.maxStrategicBidCr,
          decision: decision.strategicDecision,
          reasons: decision.reasons,
          actualBidCr: decision.action === "BID" ? nextBidCr : null,
          nextAction:
            decision.strategicDecision === "SWITCH_TARGET"
              ? "Pursue backup target"
              : decision.action === "BID"
                ? `Hold bid at ₹${nextBidCr} Cr`
                : "Monitor upcoming sets",
        });
      }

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
          alternativesCount: opp.remainingInCategory,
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
