"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Gavel, Users, Trophy, Database, ArrowLeftRight } from "lucide-react";
import { buildFranchiseRuntimeMap, formatCr } from "@/lib/auction-engine";
import { buildSetOrderedQueue } from "@/lib/set-manager";
import {
  activateNewSoloSession,
  createNewSoloSessionId,
  loadSoloSessionById,
  saveSoloSession,
  type SoloLotSnapshot,
} from "@/lib/solo-session";
import {
  commitAtomicPurchase,
  type TransactionAuditEntry,
} from "@/lib/squad-rules";
import { CONFIRMED_TEAM_STORAGE_KEY } from "@/lib/stadiums";
import type { IplDataset } from "@/lib/data-loader";
import type { AuctionPlayer, PurchasedPlayer } from "@/lib/types";
import { AuctionFloor } from "./AuctionFloor";
import { LiveSquadsView } from "./LiveSquadsView";
import { PlayerPoolView } from "./PlayerPoolView";
import { SquadManagementView } from "./SquadManagementView";
import { AdminSyncView } from "./AdminSyncView";
import { PlayerAnalyticsModal, type InspectablePlayer } from "./PlayerAnalyticsModal";

type NavTab = "auction" | "pool" | "squad" | "sync";

interface Props {
  initialData: IplDataset;
  initialTeamId?: string | null;
  initialSessionId?: string | null;
  initialMode?: string | null;
}

export function AuctionApp({
  initialData,
  initialTeamId = null,
  initialSessionId = null,
  initialMode = null,
}: Props) {
  const router = useRouter();
  const [dataset, setDataset] = useState<IplDataset>(initialData);
  const [activeTab, setActiveTab] = useState<NavTab>("auction");
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(initialTeamId);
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
  const [squadSubTab, setSquadSubTab] = useState<"all" | "xi">("all");
  const [inspectedPlayer, setInspectedPlayer] = useState<InspectablePlayer | null>(null);
  const [txAuditLog, setTxAuditLog] = useState<TransactionAuditEntry[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Initialize a fresh session for mode=new, or restore an explicit sessionId on refresh/resume
  useEffect(() => {
    let resolved = initialTeamId;
    if (resolved && dataset.franchises.some((f) => f.shortName === resolved)) {
      try {
        window.localStorage.setItem(CONFIRMED_TEAM_STORAGE_KEY, resolved);
      } catch {
        // Ignore storage errors
      }
    } else {
      try {
        const saved = window.localStorage.getItem(CONFIRMED_TEAM_STORAGE_KEY);
        if (saved && dataset.franchises.some((f) => f.shortName === saved)) {
          resolved = saved;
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
    const existingSession =
      !isExplicitNew && initialSessionId
        ? loadSoloSessionById(initialSessionId)
        : null;

    if (existingSession && existingSession.teamId === resolved) {
      const playerById = new Map(
        dataset.finalAuctionList.map((p) => [p.id, p])
      );
      const restoredQueue = existingSession.queueIds
        .map((id) => playerById.get(id))
        .filter((p): p is AuctionPlayer => Boolean(p));

      if (restoredQueue.length > 0) {
        setSessionId(existingSession.sessionId);
        setSessionCreatedAt(existingSession.createdAt);
        setAuctionQueue(restoredQueue);
        setAuctionStarted(Boolean(existingSession.auctionStarted));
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
            item.round || "initial"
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

        if (initialMode === "resume" && typeof window !== "undefined") {
          window.history.replaceState(
            null,
            "",
            `/auction?team=${encodeURIComponent(resolved)}&session=${encodeURIComponent(
              existingSession.sessionId
            )}`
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
    activateNewSoloSession(freshSessionId);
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
        `/auction?team=${encodeURIComponent(resolved)}&session=${encodeURIComponent(
          freshSessionId
        )}`
      );
    }

    setHydrated(true);
  }, [
    initialTeamId,
    initialSessionId,
    initialMode,
    dataset.franchises,
    dataset.retainedPlayers,
    dataset.finalAuctionList,
    router,
  ]);

  // Persist authoritative session-scoped auction state on every state change
  useEffect(() => {
    if (!hydrated || !selectedTeamId || !sessionId) return;
    saveSoloSession({
      sessionId,
      teamId: selectedTeamId,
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
    });
  }, [
    hydrated,
    sessionId,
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
          round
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
    setUnsoldPool((prev) =>
      prev.some((p) => p.id === player.id)
        ? prev
        : [...prev, { ...player, status: "unsold" }]
    );
  }, []);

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
              round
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

  const handleResetAuction = useCallback(() => {
    const nextSessionId = createNewSoloSessionId();
    activateNewSoloSession(nextSessionId);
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
        `/auction?team=${encodeURIComponent(selectedTeamId)}&session=${encodeURIComponent(
          nextSessionId
        )}`
      );
    }
  }, [dataset.finalAuctionList, selectedTeamId]);

  const handleSyncComplete = useCallback(async () => {
    const res = await fetch("/api/data");
    if (res.ok) {
      const fresh: IplDataset = await res.json();
      setDataset(fresh);
      setAuctionStarted(false);
      setAuctionQueue(buildSetOrderedQueue(fresh.finalAuctionList));
      setCurrentIndex(0);
      setPurchasedPlayers([]);
      setUnsoldPool([]);
      setRound("initial");
    }
  }, []);

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: "auction", label: "Auction Floor", icon: <Gavel className="h-4 w-4" /> },
    { id: "pool", label: "Player Pool", icon: <Users className="h-4 w-4" /> },
    { id: "squad", label: "Squad & XI", icon: <Trophy className="h-4 w-4" /> },
    { id: "sync", label: "Data Sync", icon: <Database className="h-4 w-4" /> },
  ];

  if (!hydrated || !selectedTeamId || !activeUserState) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#060a14] text-sm text-slate-400">
        Initializing IPL 2027 Auction Room...
      </div>
    );
  }

  return (
    <div className="bg-broadcast-grid min-h-screen text-[#f5f2eb]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-white/[0.1] bg-[#0b0c10]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
          <Link href="/" className="flex items-center gap-3">
            <img
              src="/assets/logo.png"
              alt="TATA IPL 2027"
              className="h-9 w-9 object-contain"
            />
            <div className="border-l border-white/15 pl-3">
              <div className="font-display text-sm font-extrabold uppercase tracking-[0.16em] text-[#e8a838]">
                TATA IPL 2027 // SOLO WAR ROOM
              </div>
              <div className="font-mono text-[11px] text-neutral-400">
                {dataset.auctionRegister.venue} • {dataset.auctionRegister.auctionDate} • ₹
                {dataset.auctionRegister.totalPursePerTeamCr} Cr Cap
              </div>
            </div>
          </Link>

          {/* Navigation Tabs */}
          <nav className="flex flex-wrap items-center gap-1.5">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${activeTab === item.id
                    ? "bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20"
                    : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                  }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>

          {/* Active User Franchise Pill + Change Team */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-1.5">
              {activeUserState.franchise.logoPath && (
                <img
                  src={activeUserState.franchise.logoPath}
                  alt={activeUserState.franchise.shortName}
                  className="h-7 w-7 object-contain"
                />
              )}
              <div className="text-xs">
                <div className="font-bold text-white">
                  {activeUserState.franchise.shortName}{" "}
                  <span className="text-amber-400">
                    {formatCr(activeUserState.purseRemainingCr)}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400">
                  {activeUserState.totalPlayers}/25 • {activeUserState.overseasSlots} OS open
                </div>
              </div>
            </div>

            <Link
              href={`/select-franchise?team=${encodeURIComponent(selectedTeamId)}`}
              title="Change Franchise"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/80 px-2.5 py-2 text-[11px] font-semibold text-slate-300 hover:border-slate-700 hover:text-white"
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
      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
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
        {activeTab === "auction" && auctionEnded ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border border-[#e8a838]/35 bg-[#12141a] p-6">
              <div>
                <div className="font-mono flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-[#e8a838]">
                  <Trophy className="h-4 w-4" />
                  <span>TATA IPL 2027 • Final Solo Auction Results</span>
                </div>
                <h1 className="font-display mt-1.5 text-3xl font-extrabold uppercase tracking-tight text-[#f5f2eb]">
                  AUCTION COMPLETED
                </h1>
                <p className="font-mono mt-1 text-xs text-neutral-400">
                  {purchasedPlayers.length} sold • {unsoldPool.length} unsold •{" "}
                  {Math.max(0, dataset.finalAuctionList.length - purchasedPlayers.length - unsoldPool.length)} not auctioned
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveTab("pool")}
                  className="border border-white/15 bg-[#0b0c10] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-neutral-200 hover:border-white/30"
                >
                  Inspect Sets & Statuses
                </button>
                <button
                  type="button"
                  onClick={handleResetAuction}
                  className="bg-[#e8a838] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0b0c10] hover:bg-[#f2ba54]"
                >
                  Start New Auction
                </button>
              </div>
            </div>

            <LiveSquadsView
              runtimeMap={runtimeMap}
              auctionId={`solo-${sessionId}`}
              initialTeamId={selectedTeamId}
              ownerByTeam={{ [selectedTeamId]: "You (Solo)" }}
            />
          </div>
        ) : activeTab === "auction" && (
          <AuctionFloor
            key={sessionId}
            userTeamId={selectedTeamId}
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
            onEndAuction={() => setAuctionEnded(true)}
            onInspectPlayer={setInspectedPlayer}
          />
        )}

        {activeTab === "pool" && (
          <PlayerPoolView
            auctionList={dataset.finalAuctionList}
            retainedPlayers={dataset.retainedPlayers}
            releasedPlayers={dataset.releasedPlayers}
            tradedPlayers={dataset.tradedPlayers}
            purchasedPlayers={purchasedPlayers}
            unsoldPool={unsoldPool}
            notAuctionedIds={
              auctionEnded
                ? dataset.finalAuctionList
                  .filter(
                    (p) =>
                      !purchasedPlayers.some((s) => s.id === p.id) &&
                      !unsoldPool.some((u) => u.id === p.id)
                  )
                  .map((p) => p.id)
                : []
            }
            isCompleted={
              auctionEnded ||
              (auctionStarted && currentIndex >= auctionQueue.length && unsoldPool.length === 0)
            }
            currentAuctionPlayerId={
              auctionStarted && !auctionEnded ? auctionQueue[currentIndex]?.id ?? null : null
            }
            activeSetNo={
              auctionStarted && !auctionEnded && auctionQueue[currentIndex]
                ? auctionQueue[currentIndex].setNo
                : null
            }
            onInspectPlayer={setInspectedPlayer}
          />
        )}

        {activeTab === "squad" && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-white/10 pb-3">
              <button
                type="button"
                onClick={() => setSquadSubTab("all")}
                className={`px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider ${squadSubTab === "all"
                    ? "bg-amber-400 text-slate-950"
                    : "border border-white/15 bg-slate-900 text-slate-300 hover:text-white"
                  }`}
              >
                All 10 Squads & Share
              </button>
              <button
                type="button"
                onClick={() => setSquadSubTab("xi")}
                className={`px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider ${squadSubTab === "xi"
                    ? "bg-amber-400 text-slate-950"
                    : "border border-white/15 bg-slate-900 text-slate-300 hover:text-white"
                  }`}
              >
                Tactical Playing XI
              </button>
            </div>

            {squadSubTab === "all" ? (
              <LiveSquadsView
                runtimeMap={runtimeMap}
                auctionId={`solo-${sessionId}`}
                initialTeamId={selectedTeamId}
                ownerByTeam={{ [selectedTeamId]: "You (Solo)" }}
              />
            ) : (
              <SquadManagementView
                runtimeMap={runtimeMap}
                statsMap={dataset.playerStatistics}
                initialTeamId={selectedTeamId}
              />
            )}
          </div>
        )}

        {activeTab === "sync" && (
          <AdminSyncView
            syncState={dataset.syncState}
            validationReport={dataset.validationReport}
            manifestCount={dataset.assetManifest.length}
            onSyncComplete={handleSyncComplete}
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
