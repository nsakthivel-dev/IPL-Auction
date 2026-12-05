import { roundCr } from "@/lib/auction-engine";
import type { AuctionPlayer, FranchiseRuntimeState } from "@/lib/types";
import type { FranchiseSquadAnalysis } from "./squad-analyzer";

const DEFAULT_MIN_BASE_PRICE_CR = 0.3; // ₹30 L
const MIN_SQUAD_TARGET = 18;

export interface FranchisePursePlan {
  teamId: string;
  initialPurseCr: number;
  remainingPurseCr: number;
  totalSpentCr: number;
  purchasedCount: number;
  availableSlots: number;
  overseasSlots: number;
  reservedBudgetCr: number;
  deployablePurseCr: number;
  financialPressure: number; // 0.0 (abundant) to 1.0 (tight)
  priorityBudgetCr: number;
  backupBudgetCr: number;
  finalRoundBudgetCr: number;
  maxAffordableBidCr: number;
}

/**
 * Computes a dynamic single-purse financial plan (no fixed role budgets)
 * that recalculates minimum squad-completion reserve and financial pressure
 * after every auction event.
 */
export function buildFranchisePursePlan(
  state: FranchiseRuntimeState,
  analysis: FranchiseSquadAnalysis,
  remainingPool?: AuctionPlayer[]
): FranchisePursePlan {
  // Determine lowest available base price in the remaining pool (if available)
  let minPoolBaseCr = DEFAULT_MIN_BASE_PRICE_CR;
  if (remainingPool && remainingPool.length > 0) {
    const eligiblePool =
      state.overseasSlots <= 0
        ? remainingPool.filter((p) => !p.isOverseas)
        : remainingPool;
    if (eligiblePool.length > 0) {
      minPoolBaseCr = Math.min(...eligiblePool.map((p) => p.reservePriceCr));
    }
  }
  minPoolBaseCr = Math.max(DEFAULT_MIN_BASE_PRICE_CR, minPoolBaseCr);

  const minSlotsNeeded = Math.max(0, MIN_SQUAD_TARGET - state.totalPlayers);
  const minCompletionReserve = roundCr(minSlotsNeeded * minPoolBaseCr);

  // Small buffer for remaining open slots beyond minimum 18
  const extraSlots = Math.max(0, state.availableSlots - minSlotsNeeded);
  const finalRoundBuffer = roundCr(
    Math.min(state.purseRemainingCr * 0.1, extraSlots * 0.25)
  );
  const finalRoundBudgetCr = roundCr(minCompletionReserve + finalRoundBuffer);

  const deployablePurseCr = Math.max(
    0,
    roundCr(state.purseRemainingCr - finalRoundBudgetCr)
  );

  // Dynamic financial pressure based on deployable purse per remaining critical/important need
  const activeNeedCount = Math.max(
    1,
    analysis.criticalWeaknesses.length * 1.5 + analysis.importantWeaknesses.length
  );
  const avgPerNeedCr = deployablePurseCr / activeNeedCount;
  const financialPressure = Math.max(
    0,
    Math.min(1, Number((1 - avgPerNeedCr / 10).toFixed(2)))
  );

  // Flexible overall-purse deployment ceiling (not a role budget)
  const priorityBudgetCr = deployablePurseCr;
  const backupBudgetCr = roundCr(deployablePurseCr * 0.65);

  // Max affordable for any single player must always protect minimum squad completion
  const slotsNeededAfterOne = Math.max(0, MIN_SQUAD_TARGET - (state.totalPlayers + 1));
  const reservedAfterOne = roundCr(slotsNeededAfterOne * minPoolBaseCr);
  const maxAffordableBidCr = Math.max(
    0,
    roundCr(state.purseRemainingCr - reservedAfterOne)
  );

  return {
    teamId: state.franchise.shortName,
    initialPurseCr: state.franchise.purseTotalCr,
    remainingPurseCr: state.purseRemainingCr,
    totalSpentCr: state.purseSpentCr,
    purchasedCount: state.purchased.length,
    availableSlots: state.availableSlots,
    overseasSlots: state.overseasSlots,
    reservedBudgetCr: minCompletionReserve,
    deployablePurseCr,
    financialPressure,
    priorityBudgetCr,
    backupBudgetCr,
    finalRoundBudgetCr,
    maxAffordableBidCr,
  };
}
