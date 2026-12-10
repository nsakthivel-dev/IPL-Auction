import type { AuctionPlayer } from "./types";

export function getOfficialSetCategory(setCode: string): string {
  const code = (setCode || "").toUpperCase();
  if (code.startsWith("LEG-IND")) return "Indian Legends";
  if (code.startsWith("LEG-OVS")) return "Overseas Legends";
  if (code.startsWith("BAT-IND")) return "Indian Batters";
  if (code.startsWith("BAT-OVS")) return "Overseas Batters";
  if (code.startsWith("WK-IND")) return "Indian Wicketkeepers";
  if (code.startsWith("WK-OVS")) return "Overseas Wicketkeepers";
  if (code.startsWith("BAL-IND")) return "Indian Batting All-rounders";
  if (code.startsWith("BAL-OVS")) return "Overseas Batting All-rounders";
  if (code.startsWith("WAL-IND")) return "Indian Bowling All-rounders";
  if (code.startsWith("WAL-OVS")) return "Overseas Bowling All-rounders";
  if (code.startsWith("FAST-IND")) return "Indian Fast Bowlers";
  if (code.startsWith("FAST-OVS")) return "Overseas Fast Bowlers";
  if (code.startsWith("SPIN-IND")) return "Indian Spin Bowlers";
  if (code.startsWith("SPIN-OVS")) return "Overseas Spin Bowlers";
  if (code.startsWith("UBA")) return "Uncapped Batters";
  if (code.startsWith("UAL")) return "Uncapped All-Rounders";
  if (code.startsWith("UWK")) return "Uncapped Wicketkeepers";
  if (code.startsWith("UFA")) return "Uncapped Fast Bowlers";
  if (code.startsWith("USP")) return "Uncapped Spinners";
  if (code.startsWith("BA")) return "Batters";
  if (code.startsWith("AL")) return "All-Rounders";
  if (code.startsWith("WK")) return "Wicketkeepers";
  if (code.startsWith("FA")) return "Fast Bowlers";
  if (code.startsWith("SP")) return "Spinners";
  return "Auction Set";
}

export interface AuctionSetInfo {
  setNo: number;
  setCode: string;
  totalPlayers: number;
  playerIds: string[];
}

export interface ActiveSetProgress {
  setNo: number;
  setCode: string;
  setIndex: number;
  totalSets: number;
  indexInSet: number;
  totalInSet: number;
  isLastInSet: boolean;
  nextSetNo: number | null;
  nextSetCode: string | null;
}

/**
 * Fisher-Yates shuffle in-place on a shallow copy.
 */
function shuffleWithinSet<T>(items: T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Groups registered players by their official setNo (preserving set order from the PDF),
 * shuffles players randomly WITHIN each set, and flattens without ever mixing across sets
 * or introducing duplicates.
 */
export function buildSetOrderedQueue(
  players: AuctionPlayer[],
  rng: () => number = Math.random
): AuctionPlayer[] {
  const seenIds = new Set<string>();
  const bySet = new Map<number, AuctionPlayer[]>();

  for (const player of players) {
    if (!player?.id || seenIds.has(player.id)) continue;
    seenIds.add(player.id);
    const list = bySet.get(player.setNo) ?? [];
    list.push(player);
    bySet.set(player.setNo, list);
  }

  const sortedSetNos = Array.from(bySet.keys()).sort((a, b) => a - b);
  const queue: AuctionPlayer[] = [];

  for (const setNo of sortedSetNos) {
    const group = bySet.get(setNo) ?? [];
    const shuffled = shuffleWithinSet(group, rng);
    queue.push(...shuffled);
  }

  return queue;
}

/**
 * Returns the ordered list of all official auction sets and their player counts.
 */
export function getSetCatalog(players: AuctionPlayer[]): AuctionSetInfo[] {
  const bySet = new Map<number, { setCode: string; playerIds: string[] }>();
  const seenIds = new Set<string>();

  for (const p of players) {
    if (!p?.id || seenIds.has(p.id)) continue;
    seenIds.add(p.id);
    const existing = bySet.get(p.setNo);
    if (existing) {
      existing.playerIds.push(p.id);
    } else {
      bySet.set(p.setNo, { setCode: p.setCode, playerIds: [p.id] });
    }
  }

  return Array.from(bySet.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([setNo, info]) => ({
      setNo,
      setCode: info.setCode,
      totalPlayers: info.playerIds.length,
      playerIds: info.playerIds,
    }));
}

/**
 * Computes progress within the currently active set for a given queue & index.
 */
export function getActiveSetProgress(
  queue: AuctionPlayer[],
  currentIndex: number
): ActiveSetProgress | null {
  if (queue.length === 0) return null;
  const clampedIdx = Math.min(Math.max(0, currentIndex), queue.length - 1);
  const current = queue[clampedIdx];
  if (!current) return null;

  const uniqueSets: Array<{ setNo: number; setCode: string }> = [];
  const seenSets = new Set<number>();
  for (const p of queue) {
    if (!seenSets.has(p.setNo)) {
      seenSets.add(p.setNo);
      uniqueSets.push({ setNo: p.setNo, setCode: p.setCode });
    }
  }

  const setIndex = uniqueSets.findIndex((s) => s.setNo === current.setNo);
  const setPlayers = queue.filter((p) => p.setNo === current.setNo);
  const indexInSet = queue
    .slice(0, clampedIdx + 1)
    .filter((p) => p.setNo === current.setNo).length;

  const isLastInSet =
    clampedIdx < queue.length - 1
      ? queue[clampedIdx + 1].setNo !== current.setNo
      : true;

  const nextSet =
    setIndex >= 0 && setIndex + 1 < uniqueSets.length
      ? uniqueSets[setIndex + 1]
      : null;

  return {
    setNo: current.setNo,
    setCode: current.setCode,
    setIndex: Math.max(0, setIndex),
    totalSets: uniqueSets.length,
    indexInSet,
    totalInSet: setPlayers.length,
    isLastInSet,
    nextSetNo: nextSet?.setNo ?? null,
    nextSetCode: nextSet?.setCode ?? null,
  };
}
