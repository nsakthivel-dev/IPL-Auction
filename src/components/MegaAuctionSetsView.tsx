"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Crown,
  Lock,
  Radio,
  Search,
  Sparkles,
} from "lucide-react";
import { formatCr } from "@/lib/auction-engine";
import { getOfficialSetCategory } from "@/lib/set-manager";
import type { AuctionPlayer, PurchasedPlayer } from "@/lib/types";
import type { InspectablePlayer } from "./PlayerAnalyticsModal";
import { PlayerPhotoPlaceholder } from "./ui/PlayerPhotoPlaceholder";

interface Props {
  auctionList: AuctionPlayer[];
  purchasedPlayers: PurchasedPlayer[];
  unsoldPool: AuctionPlayer[];
  skippedIds?: string[];
  currentAuctionPlayerId: string | null;
  activeSetNo: number | null;
  nextSetNo?: number | null;
  completedSetNos?: number[];
  skippedSetNos?: number[];
  isCompleted?: boolean;
  onInspectPlayer: (p: InspectablePlayer) => void;
  onReturnToFloor?: () => void;
}

type MegaSetStatus = "ACTIVE" | "UPCOMING" | "LOCKED" | "COMPLETED" | "SKIPPED";

interface MegaSetGroup {
  setNo: number;
  setCode: string;
  setName: string;
  category: string;
  isLegendSet: boolean;
  status: MegaSetStatus;
  players: AuctionPlayer[];
  soldCount: number;
  unsoldCount: number;
  skippedCount: number;
  remainingCount: number;
}

export function MegaAuctionSetsView({
  auctionList,
  purchasedPlayers,
  unsoldPool,
  skippedIds = [],
  currentAuctionPlayerId,
  activeSetNo,
  nextSetNo = null,
  completedSetNos,
  skippedSetNos,
  isCompleted = false,
  onInspectPlayer,
  onReturnToFloor,
}: Props) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | MegaSetStatus>("ALL");
  const [expandedSets, setExpandedSets] = useState<Record<number, boolean>>(() => {
    const init: Record<number, boolean> = {};
    if (activeSetNo !== null) init[activeSetNo] = true;
    else init[1] = true;
    return init;
  });

  const soldById = useMemo(
    () => new Map(purchasedPlayers.map((p) => [p.id, p])),
    [purchasedPlayers]
  );
  const unsoldIdSet = useMemo(() => new Set(unsoldPool.map((p) => p.id)), [unsoldPool]);
  const skippedIdSet = useMemo(() => new Set(skippedIds), [skippedIds]);
  const completedSetLookup = useMemo(
    () => new Set(completedSetNos ?? []),
    [completedSetNos]
  );
  const skippedSetLookup = useMemo(
    () => new Set(skippedSetNos ?? []),
    [skippedSetNos]
  );

  const sets = useMemo<MegaSetGroup[]>(() => {
    const map = new Map<number, AuctionPlayer[]>();
    for (const p of auctionList) {
      const arr = map.get(p.setNo) ?? [];
      arr.push(p);
      map.set(p.setNo, arr);
    }

    const sortedNos = Array.from(map.keys()).sort((a, b) => a - b);
    const activeIdx = activeSetNo !== null ? sortedNos.indexOf(activeSetNo) : -1;
    const derivedNextNo =
      nextSetNo ??
      (activeIdx >= 0 && activeIdx + 1 < sortedNos.length ? sortedNos[activeIdx + 1] : null);

    return sortedNos.map((setNo, idx) => {
      const players = map.get(setNo) ?? [];
      const first = players[0];
      const setCode = first?.setCode ?? `SET-${setNo}`;
      const setName = first?.setName || getOfficialSetCategory(setCode);
      const isLegendSet = setCode.startsWith("LEG-") || players.some((p) => p.isLegend);

      let soldCount = 0;
      let unsoldCount = 0;
      let skippedCount = 0;
      let remainingCount = 0;

      for (const p of players) {
        if (soldById.has(p.id)) soldCount++;
        else if (unsoldIdSet.has(p.id)) unsoldCount++;
        else if (skippedIdSet.has(p.id)) skippedCount++;
        else remainingCount++;
      }

      let status: MegaSetStatus = "LOCKED";
      if (activeSetNo !== null && setNo === activeSetNo && !isCompleted) {
        status = "ACTIVE";
      } else if (skippedSetLookup.has(setNo)) {
        status = "SKIPPED";
      } else if (isCompleted) {
        status = "COMPLETED";
      } else if (
        completedSetLookup.has(setNo) ||
        (activeIdx >= 0 && idx < activeIdx) ||
        remainingCount === 0
      ) {
        status = "COMPLETED";
      } else if (derivedNextNo !== null && setNo === derivedNextNo) {
        status = "UPCOMING";
      } else if (activeSetNo === null && idx === 0) {
        status = "UPCOMING";
      }

      return {
        setNo,
        setCode,
        setName,
        category: getOfficialSetCategory(setCode),
        isLegendSet,
        status,
        players,
        soldCount,
        unsoldCount,
        skippedCount,
        remainingCount,
      };
    });
  }, [
    auctionList,
    activeSetNo,
    nextSetNo,
    completedSetLookup,
    isCompleted,
    soldById,
    unsoldIdSet,
    skippedIdSet,
  ]);

  const activeSet = sets.find((s) => s.status === "ACTIVE") ?? null;
  const upcomingSet = sets.find((s) => s.status === "UPCOMING") ?? null;
  const completedCount = sets.filter((s) => s.status === "COMPLETED").length;

  const q = search.trim().toLowerCase();
  const visibleSets = useMemo(() => {
    return sets.filter((s) => {
      if (statusFilter !== "ALL" && s.status !== statusFilter) return false;
      if (!q) return true;
      if (
        s.setName.toLowerCase().includes(q) ||
        s.setCode.toLowerCase().includes(q) ||
        `set ${s.setNo}`.includes(q)
      ) {
        return true;
      }
      return s.players.some((p) => p.name.toLowerCase().includes(q));
    });
  }, [sets, statusFilter, q]);

  const toggleSet = (setNo: number) => {
    setExpandedSets((prev) => ({ ...prev, [setNo]: !prev[setNo] }));
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.1] bg-[#12141a] p-4">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-400">
            <Crown className="h-3.5 w-3.5" />
            <span>Mega Auction • Official Set Sequence</span>
          </div>
          <h1 className="font-display mt-1 text-2xl font-black uppercase tracking-tight text-white">
            Mega Auction Sets ({sets.length})
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Server-authoritative progression starting with Set 01 (Indian Legends) and Set 02 (Overseas Legends).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-4 rounded-lg border border-white/[0.08] bg-[#0b0d12] px-3.5 py-2 text-xs">
            <div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                Players
              </div>
              <div className="font-mono font-black text-white">{auctionList.length}</div>
            </div>
            <div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                Completed
              </div>
              <div className="font-mono font-black text-emerald-400">
                {completedCount}/{sets.length}
              </div>
            </div>
            <div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                Sold
              </div>
              <div className="font-mono font-black text-amber-400">
                {purchasedPlayers.length}
              </div>
            </div>
          </div>

          {onReturnToFloor && (
            <button
              type="button"
              onClick={onReturnToFloor}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-2 text-xs font-bold uppercase tracking-wider text-amber-300 transition hover:bg-amber-500/25"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Return to Floor
            </button>
          )}
        </div>
      </div>

      {/* Active Set & Next Set Highlights */}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-amber-400/40 bg-gradient-to-br from-amber-500/10 via-[#12141a] to-[#0d1017] p-3.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.14em] text-amber-300">
              <Radio className="h-3.5 w-3.5 animate-pulse" />
              Current Active Set
            </span>
            {activeSet && (
              <span className="rounded border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                SET {String(activeSet.setNo).padStart(2, "0")} • {activeSet.setCode}
              </span>
            )}
          </div>
          {activeSet ? (
            <div className="mt-2 flex items-center justify-between gap-2">
              <div>
                <div className="font-display text-lg font-black uppercase text-white">
                  {activeSet.setName}
                </div>
                <div className="text-xs text-slate-300">
                  {activeSet.players.length} players • {activeSet.soldCount} sold •{" "}
                  {activeSet.remainingCount} remaining
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-2 text-xs text-slate-400">
              {isCompleted ? "All Mega Auction sets completed." : "Waiting for auction start."}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-sky-400/30 bg-gradient-to-br from-sky-500/10 via-[#12141a] to-[#0d1017] p-3.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.14em] text-sky-300">
              <Sparkles className="h-3.5 w-3.5" />
              Next Configured Set
            </span>
            {upcomingSet && (
              <span className="rounded border border-sky-400/35 bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-200">
                SET {String(upcomingSet.setNo).padStart(2, "0")} • {upcomingSet.setCode}
              </span>
            )}
          </div>
          {upcomingSet ? (
            <div className="mt-2">
              <div className="font-display text-lg font-black uppercase text-white">
                {upcomingSet.setName}
              </div>
              <div className="text-xs text-slate-300">
                {upcomingSet.players.length} players • Queued next after current set finishes
              </div>
            </div>
          ) : (
            <div className="mt-2 text-xs text-slate-400">
              No remaining upcoming sets.
            </div>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#12141a] p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search set or player name..."
            className="w-full rounded-lg border border-white/[0.1] bg-[#0b0d12] py-1.5 pr-3 pl-8 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/50 focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(["ALL", "ACTIVE", "UPCOMING", "SKIPPED", "LOCKED", "COMPLETED"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-md border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider transition ${
                statusFilter === st
                  ? "border-amber-400/60 bg-amber-400/15 text-amber-300"
                  : "border-white/[0.08] bg-[#0b0d12] text-slate-400 hover:text-white"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Set List */}
      <div className="space-y-2">
        {visibleSets.map((setGroup) => {
          const isOpen = Boolean(expandedSets[setGroup.setNo]);
          return (
            <div
              key={setGroup.setNo}
              className={`overflow-hidden rounded-xl border transition ${
                setGroup.status === "ACTIVE"
                  ? "border-amber-400/50 bg-[#151822]"
                  : setGroup.isLegendSet
                    ? "border-slate-300/35 bg-[#13161f]"
                    : "border-white/[0.08] bg-[#12141a]"
              }`}
            >
              <button
                type="button"
                onClick={() => toggleSet(setGroup.setNo)}
                className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left hover:bg-white/[0.02]"
              >
                <div className="flex items-center gap-2.5">
                  {isOpen ? (
                    <ChevronDown className="h-4 w-4 text-slate-400" />
                  ) : (
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                  )}
                  <span
                    className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${
                      setGroup.isLegendSet
                        ? "border-slate-300/60 bg-white/90 text-slate-900"
                        : "border-white/10 bg-white/[0.04] text-slate-300"
                    }`}
                  >
                    SET {String(setGroup.setNo).padStart(2, "0")} • {setGroup.setCode}
                  </span>
                  <span className="font-display text-sm font-black uppercase text-white">
                    {setGroup.setName}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-slate-400">
                    {setGroup.players.length} players ({setGroup.soldCount} sold)
                  </span>
                  {setGroup.status === "ACTIVE" && (
                    <span className="rounded border border-amber-400/50 bg-amber-400/15 px-2 py-0.5 text-[10px] font-black uppercase text-amber-300">
                      ACTIVE
                    </span>
                  )}
                  {setGroup.status === "UPCOMING" && (
                    <span className="rounded border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-300">
                      UPCOMING
                    </span>
                  )}
                  {setGroup.status === "LOCKED" && (
                    <span className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-bold uppercase text-slate-400">
                      <Lock className="h-2.5 w-2.5" />
                      LOCKED
                    </span>
                  )}
                  {setGroup.status === "SKIPPED" && (
                    <span className="inline-flex items-center gap-1 rounded border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                      SKIPPED
                    </span>
                  )}
                  {setGroup.status === "COMPLETED" && (
                    <span className="inline-flex items-center gap-1 rounded border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                      <CheckCircle2 className="h-2.5 w-2.5" />
                      COMPLETED
                    </span>
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="divide-y divide-white/[0.06] border-t border-white/[0.06] bg-[#0b0d12]/70">
                  {setGroup.players.map((player) => {
                    const sold = soldById.get(player.id);
                    const isCurrent = currentAuctionPlayerId === player.id;
                    const isUnsold = unsoldIdSet.has(player.id);
                    const isSkipped = skippedIdSet.has(player.id);
                    return (
                      <button
                        key={player.id}
                        type="button"
                        onClick={() => onInspectPlayer({ kind: "auction", data: player })}
                        className="flex w-full items-center justify-between gap-3 px-4 py-2 text-left text-xs transition hover:bg-white/[0.04]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="w-8 font-mono text-[10px] text-slate-500">
                            #{player.srNo}
                          </span>
                          <PlayerPhotoPlaceholder
                            name={player.name}
                            playerId={player.id}
                            photoPath={player.photoPath}
                            size="xs"
                            className="h-7 w-7 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-white">
                              {player.name}
                            </div>
                            <div className="truncate text-[10px] text-slate-400">
                              {player.role} • {player.country}
                              {player.ovr ? ` • OVR ${player.ovr}` : ""}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-3">
                          <span className="font-mono text-[11px] text-slate-300">
                            {formatCr(player.reservePriceCr)}
                          </span>
                          {isCurrent ? (
                            <span className="rounded bg-amber-400/20 px-2 py-0.5 text-[10px] font-black uppercase text-amber-300">
                              ON BLOCK
                            </span>
                          ) : sold ? (
                            <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                              SOLD • {sold.soldToTeam} {formatCr(sold.soldPriceCr)}
                            </span>
                          ) : isUnsold ? (
                            <span className="rounded bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-300">
                              UNSOLD
                            </span>
                          ) : isSkipped ? (
                            <span className="rounded bg-slate-700/60 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-300">
                              SKIPPED
                            </span>
                          ) : (
                            <span className="text-[10px] font-semibold uppercase text-slate-500">
                              UPCOMING
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
