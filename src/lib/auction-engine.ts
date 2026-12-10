import {
  buildAuthoritativeRuntimeMap,
  formatCr,
  MIN_BASE_PRICE_CR,
  MIN_SQUAD_SIZE,
  normalizeRole,
  roundCr,
  validatePurchase,
  type PurchaseValidationResult,
} from "./squad-rules";
import type {
  AuctionPlayer,
  Franchise,
  FranchiseRuntimeState,
  PurchasedPlayer,
  RetainedPlayer,
} from "./types";

export { formatCr, normalizeRole, roundCr };
export type BidValidationResult = PurchaseValidationResult;

export interface BidIncrementTier {
  upToCr: number; // exclusive upper bound (Infinity for top tier)
  incrementCr: number;
}

export const MEGA_BID_INCREMENT_SCHEDULE: BidIncrementTier[] = [
  { upToCr: 1.0, incrementCr: 0.1 },
  { upToCr: 3.0, incrementCr: 0.2 },
  { upToCr: 5.0, incrementCr: 0.25 },
  { upToCr: 20.0, incrementCr: 0.5 },
  { upToCr: Infinity, incrementCr: 1.0 },
];

/**
 * Official IPL Auction Bid Increment Rules:
 * Normal Auction:
 * - < ₹1.00 Cr: +₹0.05 Cr
 * - ₹1.00 Cr to < ₹2.00 Cr: +₹0.10 Cr
 * - ₹2.00 Cr to < ₹5.00 Cr: +₹0.20 Cr
 * - >= ₹5.00 Cr: +₹0.25 Cr
 *
 * Mega Auction (configurable escalation):
 * - < ₹1.00 Cr: +₹0.10 Cr
 * - ₹1.00 Cr to < ₹3.00 Cr: +₹0.20 Cr
 * - ₹3.00 Cr to < ₹5.00 Cr: +₹0.25 Cr
 * - ₹5.00 Cr to < ₹20.00 Cr: +₹0.50 Cr
 * - >= ₹20.00 Cr: +₹1.00 Cr
 */
export function getNextBidAmount(
  currentBidCr: number | null,
  basePriceCr: number,
  auctionType: "normal" | "mega" = "normal"
): number {
  if (currentBidCr === null) {
    return roundCr(basePriceCr);
  }
  if (auctionType === "mega") {
    for (const tier of MEGA_BID_INCREMENT_SCHEDULE) {
      if (currentBidCr < tier.upToCr) {
        return roundCr(currentBidCr + tier.incrementCr);
      }
    }
    return roundCr(currentBidCr + 1.0);
  }
  if (currentBidCr < 1.0) return roundCr(currentBidCr + 0.05);
  if (currentBidCr < 2.0) return roundCr(currentBidCr + 0.1);
  if (currentBidCr < 5.0) return roundCr(currentBidCr + 0.2);
  return roundCr(currentBidCr + 0.25);
}

export function buildFranchiseRuntimeMap(
  franchises: Franchise[],
  retainedPlayers: RetainedPlayer[],
  purchasedPlayers: PurchasedPlayer[] = []
): Record<string, FranchiseRuntimeState> {
  return buildAuthoritativeRuntimeMap(franchises, retainedPlayers, purchasedPlayers);
}

export function canFranchiseBid(
  state: FranchiseRuntimeState,
  player: AuctionPlayer,
  bidAmountCr: number,
  allOwnedPlayerIds?: Set<string>,
  auctionType: "normal" | "mega" = "normal"
): BidValidationResult {
  return validatePurchase(state, player, bidAmountCr, allOwnedPlayerIds, auctionType);
}

/**
 * Compute an AI franchise's maximum willingness-to-pay (in Cr) for a player
 * based on squad role shortages, player experience/performance proxies,
 * overseas slot scarcity, and remaining purse.
 */
export function computeAiMaxValuation(
  state: FranchiseRuntimeState,
  player: AuctionPlayer
): number {
  const role = normalizeRole(player.role);

  // Target squad composition
  const idealTargets = {
    Batter: 6,
    Bowler: 7,
    "All-Rounder": 5,
    Wicketkeeper: 2,
  };

  const currentCount = state.roleCounts[role];
  const shortage = Math.max(0, idealTargets[role] - currentCount);

  // Mega Auction Legend Valuation
  if (player.isLegend) {
    if ((state.legendCount ?? 0) >= 2) return 0;
    const ovr = player.ovr ?? 88;
    const baseLegendVal = 6 + Math.max(0, ovr - 84) * 1.4; // ~₹8.8 Cr to ₹21.4 Cr
    const needBoost = (state.legendCount ?? 0) === 0 ? 1.15 : 1.0;
    const purseScale = Math.min(1.2, Math.max(0.5, state.purseRemainingCr / 115));
    let legVal = baseLegendVal * needBoost * purseScale;
    let hash = 0;
    const key = `${state.franchise.shortName}:${player.id}`;
    for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) % 997;
    legVal *= 0.85 + (hash % 30) / 100;
    return roundCr(Math.min(legVal, Math.max(player.reservePriceCr, state.purseRemainingCr - 15)));
  }

  // Base intrinsic value from official reserve price, OVR & caps
  let value = player.reservePriceCr;

  const iplCaps = player.caps.ipl ?? 0;
  const t20Caps = player.caps.t20 ?? 0;
  const recent2026 = player.caps.ipl2026 ?? 0;

  if (typeof player.ovr === "number" && iplCaps === 0 && t20Caps === 0) {
    // Mega Auction OVR-based valuation
    if (player.ovr >= 85) value += 4.5 + (player.ovr - 85) * 0.8;
    else if (player.ovr >= 80) value += 2.2 + (player.ovr - 80) * 0.45;
    else if (player.ovr >= 74) value += 0.9 + (player.ovr - 74) * 0.2;
    else if (player.age <= 23) value += 0.35;
  } else if (player.cappedStatus === "Capped") {
    value += 0.6;
    value += Math.min(2.8, iplCaps * 0.035);
    value += Math.min(1.6, t20Caps * 0.025);
    value += Math.min(1.8, recent2026 * 0.14);
  } else {
    // Uncapped / Associate talent
    value += Math.min(1.2, iplCaps * 0.06);
    value += Math.min(1.5, recent2026 * 0.15);
    if (player.age <= 23) value += 0.35;
  }

  // Role shortage multiplier
  if (shortage >= 2) {
    value *= 1.45;
  } else if (shortage === 1) {
    value *= 1.22;
  } else {
    // Already well-stocked in this role
    value *= 0.72;
  }

  // Wicketkeeper scarcity boost if team has 0 or 1 WK
  if (role === "Wicketkeeper" && currentCount < 2) {
    value *= 1.3;
  }

  // Purse-per-slot scaling: teams with big purses (e.g. LSG ₹47.45 Cr for 7 slots)
  // bid more aggressively than tight-purse teams (e.g. GT ₹8.75 Cr for 3 slots)
  const avgPerSlot = state.availableSlots > 0 ? state.purseRemainingCr / state.availableSlots : 0;
  const purseFactor = Math.min(2.1, Math.max(0.45, avgPerSlot / 4.2));
  value *= purseFactor;

  // Deterministic pseudo-random per (team, player) so AI doesn't behave identically every time
  // yet remains consistent within a bidding war for a given player
  let hash = 0;
  const seed = `${state.franchise.shortName}:${player.id}`;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const jitter = 0.88 + ((Math.abs(hash) % 28) / 100); // 0.88 to 1.15
  value *= jitter;

  // Never exceed max affordable while keeping min squad reserve
  const minRemainingNeeded = Math.max(0, MIN_SQUAD_SIZE - (state.totalPlayers + 1));
  const maxAffordable = roundCr(
    state.purseRemainingCr - minRemainingNeeded * MIN_BASE_PRICE_CR
  );

  return Math.max(0, roundCr(Math.min(value, maxAffordable)));
}

/**
 * Pick the next AI franchise willing to outbid the current highest bid.
 */
export function pickNextAiBidder(
  runtimeMap: Record<string, FranchiseRuntimeState>,
  userTeamId: string,
  player: AuctionPlayer,
  currentBidCr: number | null,
  currentLeaderTeamId: string | null,
  passedTeams: Set<string>
): { teamId: string; amountCr: number } | null {
  const nextBid = getNextBidAmount(currentBidCr, player.reservePriceCr);

  const candidates: Array<{ teamId: string; headroom: number }> = [];

  for (const [teamId, state] of Object.entries(runtimeMap)) {
    if (teamId === userTeamId) continue;
    if (teamId === currentLeaderTeamId) continue;
    if (passedTeams.has(teamId)) continue;

    const check = canFranchiseBid(state, player, nextBid);
    if (!check.allowed) continue;

    const maxVal = computeAiMaxValuation(state, player);
    if (maxVal >= nextBid) {
      candidates.push({ teamId, headroom: maxVal - nextBid });
    }
  }

  if (candidates.length === 0) return null;

  // Prefer teams with higher headroom (plus slight variety)
  candidates.sort((a, b) => b.headroom - a.headroom);
  const topPool = candidates.slice(0, Math.min(2, candidates.length));
  const chosen = topPool[Math.floor(Math.random() * topPool.length)];
  return { teamId: chosen.teamId, amountCr: nextBid };
}

/**
 * Instantly resolve a single player's auction using AI bidding (used for Fast-Forward / Auto-Sim).
 */
export function simulateSinglePlayerAuction(
  runtimeMap: Record<string, FranchiseRuntimeState>,
  userTeamId: string | null,
  player: AuctionPlayer
): { soldToTeam: string | null; soldPriceCr: number | null } {
  let currentBid: number | null = null;
  let leader: string | null = null;
  const passed = new Set<string>();

  for (let step = 0; step < 60; step++) {
    const next = pickNextAiBidder(
      runtimeMap,
      userTeamId ?? "",
      player,
      currentBid,
      leader,
      passed
    );
    if (!next) break;
    currentBid = next.amountCr;
    leader = next.teamId;
  }

  return { soldToTeam: leader, soldPriceCr: currentBid };
}
