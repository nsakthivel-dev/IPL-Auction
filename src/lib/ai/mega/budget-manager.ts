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

    // Reserve minimum ₹0.3 Cr per normal slot + ₹2.0 Cr per remaining legend slot (capped by purse)
    const legendReservePerSlot = 2.0;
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

    // Legend cap: avoid blowing > 36% of remaining purse on 1 legend when 2nd legend is still needed
    let roleBudgetShareCap = safeDisposablePurse;
    if (profile.isLegend) {
      const legendShare =
        snapshot.legendsRemaining === 2 ? 0.34 : 0.42;
      roleBudgetShareCap = Math.min(safeDisposablePurse, roundCr(purse * legendShare + 2.5));
    } else if (snapshot.slotsToMin > 6) {
      // Early-to-mid normal auction: avoid spending > 32% of safe disposable purse on 1 non-legend
      const disciplineCap = 0.36 - (personality.ratings.budgetDiscipline - 5) * 0.018;
      roleBudgetShareCap = Math.min(
        safeDisposablePurse,
        roundCr(Math.max(profile.baseValuationCr, safeDisposablePurse * disciplineCap))
      );
    }

    const needMultiplier = 0.65 + (needScore / 100) * 0.6; // 0.65 - 1.25
    const pressureMultiplier =
      budgetPressure === "CRITICAL"
        ? 0.55
        : budgetPressure === "HIGH"
          ? 0.78
          : budgetPressure === "MODERATE"
            ? 0.94
            : 1.06;

    const strategicRaw =
      suitability.estimatedFairValueCr *
      needMultiplier *
      pressureMultiplier *
      mods.riskMultiplier *
      marketInflationFactor;

    const maxStrategicBidCr = roundCr(
      Math.max(
        0,
        Math.min(maxAffordableBidCr, roleBudgetShareCap, strategicRaw)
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
