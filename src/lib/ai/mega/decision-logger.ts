import type { MegaPrimaryCategory } from "./player-evaluator";
import type { DepartmentComposition } from "./squad-planner";

export type MegaStrategicDecisionType =
  | "BID_AGGRESSIVELY"
  | "BID_SELECTIVELY"
  | "WAIT"
  | "PASS"
  | "SWITCH_TARGET";

export interface MegaDecisionLogEntry {
  timestamp: number;
  auctionSessionId: string;
  franchiseId: string;
  playerId: string;
  playerName: string;
  playerRole: MegaPrimaryCategory | "LEGEND";
  setNo: number;
  currentSquadSize: number;
  remainingSlots: number;
  remainingPurseCr: number;
  departmentCounts: DepartmentComposition;
  missingRoles: string[];
  targetTier: "PRIMARY" | "BACKUP_1" | "BACKUP_2" | "BACKUP_3" | "POOL";
  playerValuationCr: number;
  maxBidCr: number;
  decision: MegaStrategicDecisionType;
  reasons: string[];
  actualBidCr: number | null;
  nextAction: string;
}

export class MegaDecisionLogger {
  private entries: MegaDecisionLogEntry[] = [];
  private maxEntries: number;
  private enabled: boolean;

  constructor(maxEntries = 2000, enabled = true) {
    this.maxEntries = maxEntries;
    this.enabled = enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  clear(): void {
    this.entries = [];
  }

  log(entry: MegaDecisionLogEntry): void {
    if (!this.enabled) return;
    if (this.entries.length >= this.maxEntries) {
      this.entries.shift();
    }
    this.entries.push(entry);
  }

  getEntries(limit = 200): MegaDecisionLogEntry[] {
    if (limit <= 0) return [];
    return this.entries.slice(-limit);
  }

  getEntriesForFranchise(franchiseId: string, limit = 100): MegaDecisionLogEntry[] {
    return this.entries
      .filter((e) => e.franchiseId === franchiseId)
      .slice(-limit);
  }

  getDecisionCounts(): Record<MegaStrategicDecisionType, number> {
    const counts: Record<MegaStrategicDecisionType, number> = {
      BID_AGGRESSIVELY: 0,
      BID_SELECTIVELY: 0,
      WAIT: 0,
      PASS: 0,
      SWITCH_TARGET: 0,
    };
    for (const e of this.entries) {
      counts[e.decision]++;
    }
    return counts;
  }
}
