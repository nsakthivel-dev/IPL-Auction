import { roundCr } from "@/lib/auction-engine";
import type { FranchiseRuntimeState } from "@/lib/types";
import type { FranchiseSquadAnalysis } from "./squad-analyzer";

const MIN_BASE_PRICE_CR = 0.3; // ₹30 L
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
  priorityBudgetCr: number;
  backupBudgetCr: number;
  finalRoundBudgetCr: number;
  maxAffordableBidCr: number;
}

/**
 * Computes a three-bucket strategic spending plan (Priority / Backup / Final-Round)
 * without dividing purse equally across slots, while protecting minimum squad completion.
 */
export function buildFranchisePursePlan(
  state: FranchiseRuntimeState,
  analysis: FranchiseSquadAnalysis
): FranchisePursePlan {
  const minSlotsNeeded = Math.max(0, MIN_SQUAD_TARGET - state.totalPlayers);
  const minCompletionReserve = roundCr(minSlotsNeeded * MIN_BASE_PRICE_CR);

  // Also keep a small buffer for remaining open slots beyond minimum 18
  const extraSlots = Math.max(0, state.availableSlots - minSlotsNeeded);
  const finalRoundBuffer = roundCr(Math.min(state.purseRemainingCr * 0.12, extraSlots * 0.25));
  const finalRoundBudgetCr = roundCr(minCompletionReserve + finalRoundBuffer);

  const deployable = Math.max(0, roundCr(state.purseRemainingCr - finalRoundBudgetCr));

  // Allocate deployable funds dynamically based on critical/important weakness count
  const criticalCount = analysis.criticalWeaknesses.length;
  const importantCount = analysis.importantWeaknesses.length;
  const priorityShare =
    criticalCount >= 2 ? 0.68 : criticalCount === 1 || importantCount >= 2 ? 0.55 : 0.38;

  const priorityBudgetCr = roundCr(deployable * priorityShare);
  const backupBudgetCr = roundCr(deployable - priorityBudgetCr);

  // Max affordable for any single player must still leave ₹30L per remaining min-squad slot
  const slotsNeededAfterOne = Math.max(0, MIN_SQUAD_TARGET - (state.totalPlayers + 1));
  const reservedAfterOne = roundCr(slotsNeededAfterOne * MIN_BASE_PRICE_CR);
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
    priorityBudgetCr,
    backupBudgetCr,
    finalRoundBudgetCr,
    maxAffordableBidCr,
  };
}
