"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Gavel,
  Globe2,
  Layers,
  Pause,
  Play,
  SkipForward,
  Timer,
  Trophy,
  Vote,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import { canFranchiseBid, formatCr, getNextBidAmount } from "@/lib/auction-engine";
import { playBidSound, playGavelSound } from "@/lib/ai/sound";
import type { AuctionStatePhase, FranchiseLotStatus } from "@/lib/ai/state-machine";
import type { ChatPlayerMention, PublicRoomSnapshot } from "@/lib/multiplayer/types";
import type { AuctionPlayer } from "@/lib/types";
import type { InspectablePlayer } from "../PlayerAnalyticsModal";
import { PlayerCareerStatsGrid } from "../PlayerCareerStatsGrid";
import { SectionFrame, SectionHeader } from "../ui/AuctionPrimitives";
import { FloatingRoomChat } from "./FloatingRoomChat";
import { LotResultOverlay } from "./LotResultOverlay";

interface Props {
  snapshot: PublicRoomSnapshot;
  currentUserId: string;
  players?: AuctionPlayer[];
  allPlayers?: AuctionPlayer[];
  isSoloMode?: boolean;
  isStartingAuction?: boolean;
  onStartAuction: () => void;
  onBid: (requestId: string) => void;
  onWithdraw: () => void;
  onSkipPlayer: () => void;
  onPause: () => void;
  onResume: () => void;
  onEndAuction: () => void;
  onVoteEndAuction?: (pollId: string, vote: "END" | "CONTINUE") => void;
  onRequestSkipSet: () => void;
  onVoteSkipSet: (pollId: string, vote: "SKIP" | "CONTINUE") => void;
  onSendChat: (message: string, mentions?: ChatPlayerMention[]) => void;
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
  SKIPPED: { label: "PLAYER SKIPPED", cls: "bg-amber-500/25 text-amber-200 border-amber-400" },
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
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function MultiplayerAuctionFloor({
  snapshot,
  currentUserId,
  players = [],
  allPlayers,
  isSoloMode = false,
  isStartingAuction = false,
  onStartAuction,
  onBid,
  onWithdraw,
  onSkipPlayer,
  onPause,
  onResume,
  onEndAuction,
  onVoteEndAuction,
  onRequestSkipSet,
  onVoteSkipSet,
  onSendChat,
  onInspectPlayer,
}: Props) {
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [imgSrc, setImgSrc] = useState<string>("/assets/players/placeholder.svg");
  const [liveCountdownMs, setLiveCountdownMs] = useState<number>(snapshot.countdownMs);
  const prevBidCountRef = useRef<number>(0);
  const prevPhaseRef = useRef<AuctionStatePhase>("READY");
  const [expandedSoldPlayerId, setExpandedSoldPlayerId] = useState<string | null>(null);
  const [showEndConfirm, setShowEndConfirm] = useState(false);

  const me = snapshot.participants.find((p) => p.userId === currentUserId);
  const userTeamId = me?.franchiseId || "";
  const userState = userTeamId ? snapshot.runtimeMap[userTeamId] : null;
  const isHost = snapshot.hostUserId === currentUserId;
  const isWaitingToStart = snapshot.status === "WAITING" || snapshot.status === "STARTING";
  const isPaused = snapshot.status === "PAUSED";
  const currentPlayer = snapshot.currentPlayer;
  const lot = snapshot.lot;
  const isAiOnlySet = Boolean(
    snapshot.aiOnlySetNo && currentPlayer && snapshot.aiOnlySetNo === currentPlayer.setNo
  );
  const userSkippedCurrent = Boolean(
    userTeamId && snapshot.userSkippedTeams?.includes(userTeamId) && !isAiOnlySet
  );

  useEffect(() => {
    setImgSrc(currentPlayer?.photoPath || "/assets/players/placeholder.svg");
    prevBidCountRef.current = 0;
  }, [currentPlayer?.id]);

  useEffect(() => {
    if (lot.bidCount > prevBidCountRef.current) {
      playBidSound(soundEnabled);
      prevBidCountRef.current = lot.bidCount;
    }
    if (lot.phase !== prevPhaseRef.current) {
      if (lot.phase === "SOLD") playGavelSound(soundEnabled, true);
      else if (lot.phase === "UNSOLD") playGavelSound(soundEnabled, false);
      prevPhaseRef.current = lot.phase;
    }
  }, [lot.bidCount, lot.phase, soundEnabled]);

  const humanOwnerByTeam = new Map<string, string>();
  for (const p of snapshot.participants) {
    if (p.franchiseId) humanOwnerByTeam.set(p.franchiseId, p.displayName);
  }

  const nextBidCr = currentPlayer
    ? getNextBidAmount(lot.currentBidCr, currentPlayer.reservePriceCr)
    : 0;

  const userValidation = (() => {
    if (isWaitingToStart) return { allowed: false, reason: "Waiting for host to start the auction" };
    if (isPaused) return { allowed: false, reason: "Auction paused by host" };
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
  })();

  const phaseBadge = PHASE_BADGE[lot.phase];

  useEffect(() => {
    setLiveCountdownMs(snapshot.countdownMs);
    if (isPaused || lot.resolved || snapshot.phaseDurationMs <= 0) return;

    const startedAt = Date.now();
    const initialMs = snapshot.countdownMs;
    const interval = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      setLiveCountdownMs(Math.max(0, initialMs - elapsed));
    }, 50);

    return () => clearInterval(interval);
  }, [
    snapshot.countdownMs,
    snapshot.phaseDurationMs,
    snapshot.updatedAt,
    lot.phase,
    lot.bidCount,
    isPaused,
    lot.resolved,
  ]);

  const effectiveCountdownMs = isPaused ? snapshot.countdownMs : liveCountdownMs;
  const countdownSec = (effectiveCountdownMs / 1000).toFixed(1);
  const countdownPct =
    snapshot.phaseDurationMs > 0
      ? Math.max(
        0,
        Math.min(100, (effectiveCountdownMs / snapshot.phaseDurationMs) * 100)
      )
      : 0;

  const poll = snapshot.skipPoll ?? null;
  const humanIds = new Set(snapshot.participants.map((p) => p.userId));
  const pollSkipCount = poll
    ? Object.entries(poll.votes).filter(([uid, v]) => humanIds.has(uid) && v === "SKIP").length
    : 0;
  const pollContinueCount = poll
    ? Object.entries(poll.votes).filter(([uid, v]) => humanIds.has(uid) && v === "CONTINUE").length
    : 0;
  const pollRemainingVoters = poll
    ? snapshot.participants.filter((p) => !poll.votes[p.userId])
    : [];
  const myPollVote = poll ? poll.votes[currentUserId] ?? null : null;

  const endPoll = snapshot.endPoll ?? null;
  const endPollYesCount = endPoll
    ? Object.entries(endPoll.votes).filter(([uid, v]) => humanIds.has(uid) && v === "END").length
    : 0;
  const endPollContinueCount = endPoll
    ? Object.entries(endPoll.votes).filter(([uid, v]) => humanIds.has(uid) && v === "CONTINUE").length
    : 0;
  const endPollRemainingVoters = endPoll
    ? snapshot.participants.filter((p) => !endPoll.votes[p.userId])
    : [];
  const myEndVote = endPoll ? endPoll.votes[currentUserId] ?? null : null;

  const humanParticipants = snapshot.participants.filter((p) => Boolean(p.franchiseId));
  const totalHumans = humanParticipants.length;
  const humanSkippedCount = humanParticipants.filter((p) =>
    snapshot.userSkippedTeams?.includes(p.franchiseId!)
  ).length;

  const confirmedPurchase =
    currentPlayer && lot.phase === "SOLD" && lot.resolved && lot.leaderTeamId
      ? snapshot.purchasedPlayers.find(
          (p) => p.id === currentPlayer.id && p.soldToTeam === lot.leaderTeamId
        )
      : undefined;
  const showSoldOverlay = Boolean(currentPlayer && confirmedPurchase);
  const showSkippedOverlay = Boolean(
    currentPlayer && lot.phase === "SKIPPED" && lot.resolved && !showSoldOverlay
  );
  const showUnsoldOverlay = Boolean(
    currentPlayer && lot.phase === "UNSOLD" && lot.resolved && !showSoldOverlay && !showSkippedOverlay
  );
  const winningFranchise = confirmedPurchase
    ? snapshot.runtimeMap[confirmedPurchase.soldToTeam]?.franchise ?? null
    : null;
  const resultKey = showSoldOverlay && confirmedPurchase
    ? `SOLD::${confirmedPurchase.id}::${confirmedPurchase.soldToTeam}::${confirmedPurchase.soldPriceCr}`
    : showSkippedOverlay && currentPlayer
      ? `SKIPPED::${currentPlayer.id}`
      : showUnsoldOverlay && currentPlayer
        ? `UNSOLD::${currentPlayer.id}`
        : "";

  return (
    <div className="flex flex-col gap-2.5 xl:h-full xl:min-h-0">
      {/* TOP BROADCAST COMMAND BAR */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border border-white/[0.1] bg-[#12141a] px-3.5 py-2">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-display inline-flex items-center gap-1.5 text-sm font-extrabold uppercase tracking-[0.14em] text-[#e8a838]">
            <Gavel className="h-3.5 w-3.5" />
            {snapshot.round === "initial" ? "Broadcast War Room" : "Accelerated Round"}
          </span>

          {currentPlayer && (
            <span className="font-mono border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-bold text-cyan-300">
              SET {currentPlayer.setNo} • {currentPlayer.setCode}
            </span>
          )}

          <span className="font-mono tabular-nums text-neutral-400">
            LOT <strong className="text-[#f5f2eb]">{Math.min(snapshot.currentIndex + 1, snapshot.totalQueueCount)}</strong>/
            <strong className="text-[#f5f2eb]">{snapshot.totalQueueCount}</strong>
          </span>

          <span className="hidden font-mono tabular-nums text-neutral-400 sm:inline">
            SOLD <strong className="text-emerald-400">{snapshot.purchasedPlayers.length}</strong> • UNSOLD{" "}
            <strong className="text-rose-400">{snapshot.unsoldCount}</strong>
            {(snapshot.skippedCount ?? 0) > 0 && (
              <>
                {" "}• SKIPPED <strong className="text-[#e8a838]">{snapshot.skippedCount}</strong>
              </>
            )}
          </span>

          <span
            className={`border px-2 py-0.5 text-[10px] font-extrabold tracking-widest ${isWaitingToStart
              ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
              : isPaused
                ? "border-amber-500/50 bg-amber-500/20 text-amber-300"
                : phaseBadge.cls
              }`}
          >
            {isWaitingToStart ? "WAITING TO START" : isPaused ? "PAUSED" : phaseBadge.label}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isWaitingToStart ? (
            isHost ? (
              <button
                onClick={onStartAuction}
                disabled={isStartingAuction || !snapshot.canStart}
                className="inline-flex items-center gap-1.5 bg-emerald-400 px-3.5 py-1.5 text-xs font-black uppercase tracking-wider text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
              >
                <Play className="h-3.5 w-3.5" />
                {isStartingAuction ? "Starting..." : "Start Auction"}
              </button>
            ) : (
              <span className="border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-200">
                Waiting for the host to start the auction
              </span>
            )
          ) : (
            <>
              {isHost && (
                <>
                  <button
                    onClick={isPaused ? onResume : onPause}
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
                </>
              )}

              {(isHost || (!isSoloMode && Boolean(me))) && (
                <button
                  type="button"
                  onClick={() => setShowEndConfirm(true)}
                  disabled={endPoll?.status === "ACTIVE"}
                  className="inline-flex items-center gap-1 border border-rose-500/60 bg-rose-600/20 px-2.5 py-1 text-xs font-extrabold uppercase tracking-wider text-rose-200 transition hover:bg-rose-600/35 disabled:cursor-not-allowed disabled:opacity-50"
                  title={
                    !isSoloMode && totalHumans >= 2
                      ? "Request a room-wide majority vote to end the auction and simulate remaining players via AI"
                      : "Simulate remaining players via AI and generate final squad results"
                  }
                >
                  <XCircle className="h-3 w-3" />
                  {endPoll?.status === "ACTIVE" ? "End Vote Active" : "End Auction"}
                </button>
              )}

              {me && currentPlayer && !isAiOnlySet && (
                <button
                  onClick={onRequestSkipSet}
                  disabled={poll?.status === "ACTIVE"}
                  className={`inline-flex items-center gap-1 border px-2.5 py-1 text-xs font-semibold transition-colors ${poll?.status === "ACTIVE"
                    ? "cursor-not-allowed border-amber-500/30 bg-amber-500/10 text-amber-300/60"
                    : "border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                    }`}
                  title={
                    snapshot.participants.length <= 1
                      ? "Skip the current set immediately using AI strategy"
                      : "Start a room-wide majority vote to skip the current set"
                  }
                >
                  <SkipForward className="h-3 w-3" />
                  {poll?.status === "ACTIVE"
                    ? "Skip Vote Active"
                    : snapshot.participants.length <= 1
                      ? "Skip Set"
                      : "Skip This Set"}
                </button>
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
            </>
          )}
        </div>
      </div>

      {/* SYNCHRONIZED SKIP-SET MAJORITY POLL BANNER */}
      {poll && (
        <div
          className={`shrink-0 border px-4 py-2.5 ${poll.status === "APPROVED"
            ? "border-emerald-500/50 bg-emerald-950/50"
            : poll.status === "REJECTED" || poll.status === "EXPIRED"
              ? "border-slate-700 bg-[#0b1326]"
              : "border-amber-500/50 bg-[#10192e]"
            }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-extrabold uppercase tracking-wider text-amber-300">
                  <Vote className="h-3.5 w-3.5" />
                  Do you want to skip the current set?
                </span>
                <span className="border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-bold text-sky-300">
                  SET {poll.setNo} • {poll.setCode} ({poll.setName})
                </span>
                {poll.status === "ACTIVE" && (
                  <span className="tabular-nums border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-extrabold text-amber-200">
                    {Math.ceil(poll.remainingMs / 1000)}s left
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
                <span>Requested by <strong>{poll.requestedByName}</strong></span>
                <span className="text-slate-600">•</span>
                <span className="tabular-nums">
                  Skip Set: <strong className="text-amber-300">{pollSkipCount}</strong>
                </span>
                <span className="tabular-nums">
                  Continue Set: <strong className="text-sky-300">{pollContinueCount}</strong>
                </span>
                <span className="tabular-nums text-slate-400">
                  Majority needed: <strong className="text-white">{poll.requiredMajority}</strong> / {poll.totalHumans}
                </span>
                {poll.status === "ACTIVE" && (
                  <span className="text-slate-400">
                    Remaining voters:{" "}
                    <strong className="text-slate-200">
                      {pollRemainingVoters.length === 0
                        ? "0"
                        : pollRemainingVoters.map((v) => v.displayName).join(", ")}
                    </strong>
                  </span>
                )}
              </div>
            </div>

            {poll.status === "ACTIVE" && me ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => onVoteSkipSet(poll.pollId, "SKIP")}
                  className={`border px-3 py-1.5 text-xs font-extrabold transition-colors ${myPollVote === "SKIP"
                    ? "border-amber-300 bg-amber-400 text-slate-950"
                    : "border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                    }`}
                >
                  {myPollVote === "SKIP" ? "✓ Skip Set" : "Skip Set"}
                </button>
                <button
                  onClick={() => onVoteSkipSet(poll.pollId, "CONTINUE")}
                  className={`border px-3 py-1.5 text-xs font-extrabold transition-colors ${myPollVote === "CONTINUE"
                    ? "border-sky-300 bg-sky-400 text-slate-950"
                    : "border-sky-500/50 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
                    }`}
                >
                  {myPollVote === "CONTINUE" ? "✓ Continue Set" : "Continue Set"}
                </button>
              </div>
            ) : (
              <span
                className={`border px-2.5 py-1 text-xs font-extrabold uppercase tracking-wider ${poll.status === "APPROVED"
                  ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                  : "border-slate-600 bg-slate-800 text-slate-200"
                  }`}
              >
                {poll.resolvedMessage ?? poll.status}
              </span>
            )}
          </div>
        </div>
      )}

      {/* SYNCHRONIZED END-AUCTION MAJORITY POLL BANNER */}
      {endPoll && (
        <div
          className={`shrink-0 border px-4 py-2.5 ${endPoll.status === "APPROVED"
            ? "border-emerald-500/50 bg-emerald-950/50"
            : endPoll.status === "REJECTED" || endPoll.status === "EXPIRED"
              ? "border-slate-700 bg-[#0b1326]"
              : "border-rose-500/50 bg-[#18101c]"
            }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-extrabold uppercase tracking-wider text-rose-300">
                  <Vote className="h-3.5 w-3.5" />
                  End Auction &amp; Simulate Remaining Players via AI?
                </span>
                {endPoll.status === "ACTIVE" && (
                  <span className="tabular-nums border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-extrabold text-rose-200">
                    {Math.ceil(endPoll.remainingMs / 1000)}s left
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
                <span>Requested by <strong>{endPoll.requestedByName}</strong></span>
                <span className="text-slate-600">•</span>
                <span className="tabular-nums">
                  End Auction: <strong className="text-rose-300">{endPollYesCount}</strong>
                </span>
                <span className="tabular-nums">
                  Continue: <strong className="text-sky-300">{endPollContinueCount}</strong>
                </span>
                <span className="tabular-nums text-slate-400">
                  Majority needed: <strong className="text-white">{endPoll.requiredMajority}</strong> / {endPoll.totalHumans}
                </span>
                {endPoll.status === "ACTIVE" && (
                  <span className="text-slate-400">
                    Remaining voters:{" "}
                    <strong className="text-slate-200">
                      {endPollRemainingVoters.length === 0
                        ? "0"
                        : endPollRemainingVoters.map((v) => v.displayName).join(", ")}
                    </strong>
                  </span>
                )}
              </div>
            </div>

            {endPoll.status === "ACTIVE" && me && onVoteEndAuction ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => onVoteEndAuction(endPoll.pollId, "END")}
                  className={`border px-3 py-1.5 text-xs font-extrabold transition-colors ${myEndVote === "END"
                    ? "border-rose-300 bg-rose-500 text-white"
                    : "border-rose-500/50 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                    }`}
                >
                  {myEndVote === "END" ? "✓ End Auction" : "End Auction"}
                </button>
                <button
                  onClick={() => onVoteEndAuction(endPoll.pollId, "CONTINUE")}
                  className={`border px-3 py-1.5 text-xs font-extrabold transition-colors ${myEndVote === "CONTINUE"
                    ? "border-sky-300 bg-sky-400 text-slate-950"
                    : "border-sky-500/50 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
                    }`}
                >
                  {myEndVote === "CONTINUE" ? "✓ Continue" : "Continue"}
                </button>
              </div>
            ) : (
              <span
                className={`border px-2.5 py-1 text-xs font-extrabold uppercase tracking-wider ${endPoll.status === "APPROVED"
                  ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                  : "border-slate-600 bg-slate-800 text-slate-200"
                  }`}
              >
                {endPoll.resolvedMessage ?? endPoll.status}
              </span>
            )}
          </div>
        </div>
      )}

      {snapshot.backgroundProcessingStatus && (
        <div className="shrink-0 border border-sky-500/40 bg-sky-950/60 px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-sky-200">
          {snapshot.backgroundProcessingStatus}
        </div>
      )}

      {/* 3-COLUMN BROADCAST WAR ROOM WORKSPACE */}
      <div className="grid gap-3 xl:min-h-0 xl:flex-1 xl:grid-cols-12 xl:items-stretch">
        {/* CENTER (5 COLS): PLAYER PRESENTATION & BIDDING CONTROLS */}
        <section className="order-1 xl:order-2 xl:col-span-5 xl:h-full xl:min-h-0">
          {currentPlayer && (
            <div className="flex flex-col border border-white/[0.12] bg-[#12141a] xl:h-full xl:min-h-0">
              {/* A. COMPACT PLAYER HEADER */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#060a14] px-4 py-2 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 bg-sky-500/20 px-2 py-0.5 font-extrabold text-sky-300">
                    SET {currentPlayer.setNo} • {currentPlayer.setCode}
                  </span>
                  <span className="shrink-0 font-mono text-slate-400">Sr. #{currentPlayer.srNo}</span>
                  <span className="hidden text-slate-600 sm:inline">•</span>
                  <span className="hidden font-semibold text-slate-200 sm:inline">
                    {currentPlayer.cappedStatus}
                  </span>
                  <span className="hidden text-slate-600 2xl:inline">•</span>
                  <span className="hidden truncate font-bold text-[#f5f2eb] 2xl:inline">
                    {currentPlayer.name} ({currentPlayer.country})
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  {!lot.resolved && snapshot.phaseDurationMs > 0 && (
                    <span
                      className={`inline-flex items-center gap-1.5 font-mono font-extrabold tabular-nums ${lot.phase === "GOING_ONCE" ||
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

              {!lot.resolved && snapshot.phaseDurationMs > 0 && (
                <div className="h-1 w-full shrink-0 bg-slate-900">
                  <div
                    className={`h-full transition-[width] duration-75 ease-linear ${isPaused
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

              {/* B. MAIN PLAYER INFORMATION (EXPANDED PORTRAIT + BALANCED PROFILE + STATS) */}
              <div
                key={currentPlayer.id}
                className="animate-lot-enter relative flex flex-col gap-3 overflow-y-auto p-3.5 xl:min-h-0 xl:flex-1 2xl:p-4"
              >
                {/* TOP: EXPANDED PHOTOGRAPH (LEFT) + IDENTITY DETAILS (RIGHT) */}
                <div className="grid flex-1 gap-3.5 sm:grid-cols-12 sm:items-stretch xl:min-h-0">
                  <button
                    type="button"
                    onClick={() => onInspectPlayer({ kind: "auction", data: currentPlayer })}
                    title="View full player analytics"
                    className="group relative mx-auto h-56 w-44 cursor-pointer overflow-hidden border border-white/10 bg-[#050811] transition hover:border-amber-400/50 sm:col-span-5 sm:h-full sm:min-h-[210px] sm:w-full"
                  >
                    <img
                      src={imgSrc}
                      onError={() => setImgSrc("/assets/players/placeholder.svg")}
                      alt={currentPlayer.name}
                      className="h-full w-full object-contain object-bottom p-1 transition duration-300 group-hover:scale-[1.02]"
                    />
                  </button>

                  <div className="flex min-w-0 flex-col justify-center gap-2.5 sm:col-span-7">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em]">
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

                    <h2 className="font-display text-2xl font-extrabold uppercase leading-[1.05] tracking-tight text-[#f5f2eb] sm:text-3xl 2xl:text-4xl">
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

                {/* MIDDLE: EXPANDED IPL & T20I CAREER STATISTICS */}
                <PlayerCareerStatsGrid player={currentPlayer} />

                {/* BOTTOM: LIVE BIDDING SCOREBOARD */}
                <div className="shrink-0 space-y-2">
                  <div className="grid grid-cols-3 items-center gap-2 border border-white/[0.1] bg-[#0b0c10] px-3 py-2 2xl:px-3.5 2xl:py-2.5">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Base Price
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-200 2xl:text-base">
                        {formatCr(currentPlayer.reservePriceCr)}
                      </div>
                    </div>

                    <div
                      key={`mp-bid-${lot.bidCount}`}
                      className={lot.bidCount > 0 ? "animate-bid-pulse" : ""}
                    >
                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                        {lot.currentBidCr !== null ? "Current Bid" : "Opening At"}
                      </div>
                      <div className="mt-0.5 font-mono text-xl font-black tracking-tight tabular-nums text-amber-400 sm:text-2xl">
                        {formatCr(lot.currentBidCr ?? currentPlayer.reservePriceCr)}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Leading
                      </div>
                      {lot.leaderTeamId ? (
                        <div className="animate-bid-pulse mt-0.5 flex items-center justify-end gap-1.5">
                          {snapshot.runtimeMap[lot.leaderTeamId]?.franchise.logoPath && (
                            <img
                              src={snapshot.runtimeMap[lot.leaderTeamId].franchise.logoPath!}
                              alt={lot.leaderTeamId}
                              className="h-5 w-5 object-contain 2xl:h-6 2xl:w-6"
                            />
                          )}
                          <span className="font-display text-base font-black text-white 2xl:text-lg">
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

                  {!isWaitingToStart &&
                    (lot.phase === "GOING_ONCE" ||
                      lot.phase === "GOING_TWICE" ||
                      lot.phase === "FINAL_CALL") && (
                      <div
                        className={`flex items-center justify-between border px-3 py-1.5 text-xs font-extrabold uppercase tracking-wider ${
                          lot.phase === "FINAL_CALL"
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
                              : `FINAL CALL${lot.leaderTeamId ? ` — ${lot.leaderTeamId} AT ${formatCr(lot.currentBidCr!)}` : ""}`}
                        </span>
                        <span className="font-mono tabular-nums">{countdownSec}s</span>
                      </div>
                    )}
                </div>

                {showSoldOverlay && confirmedPurchase && (
                  <LotResultOverlay
                    mode="SOLD"
                    saleKey={resultKey}
                    playerName={confirmedPurchase.name}
                    playerRole={confirmedPurchase.role}
                    franchise={
                      winningFranchise
                        ? {
                            shortName: winningFranchise.shortName,
                            name: winningFranchise.name,
                            logoPath: winningFranchise.logoPath,
                            primaryColor: winningFranchise.primaryColor,
                            secondaryColor: winningFranchise.secondaryColor,
                          }
                        : {
                            shortName: confirmedPurchase.soldToTeam,
                            name: confirmedPurchase.soldToTeam,
                            logoPath: null,
                            primaryColor: "#e8a838",
                            secondaryColor: "#191c24",
                          }
                    }
                    finalPriceCr={confirmedPurchase.soldPriceCr}
                  />
                )}

                {showSkippedOverlay && currentPlayer && (
                  <LotResultOverlay
                    mode="SKIPPED"
                    saleKey={resultKey}
                    playerName={currentPlayer.name}
                    playerRole={currentPlayer.role}
                    franchise={null}
                    finalPriceCr={0}
                  />
                )}

                {showUnsoldOverlay && (
                  <LotResultOverlay
                    mode="UNSOLD"
                    saleKey={resultKey}
                    playerName={currentPlayer.name}
                    playerRole={currentPlayer.role}
                    franchise={null}
                    finalPriceCr={0}
                  />
                )}
              </div>

              {userState && (
                <div className="shrink-0 border-t border-white/[0.08] bg-[#060a14] px-4 py-2.5 2xl:px-5 2xl:py-3.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs 2xl:mb-3">
                    <div className="flex items-center gap-2">
                      {userState.franchise.logoPath && (
                        <img
                          src={userState.franchise.logoPath}
                          alt={userTeamId}
                          className="h-6 w-6 object-contain"
                        />
                      )}
                      <div>
                        <span className="font-extrabold text-white">{userTeamId}</span>
                        <span className="mx-2 text-slate-600">•</span>
                        <span className="font-bold tabular-nums text-amber-400">
                          {formatCr(userState.purseRemainingCr)}
                        </span>
                        <span className="mx-2 text-slate-600">•</span>
                        <span className="tabular-nums text-slate-300">
                          {userState.totalPlayers}/25 ({userState.availableSlots} slots open)
                        </span>
                        <span className="mx-2 text-slate-600">•</span>
                        <span className="tabular-nums text-sky-300">
                          {userState.overseasSlots} OS open
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => onBid(crypto.randomUUID())}
                        disabled={!userValidation.allowed || lot.resolved}
                        className="inline-flex items-center gap-2 bg-amber-400 px-5 py-2 text-xs font-black uppercase tracking-wider text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 2xl:px-6 2xl:py-2.5"
                      >
                        <Gavel className="h-4 w-4" />
                        BID {formatCr(nextBidCr)}
                      </button>

                      <button
                        onClick={onWithdraw}
                        disabled={
                          isPaused ||
                          isWaitingToStart ||
                          isAiOnlySet ||
                          lot.resolved ||
                          lot.leaderTeamId === userTeamId ||
                          lot.withdrawnTeams.includes(userTeamId)
                        }
                        className="inline-flex items-center gap-1.5 border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-slate-200 hover:bg-slate-700 disabled:opacity-40 2xl:px-4 2xl:py-2.5"
                      >
                        <XCircle className="h-4 w-4 text-rose-400" />
                        WITHDRAW
                      </button>

                      <button
                        onClick={onSkipPlayer}
                        disabled={
                          isPaused ||
                          isWaitingToStart ||
                          isAiOnlySet ||
                          lot.resolved ||
                          lot.leaderTeamId === userTeamId ||
                          (isSoloMode
                            ? lot.withdrawnTeams.includes(userTeamId)
                            : userSkippedCurrent)
                        }
                        className="inline-flex items-center gap-1.5 border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-amber-200 hover:bg-amber-500/25 disabled:opacity-40 2xl:px-4 2xl:py-2.5"
                      >
                        <SkipForward className="h-4 w-4 text-amber-400" />
                        SKIP THIS PLAYER
                      </button>

                      {!isSoloMode && totalHumans > 0 && !isWaitingToStart && !isAiOnlySet && (
                        <span
                          data-testid="human-skip-counter"
                          className="inline-flex items-center border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-slate-300 tabular-nums"
                        >
                          HUMAN WITHDRAWALS: {humanSkippedCount}/{totalHumans}
                        </span>
                      )}
                    </div>

                    {userSkippedCurrent && !lot.resolved ? (
                      <div className="inline-flex items-center gap-1.5 border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-sky-200">
                        {isSoloMode
                          ? "AI AUCTION IN PROGRESS..."
                          : `WITHDRAWN — HUMAN WITHDRAWALS: ${humanSkippedCount}/${totalHumans}`}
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
          )}
        </section>

        {/* LEFT (3 COLS): 10-FRANCHISE LIVE PURSE & STATUS LEDGER */}
        <section className="order-2 flex flex-col border border-white/[0.1] bg-[#12141a] p-2.5 xl:order-1 xl:col-span-3 xl:h-full xl:min-h-0">
          <div className="mb-2 flex shrink-0 items-center justify-between border-b border-white/[0.09] pb-1.5">
            <h3 className="font-display text-xs font-extrabold uppercase tracking-[0.14em] text-[#f5f2eb]">
              Franchise Ledger
            </h3>
            <span className="font-mono text-[10px] font-bold uppercase tabular-nums text-neutral-400">
              {
                Object.values(snapshot.lotStatuses).filter(
                  (s) => s.status === "LEADING" || s.status === "BIDDING"
                ).length
              }{" "}
              ACTIVE
            </span>
          </div>

          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 xl:min-h-0 xl:flex-1 xl:grid-cols-1 xl:grid-rows-10">
            {Object.values(snapshot.runtimeMap).map((st) => {
              const sn = st.franchise.shortName;
              const info = snapshot.lotStatuses[sn] || {
                status: "WATCHING" as const,
                isUser: false,
                lastBidCr: null,
              };
              const isMe = sn === userTeamId;
              const humanName = humanOwnerByTeam.get(sn);
              const isLeading = info.status === "LEADING";
              const isBidding = info.status === "BIDDING";
              const isWithdrawnOrIneligible =
                info.status === "WITHDRAWN" || info.status === "INELIGIBLE";

              return (
                <div
                  key={sn}
                  className={`flex min-h-[48px] items-center justify-between gap-2 border px-2.5 py-1 transition-all duration-200 xl:h-full xl:min-h-0 ${isLeading
                    ? "border-amber-400 bg-amber-500/15"
                    : isBidding
                      ? "border-emerald-500/50 bg-emerald-500/10"
                      : isWithdrawnOrIneligible
                        ? "border-white/[0.05] bg-[#060a14]/70 opacity-75"
                        : "border-white/[0.08] bg-[#060a14]"
                    }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {st.franchise.logoPath && (
                      <img
                        src={st.franchise.logoPath}
                        alt={sn}
                        className={`h-6 w-6 shrink-0 object-contain 2xl:h-7 2xl:w-7 ${isLeading || isBidding ? "scale-105" : ""
                          }`}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="font-display text-xs font-extrabold tracking-wide text-white">
                          {sn}
                        </span>
                        {isMe ? (
                          <span className="bg-amber-400 px-1 text-[8px] font-black text-slate-950">
                            USER
                          </span>
                        ) : humanName ? (
                          <span className="truncate bg-sky-500/20 px-1 text-[8px] font-bold text-sky-300">
                            {humanName}
                          </span>
                        ) : (
                          <span className="bg-slate-800 px-1 text-[8px] font-bold text-slate-400">
                            BOT
                          </span>
                        )}
                      </div>
                      <div className="truncate font-mono text-[10px] tabular-nums text-slate-400">
                        {st.totalPlayers}/25 • {st.overseasSlots} OS
                        {info.lastBidCr !== null && (
                          <span className="ml-1.5 font-bold text-emerald-300">
                            • {formatCr(info.lastBidCr)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <span
                      className={`inline-block px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider leading-none ${COMP_BADGE[info.status]
                        }`}
                    >
                      {info.status}
                    </span>
                    <div className="mt-0.5 font-mono text-[11px] font-bold tabular-nums leading-none text-amber-400">
                      {formatCr(st.purseRemainingCr)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* RIGHT (4 COLS): SOLD PLAYERS & REMAINING SET STACK */}
        <div className="order-3 flex flex-col gap-2.5 xl:col-span-4 xl:h-full xl:min-h-0">
        {/* LEFT PANEL — SOLD PLAYERS & BID DETAILS */}
        <SectionFrame className="flex min-h-0 flex-1 flex-col">
          <SectionHeader
            title="Sold Players & Bid Details"
            rightSlot={
              <span className="font-mono text-[11px] font-bold tabular-nums text-emerald-400">
                {snapshot.purchasedPlayers.length} sold
              </span>
            }
          />

          {snapshot.purchasedPlayers.length === 0 ? (
            <div className="min-h-0 flex-1 px-4 py-3 text-xs text-slate-500">
              No players sold yet. Confirmed sales and bid histories will appear here.
            </div>
          ) : (
            <div className="max-h-[260px] min-h-0 flex-1 divide-y divide-white/[0.06] overflow-y-auto xl:max-h-none">
              {[...snapshot.purchasedPlayers]
                .reverse()
                .filter((p, idx, arr) => arr.findIndex((x) => x.id === p.id) === idx)
                .map((p) => {
                  const winFranchise = snapshot.runtimeMap[p.soldToTeam]?.franchise;
                  const history = snapshot.soldBidHistories?.[p.id] ?? [];
                  const bidCount = history.length > 0 ? history.length : 1;
                  const isExpanded = expandedSoldPlayerId === p.id;

                  return (
                    <div key={p.id} className="bg-[#060a14]/40">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSoldPlayerId((cur) => (cur === p.id ? null : p.id))
                        }
                        className="flex w-full items-center justify-between gap-3 px-4 py-2 text-left transition hover:bg-white/[0.03]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <img
                            src={p.photoPath || "/assets/players/placeholder.svg"}
                            alt={p.name}
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src =
                                "/assets/players/placeholder.svg";
                            }}
                            className="h-8 w-8 shrink-0 rounded-[2px] border border-white/10 bg-[#040710] object-cover"
                          />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-white">
                              {p.name}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                              {winFranchise?.logoPath && (
                                <img
                                  src={winFranchise.logoPath}
                                  alt={p.soldToTeam}
                                  className="h-3.5 w-3.5 shrink-0 object-contain"
                                />
                              )}
                              <span className="font-bold text-slate-200">{p.soldToTeam}</span>
                              <span>•</span>
                              <span className="tabular-nums">
                                {bidCount} {bidCount === 1 ? "bid" : "bids"}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2.5">
                          <span className="font-mono text-xs font-extrabold tabular-nums text-emerald-300">
                            {formatCr(p.soldPriceCr)}
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                          )}
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="border-t border-white/[0.05] bg-[#04070f] px-4 py-2">
                          <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Accepted Bid History ({bidCount})
                          </div>
                          {history.length === 0 ? (
                            <div className="flex items-center justify-between py-1 text-[11px] text-emerald-300">
                              <span className="font-semibold">
                                #1 • {p.soldToTeam} (Winning Bid)
                              </span>
                              <span className="font-mono font-bold tabular-nums">
                                {formatCr(p.soldPriceCr)}
                              </span>
                            </div>
                          ) : (
                            <div className="divide-y divide-white/[0.04]">
                              {history.map((b, bIdx) => {
                                const isWinning = bIdx === history.length - 1;
                                const bLogo =
                                  snapshot.runtimeMap[b.teamId]?.franchise.logoPath;
                                return (
                                  <div
                                    key={`${p.id}-bid-${b.sequence}`}
                                    className={`flex items-center justify-between py-1 text-[11px] ${isWinning ? "text-emerald-200" : "text-slate-300"
                                      }`}
                                  >
                                    <div className="flex items-center gap-2">
                                      <span className="w-6 font-mono text-[10px] tabular-nums text-slate-500">
                                        #{b.sequence}
                                      </span>
                                      {bLogo && (
                                        <img
                                          src={bLogo}
                                          alt={b.teamId}
                                          className="h-3.5 w-3.5 object-contain"
                                        />
                                      )}
                                      <span className="font-bold">{b.teamId}</span>
                                      {isWinning && (
                                        <span className="bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-emerald-300">
                                          Winning Bid
                                        </span>
                                      )}
                                    </div>
                                    <span className="font-mono font-bold tabular-nums">
                                      {formatCr(b.amountCr)}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </SectionFrame>

        {/* RIGHT PANEL — REMAINING PLAYERS IN CURRENT SET (ALPHABETICAL A-Z) */}
        <SectionFrame className="flex min-h-0 flex-1 flex-col">
          <SectionHeader
            title={`Remaining in ${
              currentPlayer ? `SET ${currentPlayer.setNo} • ${currentPlayer.setCode}` : "Current Set"
            }`}
            rightSlot={
              <span className="font-mono text-[11px] font-bold tabular-nums text-amber-300">
                {snapshot.remainingSetPlayers.length} left (A–Z)
              </span>
            }
          />

          {snapshot.remainingSetPlayers.length === 0 ? (
            <div className="min-h-0 flex-1 px-4 py-3 text-xs text-slate-500">
              No remaining un-auctioned players in this set.
            </div>
          ) : (
            <div className="max-h-[260px] min-h-0 flex-1 divide-y divide-white/[0.06] overflow-y-auto pb-12 xl:max-h-none">
              {snapshot.remainingSetPlayers.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 bg-[#060a14]/40 px-4 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <img
                      src={p.photoPath || "/assets/players/placeholder.svg"}
                      alt={p.name}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src =
                          "/assets/players/placeholder.svg";
                      }}
                      className="h-8 w-8 shrink-0 rounded-full border border-white/10 bg-[#040710] object-cover"
                    />
                    <div className="min-w-0">
                      <div className="truncate font-bold text-white">{p.name}</div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                        <span className="font-semibold text-slate-300">{p.role}</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-0.5">
                          {p.isOverseas && <Globe2 className="h-2.5 w-2.5 text-sky-400" />}
                          {p.country}
                        </span>
                      </div>
                    </div>
                  </div>

                  <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-amber-300">
                    {formatCr(p.reservePriceCr)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </SectionFrame>
      </div>
    </div>

      {/* END AUCTION CONFIRMATION MODAL */}
      {showEndConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md border border-rose-500/40 bg-[#0d1322] p-6 shadow-2xl">
            <div className="flex items-center gap-2.5 text-rose-300">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h3 className="font-display text-lg font-extrabold uppercase tracking-wider text-white">
                End Auction Early?
              </h3>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              {!isSoloMode && totalHumans >= 2
                ? `Requesting End Auction will open a majority vote (${Math.floor(totalHumans / 2) + 1}/${totalHumans} humans needed). Once approved, all remaining players will be simulated via AI before generating final squad results.`
                : "Are you sure you want to end this auction? All remaining players will be simulated via AI, valid transactions will be saved, and the final squad results will be generated."}
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowEndConfirm(false)}
                className="border border-white/15 bg-slate-900 px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-200 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowEndConfirm(false);
                  onEndAuction();
                }}
                className="bg-rose-600 px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-rose-500"
              >
                End Auction
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FLOATING DRAGGABLE ROOM CHAT (MULTIPLAYER ONLY) */}
      {!isSoloMode && (
        <FloatingRoomChat
          messages={snapshot.chat}
          totalChatCount={snapshot.totalChatCount}
          currentUserId={currentUserId}
          players={players}
          allPlayers={allPlayers}
          onSend={onSendChat}
          onInspectPlayer={onInspectPlayer}
        />
      )}
    </div>
  );
}
