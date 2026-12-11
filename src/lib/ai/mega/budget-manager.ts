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
  roleReserveCr: number;
  budgetPressure: "LOW" | "MODERATE" | "HIGH" | "CRITICAL";
}

export class MegaAuctionBudgetManager {
  /**
   * Computes hard financial ceiling (maxAffordableBidCr) and strategic ceiling
   * (maxStrategicBidCr) with dynamic role-based budget reservation so early
   * batters never consume funds required for missing fast bowlers, spinners, or WKs.
   */
  static computeBidCeiling(
    state: FranchiseRuntimeState,
    snapshot: MegaSquadPlanSnapshot,
    profile: CachedMegaPlayerProfile,
    suitability: MegaPlayerSuitability,
    needScore: number,
    marketInflationFactor = 1.0,
    targetTier: "PRIMARY" | "BACKUP_1" | "BACKUP_2" | "BACKUP_3" | "POOL" = "POOL",
    scarcityScore = 50
  ): MegaBidCeiling {
    const purse = Math.max(0, state.purseRemainingCr);

    // Hard legal minimum: ₹0.30 Cr per slot needed to reach 19 AFTER this purchase
    const slotsNeededAfterThis = Math.max(0, MIN_MEGA_SQUAD_SIZE - (state.totalPlayers + 1));
    const minAbsoluteReserve = roundCr(slotsNeededAfterThis * MIN_BASE_PRICE_CR);
    const maxAffordableBidCr = roundCr(Math.max(0, purse - minAbsoluteReserve));

    if (needScore <= 0 || maxAffordableBidCr <= 0) {
      return {
        maxAffordableBidCr,
        maxStrategicBidCr: 0,
        mandatoryReserveCr: minAbsoluteReserve,
        roleReserveCr: minAbsoluteReserve,
        budgetPressure: "CRITICAL",
      };
    }

    // Calculate role-specific expected future acquisition costs AFTER this purchase
    const dept = snapshot.departmentCounts;
    const targets = snapshot.departmentTargets;

    const remLegends = profile.isLegend
      ? Math.max(0, REQUIRED_MEGA_LEGENDS - (snapshot.legendCount + 1))
      : Math.max(0, REQUIRED_MEGA_LEGENDS - snapshot.legendCount);

    const remBat = Math.max(
      0,
      targets.specialistBatters.min -
        (dept.specialistBatters + (!profile.isLegend && profile.isSpecialistBatter ? 1 : 0))
    );
    const remWK = Math.max(
      0,
      targets.specialistWicketkeepers.min -
        (dept.specialistWicketkeepers + (!profile.isLegend && profile.isSpecialistWicketkeeper ? 1 : 0))
    );
    const remFast = Math.max(
      0,
      targets.specialistFastBowlers.min -
        (dept.specialistFastBowlers + (!profile.isLegend && profile.isSpecialistFastBowler ? 1 : 0))
    );
    const remSpin = Math.max(
      0,
      targets.specialistSpinners.min -
        (dept.specialistSpinners + (!profile.isLegend && profile.isSpecialistSpinner ? 1 : 0))
    );
    const remAR = Math.max(
      0,
      targets.allRounders.min -
        (dept.allRounders + (!profile.isLegend && profile.isAllRounder ? 1 : 0))
    );

    const coreSlotsCounted = remLegends + remBat + remWK + remFast + remSpin + remAR;
    const extraMinSlots = Math.max(0, slotsNeededAfterThis - coreSlotsCounted);

    // Scale per-role reserve dynamically based on remaining purse per slot
    const avgPursePerSlot =
      slotsNeededAfterThis > 0 ? purse / (slotsNeededAfterThis + 1) : purse;
    const reserveScale = Math.min(1.15, Math.max(0.35, avgPursePerSlot / 4.8));

    const legendUnit = 4.5 * Math.max(0.7, reserveScale);
    const fastUnit = 2.6 * reserveScale;
    const spinUnit = 2.2 * reserveScale;
    const wkUnit = 1.6 * reserveScale;
    const arUnit = 1.6 * reserveScale;
    const batUnit = 1.4 * reserveScale;

    const rawRoleReserve =
      remLegends * legendUnit +
      remFast * fastUnit +
      remSpin * spinUnit +
      remWK * wkUnit +
      remAR * arUnit +
      remBat * batUnit +
      extraMinSlots * MIN_BASE_PRICE_CR;

    const baseCr = Math.max(MIN_BASE_PRICE_CR, profile.player.reservePriceCr ?? MIN_BASE_PRICE_CR);
    const roleReserveCr = roundCr(
      Math.max(
        minAbsoluteReserve,
        Math.min(rawRoleReserve, Math.max(minAbsoluteReserve, purse - baseCr))
      )
    );
    const safeDisposablePurse = roundCr(Math.max(0, purse - roleReserveCr));

    let budgetPressure: MegaBidCeiling["budgetPressure"] = "LOW";
    if (avgPursePerSlot < 1.2) budgetPressure = "CRITICAL";
    else if (avgPursePerSlot < 2.5) budgetPressure = "HIGH";
    else if (avgPursePerSlot < 4.5) budgetPressure = "MODERATE";

    const personality = MegaAuctionPersonalityEngine.getPersonality(state.franchise.id);
    const mods = MegaAuctionPersonalityEngine.getValuationModifiers(state.franchise.id);

    // Overpay cap factor: aggressive franchises stretch slightly above market max on primary targets;
    // disciplined franchises stay near market mid/max without starving themselves of starters.
    const tierStretch =
      targetTier === "PRIMARY"
        ? 1.12
        : targetTier === "BACKUP_1"
          ? 1.03
          : targetTier === "BACKUP_2"
            ? 0.96
            : 0.9;

    const overpayCapFactor =
      (0.92 +
        (personality.ratings.riskTolerance - 5) * 0.024 -
        (personality.ratings.budgetDiscipline - 5) * 0.008) *
      tierStretch;

    const marketMaxCeilingCr = roundCr(
      profile.marketValuation.maxCr * Math.max(0.8, overpayCapFactor)
    );

    // If role target is already met (needScore <= 20), strictly cap below midCr so we don't waste purse
    const roleCoveredCap =
      needScore <= 20 && !profile.isLegend
        ? roundCr(profile.marketValuation.minCr * 1.15)
        : marketMaxCeilingCr;

    // Prevent any single player from consuming too much of remaining disposable purse
    let singlePlayerShareCap = safeDisposablePurse;
    if (profile.isLegend) {
      const legendShare = snapshot.legendsRemaining === 2 ? 0.22 : 0.28;
      singlePlayerShareCap = Math.min(
        safeDisposablePurse,
        marketMaxCeilingCr,
        roundCr(purse * legendShare + 1.5)
      );
    } else if (snapshot.slotsToMin > 6) {
      // Allow up to 24%-32% of disposable purse for a genuine PRIMARY / high-need starter
      const baseShare = targetTier === "PRIMARY" ? 0.32 : 0.25;
      const disciplineAdj = (personality.ratings.budgetDiscipline - 5) * 0.008;
      const share = Math.max(0.18, baseShare - disciplineAdj);
      singlePlayerShareCap = Math.min(
        safeDisposablePurse,
        marketMaxCeilingCr,
        roundCr(Math.max(profile.marketValuation.minCr, safeDisposablePurse * share))
      );
    } else {
      singlePlayerShareCap = Math.min(safeDisposablePurse, marketMaxCeilingCr);
    }

    const needMultiplier =
      needScore <= 20 ? 0.62 : 0.78 + ((needScore - 20) / 80) * 0.36; // 0.62 - 1.14
    const scarcityMultiplier = 0.94 + (scarcityScore / 100) * 0.16; // 0.94 - 1.10
    const pressureMultiplier =
      budgetPressure === "CRITICAL"
        ? 0.58
        : budgetPressure === "HIGH"
          ? 0.8
          : budgetPressure === "MODERATE"
            ? 0.95
            : 1.06;

    const strategicRaw =
      suitability.estimatedFairValueCr *
      needMultiplier *
      scarcityMultiplier *
      pressureMultiplier *
      mods.riskMultiplier *
      marketInflationFactor;

    let maxStrategicBidCr = roundCr(
      Math.max(
        0,
        Math.min(
          maxAffordableBidCr,
          singlePlayerShareCap,
          roleCoveredCap,
          strategicRaw
        )
      )
    );

    // Never price ourselves out of a needed core role at base price when affordable
    if (needScore >= 50 && maxAffordableBidCr >= baseCr && maxStrategicBidCr < baseCr) {
      maxStrategicBidCr = baseCr;
    }

    return {
      maxAffordableBidCr,
      maxStrategicBidCr,
      mandatoryReserveCr: minAbsoluteReserve,
      roleReserveCr,
      budgetPressure,
    };
  }
}
