"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw, Sparkles } from "lucide-react";
import {
  buildFranchiseRuntimeMap,
  formatCr,
  roundCr,
} from "@/lib/auction-engine";
import { validatePurchase } from "@/lib/squad-rules";
import {
  evaluateAllAiFranchises,
} from "@/lib/ai/bidding-engine";
import {
  evaluateMegaAiFranchises,
  megaAuctionAIController,
} from "@/lib/ai/mega";
import { runBackgroundAuction } from "@/lib/ai/background-auction";
import { analyzeFranchiseSquad } from "@/lib/ai/squad-analyzer";
import { playBidSound, playGavelSound } from "@/lib/ai/sound";
import {
  applyUserBid,
  createInitialLotState,
  getFranchiseLotStatuses,
  type AuctionFeedItem,
  type AuctionStatePhase,
  type LotMachineState,
} from "@/lib/ai/state-machine";
import type {
  PublicRoomSnapshot,
  RemainingSetPlayer,
  SoldPlayerBidEntry,
} from "@/lib/multiplayer/types";
import type {
  AuctionPlayer,
  FranchiseRuntimeState,
  PlayerStatistics,
  PurchasedPlayer,
} from "@/lib/types";
import type { SoloLotSnapshot } from "@/lib/solo-session";
import type { InspectablePlayer } from "./PlayerAnalyticsModal";
import { MultiplayerAuctionFloor } from "./multiplayer/MultiplayerAuctionFloor";

interface Props {
  userTeamId: string;
  auctionType?: "normal" | "mega";
  runtimeMap: Record<string, FranchiseRuntimeState>;
  statsMap: Record<string, PlayerStatistics>;
  auctionStarted: boolean;
  totalRegisteredPlayers: number;
  auctionQueue: AuctionPlayer[];
  currentIndex: number;
  unsoldPool: AuctionPlayer[];
  purchasedPlayers: PurchasedPlayer[];
  round: "initial" | "accelerated";
  initialLotSnapshot?: SoloLotSnapshot;
  onLotSnapshotChange?: (snap: SoloLotSnapshot) => void;
  onStartAuction: () => void;
  onPlayerSold: (player: AuctionPlayer, teamId: string, priceCr: number) => void;
  onPlayerUnsold: (player: AuctionPlayer) => void;
  onAdvanceLot: () => void;
  onBatchResolve: (
    sold: Array<{ player: AuctionPlayer; teamId: string; priceCr: number }>,
    unsold: AuctionPlayer[]
  ) => void;
  onStartAcceleratedRound: () => void;
  onResetAuction: () => void;
  onEndAuction?: () => void;
  onInspectPlayer: (p: InspectablePlayer) => void;
}

function getPhaseDurationMs(phase: AuctionStatePhase): number {
  switch (phase) {
    case "PLAYER_INTRODUCTION":
      return 5000;
    case "OPEN_FOR_BIDDING":
      return 10000;
    case "BID_UPDATE":
      return 8000;
    case "GOING_ONCE":
      return 3000;
    case "GOING_TWICE":
      return 3000;
    case "FINAL_CALL":
      return 3000;
    default:
      return 0;
  }
}

export function AuctionFloor({
  userTeamId,
  auctionType = "normal",
  runtimeMap,
  statsMap,
  auctionStarted,
  auctionQueue,
  currentIndex,
  unsoldPool,
  purchasedPlayers,
  round,
  initialLotSnapshot,
  onLotSnapshotChange,
  onStartAuction,
  onPlayerSold,
  onPlayerUnsold,
  onAdvanceLot,
  onBatchResolve,
  onStartAcceleratedRound,
  onEndAuction,
  onInspectPlayer,
}: Props) {
  const currentPlayer = auctionStarted ? auctionQueue[currentIndex] || null : null;
  const remainingPool = useMemo(
    () => auctionQueue.slice(currentIndex + 1),
    [auctionQueue, currentIndex]
  );

  const hasMatchingSnapshot = Boolean(
    auctionStarted &&
      currentPlayer &&
      initialLotSnapshot?.lot.player?.id === currentPlayer.id
  );

  const [lot, setLot] = useState<LotMachineState>(() =>
    hasMatchingSnapshot && initialLotSnapshot
      ? initialLotSnapshot.lot
      : createInitialLotState(currentPlayer)
  );
  const [feed, setFeed] = useState<AuctionFeedItem[]>(() =>
    hasMatchingSnapshot && initialLotSnapshot ? initialLotSnapshot.feed : []
  );
  const [isPaused, setIsPaused] = useState<boolean>(() =>
    hasMatchingSnapshot && initialLotSnapshot ? initialLotSnapshot.isPaused : false
  );
  const [countdownMs, setCountdownMs] = useState<number>(() => {
    if (!hasMatchingSnapshot || !initialLotSnapshot) return 0;
    if (initialLotSnapshot.isPaused) return initialLotSnapshot.countdownMs;
    if (typeof initialLotSnapshot.deadlineAt === "number") {
      return Math.max(300, initialLotSnapshot.deadlineAt - Date.now());
    }
    return Math.max(300, initialLotSnapshot.countdownMs);
  });
  const [phaseDurationMs, setPhaseDurationMs] = useState<number>(() =>
    hasMatchingSnapshot && initialLotSnapshot ? initialLotSnapshot.phaseDurationMs : 0
  );
  const [aiNextCheckMs, setAiNextCheckMs] = useState<number>(0);
  const [currentLotBids, setCurrentLotBids] = useState<SoldPlayerBidEntry[]>([]);
  const [soldBidHistories, setSoldBidHistories] = useState<Record<string, SoldPlayerBidEntry[]>>({});
  const [floorError, setFloorError] = useState<string | null>(null);
  const isProcessingActionRef = useRef<boolean>(false);

  const resolvedLotIdRef = useRef<string | null>(
    hasMatchingSnapshot && initialLotSnapshot?.lot.resolved && currentPlayer
      ? currentPlayer.id
      : null
  );
  const skipFirstResetRef = useRef<boolean>(hasMatchingSnapshot);

  const analysesCache = useMemo(() => {
    const map: Record<string, ReturnType<typeof analyzeFranchiseSquad>> = {};
    for (const [tid, st] of Object.entries(runtimeMap)) {
      map[tid] = analyzeFranchiseSquad(st, statsMap);
    }
    return map;
  }, [runtimeMap, statsMap]);

  const appendFeed = useCallback(
    (item: Omit<AuctionFeedItem, "id" | "timestamp">) => {
      setFeed((prev) => [
        { ...item, id: `${Date.now()}-${Math.random()}`, timestamp: Date.now() },
        ...prev.slice(0, 79),
      ]);
    },
    []
  );

  // Reset lot when currentPlayer changes or auction starts
  useEffect(() => {
    if (skipFirstResetRef.current) {
      skipFirstResetRef.current = false;
      return;
    }
    resolvedLotIdRef.current = null;
    setCurrentLotBids([]);
    if (!auctionStarted || !currentPlayer) {
      setLot(createInitialLotState(null));
      setFeed([]);
      setCountdownMs(0);
      setPhaseDurationMs(0);
      return;
    }
    const initLot = createInitialLotState(currentPlayer);
    const dur = getPhaseDurationMs(initLot.phase);
    setLot(initLot);
    setCountdownMs(dur);
    setPhaseDurationMs(dur);
    setAiNextCheckMs(0);
    setFeed([
      {
        id: `${Date.now()}-intro`,
        type: "INTRO",
        message: `SET ${currentPlayer.setNo} • ${currentPlayer.setCode}: ${currentPlayer.name} (${currentPlayer.role}) • Base ${formatCr(
          currentPlayer.reservePriceCr
        )}`,
        timestamp: Date.now(),
      },
    ]);
  }, [auctionStarted, currentPlayer?.id, currentIndex, round]);

  // Report live lot/timer/feed snapshot to parent session storage
  useEffect(() => {
    if (!auctionStarted || !onLotSnapshotChange) return;
    onLotSnapshotChange({
      lot,
      countdownMs,
      phaseDurationMs,
      deadlineAt: isPaused ? undefined : Date.now() + countdownMs,
      feed: feed.slice(0, 50),
      isPaused,
    });
  }, [auctionStarted, lot, countdownMs, phaseDurationMs, feed, isPaused, onLotSnapshotChange]);

  const lotStatuses = useMemo(
    () =>
      getFranchiseLotStatuses(
        runtimeMap,
        userTeamId,
        currentPlayer,
        lot.currentBidCr,
        lot.leaderTeamId,
        lot.teamBids,
        new Set(lot.withdrawnTeams),
        lot.withdrawnReasons,
        auctionType
      ),
    [
      runtimeMap,
      userTeamId,
      currentPlayer,
      lot.currentBidCr,
      lot.leaderTeamId,
      lot.teamBids,
      lot.withdrawnTeams,
      lot.withdrawnReasons,
    ]
  );

  const finalizeLot = useCallback(
    (finalLot: LotMachineState, bidsForLot?: SoldPlayerBidEntry[]) => {
      if (!finalLot.player || resolvedLotIdRef.current === finalLot.player.id) return;

      if (finalLot.leaderTeamId && finalLot.currentBidCr !== null) {
        const winTeam = finalLot.leaderTeamId;
        const winPrice = finalLot.currentBidCr;
        const winState = runtimeMap[winTeam];

        const check = winState
          ? validatePurchase(winState, finalLot.player, winPrice, undefined, auctionType)
          : { allowed: false, reason: "Unknown franchise" };

        if (!check.allowed) {
          appendFeed({
            type: "WITHDRAW",
            teamId: winTeam,
            message: `${winTeam} ineligible for purchase (${check.reason})`,
          });
          const dur = getPhaseDurationMs("OPEN_FOR_BIDDING");
          setCountdownMs(dur);
          setPhaseDurationMs(dur);
          setLot((prev) => ({
            ...prev,
            phase: "OPEN_FOR_BIDDING",
            leaderTeamId: null,
            currentBidCr: null,
            withdrawnTeams: Array.from(new Set([...prev.withdrawnTeams, winTeam])),
            withdrawnReasons: {
              ...prev.withdrawnReasons,
              [winTeam]: check.reason || "Ineligible",
            },
          }));
          return;
        }

        resolvedLotIdRef.current = finalLot.player.id;
        const finalHistory = bidsForLot ?? currentLotBids;
        setSoldBidHistories((prev) => ({
          ...prev,
          [finalLot.player!.id]: finalHistory,
        }));
        setCountdownMs(0);
        setLot((prev) => ({
          ...finalLot,
          phase: "SOLD",
          resolved: true,
        }));
        playGavelSound(true, true);
        appendFeed({
          type: "SOLD",
          teamId: winTeam,
          amountCr: winPrice,
          message: `Player sold to ${winTeam} for ${formatCr(winPrice)}.`,
        });
        if (auctionType === "mega") {
          megaAuctionAIController.onPlayerSold(finalLot.player, winTeam, winPrice, runtimeMap);
        }
        onPlayerSold(finalLot.player, winTeam, winPrice);
      } else {
        resolvedLotIdRef.current = finalLot.player.id;
        setCountdownMs(0);
        setLot((prev) => ({ ...finalLot, phase: "UNSOLD", resolved: true }));
        playGavelSound(true, false);
        appendFeed({
          type: "UNSOLD",
          message: `${finalLot.player.name} goes UNSOLD.`,
        });
        if (auctionType === "mega") {
          megaAuctionAIController.onPlayerUnsold(finalLot.player, runtimeMap);
        }
        onPlayerUnsold(finalLot.player);
      }
    },
    [runtimeMap, currentLotBids, appendFeed, onPlayerSold, onPlayerUnsold]
  );

  // Advance to next player automatically after SOLD/UNSOLD overlay
  useEffect(() => {
    if (!auctionStarted || !lot.resolved || isPaused) return;
    if (lot.phase !== "SOLD" && lot.phase !== "UNSOLD") return;

    const timer = setTimeout(() => {
      onAdvanceLot();
    }, 1500);
    return () => clearTimeout(timer);
  }, [auctionStarted, lot.resolved, lot.phase, isPaused, onAdvanceLot]);

  // Async background preparation for Mega Auction AI before live bidding
  useEffect(() => {
    if (auctionType !== "mega" || !auctionStarted || auctionQueue.length === 0) return;
    const franchises = Object.values(runtimeMap).map((s) => s.franchise);
    void megaAuctionAIController.prepareAsync(
      franchises,
      auctionQueue,
      statsMap,
      new Set([userTeamId])
    );
  }, [auctionType, auctionStarted, auctionQueue, runtimeMap, statsMap, userTeamId]);

  const runAiStep = useCallback(
    (advanceOnNoBid: boolean): boolean => {
      if (!auctionStarted || isPaused || !lot.player || lot.resolved) return false;

      let res: ReturnType<typeof evaluateAllAiFranchises>;
      try {
        res =
          auctionType === "mega"
            ? evaluateMegaAiFranchises(
                runtimeMap,
                userTeamId,
                lot.player,
                remainingPool,
                lot.currentBidCr,
                lot.leaderTeamId,
                new Set(lot.withdrawnTeams),
                statsMap,
                lot.phase
              )
            : evaluateAllAiFranchises(
                runtimeMap,
                userTeamId,
                lot.player,
                remainingPool,
                lot.currentBidCr,
                lot.leaderTeamId,
                new Set(lot.withdrawnTeams),
                statsMap,
                analysesCache,
                lot.phase
              );
        setFloorError(null);
      } catch (err: any) {
        setFloorError(
          `AI evaluation interrupted (${err?.message || "recoverable error"}). Safely advancing lot.`
        );
        res = { winningBid: null, newlyWithdrawn: [], waitingTeams: [], decisions: {} };
      }

      const newReasons: Record<string, string> = {};
      if (res.newlyWithdrawn.length > 0) {
        for (const w of res.newlyWithdrawn) {
          newReasons[w.teamId] = "Withdrew";
          appendFeed({
            type: "WITHDRAW",
            teamId: w.teamId,
            message: `${w.teamId} withdrew.`,
          });
        }
      }

      if (res.winningBid) {
        const { teamId, amountCr } = res.winningBid;
        const inc =
          lot.currentBidCr === null ? amountCr : roundCr(amountCr - lot.currentBidCr);
        const isOpening = lot.currentBidCr === null;
        playBidSound(true);
        appendFeed({
          type: "BID",
          teamId,
          amountCr,
          incrementCr: inc,
          message: `${teamId} ${isOpening ? "opened at" : "raised to"} ${formatCr(
            amountCr
          )}`,
        });
        setCurrentLotBids((prev) => [
          ...prev,
          {
            sequence: prev.length + 1,
            teamId,
            amountCr,
            timestamp: Date.now(),
          },
        ]);
        const dur = getPhaseDurationMs("BID_UPDATE");
        setCountdownMs(dur);
        setPhaseDurationMs(dur);
        setAiNextCheckMs(Math.max(250, Math.round(res.winningBid.delayMs * 0.55)));
        setLot((prev) => ({
          ...prev,
          phase: "BID_UPDATE",
          currentBidCr: amountCr,
          leaderTeamId: teamId,
          teamBids: { ...prev.teamBids, [teamId]: amountCr },
          bidCount: prev.bidCount + 1,
          withdrawnTeams: Array.from(
            new Set([...prev.withdrawnTeams, ...res.newlyWithdrawn.map((w) => w.teamId)])
          ),
          withdrawnReasons: { ...prev.withdrawnReasons, ...newReasons },
        }));
        return true;
      }

      if (advanceOnNoBid) {
        if (!lot.leaderTeamId) {
          const nextLot = {
            ...lot,
            withdrawnTeams: Array.from(
              new Set([...lot.withdrawnTeams, ...res.newlyWithdrawn.map((w) => w.teamId)])
            ),
            withdrawnReasons: { ...lot.withdrawnReasons, ...newReasons },
          };
          finalizeLot(nextLot);
          return false;
        }
        appendFeed({
          type: "GOING_ONCE",
          teamId: lot.leaderTeamId ?? undefined,
          message: `Going once${lot.leaderTeamId ? ` to ${lot.leaderTeamId}` : ""}...`,
        });
        const dur = getPhaseDurationMs("GOING_ONCE");
        setCountdownMs(dur);
        setPhaseDurationMs(dur);
        setLot((prev) => ({
          ...prev,
          phase: "GOING_ONCE",
          withdrawnTeams: Array.from(
            new Set([...prev.withdrawnTeams, ...res.newlyWithdrawn.map((w) => w.teamId)])
          ),
          withdrawnReasons: { ...prev.withdrawnReasons, ...newReasons },
        }));
      } else if (res.newlyWithdrawn.length > 0) {
        setLot((prev) => ({
          ...prev,
          withdrawnTeams: Array.from(
            new Set([...prev.withdrawnTeams, ...res.newlyWithdrawn.map((w) => w.teamId)])
          ),
          withdrawnReasons: { ...prev.withdrawnReasons, ...newReasons },
        }));
      }
      return false;
    },
    [
      auctionStarted,
      isPaused,
      lot,
      runtimeMap,
      userTeamId,
      remainingPool,
      statsMap,
      analysesCache,
      appendFeed,
      finalizeLot,
    ]
  );

  // Live 100ms countdown & state-machine ticker (freezes completely when paused or before start)
  useEffect(() => {
    if (!auctionStarted || !currentPlayer || isPaused || lot.resolved) return;

    const tick = setInterval(() => {
      setCountdownMs((prev) => (prev > 100 ? prev - 100 : 0));
      setAiNextCheckMs((prev) => (prev > 100 ? prev - 100 : 0));
    }, 100);

    return () => clearInterval(tick);
  }, [auctionStarted, currentPlayer, isPaused, lot.resolved, lot.phase]);

  // Handle AI check during bidding & phase transitions when countdown reaches 0
  useEffect(() => {
    if (!auctionStarted || !currentPlayer || isPaused || lot.resolved) return;

    if (
      (lot.phase === "OPEN_FOR_BIDDING" || lot.phase === "BID_UPDATE") &&
      aiNextCheckMs === 0 &&
      countdownMs > 0 &&
      countdownMs <= phaseDurationMs - 800
    ) {
      const bidPlaced = runAiStep(false);
      if (!bidPlaced) {
        setAiNextCheckMs(1100);
      }
      return;
    }

    if (countdownMs > 0) return;

    if (lot.phase === "PLAYER_INTRODUCTION" || lot.phase === "COUNTDOWN") {
      const dur = getPhaseDurationMs("OPEN_FOR_BIDDING");
      setCountdownMs(dur);
      setPhaseDurationMs(dur);
      setAiNextCheckMs(750);
      setLot((prev) => ({ ...prev, phase: "OPEN_FOR_BIDDING" }));
      return;
    }

    if (lot.phase === "OPEN_FOR_BIDDING" || lot.phase === "BID_UPDATE") {
      runAiStep(true);
      return;
    }

    if (lot.phase === "GOING_ONCE") {
      const lateBid = runAiStep(false);
      if (lateBid) return;
      appendFeed({
        type: "GOING_TWICE",
        teamId: lot.leaderTeamId ?? undefined,
        message: `Going twice${lot.leaderTeamId ? ` to ${lot.leaderTeamId}` : ""}...`,
      });
      const dur = getPhaseDurationMs("GOING_TWICE");
      setCountdownMs(dur);
      setPhaseDurationMs(dur);
      setLot((prev) => ({ ...prev, phase: "GOING_TWICE" }));
      return;
    }

    if (lot.phase === "GOING_TWICE") {
      const lastSecondBid = runAiStep(false);
      if (lastSecondBid) return;
      appendFeed({
        type: "FINAL_CALL",
        teamId: lot.leaderTeamId ?? undefined,
        message: `Final call${
          lot.leaderTeamId ? ` — ${lot.leaderTeamId} at ${formatCr(lot.currentBidCr!)}` : ""
        }...`,
      });
      const dur = getPhaseDurationMs("FINAL_CALL");
      setCountdownMs(dur);
      setPhaseDurationMs(dur);
      setLot((prev) => ({ ...prev, phase: "FINAL_CALL" }));
      return;
    }

    if (lot.phase === "FINAL_CALL") {
      finalizeLot(lot);
    }
  }, [
    auctionStarted,
    currentPlayer,
    isPaused,
    lot,
    countdownMs,
    phaseDurationMs,
    aiNextCheckMs,
    runAiStep,
    appendFeed,
    finalizeLot,
  ]);

  const userState = runtimeMap[userTeamId];

  const handleUserBid = () => {
    if (!userState || !auctionStarted || isPaused) return;
    const res = applyUserBid(lot, userState, userTeamId, {
      isPaused,
      auctionStarted,
      auctionType,
    });
    if (!res.ok) return;

    const isOpening = lot.currentBidCr === null;
    playBidSound(true);
    appendFeed({
      type: "BID",
      teamId: userTeamId,
      amountCr: res.amountCr,
      incrementCr: res.incrementCr,
      message: `${userTeamId} ${isOpening ? "opened at" : "raised to"} ${formatCr(
        res.amountCr
      )}`,
    });
    setCurrentLotBids((prev) => [
      ...prev,
      {
        sequence: prev.length + 1,
        teamId: userTeamId,
        amountCr: res.amountCr,
        timestamp: Date.now(),
      },
    ]);
    const dur = getPhaseDurationMs("BID_UPDATE");
    setCountdownMs(dur);
    setPhaseDurationMs(dur);
    setAiNextCheckMs(1000);
    setLot(res.nextLot);
  };

  const handleUserWithdraw = () => {
    if (
      !auctionStarted ||
      isPaused ||
      !currentPlayer ||
      lot.resolved ||
      lot.withdrawnTeams.includes(userTeamId)
    ) {
      return;
    }
    appendFeed({
      type: "WITHDRAW",
      teamId: userTeamId,
      message: `${userTeamId} withdrew.`,
    });
    setLot((prev) => ({
      ...prev,
      phase:
        prev.phase === "PLAYER_INTRODUCTION" || prev.phase === "COUNTDOWN"
          ? "OPEN_FOR_BIDDING"
          : prev.phase,
      withdrawnTeams: [...prev.withdrawnTeams, userTeamId],
      withdrawnReasons: { ...prev.withdrawnReasons, [userTeamId]: "Withdrew manually" },
    }));
  };

  const handleSkipPlayer = () => {
    if (
      isProcessingActionRef.current ||
      !auctionStarted ||
      isPaused ||
      !currentPlayer ||
      lot.resolved ||
      lot.leaderTeamId === userTeamId ||
      lot.withdrawnTeams.includes(userTeamId)
    ) {
      return;
    }

    isProcessingActionRef.current = true;
    try {
      const baseFranchises = Object.values(runtimeMap).map((s) => s.franchise);
      const baseRetained = Object.values(runtimeMap).flatMap((s) => s.retained);
      const withdrawnWithUser = new Set<string>([...lot.withdrawnTeams, userTeamId]);

      const bgResult = runBackgroundAuction({
        operationId: crypto.randomUUID(),
        franchises: baseFranchises,
        retainedPlayers: baseRetained,
        initialPurchased: purchasedPlayers,
        playersToProcess: [currentPlayer],
        remainingQueueAfterScope: remainingPool,
        excludedTeamIds: new Set([userTeamId]),
        statsMap: statsMap,
        round,
        auctionType,
        initialLot: {
          playerId: currentPlayer.id,
          currentBidCr: lot.currentBidCr,
          leaderTeamId: lot.leaderTeamId,
          withdrawnTeams: withdrawnWithUser,
          initialBids: [...currentLotBids],
        },
      });

      const sold = bgResult.soldResults[0];
      const nextBids = sold ? sold.lotBids : [...currentLotBids];
      const teamBids = { ...lot.teamBids };
      for (const b of nextBids) {
        teamBids[b.teamId] = Math.max(teamBids[b.teamId] ?? 0, b.amountCr);
      }

      const resolvedLot: LotMachineState = {
        ...lot,
        currentBidCr: sold ? sold.priceCr : null,
        leaderTeamId: sold ? sold.teamId : null,
        teamBids,
        bidCount: nextBids.length,
        withdrawnTeams: Array.from(withdrawnWithUser),
        withdrawnReasons: { ...lot.withdrawnReasons, [userTeamId]: "Skipped" },
      };
      setFloorError(null);
      finalizeLot(resolvedLot, nextBids);
    } catch (err: any) {
      setFloorError(`Skip Player failed safely: ${err?.message || "Unexpected error"}`);
    } finally {
      isProcessingActionRef.current = false;
    }
  };

  const handleSkipSet = () => {
    if (isProcessingActionRef.current || !currentPlayer || !auctionStarted || isPaused) return;
    let count = 0;
    for (let i = currentIndex; i < auctionQueue.length; i++) {
      if (auctionQueue[i].setNo !== currentPlayer.setNo) break;
      count++;
    }
    if (count === 0) return;

    isProcessingActionRef.current = true;
    try {
      const slice = auctionQueue.slice(currentIndex, currentIndex + count);
      const remainingAfterSet = auctionQueue.slice(currentIndex + count);
      const baseFranchises = Object.values(runtimeMap).map((s) => s.franchise);
      const baseRetained = Object.values(runtimeMap).flatMap((s) => s.retained);

      const bgResult = runBackgroundAuction({
        operationId: crypto.randomUUID(),
        franchises: baseFranchises,
        retainedPlayers: baseRetained,
        initialPurchased: purchasedPlayers,
        playersToProcess: slice,
        remainingQueueAfterScope: remainingAfterSet,
        excludedTeamIds: new Set([userTeamId]),
        statsMap,
        round,
        auctionType,
        initialLot:
          !lot.resolved && lot.player
            ? {
                playerId: lot.player.id,
                currentBidCr: lot.currentBidCr,
                leaderTeamId: lot.leaderTeamId,
                withdrawnTeams: new Set([...lot.withdrawnTeams, userTeamId]),
                initialBids: [...currentLotBids],
              }
            : null,
      });

      const soldBatch = bgResult.soldResults.map((s) => ({
        player: s.player,
        teamId: s.teamId,
        priceCr: s.priceCr,
      }));
      setFloorError(null);
      onBatchResolve(soldBatch, bgResult.unsoldResults);
    } catch (err: any) {
      setFloorError(`Skip Set failed safely: ${err?.message || "Unexpected error"}`);
    } finally {
      isProcessingActionRef.current = false;
    }
  };

  const remainingSetPlayers: RemainingSetPlayer[] = useMemo(() => {
    if (!currentPlayer) return [];
    const processedIds = new Set<string>([
      ...purchasedPlayers.map((p) => p.id),
      ...unsoldPool.map((p) => p.id),
    ]);
    const list: RemainingSetPlayer[] = [];
    for (let i = currentIndex + 1; i < auctionQueue.length; i++) {
      const p = auctionQueue[i];
      if (!p || p.setNo !== currentPlayer.setNo || processedIds.has(p.id)) continue;
      list.push({
        id: p.id,
        name: p.name,
        role: p.role,
        country: p.country,
        isOverseas: p.isOverseas,
        reservePriceCr: p.reservePriceCr,
        photoPath: p.photoPath || "/assets/players/placeholder.svg",
        setNo: p.setNo,
        setCode: p.setCode,
      });
    }
    list.sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }, [currentPlayer, currentIndex, auctionQueue, purchasedPlayers, unsoldPool]);

  const initialPreviewPlayer = !auctionStarted ? auctionQueue[0] ?? null : null;

  const soloSnapshot: PublicRoomSnapshot = useMemo(() => {
    const bots = Object.keys(runtimeMap)
      .filter((fid) => fid !== userTeamId)
      .map((fid) => ({ franchiseId: fid, addedAt: 0 }));

    return {
      roomId: "solo-room",
      roomCode: "SOLO",
      hostUserId: "solo-user",
      status: !auctionStarted ? "STARTING" : isPaused ? "PAUSED" : "LIVE",
      maxHumans: 1,
      visibility: "PRIVATE",
      paceMode: "realistic",
      participants: [
        {
          userId: "solo-user",
          displayName: "You",
          avatar: "🏏",
          franchiseId: userTeamId,
          isHost: true,
          isReady: true,
          isConnected: true,
          joinedAt: 0,
        },
      ],
      bots,
      chat: [],
      runtimeMap,
      currentPlayer: auctionStarted ? currentPlayer : initialPreviewPlayer,
      totalQueueCount: auctionQueue.length,
      currentIndex,
      round,
      lot: auctionStarted ? lot : createInitialLotState(initialPreviewPlayer),
      lotStatuses,
      countdownMs,
      phaseDurationMs,
      purchasedPlayers,
      soldBidHistories,
      remainingSetPlayers,
      unsoldCount: unsoldPool.length,
      skippedCount: 0,
      notAuctionedCount: 0,
      unsoldIds: unsoldPool.map((p) => p.id),
      skippedIds: [],
      notAuctionedIds: [],
      aiOnlySetNo: null,
      aiOnlySetCode: null,
      aiOnlySetName: null,
      userSkippedTeams: [],
      skipPoll: null,
      feed,
      canStart: true,
      startBlockedReason: null,
      createdAt: 0,
      updatedAt: Date.now(),
    };
  }, [
    runtimeMap,
    userTeamId,
    auctionStarted,
    isPaused,
    currentPlayer,
    initialPreviewPlayer,
    auctionQueue.length,
    currentIndex,
    round,
    lot,
    lotStatuses,
    countdownMs,
    phaseDurationMs,
    purchasedPlayers,
    soldBidHistories,
    remainingSetPlayers,
    unsoldPool,
    feed,
  ]);

  // Accelerated round gate when initial pool finishes with unsold players
  if (auctionStarted && currentIndex >= auctionQueue.length && round === "initial" && unsoldPool.length > 0) {
    return (
      <div className="flex flex-1 items-center justify-center py-8">
        <div className="w-full max-w-2xl border border-white/[0.12] bg-[#12141a] p-8 text-center">
          <Sparkles className="mx-auto h-10 w-10 text-amber-400" />
          <h2 className="font-display mt-3 text-2xl font-extrabold uppercase text-white">
            Initial Auction Pool Complete
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            {purchasedPlayers.length} players sold • {unsoldPool.length} players unsold • Total League Spend{" "}
            <strong className="text-amber-400">
              {formatCr(roundCr(purchasedPlayers.reduce((sum, p) => sum + p.soldPriceCr, 0)))}
            </strong>
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={onStartAcceleratedRound}
              className="inline-flex items-center gap-2 bg-[#e8a838] px-6 py-3 text-xs font-black uppercase tracking-wider text-[#0b0c10] hover:bg-[#f2ba54]"
            >
              <RotateCcw className="h-4 w-4" />
              Start Accelerated Re-Entry ({unsoldPool.length} Unsold)
            </button>
            <button
              onClick={() => onEndAuction?.()}
              className="inline-flex items-center gap-2 border border-white/15 bg-[#0b0c10] px-5 py-3 text-xs font-bold uppercase tracking-wider text-slate-200 hover:border-white/30"
            >
              Finish Auction & View Results
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <MultiplayerAuctionFloor
      snapshot={soloSnapshot}
      currentUserId="solo-user"
      isSoloMode
      onStartAuction={onStartAuction}
      onBid={handleUserBid}
      onWithdraw={handleUserWithdraw}
      onSkipPlayer={handleSkipPlayer}
      onPause={() => setIsPaused(true)}
      onResume={() => setIsPaused(false)}
      onEndAuction={() => {
        setIsPaused(false);
        onEndAuction?.();
      }}
      onRequestSkipSet={handleSkipSet}
      onVoteSkipSet={() => {}}
      onSendChat={() => {}}
      onInspectPlayer={onInspectPlayer}
    />
  );
}
