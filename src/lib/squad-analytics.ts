import { normalizeRole, roundCr } from "./auction-engine";
import type { FranchiseRuntimeState, PurchasedPlayer, RetainedPlayer } from "./types";

export interface UnifiedSquadPlayer {
  id: string;
  name: string;
  role: "Batter" | "Bowler" | "All-Rounder" | "Wicketkeeper";
  isOverseas: boolean;
  nationality: string;
  priceCr: number;
  acquisitionType: "retained" | "traded" | "auction";
  photoPath: string;
  cappedStatus?: string | null;
}

export interface SquadStrengthReport {
  totalPlayers: number;
  overseasCount: number;
  domesticCount: number;
  roleCounts: {
    Batter: number;
    Bowler: number;
    "All-Rounder": number;
    Wicketkeeper: number;
  };
  totalSpentCr: number;
  remainingPurseCr: number;
  availableSlots: number;
  scores: {
    battingDepth: number;
    bowlingAttack: number;
    allRoundBalance: number;
    overseasEfficiency: number;
    overallRating: number;
  };
  warnings: string[];
  suggestedXI: UnifiedSquadPlayer[];
}

export function unifySquad(
  retained: RetainedPlayer[],
  purchased: PurchasedPlayer[]
): UnifiedSquadPlayer[] {
  const list: UnifiedSquadPlayer[] = [];

  for (const p of retained) {
    list.push({
      id: p.id,
      name: p.name,
      role: normalizeRole(p.role),
      isOverseas: p.isOverseas,
      nationality: p.nationality,
      priceCr: p.salaryCr,
      acquisitionType: p.isTraded ? "traded" : "retained",
      photoPath: p.photoPath,
      cappedStatus: p.capped ? "Capped" : p.capped === false ? "Uncapped" : null,
    });
  }

  for (const p of purchased) {
    list.push({
      id: p.id,
      name: p.name,
      role: normalizeRole(p.role),
      isOverseas: p.isOverseas,
      nationality: p.country,
      priceCr: p.soldPriceCr,
      acquisitionType: "auction",
      photoPath: p.photoPath,
      cappedStatus: p.cappedStatus,
    });
  }

  return list.sort((a, b) => b.priceCr - a.priceCr);
}

/**
 * Auto-selects the strongest valid Playing XI (max 4 Overseas, min 1 WK, balanced bowlers/batters).
 */
export function selectBestPlayingXI(squad: UnifiedSquadPlayer[]): UnifiedSquadPlayer[] {
  const selected: UnifiedSquadPlayer[] = [];
  const usedIds = new Set<string>();
  let overseasUsed = 0;

  const tryAdd = (p: UnifiedSquadPlayer) => {
    if (selected.length >= 11 || usedIds.has(p.id)) return false;
    if (p.isOverseas && overseasUsed >= 4) return false;
    selected.push(p);
    usedIds.add(p.id);
    if (p.isOverseas) overseasUsed++;
    return true;
  };

  // 1. At least 1 Wicketkeeper
  const wks = squad.filter((p) => p.role === "Wicketkeeper");
  if (wks.length > 0) tryAdd(wks[0]);

  // 2. Top 3 Batters
  for (const b of squad.filter((p) => p.role === "Batter").slice(0, 3)) {
    tryAdd(b);
  }

  // 3. Top 2 All-Rounders
  for (const ar of squad.filter((p) => p.role === "All-Rounder").slice(0, 2)) {
    tryAdd(ar);
  }

  // 4. Top 3 Bowlers
  for (const bw of squad.filter((p) => p.role === "Bowler").slice(0, 3)) {
    tryAdd(bw);
  }

  // 5. Fill remaining spots up to 11 by highest value
  for (const p of squad) {
    if (selected.length >= 11) break;
    tryAdd(p);
  }

  // Order nicely: Batters -> Wicketkeepers -> All-Rounders -> Bowlers
  const order: Record<string, number> = {
    Batter: 1,
    Wicketkeeper: 2,
    "All-Rounder": 3,
    Bowler: 4,
  };
  return selected.sort((a, b) => order[a.role] - order[b.role]);
}

export function analyzeSquad(state: FranchiseRuntimeState): SquadStrengthReport {
  const squad = unifySquad(state.retained, state.purchased);
  const rc = state.roleCounts;

  const battingDepth = Math.min(100, Math.round(((rc.Batter + rc.Wicketkeeper + rc["All-Rounder"] * 0.7) / 11) * 100));
  const bowlingAttack = Math.min(100, Math.round(((rc.Bowler + rc["All-Rounder"] * 0.7) / 10) * 100));
  const allRoundBalance = Math.min(100, Math.round((rc["All-Rounder"] / 5) * 100));
  const overseasEfficiency = Math.min(
    100,
    state.overseasCount >= 4 && state.overseasCount <= 8 ? 92 : state.overseasCount * 20
  );
  const overallRating = Math.round(
    battingDepth * 0.32 + bowlingAttack * 0.32 + allRoundBalance * 0.2 + overseasEfficiency * 0.16
  );

  const warnings: string[] = [];
  if (state.totalPlayers < 18) {
    warnings.push(`Squad below IPL minimum of 18 players (currently ${state.totalPlayers}).`);
  }
  if (rc.Wicketkeeper === 0) {
    warnings.push("No specialist wicketkeeper in squad.");
  }
  if (rc.Bowler < 4) {
    warnings.push("Fewer than 4 specialist bowlers.");
  }
  if (state.overseasCount < 4) {
    warnings.push("Fewer than 4 overseas players for Playing XI flexibility.");
  }

  return {
    totalPlayers: state.totalPlayers,
    overseasCount: state.overseasCount,
    domesticCount: state.totalPlayers - state.overseasCount,
    roleCounts: rc,
    totalSpentCr: roundCr(state.purseSpentCr),
    remainingPurseCr: roundCr(state.purseRemainingCr),
    availableSlots: state.availableSlots,
    scores: {
      battingDepth,
      bowlingAttack,
      allRoundBalance,
      overseasEfficiency,
      overallRating,
    },
    warnings,
    suggestedXI: selectBestPlayingXI(squad),
  };
}
