import type {
  AuctionPlayer,
  Franchise,
  FranchiseRuntimeState,
  PurchasedPlayer,
  RetainedPlayer,
} from "./types";

/** Centralized official IPL squad & auction constants */
export const MAX_SQUAD_SIZE = 25;
export const MAX_OVERSEAS_PLAYERS = 8;
export const MIN_SQUAD_SIZE = 18;
export const MIN_MEGA_SQUAD_SIZE = 19;
export const MIN_BASE_PRICE_CR = 0.3; // ₹30 L
export const MAX_MEGA_LEGENDS = 2;

export function roundCr(val: number): number {
  return Math.round(val * 100) / 100;
}

export function formatCr(cr: number): string {
  if (cr < 1) {
    return `₹${Math.round(cr * 100)} L`;
  }
  return `₹${cr.toFixed(2).replace(/\.00$/, "")} Cr`;
}

export function normalizeRole(
  role: string
): "Batter" | "Bowler" | "All-Rounder" | "Wicketkeeper" {
  const r = role.toLowerCase();
  if (r.includes("wicket") || r.includes("wk")) return "Wicketkeeper";
  if (r.includes("all")) return "All-Rounder";
  if (r.includes("bowl")) return "Bowler";
  return "Batter";
}

export interface NationalityClassification {
  nationality: string;
  isOverseas: boolean;
  verified: boolean;
}

/**
 * Centralized nationality classification.
 * Never infers overseas status from player name, franchise, image, or role.
 * Missing or uncertain nationality is marked unverified and blocks transactions.
 */
export function classifyNationality(
  countryOrNationality: string | null | undefined
): NationalityClassification {
  const raw = (countryOrNationality || "").trim();
  if (!raw || raw.toLowerCase() === "unknown" || raw.toLowerCase() === "overseas") {
    return { nationality: raw || "Unknown", isOverseas: true, verified: false };
  }
  const isIndia = raw.toLowerCase() === "india";
  return {
    nationality: raw,
    isOverseas: !isIndia,
    verified: true,
  };
}

export interface PurchaseValidationResult {
  allowed: boolean;
  reason?: string;
}

/**
 * Authoritative pre-bid and pre-hammer validation used identically by
 * User UI, AI Bidding Engine, Hammer Confirmation, Sim 10, and Sim All.
 */
export function validatePurchase(
  state: FranchiseRuntimeState,
  player: AuctionPlayer,
  amountCr: number,
  allOwnedPlayerIds?: Set<string>,
  auctionType: "normal" | "mega" = "normal"
): PurchaseValidationResult {
  // 1. Verify nationality classification
  const nat = classifyNationality(player.country);
  if (!nat.verified) {
    return { allowed: false, reason: "UNVERIFIED NATIONALITY" };
  }

  // 2. Ownership / duplicate check
  if (
    state.retained.some((r) => r.id === player.id) ||
    state.purchased.some((p) => p.id === player.id)
  ) {
    return { allowed: false, reason: "PLAYER ALREADY OWNED" };
  }
  if (allOwnedPlayerIds && allOwnedPlayerIds.has(player.id)) {
    return { allowed: false, reason: "PLAYER ALREADY SOLD" };
  }

  // 2b. Mega Auction Compulsory 2-Legend Rules
  const currentLegends = state.legendCount ?? 0;
  if (player.isLegend && currentLegends >= MAX_MEGA_LEGENDS) {
    return {
      allowed: false,
      reason: `LEGEND LIMIT REACHED (${currentLegends}/${MAX_MEGA_LEGENDS})`,
    };
  }
  if (auctionType === "mega" && !player.isLegend && currentLegends < MAX_MEGA_LEGENDS) {
    return {
      allowed: false,
      reason: `COMPLETE 2 COMPULSORY LEGENDS FIRST (${currentLegends}/${MAX_MEGA_LEGENDS})`,
    };
  }

  // 3. Squad capacity check (25)
  if (state.totalPlayers >= MAX_SQUAD_SIZE || state.availableSlots <= 0) {
    return {
      allowed: false,
      reason: `SQUAD LIMIT REACHED (${state.totalPlayers}/${MAX_SQUAD_SIZE})`,
    };
  }

  // 4. Overseas limit check (8)
  if (nat.isOverseas && (state.overseasCount >= MAX_OVERSEAS_PLAYERS || state.overseasSlots <= 0)) {
    return {
      allowed: false,
      reason: `OVERSEAS QUOTA FULL (${state.overseasCount}/${MAX_OVERSEAS_PLAYERS})`,
    };
  }

  // 5. Purse & bid validity check
  if (!Number.isFinite(amountCr) || amountCr <= 0) {
    return { allowed: false, reason: "INVALID BID AMOUNT" };
  }
  const minReserve = roundCr(player.reservePriceCr ?? MIN_BASE_PRICE_CR);
  if (roundCr(amountCr) < minReserve) {
    return { allowed: false, reason: `BID BELOW RESERVE PRICE (${formatCr(minReserve)})` };
  }
  if (state.purseRemainingCr < amountCr) {
    return { allowed: false, reason: "INSUFFICIENT PURSE" };
  }

  // 6. Minimum squad completion reserve check (19 for Mega, 18 for Normal)
  const requiredMinSquad = auctionType === "mega" ? MIN_MEGA_SQUAD_SIZE : MIN_SQUAD_SIZE;
  const slotsAfterPurchase = state.totalPlayers + 1;
  const minRemainingNeeded = Math.max(0, requiredMinSquad - slotsAfterPurchase);
  const minRequiredReserve = roundCr(minRemainingNeeded * MIN_BASE_PRICE_CR);
  if (roundCr(state.purseRemainingCr - amountCr) < minRequiredReserve) {
    return {
      allowed: false,
      reason: `INSUFFICIENT PURSE (Must reserve ${formatCr(minRequiredReserve)} for min ${requiredMinSquad}-player squad)`,
    };
  }

  return { allowed: true };
}

/**
 * Reconstructs authoritative state for all 10 franchises directly from
 * retained players (including trades counted once) + confirmed auction purchases.
 * Deduplicates by player ID so no player or trade is ever double-counted.
 */
export function buildAuthoritativeRuntimeMap(
  franchises: Franchise[],
  retainedPlayers: RetainedPlayer[],
  purchasedPlayers: PurchasedPlayer[] = []
): Record<string, FranchiseRuntimeState> {
  const map: Record<string, FranchiseRuntimeState> = {};
  const globalOwnedIds = new Set<string>();

  for (const f of franchises) {
    // Deduplicate retained players for this franchise (trades are already marked in retainedPlayers once)
    const retainedMap = new Map<string, RetainedPlayer>();
    for (const r of retainedPlayers) {
      if (r.team === f.shortName && !retainedMap.has(r.id) && !globalOwnedIds.has(r.id)) {
        retainedMap.set(r.id, r);
        globalOwnedIds.add(r.id);
      }
    }
    const retained = Array.from(retainedMap.values());

    // Deduplicate purchased players for this franchise
    const purchasedMap = new Map<string, PurchasedPlayer>();
    for (const p of purchasedPlayers) {
      if (p.soldToTeam === f.shortName && !purchasedMap.has(p.id) && !globalOwnedIds.has(p.id)) {
        purchasedMap.set(p.id, p);
        globalOwnedIds.add(p.id);
      }
    }
    const purchased = Array.from(purchasedMap.values());

    const purchasedSpend = roundCr(
      purchased.reduce((acc, p) => acc + p.soldPriceCr, 0)
    );
    const purseRemainingCr = roundCr(f.purseRemainingCr - purchasedSpend);
    const purseSpentCr = roundCr(f.purseSpentCr + purchasedSpend);
    const totalPlayers = retained.length + purchased.length;

    const overseasCount =
      retained.filter((p) => p.isOverseas).length +
      purchased.filter((p) => classifyNationality(p.country).isOverseas).length;

    const roleCounts = {
      Batter: 0,
      Bowler: 0,
      "All-Rounder": 0,
      Wicketkeeper: 0,
    };

    for (const p of retained) {
      roleCounts[normalizeRole(p.role)]++;
    }
    for (const p of purchased) {
      roleCounts[normalizeRole(p.role)]++;
    }

    const legends = purchased.filter((p) => Boolean(p.isLegend));
    map[f.shortName] = {
      franchise: f,
      retained,
      purchased,
      purseRemainingCr,
      purseSpentCr,
      totalPlayers,
      overseasCount,
      availableSlots: Math.max(0, MAX_SQUAD_SIZE - totalPlayers),
      overseasSlots: Math.max(0, MAX_OVERSEAS_PLAYERS - overseasCount),
      legendCount: legends.length,
      legends,
      roleCounts,
    };
  }

  return map;
}

export interface TransactionAuditEntry {
  id: string;
  playerId: string;
  playerName: string;
  teamId: string;
  amountCr: number;
  isOverseas: boolean;
  status: "CONFIRMED" | "INVALID";
  reason?: string;
  timestamp: number;
}

/**
 * Atomic purchase commit: validates before hammer confirmation.
 * If validation fails, rolls back completely (purse & squad unchanged) and logs INVALID.
 */
export function commitAtomicPurchase(
  franchises: Franchise[],
  retainedPlayers: RetainedPlayer[],
  existingPurchased: PurchasedPlayer[],
  player: AuctionPlayer,
  teamId: string,
  finalBidCr: number,
  round: "initial" | "accelerated",
  auctionType: "normal" | "mega" = "normal"
): {
  ok: boolean;
  reason?: string;
  purchasedPlayers: PurchasedPlayer[];
  runtimeMap: Record<string, FranchiseRuntimeState>;
  auditEntry: TransactionAuditEntry;
} {
  const currentMap = buildAuthoritativeRuntimeMap(
    franchises,
    retainedPlayers,
    existingPurchased
  );
  const targetState = currentMap[teamId];

  const allOwnedIds = new Set<string>();
  for (const st of Object.values(currentMap)) {
    for (const r of st.retained) allOwnedIds.add(r.id);
    for (const p of st.purchased) allOwnedIds.add(p.id);
  }

  if (!targetState) {
    return {
      ok: false,
      reason: `Unknown franchise: ${teamId}`,
      purchasedPlayers: existingPurchased,
      runtimeMap: currentMap,
      auditEntry: {
        id: `tx-${Date.now()}-${Math.random()}`,
        playerId: player.id,
        playerName: player.name,
        teamId,
        amountCr: finalBidCr,
        isOverseas: player.isOverseas,
        status: "INVALID",
        reason: `Unknown franchise: ${teamId}`,
        timestamp: Date.now(),
      },
    };
  }

  const check = validatePurchase(targetState, player, finalBidCr, allOwnedIds, auctionType);
  if (!check.allowed) {
    return {
      ok: false,
      reason: check.reason,
      purchasedPlayers: existingPurchased,
      runtimeMap: currentMap,
      auditEntry: {
        id: `tx-${Date.now()}-${Math.random()}`,
        playerId: player.id,
        playerName: player.name,
        teamId,
        amountCr: finalBidCr,
        isOverseas: player.isOverseas,
        status: "INVALID",
        reason: check.reason,
        timestamp: Date.now(),
      },
    };
  }

  const newPurchase: PurchasedPlayer = {
    ...player,
    status: "sold",
    soldToTeam: teamId,
    soldPriceCr: finalBidCr,
    round,
  };
  const updatedPurchased = [newPurchase, ...existingPurchased];
  const updatedMap = buildAuthoritativeRuntimeMap(
    franchises,
    retainedPlayers,
    updatedPurchased
  );

  // Post-commit invariant check (atomic rollback if any invariant violated)
  const postState = updatedMap[teamId];
  if (
    postState.totalPlayers > MAX_SQUAD_SIZE ||
    postState.overseasCount > MAX_OVERSEAS_PLAYERS ||
    postState.purseRemainingCr < 0
  ) {
    return {
      ok: false,
      reason: "Post-commit invariant violation — rolled back",
      purchasedPlayers: existingPurchased,
      runtimeMap: currentMap,
      auditEntry: {
        id: `tx-${Date.now()}-${Math.random()}`,
        playerId: player.id,
        playerName: player.name,
        teamId,
        amountCr: finalBidCr,
        isOverseas: player.isOverseas,
        status: "INVALID",
        reason: "Post-commit invariant violation — rolled back",
        timestamp: Date.now(),
      },
    };
  }

  return {
    ok: true,
    purchasedPlayers: updatedPurchased,
    runtimeMap: updatedMap,
    auditEntry: {
      id: `tx-${Date.now()}-${Math.random()}`,
      playerId: player.id,
      playerName: player.name,
      teamId,
      amountCr: finalBidCr,
      isOverseas: player.isOverseas,
      status: "CONFIRMED",
      timestamp: Date.now(),
    },
  };
}

export interface FranchiseAuditReport {
  valid: boolean;
  errors: string[];
  franchiseSummaries: Array<{
    teamId: string;
    totalPlayers: number;
    overseasCount: number;
    indianCount: number;
    availableSlots: number;
    overseasSlots: number;
    purseRemainingCr: number;
  }>;
}

/**
 * Audits all 10 franchises for squad cap, overseas cap, purse non-negativity,
 * and duplicate player ownership across franchises.
 */
export function auditAllFranchises(
  runtimeMap: Record<string, FranchiseRuntimeState>
): FranchiseAuditReport {
  const errors: string[] = [];
  const seenPlayers = new Map<string, string>();
  const franchiseSummaries: FranchiseAuditReport["franchiseSummaries"] = [];

  for (const [teamId, st] of Object.entries(runtimeMap)) {
    if (st.totalPlayers > MAX_SQUAD_SIZE) {
      errors.push(`${teamId}: exceeds max squad size (${st.totalPlayers}/${MAX_SQUAD_SIZE})`);
    }
    if (st.overseasCount > MAX_OVERSEAS_PLAYERS) {
      errors.push(`${teamId}: exceeds max overseas limit (${st.overseasCount}/${MAX_OVERSEAS_PLAYERS})`);
    }
    if (st.purseRemainingCr < 0) {
      errors.push(`${teamId}: negative purse (${st.purseRemainingCr} Cr)`);
    }

    for (const p of [...st.retained, ...st.purchased]) {
      const prevOwner = seenPlayers.get(p.id);
      if (prevOwner) {
        errors.push(`Duplicate ownership: ${p.name} (${p.id}) in both ${prevOwner} and ${teamId}`);
      } else {
        seenPlayers.set(p.id, teamId);
      }
    }

    franchiseSummaries.push({
      teamId,
      totalPlayers: st.totalPlayers,
      overseasCount: st.overseasCount,
      indianCount: st.totalPlayers - st.overseasCount,
      availableSlots: st.availableSlots,
      overseasSlots: st.overseasSlots,
      purseRemainingCr: st.purseRemainingCr,
    });
  }

  return {
    valid: errors.length === 0,
    errors,
    franchiseSummaries,
  };
}
