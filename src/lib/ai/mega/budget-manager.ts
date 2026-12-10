import { roundCr } from "@/lib/auction-engine";
import { MIN_BASE_PRICE_CR } from "@/lib/squad-rules";
import type { FranchiseRuntimeState } from "@/lib/types";
import { MegaAuctionPersonalityEngine } from "./personalities";
import type {
  CachedMegaPlayerProfile,
  MegaPlayerSuitability,
} from "./player-evaluator";
import {
  MIN_MEGA_SQUAD_SIZE,
  REQUIRED_MEGA_LEGENDS,
  type MegaSquadPlanSnapshot,
} from "./squad-planner";

export const STARTING_MEGA_PURSE_CR = 130;

export interface MegaBidCeiling {
  maxAffordableBidCr: number;
  maxStrategicBidCr: number;
  mandatoryReserveCr: number;
  budgetPressure: "LOW" | "MODERATE" | "HIGH" | "CRITICAL";
}

export class MegaAuctionBudgetManager {
  /**
   * Computes hard financial ceiling (maxAffordableBidCr) and personality-adjusted
   * strategic ceiling (maxStrategicBidCr). Personality aggression NEVER overrides
   * maxAffordableBidCr.
   */
  static computeBidCeiling(
    state: FranchiseRuntimeState,
    snapshot: MegaSquadPlanSnapshot,
    profile: CachedMegaPlayerProfile,
    suitability: MegaPlayerSuitability,
    needScore: number,
    marketInflationFactor = 1.0
  ): MegaBidCeiling {
    const purse = Math.max(0, state.purseRemainingCr);

    // Slots still required to reach minimum 19 players AFTER this purchase
    const slotsNeededAfterThis = Math.max(0, MIN_MEGA_SQUAD_SIZE - (state.totalPlayers + 1));

    // Legends still required AFTER this purchase
    const legendsNeededAfterThis = profile.isLegend
      ? Math.max(0, REQUIRED_MEGA_LEGENDS - (snapshot.legendCount + 1))
      : Math.max(0, REQUIRED_MEGA_LEGENDS - snapshot.legendCount);

    const normalSlotsAfterThis = Math.max(0, slotsNeededAfterThis - legendsNeededAfterThis);

    // Reserve minimum ₹0.3 Cr per normal slot + ₹4.0 Cr per remaining legend slot (capped by purse)
    const legendReservePerSlot = 4.0;
    const rawReserve =
      normalSlotsAfterThis * MIN_BASE_PRICE_CR +
      legendsNeededAfterThis * legendReservePerSlot;

    const minAbsoluteReserve = slotsNeededAfterThis * MIN_BASE_PRICE_CR;
    const mandatoryReserveCr = roundCr(
      Math.max(minAbsoluteReserve, Math.min(rawReserve, Math.max(0, purse - (profile.player.reservePriceCr ?? MIN_BASE_PRICE_CR))))
    );

    const maxAffordableBidCr = roundCr(Math.max(0, purse - minAbsoluteReserve));
    const safeDisposablePurse = roundCr(Math.max(0, purse - mandatoryReserveCr));

    const personality = MegaAuctionPersonalityEngine.getPersonality(state.franchise.id);
    const mods = MegaAuctionPersonalityEngine.getValuationModifiers(state.franchise.id);

    // Budget pressure check based on average purse per remaining slot to reach 19
    const totalRemainingToMin = Math.max(1, MIN_MEGA_SQUAD_SIZE - state.totalPlayers);
    const avgPursePerSlot = purse / totalRemainingToMin;
    let budgetPressure: MegaBidCeiling["budgetPressure"] = "LOW";
    if (avgPursePerSlot < 1.2) budgetPressure = "CRITICAL";
    else if (avgPursePerSlot < 2.6) budgetPressure = "HIGH";
    else if (avgPursePerSlot < 4.5) budgetPressure = "MODERATE";

    // Rational overvaluation threshold per franchise risk tolerance (0.85x - 1.09x of market max)
    const overpayCapFactor =
      0.94 +
      (personality.ratings.riskTolerance - 5) * 0.024 -
      (personality.ratings.budgetDiscipline - 5) * 0.015;
    const marketMaxCeilingCr = roundCr(profile.marketValuation.maxCr * Math.max(0.78, overpayCapFactor));

    // Dynamic franchise demand: if role is already well-covered (needScore <= 20), avoid overpaying
    const roleAlreadyCoveredCap =
      needScore <= 20 && !profile.isLegend
        ? roundCr(profile.marketValuation.midCr * 0.85)
        : marketMaxCeilingCr;

    // Legend & early-auction purse protection: prevent any single player consuming >22-24% of purse
    let roleBudgetShareCap = safeDisposablePurse;
    if (profile.isLegend) {
      const legendShare = snapshot.legendsRemaining === 2 ? 0.22 : 0.26;
      roleBudgetShareCap = Math.min(
        safeDisposablePurse,
        marketMaxCeilingCr,
        roundCr(purse * legendShare + 1.5)
      );
    } else if (snapshot.slotsToMin > 6) {
      const disciplineCap = 0.26 - (personality.ratings.budgetDiscipline - 5) * 0.014;
      roleBudgetShareCap = Math.min(
        safeDisposablePurse,
        marketMaxCeilingCr,
        roundCr(Math.max(profile.marketValuation.minCr, safeDisposablePurse * disciplineCap))
      );
    } else {
      roleBudgetShareCap = Math.min(safeDisposablePurse, marketMaxCeilingCr);
    }

    const needMultiplier =
      needScore <= 20 ? 0.65 : 0.78 + ((needScore - 20) / 80) * 0.34; // 0.65 - 1.12
    const pressureMultiplier =
      budgetPressure === "CRITICAL"
        ? 0.55
        : budgetPressure === "HIGH"
          ? 0.78
          : budgetPressure === "MODERATE"
            ? 0.94
            : 1.04;

    const strategicRaw =
      suitability.estimatedFairValueCr *
      needMultiplier *
      pressureMultiplier *
      mods.riskMultiplier *
      marketInflationFactor;

    const maxStrategicBidCr = roundCr(
      Math.max(
        0,
        Math.min(maxAffordableBidCr, roleBudgetShareCap, roleAlreadyCoveredCap, strategicRaw)
      )
    );

    return {
      maxAffordableBidCr,
      maxStrategicBidCr,
      mandatoryReserveCr,
      budgetPressure,
    };
  }
}
