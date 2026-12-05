"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Gavel,
  FastForward,
  RotateCcw,
  SkipForward,
  CheckCircle2,
  XCircle,
  Sparkles,
  AlertTriangle,
  Pause,
  Play,
  Volume2,
  VolumeX,
  Timer,
  Clock,
  ArrowRight,
  Layers,
} from "lucide-react";
import {
  buildFranchiseRuntimeMap,
  canFranchiseBid,
  formatCr,
  getNextBidAmount,
  roundCr,
} from "@/lib/auction-engine";
import { getActiveSetProgress, getSetCatalog } from "@/lib/set-manager";
import { validatePurchase } from "@/lib/squad-rules";
import {
  evaluateAllAiFranchises,
  simulateIntelligentPlayerAuction,
} from "@/lib/ai/bidding-engine";
import { analyzeFranchiseSquad } from "@/lib/ai/squad-analyzer";
import { playBidSound, playGavelSound } from "@/lib/ai/sound";
import {
  applyUserBid,
  createInitialLotState,
  getFranchiseLotStatuses,
  stepAiAuction,
  type AuctionFeedItem,
  type AuctionStatePhase,
  type FranchiseLotStatus,
  type LotMachineState,
} from "@/lib/ai/state-machine";
import type {
  AuctionPlayer,
  FranchiseRuntimeState,
  PlayerStatistics,
  PurchasedPlayer,
} from "@/lib/types";
import type { SoloLotSnapshot } from "@/lib/solo-session";
import type { InspectablePlayer } from "./PlayerAnalyticsModal";
import { PlayerCareerStatsGrid } from "./PlayerCareerStatsGrid";

interface Props {
  userTeamId: string;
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

const PHASE_BADGE: Record<AuctionStatePhase, { label: string; cls: string }> = {
  READY: { label: "READY", cls: "bg-slate-800 text-slate-300 border-slate-700" },
  PLAYER_INTRODUCTION: { label: "PLAYER INTRO", cls: "bg-sky-500/20 text-sky-300 border-sky-500/40" },
  COUNTDOWN: { label: "COUNTDOWN", cls: "bg-indigo-500/20 text-indigo-300 border-indigo-500/40" },
  OPEN_FOR_BIDDING: { label: "BIDDING OPEN", cls: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40" },
  BID_PROCESSING: { label: "BID PROCESSING", cls: "bg-amber-500/20 text-amber-300 border-amber-500/40" },
  BID_UPDATE: { label: "BIDDING OPEN", cls: "bg-amber-500/25 text-amber-300 border-amber-500/50" },
  GOING_ONCE: { label: "GOING ONCE", cls: "bg-orange-500/25 text-orange-300 border-orange-500/50" },
  GOING_TWICE: { label: "GOING TWICE", cls: "bg-rose-500/25 text-rose-300 border-rose-500/50" },
  FINAL_CALL: { label: "FINAL CALL", cls: "bg-rose-600/30 text-rose-200 border-rose-500 animate-pulse" },
  SOLD: { label: "SOLD", cls: "bg-emerald-500/30 text-emerald-200 border-emerald-400" },
  UNSOLD: { label: "UNSOLD", cls: "bg-rose-500/25 text-rose-200 border-rose-400" },
  NEXT_PLAYER: { label: "NEXT PLAYER", cls: "bg-slate-800 text-slate-300 border-slate-700" },
};

const COMP_BADGE: Record<FranchiseLotStatus, string> = {
  LEADING: "bg-amber-400 text-slate-950",
  BIDDING: "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40",
  WATCHING: "bg-sky-500/15 text-sky-300 border border-sky-500/30",
  WITHDRAWN: "bg-slate-800 text-slate-400 border border-slate-700",
  INELIGIBLE: "bg-rose-950/70 text-rose-300 border border-rose-900/70",
};

function formatTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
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
  runtimeMap,
  statsMap,
  auctionStarted,
  totalRegisteredPlayers,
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
  onResetAuction,
  onEndAuction,
  onInspectPlayer,
}: Props) {
  const currentPlayer = auctionStarted ? auctionQueue[currentIndex] || null : null;
  const remainingPool = useMemo(
    () => auctionQueue.slice(currentIndex + 1),
    [auctionQueue, currentIndex]
  );
  const userState = runtimeMap[userTeamId];

  const setCatalog = useMemo(() => getSetCatalog(auctionQueue), [auctionQueue]);
  const setProgress = useMemo(
    () => getActiveSetProgress(auctionQueue, currentIndex),
    [auctionQueue, currentIndex]
  );

  const hasMatchingSnapshot =
    Boolean(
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
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [auctionCompletedEarly, setAuctionCompletedEarly] = useState(false);
  const [countdownMs, setCountdownMs] = useState<number>(() =>
    hasMatchingSnapshot && initialLotSnapshot ? initialLotSnapshot.countdownMs : 0
  );
  const [phaseDurationMs, setPhaseDurationMs] = useState<number>(() =>
    hasMatchingSnapshot && initialLotSnapshot ? initialLotSnapshot.phaseDurationMs : 0
  );
  const [aiNextCheckMs, setAiNextCheckMs] = useState<number>(0);
  const [imgSrc, setImgSrc] = useState<string>(
    currentPlayer?.photoPath || "/assets/players/placeholder.svg"
  );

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
        ...prev,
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
    setImgSrc(currentPlayer.photoPath || "/assets/players/placeholder.svg");
    setFeed([
      {
        id: `${Date.now()}-intro`,
        type: "INTRO",
        message: `SET ${currentPlayer.setCode} • Lot #${currentPlayer.srNo}: ${currentPlayer.name} (${currentPlayer.role}) • Base ${formatCr(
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
      feed: feed.slice(0, 50),
      isPaused,
    });
  }, [auctionStarted, lot, countdownMs, phaseDurationMs, feed, isPaused, onLotSnapshotChange]);

  const nextBidCr = currentPlayer
    ? getNextBidAmount(lot.currentBidCr, currentPlayer.reservePriceCr)
    : 0;

  const userValidation = useMemo(() => {
    if (!auctionStarted) {
      return { allowed: false, reason: "Click START AUCTION to begin" };
    }
    if (isPaused) {
      return { allowed: false, reason: "Auction is paused" };
    }
    if (!currentPlayer || !userState || lot.resolved) {
      return { allowed: false, reason: "Lot closed" };
    }
    if (lot.leaderTeamId === userTeamId) {
      return { allowed: false, reason: "Your franchise holds the highest bid" };
    }
    if (lot.withdrawnTeams.includes(userTeamId)) {
      return { allowed: false, reason: "You withdrew from this lot" };
    }
    if (
      lot.phase === "READY" ||
      lot.phase === "PLAYER_INTRODUCTION" ||
      lot.phase === "COUNTDOWN"
    ) {
      return { allowed: false, reason: "Bidding opening shortly..." };
    }
    return canFranchiseBid(userState, currentPlayer, nextBidCr);
  }, [auctionStarted, isPaused, currentPlayer, userState, lot, userTeamId, nextBidCr]);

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
        lot.withdrawnReasons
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

  const allRivalsOutOrIneligible = useMemo(() => {
    return Object.entries(lotStatuses).every(
      ([tid, info]) =>
        tid === userTeamId || info.status === "WITHDRAWN" || info.status === "INELIGIBLE"
    );
  }, [lotStatuses, userTeamId]);

  const finalizeLot = useCallback(
    (finalLot: LotMachineState) => {
      if (!finalLot.player || resolvedLotIdRef.current === finalLot.player.id) return;

      if (finalLot.leaderTeamId && finalLot.currentBidCr !== null) {
        const winTeam = finalLot.leaderTeamId;
        const winPrice = finalLot.currentBidCr;
        const winState = runtimeMap[winTeam];

        // Pre-hammer centralized validation before confirming sale
        const check = winState
          ? validatePurchase(winState, finalLot.player, winPrice)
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
        setCountdownMs(0);
        setLot((prev) => ({ ...prev, phase: "SOLD", resolved: true }));
        playGavelSound(soundEnabled, true);
        appendFeed({
          type: "SOLD",
          teamId: winTeam,
          amountCr: winPrice,
          message: `Player sold to ${winTeam} for ${formatCr(winPrice)}.`,
        });
        onPlayerSold(finalLot.player, winTeam, winPrice);
      } else {
        resolvedLotIdRef.current = finalLot.player.id;
        setCountdownMs(0);
        setLot((prev) => ({ ...prev, phase: "UNSOLD", resolved: true }));
        playGavelSound(soundEnabled, false);
        appendFeed({
          type: "UNSOLD",
          message: `${finalLot.player.name} goes UNSOLD`,
        });
        onPlayerUnsold(finalLot.player);
      }
    },
    [runtimeMap, soundEnabled, appendFeed, onPlayerSold, onPlayerUnsold]
  );

  // Auto-advance after SOLD / UNSOLD
  useEffect(() => {
    if (!auctionStarted || isPaused || !lot.resolved) return;
    const t = setTimeout(() => {
      onAdvanceLot();
    }, 1800);
    return () => clearTimeout(t);
  }, [auctionStarted, isPaused, lot.resolved, onAdvanceLot]);

  const runAiStep = useCallback(
    (advanceOnNoBid = true): boolean => {
      if (!auctionStarted || isPaused || !lot.player || lot.resolved) return false;

      const res = stepAiAuction(
        lot,
        runtimeMap,
        userTeamId,
        remainingPool,
        statsMap,
        analysesCache
      );
      if (!res) return false;

      const newReasons: Record<string, string> = {};
      if (res.newlyWithdrawn.length > 0) {
        for (const w of res.newlyWithdrawn) {
          newReasons[w.teamId] = w.reason;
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
        playBidSound(soundEnabled);
        appendFeed({
          type: "BID",
          teamId,
          amountCr,
          incrementCr: inc,
          message: `${teamId} ${isOpening ? "opened at" : "raised to"} ${formatCr(
            amountCr
          )}`,
        });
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
      soundEnabled,
      appendFeed,
      finalizeLot,
    ]
  );

  // Live 100ms countdown & state-machine ticker (freezes completely when paused or before start)
  useEffect(() => {
    if (!auctionStarted || !currentPlayer || isPaused || lot.resolved) return;

    const tick = setInterval(() => {
      setCountdownMs((prev) => {
        if (prev > 100) return prev - 100;
        return 0;
      });
      setAiNextCheckMs((prev) => (prev > 100 ? prev - 100 : 0));
    }, 100);

    return () => clearInterval(tick);
  }, [auctionStarted, currentPlayer, isPaused, lot.resolved, lot.phase]);

  // Handle AI check during bidding & phase transitions when countdown reaches 0
  useEffect(() => {
    if (!auctionStarted || !currentPlayer || isPaused || lot.resolved) return;

    // Periodic varied AI check during OPEN_FOR_BIDDING / BID_UPDATE
    if (
      (lot.phase === "OPEN_FOR_BIDDING" || lot.phase === "BID_UPDATE") &&
      aiNextCheckMs === 0 &&
      countdownMs > 0 &&
      countdownMs <= phaseDurationMs - 900
    ) {
      const bidPlaced = runAiStep(false);
      if (!bidPlaced) {
        setAiNextCheckMs(1200);
      }
      return;
    }

    if (countdownMs > 0) return;

    if (lot.phase === "PLAYER_INTRODUCTION" || lot.phase === "COUNTDOWN") {
      const dur = getPhaseDurationMs("OPEN_FOR_BIDDING");
      setCountdownMs(dur);
      setPhaseDurationMs(dur);
      setAiNextCheckMs(800);
      setLot((prev) => ({ ...prev, phase: "OPEN_FOR_BIDDING" }));
      return;
    }

    if (lot.phase === "OPEN_FOR_BIDDING" || lot.phase === "BID_UPDATE") {
      runAiStep(true);
      return;
    }

    if (lot.phase === "GOING_ONCE") {
      // Allow late-entry AI competitors one chance before GOING_TWICE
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
      // Allow last-second AI competitors one final chance before FINAL_CALL
      const lastSecondBid = runAiStep(false);
      if (lastSecondBid) return;
      appendFeed({
        type: "FINAL_CALL",
        teamId: lot.leaderTeamId ?? undefined,
        message: `Final call${lot.leaderTeamId ? ` — ${lot.leaderTeamId} at ${formatCr(lot.currentBidCr!)}` : ""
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

  const handleUserBid = () => {
    if (!userState || !auctionStarted || isPaused) return;
    const res = applyUserBid(lot, userState, userTeamId, {
      isPaused,
      auctionStarted,
    });
    if (!res.ok) return;

    const isOpening = lot.currentBidCr === null;
    playBidSound(soundEnabled);
    appendFeed({
      type: "BID",
      teamId: userTeamId,
      amountCr: res.amountCr,
      incrementCr: res.incrementCr,
      message: `${userTeamId} ${isOpening ? "opened at" : "raised to"} ${formatCr(
        res.amountCr
      )}`,
    });
    const dur = getPhaseDurationMs("BID_UPDATE");
    setCountdownMs(dur);
    setPhaseDurationMs(dur);
    setAiNextCheckMs(1100);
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
      !auctionStarted ||
      isPaused ||
      !currentPlayer ||
      lot.resolved ||
      lot.leaderTeamId === userTeamId ||
      lot.withdrawnTeams.includes(userTeamId)
    ) {
      return;
    }

    const withdrawn = new Set<string>([...lot.withdrawnTeams, userTeamId]);
    let currentBid = lot.currentBidCr;
    let leader = lot.leaderTeamId;
    const teamBids = { ...lot.teamBids };
    let bidCount = lot.bidCount;

    for (let step = 0; step < 75; step++) {
      const res = evaluateAllAiFranchises(
        runtimeMap,
        userTeamId,
        currentPlayer,
        remainingPool,
        currentBid,
        leader,
        withdrawn,
        statsMap,
        analysesCache
      );
      for (const w of res.newlyWithdrawn) {
        withdrawn.add(w.teamId);
      }
      if (!res.winningBid) break;
      currentBid = res.winningBid.amountCr;
      leader = res.winningBid.teamId;
      teamBids[leader] = currentBid;
      bidCount += 1;
    }

    const resolvedLot: LotMachineState = {
      ...lot,
      currentBidCr: currentBid,
      leaderTeamId: leader,
      teamBids,
      bidCount,
      withdrawnTeams: Array.from(withdrawn),
      withdrawnReasons: { ...lot.withdrawnReasons, [userTeamId]: "Skipped" },
    };
    finalizeLot(resolvedLot);
  };

  const canHammerLot =
    auctionStarted &&
    !isPaused &&
    !lot.resolved &&
    (lot.phase === "GOING_ONCE" ||
      lot.phase === "GOING_TWICE" ||
      lot.phase === "FINAL_CALL" ||
      allRivalsOutOrIneligible);

  const handleHammerLot = () => {
    if (!canHammerLot) return;
    finalizeLot(lot);
  };

  const handleResetClick = () => {
    const hasProgress =
      auctionStarted || currentIndex > 0 || purchasedPlayers.length > 0 || unsoldPool.length > 0;
    if (hasProgress) {
      setConfirmResetOpen(true);
      return;
    }
    setIsPaused(false);
    setAuctionCompletedEarly(false);
    onResetAuction();
  };

  const confirmReset = () => {
    setConfirmResetOpen(false);
    setIsPaused(false);
    setAuctionCompletedEarly(false);
    onResetAuction();
  };

  const handleBatchSimulate = (count: number) => {
    const slice = auctionQueue.slice(currentIndex, currentIndex + count);
    if (slice.length === 0) return;

    const baseFranchises = Object.values(runtimeMap).map((s) => s.franchise);
    const baseRetained = Object.values(runtimeMap).flatMap((s) => s.retained);
    let runningPurchased = [...purchasedPlayers];
    let simMap = buildFranchiseRuntimeMap(baseFranchises, baseRetained, runningPurchased);

    const soldBatch: Array<{ player: AuctionPlayer; teamId: string; priceCr: number }> = [];
    const unsoldBatch: AuctionPlayer[] = [];

    for (let idx = 0; idx < slice.length; idx++) {
      const p = slice[idx];
      const rem = auctionQueue.slice(currentIndex + idx + 1);
      const res = simulateIntelligentPlayerAuction(simMap, userTeamId, p, rem, statsMap);
      if (res.soldToTeam && res.soldPriceCr !== null) {
        const check = validatePurchase(simMap[res.soldToTeam], p, res.soldPriceCr);
        if (check.allowed) {
          soldBatch.push({ player: p, teamId: res.soldToTeam, priceCr: res.soldPriceCr });
          runningPurchased = [
            {
              ...p,
              status: "sold",
              soldToTeam: res.soldToTeam,
              soldPriceCr: res.soldPriceCr,
              round,
            },
            ...runningPurchased,
          ];
          simMap = buildFranchiseRuntimeMap(baseFranchises, baseRetained, runningPurchased);
          continue;
        }
      }
      unsoldBatch.push(p);
    }

    onBatchResolve(soldBatch, unsoldBatch);
  };

  const handleSkipSet = () => {
    if (!currentPlayer || !auctionStarted || isPaused) return;
    let count = 0;
    for (let i = currentIndex; i < auctionQueue.length; i++) {
      if (auctionQueue[i].setNo !== currentPlayer.setNo) break;
      count++;
    }
    if (count > 0) {
      handleBatchSimulate(count);
    }
  };

  const auctionFinished =
    auctionStarted && (currentIndex >= auctionQueue.length || auctionCompletedEarly);
  const phaseBadge = PHASE_BADGE[lot.phase];
  const countdownSec = (countdownMs / 1000).toFixed(1);
  const countdownPct =
    phaseDurationMs > 0
      ? Math.max(0, Math.min(100, Math.round((countdownMs / phaseDurationMs) * 100)))
      : 0;
  const firstSet = setCatalog[0] ?? null;

  return (
    <div className="space-y-4">
      {/* IN-UI RESET CONFIRMATION BAR */}
      {confirmResetOpen && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-rose-500/50 bg-rose-950/60 px-4 py-3 text-xs">
          <div className="flex items-center gap-2 font-semibold text-rose-200">
            <AlertTriangle className="h-4 w-4 text-rose-400" />
            <span>
              Reset the entire IPL 2027 Auction? All purchases, unsold records, and purse changes will be cleared.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setConfirmResetOpen(false)}
              className="border border-slate-600 bg-slate-800 px-3 py-1.5 font-bold text-slate-200 hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              onClick={confirmReset}
              className="bg-rose-500 px-3 py-1.5 font-extrabold text-white hover:bg-rose-400"
            >
              Confirm Reset
            </button>
          </div>
        </div>
      )}

      {/* COMPACT AUCTION CONTROL BAR */}
      <div className="flex flex-wrap items-center justify-between gap-2 border border-white/10 bg-[#090f1d] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 font-extrabold uppercase tracking-wider text-amber-400">
            <Gavel className="h-3.5 w-3.5" />
            {round === "initial" ? "Official Auction" : "Accelerated Round"}
          </span>

          {auctionStarted && setProgress && !auctionFinished && (
            <span className="inline-flex items-center gap-1 border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-bold text-sky-300">
              <Layers className="h-3 w-3" />
              SET {setProgress.setNo} • {setProgress.setCode} ({setProgress.indexInSet}/{setProgress.totalInSet})
            </span>
          )}

          <span className="text-slate-400">
            Lot{" "}
            <strong className="text-white">
              {auctionStarted ? Math.min(currentIndex + 1, auctionQueue.length) : 0}
            </strong>{" "}
            / <strong className="text-white">{auctionQueue.length}</strong>
          </span>

          <span className="hidden text-slate-400 sm:inline">
            Sold <strong className="text-emerald-400">{purchasedPlayers.length}</strong> • Unsold{" "}
            <strong className="text-rose-400">{unsoldPool.length}</strong>
          </span>

          {auctionStarted && !auctionFinished && (
            <span
              className={`border px-2 py-0.5 text-[10px] font-extrabold tracking-widest ${isPaused
                  ? "border-amber-500/50 bg-amber-500/20 text-amber-300"
                  : phaseBadge.cls
                }`}
            >
              {isPaused ? "PAUSED" : phaseBadge.label}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!auctionStarted ? (
            <button
              onClick={onStartAuction}
              className="inline-flex items-center gap-1.5 bg-amber-400 px-3.5 py-1.5 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-300"
            >
              <Play className="h-3.5 w-3.5" />
              Start Auction
            </button>
          ) : (
            !auctionFinished && (
              <>
                <button
                  onClick={() => setIsPaused((p) => !p)}
                  className={`inline-flex items-center gap-1 border px-2.5 py-1 text-xs font-bold ${isPaused
                      ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30"
                      : "border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                    }`}
                >
                  {isPaused ? (
                    <>
                      <Play className="h-3 w-3" />
                      Resume Auction
                    </>
                  ) : (
                    <>
                      <Pause className="h-3 w-3" />
                      Pause Auction
                    </>
                  )}
                </button>

                <button
                  onClick={handleSkipSet}
                  disabled={isPaused || !currentPlayer}
                  className="inline-flex items-center gap-1 border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 disabled:opacity-40"
                  title="Skip the remaining players in this set immediately using AI strategy"
                >
                  <SkipForward className="h-3 w-3" />
                  Skip Set
                </button>

                <button
                  onClick={() => handleBatchSimulate(10)}
                  disabled={isPaused}
                  className="inline-flex items-center gap-1 border border-slate-700 bg-slate-800/90 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                >
                  <FastForward className="h-3 w-3 text-sky-400" />
                  Sim 10
                </button>

                <button
                  onClick={() => handleBatchSimulate(auctionQueue.length - currentIndex)}
                  disabled={isPaused}
                  className="inline-flex items-center gap-1 border border-slate-700 bg-slate-800/90 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                >
                  <SkipForward className="h-3 w-3 text-amber-400" />
                  Sim All
                </button>

                <button
                  type="button"
                  onClick={() => setConfirmEndOpen(true)}
                  className="inline-flex items-center gap-1 border border-rose-500/60 bg-rose-600/20 px-2.5 py-1 text-xs font-extrabold uppercase tracking-wider text-rose-200 hover:bg-rose-600/35"
                  title="End this auction and generate final squad results"
                >
                  <XCircle className="h-3 w-3" />
                  End Auction
                </button>
              </>
            )
          )}

          <button
            onClick={() => setSoundEnabled((s) => !s)}
            className="border border-slate-700 bg-slate-800/90 p-1.5 text-slate-200 hover:bg-slate-700"
            title="Toggle sound"
          >
            {soundEnabled ? (
              <Volume2 className="h-3 w-3 text-emerald-400" />
            ) : (
              <VolumeX className="h-3 w-3 text-slate-500" />
            )}
          </button>

          <button
            onClick={handleResetClick}
            className="inline-flex items-center gap-1 border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        </div>
      </div>

      {/* MAIN 2-COLUMN BROADCAST GRID: AREA A (Stage) + AREA B (All 10 Franchises Competition) */}
      <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
        {/* AREA A: CENTRAL AUCTION STAGE */}
        <section className="space-y-4 lg:col-span-7">
          {!auctionStarted ? (
            <div className="border border-amber-400/30 bg-[#090f1d] p-8">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
                <div className="flex items-center gap-3.5">
                  {userState?.franchise.logoPath && (
                    <img
                      src={userState.franchise.logoPath}
                      alt={userTeamId}
                      className="h-14 w-14 object-contain"
                    />
                  )}
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-widest text-amber-400">
                      Selected Franchise
                    </div>
                    <h2 className="text-2xl font-black text-white">
                      {userState?.franchise.name} ({userTeamId})
                    </h2>
                    <div className="mt-0.5 text-xs text-slate-400">
                      Squad {userState?.totalPlayers}/25 • {userState?.overseasSlots} Overseas Slots Open
                    </div>

                    {auctionStarted &&
                      (lot.phase === "GOING_ONCE" ||
                        lot.phase === "GOING_TWICE" ||
                        lot.phase === "FINAL_CALL" ||
                        lot.phase === "SOLD" ||
                        lot.phase === "UNSOLD") && (
                        <div
                          className={`mt-3 flex items-center justify-between border px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider ${lot.phase === "SOLD"
                              ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                              : lot.phase === "UNSOLD"
                                ? "border-rose-400/50 bg-rose-500/20 text-rose-200"
                                : lot.phase === "FINAL_CALL"
                                  ? "border-rose-500 bg-rose-600/25 text-rose-200 animate-pulse"
                                  : lot.phase === "GOING_TWICE"
                                    ? "border-rose-500/50 bg-rose-500/15 text-rose-200"
                                    : "border-orange-500/50 bg-orange-500/15 text-orange-200"
                            }`}
                        >
                          <span>
                            {lot.phase === "GOING_ONCE"
                              ? `GOING ONCE${lot.leaderTeamId ? ` — ${lot.leaderTeamId}` : ""}`
                              : lot.phase === "GOING_TWICE"
                                ? `GOING TWICE${lot.leaderTeamId ? ` — ${lot.leaderTeamId}` : ""}`
                                : lot.phase === "FINAL_CALL"
                                  ? `FINAL CALL${lot.leaderTeamId ? ` — ${lot.leaderTeamId} AT ${formatCr(lot.currentBidCr!)}` : ""}`
                                  : lot.phase === "SOLD" && lot.leaderTeamId && lot.currentBidCr !== null
                                    ? `SOLD TO ${lot.leaderTeamId} FOR ${formatCr(lot.currentBidCr)}`
                                    : "UNSOLD"}
                          </span>
                          {!lot.resolved && (
                            <span className="font-mono tabular-nums">{countdownSec}s</span>
                          )}
                        </div>
                      )}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                    Remaining Purse
                  </div>
                  <div className="text-3xl font-black text-amber-400">
                    {userState ? formatCr(userState.purseRemainingCr) : "—"}
                  </div>
                </div>
              </div>

              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                <div className="border border-white/10 bg-[#060a14] p-4">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Registered Players
                  </div>
                  <div className="mt-1 text-2xl font-black text-white">
                    {totalRegisteredPlayers}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Across {setCatalog.length} Official Sets
                  </div>
                </div>

                <div className="border border-white/10 bg-[#060a14] p-4">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    First Upcoming Set
                  </div>
                  <div className="mt-1 text-2xl font-black text-sky-300">
                    {firstSet ? `SET ${firstSet.setNo} • ${firstSet.setCode}` : "SET 1"}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {firstSet ? `${firstSet.totalPlayers} players (randomized within set)` : ""}
                  </div>
                </div>

                <div className="border border-white/10 bg-[#060a14] p-4">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Auction Status
                  </div>
                  <div className="mt-1 text-2xl font-black text-emerald-400">READY</div>
                  <div className="text-[11px] text-slate-400">
                    Waiting for auctioneer start
                  </div>
                </div>
              </div>

              <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-5">
                <p className="max-w-md text-xs text-slate-400">
                  Players will be drawn randomly within each official set. AI franchises will not bid until you start the auction.
                </p>
                <button
                  onClick={onStartAuction}
                  className="inline-flex items-center gap-2.5 bg-amber-400 px-7 py-3.5 text-sm font-black uppercase tracking-wider text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-300"
                >
                  <Play className="h-4 w-4" />
                  START AUCTION
                </button>
              </div>
            </div>
          ) : auctionFinished ? (
            <div className="border border-white/10 bg-[#090f1d] p-8">
              <div className="text-center">
                <Sparkles className="mx-auto h-10 w-10 text-amber-400" />
                <h2 className="mt-3 text-2xl font-black uppercase text-white">
                  {round === "initial" && !auctionCompletedEarly && unsoldPool.length > 0
                    ? "Initial Auction Pool Complete"
                    : "IPL 2027 Auction Complete"}
                </h2>
                <p className="mt-2 text-sm text-slate-400">
                  {purchasedPlayers.length} players sold • {unsoldPool.length} players unsold • Total League Spend{" "}
                  <strong className="text-amber-400">
                    {formatCr(
                      roundCr(purchasedPlayers.reduce((sum, p) => sum + p.soldPriceCr, 0))
                    )}
                  </strong>
                </p>
              </div>

              {/* Final Auction Summary Grid */}
              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                <div className="border border-white/10 bg-[#060a14] p-3.5 text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    {userTeamId} Final Squad
                  </div>
                  <div className="mt-1 text-xl font-black text-white">
                    {userState?.totalPlayers}/25
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {userState?.overseasCount}/8 Overseas
                  </div>
                </div>
                <div className="border border-white/10 bg-[#060a14] p-3.5 text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    {userTeamId} Purse Left
                  </div>
                  <div className="mt-1 text-xl font-black text-amber-400">
                    {userState ? formatCr(userState.purseRemainingCr) : "—"}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {userState?.purchased.length ?? 0} auction buys
                  </div>
                </div>
                <div className="border border-white/10 bg-[#060a14] p-3.5 text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    Top Sale
                  </div>
                  {purchasedPlayers.length > 0 ? (
                    (() => {
                      const top = [...purchasedPlayers].sort(
                        (a, b) => b.soldPriceCr - a.soldPriceCr
                      )[0];
                      return (
                        <>
                          <div className="mt-1 truncate text-base font-black text-emerald-400">
                            {top.name}
                          </div>
                          <div className="text-[11px] text-slate-300">
                            {top.soldToTeam} • {formatCr(top.soldPriceCr)}
                          </div>
                        </>
                      );
                    })()
                  ) : (
                    <div className="mt-1 text-sm text-slate-500">No sales</div>
                  )}
                </div>
              </div>

              {round === "initial" && !auctionCompletedEarly && unsoldPool.length > 0 && (
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    onClick={onStartAcceleratedRound}
                    className="inline-flex items-center gap-2 bg-amber-400 px-6 py-3 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-300"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Start Accelerated Re-Entry ({unsoldPool.length} Unsold)
                  </button>
                  <button
                    onClick={() => setAuctionCompletedEarly(true)}
                    className="inline-flex items-center gap-2 border border-slate-700 bg-slate-800 px-5 py-3 text-xs font-bold uppercase tracking-wider text-slate-200 hover:bg-slate-700"
                  >
                    Finish Auction Now
                  </button>
                </div>
              )}
            </div>
          ) : (
            currentPlayer && (
              <div className="border border-white/15 bg-[#090f1d]">
                {/* Stage Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#060a14] px-5 py-2.5 text-xs">
                  <div className="flex items-center gap-2.5">
                    <span className="bg-sky-500/20 px-2 py-0.5 font-extrabold text-sky-300">
                      SET {currentPlayer.setNo} • {currentPlayer.setCode}
                    </span>
                    <span className="text-slate-400">Sr. #{currentPlayer.srNo}</span>
                    <span className="text-slate-600">•</span>
                    <span className="font-semibold text-slate-200">{currentPlayer.cappedStatus}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    {!lot.resolved && phaseDurationMs > 0 && (
                      <span
                        className={`inline-flex items-center gap-1.5 font-mono font-extrabold ${lot.phase === "GOING_ONCE" ||
                            lot.phase === "GOING_TWICE" ||
                            lot.phase === "FINAL_CALL"
                            ? "text-rose-400"
                            : "text-amber-300"
                          }`}
                      >
                        <Timer className="h-3.5 w-3.5" />
                        {isPaused ? "PAUSED" : `${countdownSec}s`}
                      </span>
                    )}
                    <button
                      onClick={() => onInspectPlayer({ kind: "auction", data: currentPlayer })}
                      className="font-bold text-amber-400 hover:text-amber-300"
                    >
                      Full Analytics →
                    </button>
                  </div>
                </div>

                {/* Live Countdown Progress Bar */}
                {!lot.resolved && phaseDurationMs > 0 && (
                  <div className="h-1 w-full bg-slate-900">
                    <div
                      className={`h-full transition-all duration-100 ${isPaused
                          ? "bg-amber-500/50"
                          : lot.phase === "GOING_ONCE" ||
                            lot.phase === "GOING_TWICE" ||
                            lot.phase === "FINAL_CALL"
                            ? "bg-rose-500"
                            : "bg-amber-400"
                        }`}
                      style={{ width: `${countdownPct}%` }}
                    />
                  </div>
                )}

                {/* Player Identity, Career Statistics & Bid Display */}
                <div
                  key={currentPlayer.id}
                  className="animate-lot-enter space-y-3 p-4 sm:p-5"
                >
                  <div className="grid items-stretch gap-4 sm:grid-cols-12">
                    <button
                      type="button"
                      onClick={() => onInspectPlayer({ kind: "auction", data: currentPlayer })}
                      title="View full player profile and statistics"
                      className="group relative mx-auto h-56 w-44 cursor-pointer overflow-hidden border border-white/10 bg-[#050811] transition hover:border-amber-400/50 sm:col-span-5 sm:h-full sm:min-h-[240px] sm:w-full"
                    >
                      <img
                        src={imgSrc}
                        onError={() => setImgSrc("/assets/players/placeholder.svg")}
                        alt={currentPlayer.name}
                        className="h-full w-full object-contain object-bottom p-1.5 transition duration-300 group-hover:scale-[1.02]"
                      />
                    </button>

                    <div className="flex min-w-0 flex-col justify-center gap-2.5 sm:col-span-7">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em]">
                        <span className="text-amber-400">{currentPlayer.role}</span>
                        <span className="text-slate-600">•</span>
                        <span
                          className={
                            currentPlayer.isOverseas ? "text-sky-300" : "text-emerald-300"
                          }
                        >
                          {currentPlayer.country}
                        </span>
                        <span className="text-slate-600">•</span>
                        <span className="border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-slate-300">
                          {currentPlayer.cappedStatus}
                        </span>
                      </div>

                      <h2 className="text-2xl font-black leading-[1.05] tracking-tight text-white sm:text-3xl 2xl:text-4xl">
                        {currentPlayer.name}
                      </h2>

                      <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-white/[0.08] pt-2.5 text-xs">
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            Age
                          </div>
                          <div className="mt-0.5 font-bold text-white">{currentPlayer.age} yrs</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            Auction Set
                          </div>
                          <div className="mt-0.5 font-mono font-bold text-sky-300">
                            Set {currentPlayer.setNo} ({currentPlayer.setCode})
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            Batting Style
                          </div>
                          <div className="mt-0.5 truncate font-semibold text-slate-200">
                            {currentPlayer.battingHand || "N/A"}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            Bowling Style
                          </div>
                          <div className="mt-0.5 truncate font-semibold text-slate-200">
                            {currentPlayer.bowlingStyle || "N/A"}
                          </div>
                        </div>
                        {currentPlayer.ipl2026Team && (
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                              IPL 2026 Team
                            </div>
                            <div className="mt-0.5 font-bold text-amber-300">
                              {currentPlayer.ipl2026Team}
                            </div>
                          </div>
                        )}
                        {currentPlayer.stateAssociation && (
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                              Association
                            </div>
                            <div className="mt-0.5 font-semibold text-slate-200">
                              {currentPlayer.stateAssociation}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* IPL & T20I Career Statistics */}
                  <PlayerCareerStatsGrid player={currentPlayer} />

                  {/* Broadcast Price & Leading Franchise Strip */}
                  <div className="grid grid-cols-3 items-center gap-3 border border-white/[0.08] bg-[#050811] px-4 py-3">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Base Price
                      </div>
                      <div className="mt-0.5 text-base font-bold tabular-nums text-slate-200">
                        {formatCr(currentPlayer.reservePriceCr)}
                      </div>
                    </div>

                    <div key={`bid-${lot.bidCount}`} className={lot.bidCount > 0 ? "animate-bid-pulse" : ""}>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                        {lot.currentBidCr !== null ? "Current Bid" : "Opening At"}
                      </div>
                      <div className="mt-0.5 text-2xl font-black tracking-tight tabular-nums text-amber-400 sm:text-3xl">
                        {formatCr(lot.currentBidCr ?? currentPlayer.reservePriceCr)}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Leading Franchise
                      </div>
                      {lot.leaderTeamId ? (
                        <div
                          key={`lead-${lot.leaderTeamId}-${lot.bidCount}`}
                          className="animate-bid-pulse mt-0.5 flex items-center justify-end gap-2"
                        >
                          {runtimeMap[lot.leaderTeamId]?.franchise.logoPath && (
                            <img
                              src={runtimeMap[lot.leaderTeamId].franchise.logoPath!}
                              alt={lot.leaderTeamId}
                              className="h-6 w-6 object-contain"
                            />
                          )}
                          <span className="text-lg font-black text-white">
                            {lot.leaderTeamId}
                          </span>
                        </div>
                      ) : (
                        <div className="mt-1 text-xs font-semibold text-slate-500">
                          Awaiting Bid
                        </div>
                      )}
                    </div>
                  </div>

                  {auctionStarted &&
                    (lot.phase === "GOING_ONCE" ||
                      lot.phase === "GOING_TWICE" ||
                      lot.phase === "FINAL_CALL" ||
                      lot.phase === "SOLD" ||
                      lot.phase === "UNSOLD") && (
                      <div
                        className={`flex items-center justify-between border px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider ${lot.phase === "SOLD"
                            ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                            : lot.phase === "UNSOLD"
                              ? "border-rose-400/50 bg-rose-500/20 text-rose-200"
                              : lot.phase === "FINAL_CALL"
                                ? "border-rose-500 bg-rose-600/25 text-rose-200 animate-pulse"
                                : lot.phase === "GOING_TWICE"
                                  ? "border-rose-500/50 bg-rose-500/15 text-rose-200"
                                  : "border-orange-500/50 bg-orange-500/15 text-orange-200"
                          }`}
                      >
                        <span>
                          {lot.phase === "GOING_ONCE"
                            ? `GOING ONCE${lot.leaderTeamId ? ` — ${lot.leaderTeamId}` : ""}`
                            : lot.phase === "GOING_TWICE"
                              ? `GOING TWICE${lot.leaderTeamId ? ` — ${lot.leaderTeamId}` : ""}`
                              : lot.phase === "FINAL_CALL"
                                ? `FINAL CALL${lot.leaderTeamId ? ` — ${lot.leaderTeamId} AT ${formatCr(lot.currentBidCr!)}` : ""}`
                                : lot.phase === "SOLD" && lot.leaderTeamId && lot.currentBidCr !== null
                                  ? `SOLD TO ${lot.leaderTeamId} FOR ${formatCr(lot.currentBidCr)}`
                                  : "UNSOLD"}
                        </span>
                        {!lot.resolved && (
                          <span className="font-mono tabular-nums">{countdownSec}s</span>
                        )}
                      </div>
                    )}
                </div>

                {/* USER FRANCHISE CONTROL PANEL */}
                {userState && (
                  <div className="border-t border-white/10 bg-[#060a14] px-5 py-4">
                    <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2.5">
                        {userState.franchise.logoPath && (
                          <img
                            src={userState.franchise.logoPath}
                            alt={userTeamId}
                            className="h-7 w-7 object-contain"
                          />
                        )}
                        <div>
                          <span className="font-extrabold text-white">{userTeamId}</span>
                          <span className="mx-2 text-slate-600">•</span>
                          <span className="font-bold text-amber-400">
                            {formatCr(userState.purseRemainingCr)}
                          </span>
                          <span className="mx-2 text-slate-600">•</span>
                          <span className="text-slate-300">
                            {userState.totalPlayers}/25 ({userState.availableSlots} slots open)
                          </span>
                          <span className="mx-2 text-slate-600">•</span>
                          <span className="text-sky-300">
                            {userState.overseasSlots} OS open
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Primary & Secondary Action Buttons */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2.5">
                        {!lot.resolved ? (
                          <>
                            <button
                              onClick={handleUserBid}
                              disabled={!userValidation.allowed}
                              className="inline-flex items-center gap-2 bg-amber-400 px-6 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
                            >
                              <Gavel className="h-4 w-4" />
                              BID {formatCr(nextBidCr)}
                            </button>

                            <button
                              onClick={handleUserWithdraw}
                              disabled={isPaused || lot.withdrawnTeams.includes(userTeamId)}
                              className="inline-flex items-center gap-1.5 border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                            >
                              <XCircle className="h-4 w-4 text-rose-400" />
                              WITHDRAW
                            </button>

                            <button
                              onClick={handleSkipPlayer}
                              disabled={
                                isPaused ||
                                lot.leaderTeamId === userTeamId ||
                                lot.withdrawnTeams.includes(userTeamId)
                              }
                              className="inline-flex items-center gap-1.5 border border-amber-500/40 bg-amber-500/15 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                            >
                              <SkipForward className="h-4 w-4 text-amber-400" />
                              SKIP THIS PLAYER
                            </button>

                            <button
                              onClick={handleHammerLot}
                              disabled={!canHammerLot}
                              className="inline-flex items-center gap-1.5 border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-emerald-300 hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              HAMMER LOT
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={onAdvanceLot}
                            className="inline-flex items-center gap-2 bg-emerald-400 px-6 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 transition hover:bg-emerald-300"
                          >
                            <ArrowRight className="h-4 w-4" />
                            {setProgress?.isLastInSet && setProgress.nextSetCode
                              ? `NEXT SET (SET ${setProgress.nextSetNo} • ${setProgress.nextSetCode})`
                              : currentIndex + 1 >= auctionQueue.length
                                ? "VIEW AUCTION SUMMARY"
                                : "NEXT PLAYER"}
                          </button>
                        )}
                      </div>

                      {lot.withdrawnReasons[userTeamId] === "Skipped" ? (
                        <div className="inline-flex items-center gap-1.5 border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-sky-200">
                          PROCESSING AI AUCTION...
                        </div>
                      ) : (
                        !lot.resolved &&
                        !userValidation.allowed &&
                        userValidation.reason && (
                          <div className="flex items-center gap-1.5 text-xs text-amber-300">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            <span>{userValidation.reason}</span>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          )}
        </section>

        {/* AREA B: LIVE FRANCHISE COMPETITION (All 10 Franchises visible at once in 2x5 grid) */}
        <section className="border border-white/15 bg-[#090f1d] p-4 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
              Live Franchise Competition (10 Teams)
            </h3>
            <span className="text-[11px] text-slate-400">
              {Object.values(lotStatuses).filter((s) => s.status === "LEADING" || s.status === "BIDDING").length}{" "}
              Active Bidders
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {Object.values(runtimeMap).map((st) => {
              const sn = st.franchise.shortName;
              const info = lotStatuses[sn] || {
                status: "WATCHING" as const,
                isUser: sn === userTeamId,
                lastBidCr: null,
              };
              const isLeading = info.status === "LEADING";
              const isBidding = info.status === "BIDDING";
              const isWithdrawnOrIneligible =
                info.status === "WITHDRAWN" || info.status === "INELIGIBLE";

              return (
                <div
                  key={sn}
                  className={`flex flex-col justify-between border p-2.5 transition ${isLeading
                      ? "border-amber-400 bg-amber-500/15"
                      : isBidding
                        ? "border-emerald-500/50 bg-emerald-500/10"
                        : isWithdrawnOrIneligible
                          ? "border-white/5 bg-[#060a14]/70 opacity-75"
                          : "border-white/10 bg-[#060a14]"
                    }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-2">
                      {st.franchise.logoPath && (
                        <img
                          src={st.franchise.logoPath}
                          alt={sn}
                          className={`h-7 w-7 shrink-0 object-contain ${isLeading || isBidding ? "scale-105" : ""
                            }`}
                        />
                      )}
                      <div>
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-black text-white">{sn}</span>
                          {info.isUser && (
                            <span className="bg-amber-400 px-1 text-[8px] font-black text-slate-950">
                              USER
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {st.totalPlayers}/25 • {st.overseasSlots} OS
                        </div>
                      </div>
                    </div>

                    <div className="text-right">
                      <span
                        className={`inline-block px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider ${COMP_BADGE[info.status]
                          }`}
                      >
                        {info.status}
                      </span>
                      <div className="mt-0.5 text-[11px] font-bold text-amber-400">
                        {formatCr(st.purseRemainingCr)}
                      </div>
                    </div>
                  </div>

                  {info.lastBidCr !== null && (
                    <div className="mt-1.5 flex items-center justify-between border-t border-white/5 pt-1 text-[10px]">
                      <span className="font-bold text-white">
                        Bid: {formatCr(info.lastBidCr)}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* AREA C: LIVE BIDDING TIMELINE */}
      <div className="border border-white/[0.08] bg-[#090f1d] p-4">
        <div className="mb-3 flex items-center justify-between border-b border-white/[0.08] pb-2">
          <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-white">
            <Clock className="h-3.5 w-3.5 text-amber-400" />
            Live Bidding Timeline
          </h3>
          <span className="text-[11px] tabular-nums text-slate-400">
            {feed.length} events • {purchasedPlayers.length} sold • {unsoldPool.length} unsold
          </span>
        </div>

        {feed.length === 0 ? (
          <p className="text-xs text-slate-500">No auction events yet.</p>
        ) : (
          <div className="max-h-44 divide-y divide-white/[0.05] overflow-y-auto pr-1">
            {feed.map((ev) => {
              const teamLogo = ev.teamId ? runtimeMap[ev.teamId]?.franchise.logoPath : null;
              return (
                <div
                  key={ev.id}
                  className="flex items-center justify-between bg-[#060a14]/60 px-3 py-1.5 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-500">
                      {formatTime(ev.timestamp)}
                    </span>
                    {teamLogo && (
                      <img src={teamLogo} alt={ev.teamId} className="h-4 w-4 shrink-0 object-contain" />
                    )}
                    <span
                      className={`truncate ${ev.type === "SOLD"
                          ? "font-bold text-emerald-300"
                          : ev.type === "UNSOLD"
                            ? "font-bold text-rose-300"
                            : ev.type === "WITHDRAW"
                              ? "text-slate-400"
                              : ev.teamId === userTeamId
                                ? "font-bold text-amber-300"
                                : "text-slate-200"
                        }`}
                    >
                      {ev.message}
                    </span>
                  </div>
                  {ev.amountCr !== undefined && (
                    <span className="ml-3 shrink-0 font-bold tabular-nums text-white">
                      {formatCr(ev.amountCr)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {confirmEndOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md border border-rose-500/40 bg-[#0d1322] p-6 shadow-2xl">
            <div className="flex items-center gap-2.5 text-rose-300">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h3 className="font-display text-lg font-extrabold uppercase tracking-wider text-white">
                End Auction Early?
              </h3>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Are you sure you want to end this auction? All completed transactions will be saved and the final squad results will be generated.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmEndOpen(false)}
                className="border border-white/15 bg-slate-900 px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-200 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmEndOpen(false);
                  setIsPaused(false);
                  setAuctionCompletedEarly(true);
                  onEndAuction?.();
                }}
                className="bg-rose-600 px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-rose-500"
              >
                End Auction
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
