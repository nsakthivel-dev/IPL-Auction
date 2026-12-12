"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Gavel, Users, Layers, ArrowLeftRight } from "lucide-react";
import { buildFranchiseRuntimeMap, formatCr } from "@/lib/auction-engine";
import { buildSetOrderedQueue } from "@/lib/set-manager";
import {
  activateNewSoloSession,
  createNewSoloSessionId,
  loadSoloSessionById,
  persistSoloSessionToServer,
  saveSoloSession,
  type SoloAuctionSession,
  type SoloLotSnapshot,
} from "@/lib/solo-session";
import {
  commitAtomicPurchase,
  type TransactionAuditEntry,
} from "@/lib/squad-rules";
import { CONFIRMED_TEAM_STORAGE_KEY } from "@/lib/stadiums";
import { normalizeTeamCode } from "@/lib/team-config";
import type { IplDataset } from "@/lib/data-loader";
import type { PublicRoomSnapshot } from "@/lib/multiplayer/types";
import { createInitialLotState } from "@/lib/ai/state-machine";
import { runBackgroundAuction } from "@/lib/ai/background-auction";
import type { AuctionPlayer, PurchasedPlayer } from "@/lib/types";
import { AuctionFloor } from "./AuctionFloor";
import { LiveSquadsView } from "./LiveSquadsView";
import { MegaAuctionSetsView } from "./MegaAuctionSetsView";
import { PlayerPoolView } from "./PlayerPoolView";
import { MultiplayerResults } from "./multiplayer/MultiplayerResults";
import { PlayerAnalyticsModal, type InspectablePlayer } from "./PlayerAnalyticsModal";

type NavTab = "auction" | "squad" | "pool";

interface Props {
  initialData: IplDataset;
  initialTeamId?: string | null;
  initialSessionId?: string | null;
  initialMode?: string | null;
  auctionType?: "normal" | "mega";
  initialPersistedSession?: SoloAuctionSession | null;
}

function buildAuctionUrl(teamId: string, sessionId: string, auctionType: "normal" | "mega"): string {
  const base = `/auction?team=${encodeURIComponent(teamId)}&session=${encodeURIComponent(sessionId)}`;
  return auctionType === "mega" ? `${base}&auctionType=mega` : base;
}

export function AuctionApp({
  initialData,
  initialTeamId = null,
  initialSessionId = null,
  initialMode = null,
  auctionType = "normal",
  initialPersistedSession = null,
}: Props) {
  const router = useRouter();
  const [dataset, setDataset] = useState<IplDataset>(initialData);
  const [activeTab, setActiveTab] = useState<NavTab>("auction");
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(
    initialTeamId ? normalizeTeamCode(initialTeamId) : null
  );
  const [sessionId, setSessionId] = useState<string>(() => initialSessionId || createNewSoloSessionId());
  const [sessionCreatedAt, setSessionCreatedAt] = useState<number>(() => Date.now());
  const [lotSnapshot, setLotSnapshot] = useState<SoloLotSnapshot | undefined>(undefined);
  const [hydrated, setHydrated] = useState(false);

  // Auction runtime state (does NOT start until user clicks START AUCTION)
  const [auctionStarted, setAuctionStarted] = useState<boolean>(false);
  const [auctionQueue, setAuctionQueue] = useState<AuctionPlayer[]>(() =>
    buildSetOrderedQueue(initialData.finalAuctionList)
  );
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [purchasedPlayers, setPurchasedPlayers] = useState<PurchasedPlayer[]>([]);
  const [unsoldPool, setUnsoldPool] = useState<AuctionPlayer[]>([]);
  const [round, setRound] = useState<"initial" | "accelerated">("initial");
  const [auctionEnded, setAuctionEnded] = useState<boolean>(false);
  const [inspectedPlayer, setInspectedPlayer] = useState<InspectablePlayer | null>(null);
  const [txAuditLog, setTxAuditLog] = useState<TransactionAuditEntry[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const sessionVersionRef = React.useRef<number | undefined>(initialPersistedSession?.version);
  const persistInFlightRef = React.useRef<boolean>(false);

  // Initialize a fresh session for mode=new, or restore an explicit sessionId on refresh/resume
  useEffect(() => {
    let resolved = initialTeamId ? normalizeTeamCode(initialTeamId) : null;
    if (resolved && dataset.franchises.some((f) => f.shortName === resolved)) {
      try {
        window.localStorage.setItem(CONFIRMED_TEAM_STORAGE_KEY, resolved);
      } catch {
        // Ignore storage errors
      }
    } else {
      try {
        const rawSaved = window.localStorage.getItem(CONFIRMED_TEAM_STORAGE_KEY);
        const saved = rawSaved ? normalizeTeamCode(rawSaved) : null;
        if (saved && dataset.franchises.some((f) => f.shortName === saved)) {
          resolved = saved;
          window.localStorage.setItem(CONFIRMED_TEAM_STORAGE_KEY, saved);
        }
      } catch {
        // Ignore storage errors
      }
    }

    if (!resolved) {
      router.replace("/select-franchise");
      return;
    }

    setSelectedTeamId(resolved);

    const isExplicitNew = initialMode === "new" || !initialSessionId;
    const localSession =
      !isExplicitNew && initialSessionId
        ? loadSoloSessionById(initialSessionId)
        : null;
    const existingSession =
      initialPersistedSession && initialPersistedSession.sessionId === initialSessionId
        ? initialPersistedSession
        : localSession &&
            (localSession.auctionType === "mega" ? "mega" : "normal") === auctionType
          ? localSession
          : null;

    if (!isExplicitNew && initialMode === "resume" && !existingSession) {
      setRecoveryError(
        `Could not restore auction session "${initialSessionId}". It may have expired or belongs to a different auction mode.`
      );
      setHydrated(true);
      return;
    }

    if (existingSession && existingSession.teamId === resolved) {
      const playerById = new Map(
        dataset.finalAuctionList.map((p) => [p.id, p])
      );
      const restoredQueue = existingSession.queueIds
        .map((id) => playerById.get(id))
        .filter((p): p is AuctionPlayer => Boolean(p));

      if (restoredQueue.length > 0) {
        sessionVersionRef.current = existingSession.version;
        setSessionId(existingSession.sessionId);
        setSessionCreatedAt(existingSession.createdAt);
        setAuctionQueue(restoredQueue);
        setAuctionStarted(Boolean(existingSession.auctionStarted));
        setAuctionEnded(Boolean(existingSession.auctionEnded));
        setRound(existingSession.round === "accelerated" ? "accelerated" : "initial");
        setCurrentIndex(
          Math.min(Math.max(0, existingSession.currentIndex || 0), restoredQueue.length)
        );

        let runningPurchased: PurchasedPlayer[] = [];
        for (const item of existingSession.purchased || []) {
          const pl = playerById.get(item.playerId);
          if (!pl) continue;
          const res = commitAtomicPurchase(
            dataset.franchises,
            dataset.retainedPlayers,
            runningPurchased,
            pl,
            item.teamId,
            item.priceCr,
            item.round || "initial",
            auctionType
          );
          if (res.ok) {
            runningPurchased = res.purchasedPlayers;
          }
        }
        setPurchasedPlayers(runningPurchased);

        const restoredUnsold = (existingSession.unsoldIds || [])
          .map((id) => playerById.get(id))
          .filter((p): p is AuctionPlayer => Boolean(p))
          .map((p) => ({ ...p, status: "unsold" as const }));
        setUnsoldPool(restoredUnsold);
        setLotSnapshot(existingSession.lotSnapshot);

        if (typeof window !== "undefined") {
          window.history.replaceState(
            null,
            "",
            buildAuctionUrl(resolved, existingSession.sessionId, auctionType)
          );
        }
        setHydrated(true);
        return;
      }
    }

    // Fresh Solo Auction session: never reuse previous auction state
    const freshSessionId =
      initialMode === "new" && initialSessionId
        ? initialSessionId
        : createNewSoloSessionId();
    const freshQueue = buildSetOrderedQueue(dataset.finalAuctionList);
    activateNewSoloSession(freshSessionId, auctionType);
    sessionVersionRef.current = undefined;
    setSessionId(freshSessionId);
    setSessionCreatedAt(Date.now());
    setAuctionStarted(false);
    setAuctionEnded(false);
    setRound("initial");
    setAuctionQueue(freshQueue);
    setCurrentIndex(0);
    setPurchasedPlayers([]);
    setUnsoldPool([]);
    setLotSnapshot(undefined);
    setValidationError(null);
    setTxAuditLog([]);

    if (typeof window !== "undefined") {
      window.history.replaceState(
        null,
        "",
        buildAuctionUrl(resolved, freshSessionId, auctionType)
      );
    }

    setHydrated(true);
  }, [
    initialTeamId,
    initialSessionId,
    initialMode,
    auctionType,
    initialPersistedSession,
    dataset.franchises,
    dataset.retainedPlayers,
    dataset.finalAuctionList,
    router,
  ]);

  // Persist authoritative session-scoped auction state on every state change
  useEffect(() => {
    if (!hydrated || !selectedTeamId || !sessionId || recoveryError) return;
    const payload: SoloAuctionSession = {
      sessionId,
      auctionType,
      teamId: selectedTeamId,
      version: sessionVersionRef.current,
      auctionEnded,
      createdAt: sessionCreatedAt,
      updatedAt: Date.now(),
      auctionStarted,
      round,
      queueIds: auctionQueue.map((p) => p.id),
      currentIndex,
      purchased: purchasedPlayers.map((p) => ({
        playerId: p.id,
        teamId: p.soldToTeam,
        priceCr: p.soldPriceCr,
        round: p.round,
      })),
      unsoldIds: unsoldPool.map((p) => p.id),
      lotSnapshot,
    };
    saveSoloSession(payload);
    if (!persistInFlightRef.current) {
      persistInFlightRef.current = true;
      void persistSoloSessionToServer(payload, sessionVersionRef.current)
        .then((res) => {
          if (res.ok && typeof res.version === "number") {
            sessionVersionRef.current = res.version;
          }
        })
        .finally(() => {
          persistInFlightRef.current = false;
        });
    }
  }, [
    hydrated,
    recoveryError,
    sessionId,
    auctionType,
    auctionEnded,
    sessionCreatedAt,
    selectedTeamId,
    auctionStarted,
    round,
    auctionQueue,
    currentIndex,
    purchasedPlayers,
    unsoldPool,
    lotSnapshot,
  ]);

  const runtimeMap = useMemo(
    () =>
      buildFranchiseRuntimeMap(
        dataset.franchises,
        dataset.retainedPlayers,
        purchasedPlayers
      ),
    [dataset.franchises, dataset.retainedPlayers, purchasedPlayers]
  );

  const activeUserState = selectedTeamId ? runtimeMap[selectedTeamId] : null;

  const handleStartAuction = useCallback(() => {
    setAuctionQueue(buildSetOrderedQueue(dataset.finalAuctionList));
    setCurrentIndex(0);
    setPurchasedPlayers([]);
    setUnsoldPool([]);
    setRound("initial");
    setValidationError(null);
    setAuctionStarted(true);
  }, [dataset.finalAuctionList]);

  const handlePlayerSold = useCallback(
    (player: AuctionPlayer, teamId: string, priceCr: number) => {
      setPurchasedPlayers((prev) => {
        const res = commitAtomicPurchase(
          dataset.franchises,
          dataset.retainedPlayers,
          prev,
          player,
          teamId,
          priceCr,
          round,
          auctionType
        );
        setTxAuditLog((log) => [res.auditEntry, ...log]);
        if (!res.ok) {
          setValidationError(
            `Transaction rejected for ${teamId} (${player.name}): ${res.reason}`
          );
          return prev;
        }
        setValidationError(null);
        return res.purchasedPlayers;
      });
    },
    [dataset.franchises, dataset.retainedPlayers, round]
  );

  const handlePlayerUnsold = useCallback((player: AuctionPlayer) => {
    setValidationError(null);
    if (auctionType === "mega" && player.isLegend) {
      const hasNormalRemaining = auctionQueue.some((p, idx) => idx > currentIndex && !p.isLegend);
      if (hasNormalRemaining) {
        setAuctionQueue((prev) => {
          const firstNormalIdx = prev.findIndex((p, idx) => idx > currentIndex && !p.isLegend);
          if (firstNormalIdx < 0) return prev;
          const copy = [...prev];
          copy.splice(firstNormalIdx, 0, { ...player, status: "eligible" });
          return copy;
        });
        return;
      }
    }
    setUnsoldPool((prev) =>
      prev.some((p) => p.id === player.id)
        ? prev
        : [...prev, { ...player, status: "unsold" }]
    );
  }, [auctionType, currentIndex]);

  const handleAdvanceLot = useCallback(() => {
    setCurrentIndex((i) => i + 1);
  }, []);

  const handleBatchResolve = useCallback(
    (
      sold: Array<{ player: AuctionPlayer; teamId: string; priceCr: number }>,
      unsold: AuctionPlayer[]
    ) => {
      if (sold.length > 0) {
        setPurchasedPlayers((prev) => {
          let running = prev;
          const entries: TransactionAuditEntry[] = [];
          for (const s of sold) {
            const res = commitAtomicPurchase(
              dataset.franchises,
              dataset.retainedPlayers,
              running,
              s.player,
              s.teamId,
              s.priceCr,
              round,
              auctionType
            );
            entries.push(res.auditEntry);
            if (res.ok) {
              running = res.purchasedPlayers;
            }
          }
          setTxAuditLog((log) => [...entries.reverse(), ...log]);
          return running;
        });
      }
      if (unsold.length > 0) {
        setUnsoldPool((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const additions = unsold
            .filter((u) => !existingIds.has(u.id))
            .map((u) => ({ ...u, status: "unsold" as const }));
          return [...prev, ...additions];
        });
      }
      setCurrentIndex((i) => i + sold.length + unsold.length);
    },
    [dataset.franchises, dataset.retainedPlayers, round]
  );

  const handleStartAcceleratedRound = useCallback(() => {
    if (unsoldPool.length === 0) return;
    setRound("accelerated");
    setAuctionQueue(buildSetOrderedQueue(unsoldPool));
    setUnsoldPool([]);
    setCurrentIndex(0);
  }, [unsoldPool]);

  const handleEndAuctionWithAi = useCallback(() => {
    if (!selectedTeamId) {
      setAuctionEnded(true);
      return;
    }

    const alreadySoldIds = new Set(purchasedPlayers.map((p) => p.id));
    const alreadyUnsoldIds = new Set(unsoldPool.map((p) => p.id));
    const currentUnresolvedId =
      lotSnapshot && !lotSnapshot.lot.resolved ? lotSnapshot.lot.player?.id ?? null : null;

    const playersToProcess = auctionQueue
      .slice(currentIndex)
      .filter(
        (p) =>
          p.id === currentUnresolvedId ||
          (!alreadySoldIds.has(p.id) && !alreadyUnsoldIds.has(p.id))
      );

    if (playersToProcess.length > 0) {
      const bgResult = runBackgroundAuction({
        operationId: crypto.randomUUID(),
        franchises: dataset.franchises,
        retainedPlayers: dataset.retainedPlayers,
        initialPurchased: purchasedPlayers,
        playersToProcess,
        remainingQueueAfterScope: [],
        excludedTeamIds: new Set([selectedTeamId]),
        statsMap: dataset.playerStatistics,
        round,
        auctionType,
        initialLot:
          lotSnapshot && lotSnapshot.lot.player && !lotSnapshot.lot.resolved
            ? {
                playerId: lotSnapshot.lot.player.id,
                currentBidCr: lotSnapshot.lot.currentBidCr,
                leaderTeamId: lotSnapshot.lot.leaderTeamId,
                withdrawnTeams: new Set([
                  ...lotSnapshot.lot.withdrawnTeams,
                  selectedTeamId,
                ]),
                initialBids: [],
              }
            : null,
      });

      if (bgResult.soldResults.length > 0) {
        setPurchasedPlayers(bgResult.purchasedPlayers);
        const entries: TransactionAuditEntry[] = bgResult.soldResults.map((s) => ({
          id: crypto.randomUUID(),
          timestamp: Date.now(),
          playerId: s.player.id,
          playerName: s.player.name,
          teamId: s.teamId,
          amountCr: s.priceCr,
          isOverseas: s.player.isOverseas,
          status: "CONFIRMED",
        }));
        setTxAuditLog((log) => [...entries.reverse(), ...log]);
      }

      if (bgResult.unsoldResults.length > 0) {
        setUnsoldPool((prev) => {
          const existing = new Set(prev.map((u) => u.id));
          const additions = bgResult.unsoldResults
            .filter((u) => !existing.has(u.id))
            .map((u) => ({ ...u, status: "unsold" as const }));
          return [...prev, ...additions];
        });
      }
    }

    setCurrentIndex(auctionQueue.length);
    setLotSnapshot(undefined);
    setAuctionEnded(true);
  }, [
    selectedTeamId,
    purchasedPlayers,
    unsoldPool,
    lotSnapshot,
    auctionQueue,
    currentIndex,
    dataset.franchises,
    dataset.retainedPlayers,
    dataset.playerStatistics,
    round,
  ]);

  const handleResetAuction = useCallback(() => {
    const nextSessionId = createNewSoloSessionId();
    activateNewSoloSession(nextSessionId, auctionType);
    sessionVersionRef.current = undefined;
    setSessionId(nextSessionId);
    setSessionCreatedAt(Date.now());
    setAuctionStarted(false);
    setAuctionEnded(false);
    setRound("initial");
    setAuctionQueue(buildSetOrderedQueue(dataset.finalAuctionList));
    setCurrentIndex(0);
    setPurchasedPlayers([]);
    setUnsoldPool([]);
    setLotSnapshot(undefined);
    setValidationError(null);
    setTxAuditLog([]);
    if (typeof window !== "undefined" && selectedTeamId) {
      window.history.replaceState(
        null,
        "",
        buildAuctionUrl(selectedTeamId, nextSessionId, auctionType)
      );
    }
  }, [dataset.finalAuctionList, selectedTeamId, auctionType]);

  const isAuctionCompleted =
    auctionEnded ||
    (auctionStarted &&
      currentIndex >= auctionQueue.length &&
      (round === "accelerated" || unsoldPool.length === 0));
  const isFloorPhase = activeTab === "auction" && !isAuctionCompleted;

  const persistedSoloResultRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (!isAuctionCompleted || !hydrated || !selectedTeamId) return;
    if (persistedSoloResultRef.current === sessionId) return;
    persistedSoloResultRef.current = sessionId;
    fetch("/api/solo/results", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ snapshot: finalSoloSnapshot }),
    }).catch(() => {
      persistedSoloResultRef.current = null;
    });
  }, [isAuctionCompleted, hydrated, selectedTeamId, sessionId]);

  const notAuctionedIds = useMemo(() => {
    if (!isAuctionCompleted) return [];
    const soldSet = new Set(purchasedPlayers.map((p) => p.id));
    const unsoldSet = new Set(unsoldPool.map((p) => p.id));
    return dataset.finalAuctionList
      .filter((p) => !soldSet.has(p.id) && !unsoldSet.has(p.id))
      .map((p) => p.id);
  }, [isAuctionCompleted, dataset.finalAuctionList, purchasedPlayers, unsoldPool]);

  const finalSoloSnapshot: PublicRoomSnapshot = useMemo(() => {
    const bots = Object.keys(runtimeMap)
      .filter((fid) => fid !== selectedTeamId)
      .map((fid) => ({ franchiseId: fid, addedAt: 0 }));
    return {
      roomId: `solo-${sessionId}`,
      roomCode: "SOLO",
      auctionType,
      hostUserId: "solo-user",
      status: "COMPLETED",
      maxHumans: 1,
      visibility: "PRIVATE",
      paceMode: "realistic",
      participants: selectedTeamId
        ? [
            {
              userId: "solo-user",
              displayName: "You (Solo)",
              avatar: "🏏",
              franchiseId: selectedTeamId,
              isHost: true,
              isReady: true,
              isConnected: true,
              joinedAt: 0,
            },
          ]
        : [],
      bots,
      chat: [],
      runtimeMap,
      currentPlayer: null,
      totalQueueCount: auctionQueue.length,
      currentIndex,
      round,
      lot: createInitialLotState(null),
      lotStatuses: {},
      countdownMs: 0,
      phaseDurationMs: 0,
      purchasedPlayers,
      soldBidHistories: {},
      remainingSetPlayers: [],
      unsoldCount: unsoldPool.length,
      skippedCount: 0,
      notAuctionedCount: notAuctionedIds.length,
      unsoldIds: unsoldPool.map((p) => p.id),
      skippedIds: [],
      notAuctionedIds,
      aiOnlySetNo: null,
      aiOnlySetCode: null,
      aiOnlySetName: null,
      userSkippedTeams: [],
      skipPoll: null,
      feed: [],
      canStart: false,
      startBlockedReason: null,
      createdAt: sessionCreatedAt,
      updatedAt: Date.now(),
    };
  }, [
    runtimeMap,
    selectedTeamId,
    sessionId,
    auctionQueue.length,
    currentIndex,
    round,
    purchasedPlayers,
    unsoldPool,
    notAuctionedIds,
    sessionCreatedAt,
  ]);

  const navItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "auction", label: "Auction Floor", icon: Gavel },
    { id: "squad", label: "Squads", icon: Users },
    { id: "pool", label: "Sets", icon: Layers },
  ];

  if (recoveryError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0b0c10] px-6 text-center text-[#f5f2eb]">
        <div className="max-w-md border border-rose-500/40 bg-[#12141a] p-6">
          <div className="font-mono text-xs font-bold uppercase tracking-widest text-rose-400">
            Session Recovery Error
          </div>
          <p className="mt-3 text-sm text-neutral-300">{recoveryError}</p>
          <Link
            href="/mode"
            className="mt-5 inline-flex items-center gap-2 bg-[#e8a838] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0b0c10]"
          >
            Return to Auction Desk
          </Link>
        </div>
      </div>
    );
  }

  if (!hydrated || !selectedTeamId || !activeUserState) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#060a14] text-sm text-slate-400">
        Initializing IPL 2027 Auction Room...
      </div>
    );
  }

  return (
    <div
      className={`bg-broadcast-grid text-[#f5f2eb] ${
        isFloorPhase
          ? "min-h-screen xl:flex xl:h-[100dvh] xl:flex-col xl:overflow-hidden"
          : "min-h-screen"
      }`}
    >
      {/* Top Navbar (matches Multiplayer War Room Header) */}
      <header className="sticky top-0 z-40 shrink-0 border-b border-white/[0.1] bg-[#0b0c10]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4 px-4 py-2 sm:px-6">
          <Link href="/" className="flex items-center gap-3">
            <img
              src="/assets/logo.png"
              alt="TATA IPL 2027"
              className="h-9 w-9 object-contain"
            />
            <div className="border-l border-white/15 pl-3">
              <div className="font-display text-sm font-extrabold uppercase tracking-[0.16em] text-[#e8a838]">
                {auctionType === "mega" ? "TATA IPL 2027 // MEGA AUCTION" : "TATA IPL 2027 // WAR ROOM"}
              </div>
              <div className="font-mono text-[11px] text-neutral-400">
                {auctionType === "mega"
                  ? "MEGA AUCTION • ₹130 CR PURSE • 2 COMPULSORY LEGENDS"
                  : "SOLO MODE • 1 HUMAN • 9 BOTS"}
              </div>
            </div>
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            {!isAuctionCompleted && (
              <nav className="flex items-center border border-white/10 bg-[#0b0c10] p-0.5 text-xs">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-bold uppercase tracking-wider transition ${
                        active
                          ? "bg-[#e8a838] text-[#0b0c10]"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {item.label}
                    </button>
                  );
                })}
              </nav>
            )}

            <div className="flex items-center gap-2.5 border border-white/15 bg-[#12141a] px-3 py-1.5 text-xs">
              {activeUserState.franchise.logoPath && (
                <img
                  src={activeUserState.franchise.logoPath}
                  alt={activeUserState.franchise.shortName}
                  className="h-5 w-5 object-contain"
                />
              )}
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-extrabold text-[#f5f2eb]">
                  {activeUserState.franchise.shortName}
                </span>
                <span className="font-mono font-bold tabular-nums text-[#e8a838]">
                  {formatCr(activeUserState.purseRemainingCr)}
                </span>
              </div>
            </div>

            <Link
              href={`/select-franchise?team=${encodeURIComponent(selectedTeamId)}`}
              title="Change Franchise"
              className="inline-flex items-center gap-1 border border-white/15 bg-[#12141a] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-white/30 hover:text-white"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Change</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Horizontal Live Sold Players Ticker */}
      <div className="border-b border-white/[0.08] bg-[#04070f]">
        <div className="mx-auto flex max-w-[1440px] items-center overflow-hidden px-4 sm:px-6">
          <div className="flex shrink-0 items-center gap-2 border-r border-white/[0.08] py-2 pr-3.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-300">
            <span
              className={`h-1.5 w-1.5 rounded-full ${purchasedPlayers.length > 0
                  ? "bg-emerald-400 animate-pulse"
                  : "bg-slate-600"
                }`}
            />
            <span>Live Sold</span>
          </div>

          {purchasedPlayers.length === 0 ? (
            <div className="truncate py-2 pl-4 text-xs text-slate-500">
              Auction yet to begin — confirmed player sales will stream here live.
            </div>
          ) : (
            <div className="auction-ticker-wrap relative flex-1 overflow-hidden py-2">
              <div
                className="auction-ticker-track flex items-center whitespace-nowrap"
                style={{
                  animationDuration: `${Math.max(45, Math.min(30, purchasedPlayers.length) * 6)}s`,
                }}
              >
                {[0, 1].map((dup) => (
                  <div key={dup} className="flex items-center">
                    {purchasedPlayers.slice(0, 30).map((p) => {
                      const logo = runtimeMap[p.soldToTeam]?.franchise.logoPath;
                      return (
                        <React.Fragment key={`${dup}-${p.id}`}>
                          <button
                            onClick={() =>
                              setInspectedPlayer({ kind: "auction", data: p })
                            }
                            className="inline-flex items-center gap-2 px-4 text-xs transition hover:text-amber-300"
                          >
                            <span className="font-bold text-emerald-400">
                              SOLD:
                            </span>
                            <span className="font-semibold text-white">
                              {p.name}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              ({p.role})
                            </span>
                            <span className="text-slate-600">→</span>
                            {logo && (
                              <img
                                src={logo}
                                alt={p.soldToTeam}
                                className="h-4 w-4 object-contain"
                              />
                            )}
                            <span className="font-bold text-slate-200">
                              {p.soldToTeam}
                            </span>
                            <span className="font-extrabold tabular-nums text-amber-400">
                              {formatCr(p.soldPriceCr)}
                            </span>
                          </button>
                          <span className="text-white/15">|</span>
                        </React.Fragment>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main Content */}
      <main
        className={`mx-auto w-full max-w-[1600px] px-4 sm:px-6 ${
          isFloorPhase
            ? "py-3 xl:flex xl:min-h-0 xl:flex-1 xl:flex-col xl:py-2.5"
            : "py-4"
        }`}
      >
        {validationError && (
          <div className="mb-4 flex items-center justify-between border border-rose-500/50 bg-rose-950/60 px-4 py-2.5 text-xs font-semibold text-rose-200">
            <span>{validationError}</span>
            <button
              onClick={() => setValidationError(null)}
              className="ml-4 text-rose-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}
        {auctionType === "mega" && !isAuctionCompleted && (
          <div className="mb-3 border border-amber-500/30 bg-[#12141a]/95 p-3">
            <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-amber-400">
              <span>Compulsory Legend Tracker (2 Legends Per Franchise)</span>
              <span className="font-mono text-neutral-300">
                {Object.values(runtimeMap).filter((s) => (s.legendCount ?? 0) === 2).length}/10 Complete
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5 lg:grid-cols-10">
              {Object.values(runtimeMap).map((st) => {
                const l1 = st.legends?.[0]?.name?.split(" ").slice(-1)[0] || "—";
                const l2 = st.legends?.[1]?.name?.split(" ").slice(-1)[0] || "—";
                const done = (st.legendCount ?? 0) >= 2;
                return (
                  <div
                    key={st.franchise.shortName}
                    className={`border px-2 py-1.5 text-[10px] ${
                      done
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                        : "border-white/10 bg-[#0b0c10] text-neutral-300"
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span>{st.franchise.shortName}</span>
                      <span className={done ? "text-emerald-400" : "text-amber-400"}>
                        {st.legendCount ?? 0}/2
                      </span>
                    </div>
                    <div className="truncate text-[9px] text-neutral-400">
                      {l1} • {l2}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {isAuctionCompleted ? (
          <MultiplayerResults
            snapshot={finalSoloSnapshot}
            currentUserId="solo-user"
            isSoloMode
            onResetAuction={handleResetAuction}
          />
        ) : activeTab === "auction" ? (
          <AuctionFloor
            key={sessionId}
            userTeamId={selectedTeamId}
            auctionType={auctionType}
            runtimeMap={runtimeMap}
            statsMap={dataset.playerStatistics}
            auctionStarted={auctionStarted}
            totalRegisteredPlayers={dataset.finalAuctionList.length}
            auctionQueue={auctionQueue}
            currentIndex={currentIndex}
            unsoldPool={unsoldPool}
            purchasedPlayers={purchasedPlayers}
            round={round}
            initialLotSnapshot={lotSnapshot}
            onLotSnapshotChange={setLotSnapshot}
            onStartAuction={handleStartAuction}
            onPlayerSold={handlePlayerSold}
            onPlayerUnsold={handlePlayerUnsold}
            onAdvanceLot={handleAdvanceLot}
            onBatchResolve={handleBatchResolve}
            onStartAcceleratedRound={handleStartAcceleratedRound}
            onResetAuction={handleResetAuction}
            onEndAuction={handleEndAuctionWithAi}
            onInspectPlayer={setInspectedPlayer}
          />
        ) : activeTab === "squad" ? (
          <LiveSquadsView
            runtimeMap={runtimeMap}
            auctionId={`solo-${sessionId}`}
            initialTeamId={selectedTeamId}
            ownerByTeam={{ [selectedTeamId]: "You (Solo)" }}
          />
        ) : auctionType === "mega" ? (
          <MegaAuctionSetsView
            auctionList={dataset.finalAuctionList}
            purchasedPlayers={purchasedPlayers}
            unsoldPool={unsoldPool}
            currentAuctionPlayerId={
              auctionStarted ? auctionQueue[currentIndex]?.id ?? null : null
            }
            activeSetNo={
              auctionStarted && auctionQueue[currentIndex]
                ? auctionQueue[currentIndex].setNo
                : null
            }
            isCompleted={isAuctionCompleted}
            onInspectPlayer={setInspectedPlayer}
            onReturnToFloor={() => setActiveTab("auction")}
          />
        ) : (
          <PlayerPoolView
            auctionList={dataset.finalAuctionList}
            retainedPlayers={dataset.retainedPlayers}
            releasedPlayers={dataset.releasedPlayers}
            tradedPlayers={dataset.tradedPlayers}
            purchasedPlayers={purchasedPlayers}
            unsoldPool={unsoldPool}
            notAuctionedIds={notAuctionedIds}
            isCompleted={isAuctionCompleted}
            currentAuctionPlayerId={
              auctionStarted ? auctionQueue[currentIndex]?.id ?? null : null
            }
            activeSetNo={
              auctionStarted && auctionQueue[currentIndex]
                ? auctionQueue[currentIndex].setNo
                : null
            }
            onInspectPlayer={setInspectedPlayer}
          />
        )}
      </main>

      <PlayerAnalyticsModal
        player={inspectedPlayer}
        stats={
          inspectedPlayer
            ? dataset.playerStatistics[inspectedPlayer.data.id]
            : undefined
        }
        onClose={() => setInspectedPlayer(null)}
      />
    </div>
  );
}
