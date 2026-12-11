import type {
  CachedMegaPlayerProfile,
  MegaPrimaryCategory,
} from "./player-evaluator";

export interface CategoryPoolStats {
  category: MegaPrimaryCategory | "LEGEND";
  totalRemaining: number;
  indianRemaining: number;
  overseasRemaining: number;
  eliteRemaining: number; // OVR >= 83
  starterRemaining: number; // OVR >= 76
  avgOvr: number;
  maxOvr: number;
  minBaseCr: number;
  setsContaining: number[];
}

export interface PlayerFutureOpportunity {
  playerId: string;
  category: MegaPrimaryCategory | "LEGEND";
  remainingInCategory: number;
  betterPlayersAhead: number;
  similarOrBetterAhead: number;
  upcomingSetsCount: number;
  scarcityScore: number; // 0-100 (100 = very scarce / rare opportunity)
  isRareOpportunity: boolean;
  waitingIsSafe: boolean;
}

const ALL_CATEGORIES: Array<MegaPrimaryCategory | "LEGEND"> = [
  "LEGEND",
  "SPECIALIST_BATTER",
  "SPECIALIST_WICKETKEEPER",
  "SPECIALIST_FAST_BOWLER",
  "SPECIALIST_SPINNER",
  "BATTING_ALLROUNDER",
  "BOWLING_ALLROUNDER",
  "GENUINE_ALLROUNDER",
];

/**
 * Full-pool intelligence board that tracks every available player, upcoming sets,
 * role quality distribution, and scarcity across the entire Mega Auction.
 * Updated incrementally on SOLD / UNSOLD / RE-ENTRY events without full DB reloads.
 */
export class MegaAuctionPoolIntelligence {
  private profilesById = new Map<string, CachedMegaPlayerProfile>();
  private availableIds = new Set<string>();
  private orderedIds: string[] = [];
  private indexById = new Map<string, number>();

  initialize(profiles: CachedMegaPlayerProfile[], unavailableIds?: Set<string>): void {
    this.profilesById.clear();
    this.availableIds.clear();
    this.orderedIds = [];
    this.indexById.clear();

    for (let i = 0; i < profiles.length; i++) {
      const p = profiles[i];
      this.profilesById.set(p.playerId, p);
      this.orderedIds.push(p.playerId);
      this.indexById.set(p.playerId, i);
      if (!unavailableIds?.has(p.playerId)) {
        this.availableIds.add(p.playerId);
      }
    }
  }

  markUnavailable(playerId: string): void {
    this.availableIds.delete(playerId);
  }

  markAvailableForReentry(playerId: string): void {
    if (this.profilesById.has(playerId)) {
      this.availableIds.add(playerId);
    }
  }

  getAvailableCount(): number {
    return this.availableIds.size;
  }

  getCategoryStats(
    category: MegaPrimaryCategory | "LEGEND",
    overseasAllowed = true
  ): CategoryPoolStats {
    let totalRemaining = 0;
    let indianRemaining = 0;
    let overseasRemaining = 0;
    let eliteRemaining = 0;
    let starterRemaining = 0;
    let ovrSum = 0;
    let maxOvr = 0;
    let minBaseCr = Infinity;
    const setSet = new Set<number>();

    for (const pid of this.availableIds) {
      const prof = this.profilesById.get(pid);
      if (!prof) continue;
      const matches =
        category === "LEGEND"
          ? prof.isLegend
          : !prof.isLegend && prof.primaryCategory === category;
      if (!matches) continue;
      if (!overseasAllowed && prof.isOverseas) continue;

      totalRemaining++;
      if (prof.isOverseas) overseasRemaining++;
      else indianRemaining++;
      if (prof.ovr >= 83) eliteRemaining++;
      if (prof.ovr >= 76) starterRemaining++;
      ovrSum += prof.ovr;
      if (prof.ovr > maxOvr) maxOvr = prof.ovr;
      const base = prof.player.reservePriceCr ?? 0.3;
      if (base < minBaseCr) minBaseCr = base;
      setSet.add(prof.player.setNo ?? 0);
    }

    return {
      category,
      totalRemaining,
      indianRemaining,
      overseasRemaining,
      eliteRemaining,
      starterRemaining,
      avgOvr: totalRemaining > 0 ? Math.round((ovrSum / totalRemaining) * 10) / 10 : 0,
      maxOvr,
      minBaseCr: minBaseCr === Infinity ? 0.3 : minBaseCr,
      setsContaining: Array.from(setSet).sort((a, b) => a - b),
    };
  }

  getAllCategoryStats(): Record<MegaPrimaryCategory | "LEGEND", CategoryPoolStats> {
    const out = {} as Record<MegaPrimaryCategory | "LEGEND", CategoryPoolStats>;
    for (const cat of ALL_CATEGORIES) {
      out[cat] = this.getCategoryStats(cat, true);
    }
    return out;
  }

  /**
   * Evaluates future-set opportunities for a specific player currently on the block
   * relative to all remaining available players in the pool.
   */
  analyzeOpportunity(
    playerProfile: CachedMegaPlayerProfile,
    overseasAllowed: boolean,
    leagueDemandForCategory: number
  ): PlayerFutureOpportunity {
    const cat: MegaPrimaryCategory | "LEGEND" = playerProfile.isLegend
      ? "LEGEND"
      : playerProfile.primaryCategory;

    const currentSetNo = playerProfile.player.setNo ?? 0;
    const currentIdx = this.indexById.get(playerProfile.playerId) ?? -1;

    let remainingInCategory = 0;
    let betterPlayersAhead = 0;
    let similarOrBetterAhead = 0;
    const upcomingSets = new Set<number>();

    for (const pid of this.availableIds) {
      if (pid === playerProfile.playerId) continue;
      const prof = this.profilesById.get(pid);
      if (!prof) continue;

      const matches =
        cat === "LEGEND" ? prof.isLegend : !prof.isLegend && prof.primaryCategory === cat;
      if (!matches) continue;
      if (!overseasAllowed && prof.isOverseas) continue;

      remainingInCategory++;

      const idx = this.indexById.get(pid) ?? -1;
      const isLater = idx > currentIdx || (prof.player.setNo ?? 0) > currentSetNo;
      if (isLater) {
        if ((prof.player.setNo ?? 0) > currentSetNo) {
          upcomingSets.add(prof.player.setNo ?? 0);
        }
        if (prof.ovr >= playerProfile.ovr + 2) {
          betterPlayersAhead++;
        }
        if (prof.ovr >= playerProfile.ovr - 2) {
          similarOrBetterAhead++;
        }
      }
    }

    // Scarcity: compare remaining supply of starter-or-better players vs league demand
    const effectiveSupply = Math.max(1, remainingInCategory);
    const supplyDemandRatio = leagueDemandForCategory / effectiveSupply;
    let scarcityScore = Math.round(Math.min(100, Math.max(10, supplyDemandRatio * 42)));

    if (remainingInCategory <= 5) scarcityScore = Math.max(scarcityScore, 82);
    if (playerProfile.ovr >= 85 && betterPlayersAhead <= 1) {
      scarcityScore = Math.max(scarcityScore, 78);
    }
    if (similarOrBetterAhead >= 12) {
      scarcityScore = Math.min(scarcityScore, 45);
    }

    const isRareOpportunity =
      scarcityScore >= 75 ||
      (playerProfile.ovr >= 84 && betterPlayersAhead === 0 && similarOrBetterAhead <= 3);

    const waitingIsSafe =
      !isRareOpportunity &&
      similarOrBetterAhead >= 6 &&
      leagueDemandForCategory < remainingInCategory * 0.7;

    return {
      playerId: playerProfile.playerId,
      category: cat,
      remainingInCategory,
      betterPlayersAhead,
      similarOrBetterAhead,
      upcomingSetsCount: upcomingSets.size,
      scarcityScore,
      isRareOpportunity,
      waitingIsSafe,
    };
  }

  /**
   * Computes remaining available player counts in sets strictly AFTER currentSetNo
   * so budget & squad planners know what is still coming.
   */
  getRemainingAfterSet(
    currentSetNo: number,
    overseasAllowed = true
  ): Record<MegaPrimaryCategory | "LEGEND", number> {
    const counts = {
      LEGEND: 0,
      SPECIALIST_BATTER: 0,
      SPECIALIST_WICKETKEEPER: 0,
      SPECIALIST_FAST_BOWLER: 0,
      SPECIALIST_SPINNER: 0,
      BATTING_ALLROUNDER: 0,
      BOWLING_ALLROUNDER: 0,
      GENUINE_ALLROUNDER: 0,
    };
    for (const pid of this.availableIds) {
      const prof = this.profilesById.get(pid);
      if (!prof) continue;
      if ((prof.player.setNo ?? 0) <= currentSetNo) continue;
      if (!overseasAllowed && prof.isOverseas) continue;
      if (prof.isLegend) counts.LEGEND++;
      else counts[prof.primaryCategory]++;
    }
    return counts;
  }
}
