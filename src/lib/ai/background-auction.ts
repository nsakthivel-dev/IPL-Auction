import { buildAuthoritativeRuntimeMap, commitAtomicPurchase } from "@/lib/squad-rules";
import type {
  AuctionPlayer,
  Franchise,
  FranchiseRuntimeState,
  PlayerStatistics,
  PurchasedPlayer,
  RetainedPlayer,
} from "@/lib/types";
import { evaluateAllAiFranchises } from "./bidding-engine";
import { MegaAuctionAIController } from "./mega";
import { analyzeFranchiseSquad, type FranchiseSquadAnalysis } from "./squad-analyzer";

export interface BackgroundBidEntry {
  sequence: number;
  teamId: string;
  amountCr: number;
  timestamp: number;
}

export interface BackgroundInitialLotState {
  playerId: string;
  currentBidCr: number | null;
  leaderTeamId: string | null;
  withdrawnTeams: Set<string>;
  initialBids: BackgroundBidEntry[];
}

export interface BackgroundSoldResult {
  player: AuctionPlayer;
  teamId: string;
  priceCr: number;
  lotBids: BackgroundBidEntry[];
}

export interface BackgroundAuctionInput {
  operationId: string;
  franchises: Franchise[];
  retainedPlayers: RetainedPlayer[];
  initialPurchased: PurchasedPlayer[];
  playersToProcess: AuctionPlayer[];
  remainingQueueAfterScope: AuctionPlayer[];
  excludedTeamIds: Set<string>;
  statsMap?: Record<string, PlayerStatistics>;
  round: "initial" | "accelerated";
  auctionType?: "normal" | "mega";
  initialLot?: BackgroundInitialLotState | null;
}

export interface BackgroundAuctionResult {
  operationId: string;
  purchasedPlayers: PurchasedPlayer[];
  soldResults: BackgroundSoldResult[];
  unsoldResults: AuctionPlayer[];
  bidHistoriesByPlayerId: Record<string, BackgroundBidEntry[]>;
  runtimeMap: Record<string, FranchiseRuntimeState>;
}

/**
 * Shared server/client-authoritative AI background auction processor used by:
 * 1. Skip This Player (scope: current player)
 * 2. Skip Set (scope: remaining players in current set)
 * 3. End Auction (scope: all remaining players in auction)
 *
 * Evaluates every player independently using existing franchise personalities,
 * squad analyzer, bid increment rules, and atomic purchase validation.
 */
export function runBackgroundAuction(input: BackgroundAuctionInput): BackgroundAuctionResult {
  const {
    operationId,
    franchises,
    retainedPlayers,
    initialPurchased,
    playersToProcess,
    remainingQueueAfterScope,
    excludedTeamIds,
    statsMap,
    round,
    auctionType = "normal",
    initialLot,
  } = input;

  const isMega = auctionType === "mega";
  const megaController = isMega ? new MegaAuctionAIController() : null;

  let runningPurchased = [...initialPurchased];
  const alreadyPurchasedIds = new Set<string>(runningPurchased.map((p) => p.id));

  let runtimeMap = buildAuthoritativeRuntimeMap(
    franchises,
    retainedPlayers,
    runningPurchased
  );
  const analysesCache: Record<string, FranchiseSquadAnalysis> = {};
  for (const [tid, rt] of Object.entries(runtimeMap)) {
    analysesCache[tid] = analyzeFranchiseSquad(rt, statsMap);
  }

  const soldResults: BackgroundSoldResult[] = [];
  const unsoldResults: AuctionPlayer[] = [];
  const bidHistoriesByPlayerId: Record<string, BackgroundBidEntry[]> = {};

  for (let idx = 0; idx < playersToProcess.length; idx++) {
    const player = playersToProcess[idx];
    if (!player || alreadyPurchasedIds.has(player.id)) {
      continue;
    }

    const remainingPool = [
      ...playersToProcess.slice(idx + 1),
      ...remainingQueueAfterScope,
    ];

    const matchesInitialLot = Boolean(initialLot && initialLot.playerId === player.id);
    let currentBid: number | null = matchesInitialLot ? initialLot!.currentBidCr : null;
    let leader: string | null = matchesInitialLot ? initialLot!.leaderTeamId : null;
    const withdrawn = new Set<string>(
      matchesInitialLot ? initialLot!.withdrawnTeams : excludedTeamIds
    );
    for (const ex of excludedTeamIds) {
      withdrawn.add(ex);
    }
    const lotBids: BackgroundBidEntry[] = matchesInitialLot
      ? [...initialLot!.initialBids]
      : [];

    for (let step = 0; step < 75; step++) {
      const res = isMega && megaController
        ? megaController.evaluateLiveStep(
            runtimeMap,
            "",
            player,
            remainingPool,
            currentBid,
            leader,
            withdrawn,
            statsMap,
            undefined,
            excludedTeamIds
          )
        : evaluateAllAiFranchises(
            runtimeMap,
            "",
            player,
            remainingPool,
            currentBid,
            leader,
            withdrawn,
            statsMap,
            analysesCache,
            undefined,
            excludedTeamIds
          );
      for (const w of res.newlyWithdrawn) {
        withdrawn.add(w.teamId);
      }
      if (!res.winningBid) break;
      currentBid = res.winningBid.amountCr;
      leader = res.winningBid.teamId;
      lotBids.push({
        sequence: lotBids.length + 1,
        teamId: leader,
        amountCr: currentBid,
        timestamp: Date.now(),
      });
    }

    if (leader && currentBid !== null) {
      const commit = commitAtomicPurchase(
        franchises,
        retainedPlayers,
        runningPurchased,
        player,
        leader,
        currentBid,
        round,
        auctionType
      );
      if (commit.ok) {
        runningPurchased = commit.purchasedPlayers;
        alreadyPurchasedIds.add(player.id);
        runtimeMap = buildAuthoritativeRuntimeMap(
          franchises,
          retainedPlayers,
          runningPurchased
        );
        if (runtimeMap[leader]) {
          analysesCache[leader] = analyzeFranchiseSquad(runtimeMap[leader], statsMap);
        }
        if (isMega && megaController) {
          megaController.onPlayerSold(player, leader, currentBid, runtimeMap);
        }
        soldResults.push({
          player,
          teamId: leader,
          priceCr: currentBid,
          lotBids,
        });
        bidHistoriesByPlayerId[player.id] = lotBids;
        continue;
      }
    }

    if (isMega && megaController) {
      megaController.onPlayerUnsold(player, runtimeMap);
    }
    unsoldResults.push(player);
  }

  return {
    operationId,
    purchasedPlayers: runningPurchased,
    soldResults,
    unsoldResults,
    bidHistoriesByPlayerId,
    runtimeMap,
  };
}
