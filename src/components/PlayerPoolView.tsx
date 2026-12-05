"use client";

import React, { useMemo, useState } from "react";
import {
  Search,
  ChevronDown,
  ChevronRight,
  X,
  Check,
} from "lucide-react";
import { formatCr } from "@/lib/auction-engine";
import { getOfficialSetCategory } from "@/lib/set-manager";
import type {
  AuctionPlayer,
  PurchasedPlayer,
  ReleasedPlayer,
  RetainedPlayer,
  TradedPlayer,
} from "@/lib/types";
import type { InspectablePlayer } from "./PlayerAnalyticsModal";

interface Props {
  auctionList: AuctionPlayer[];
  retainedPlayers: RetainedPlayer[];
  releasedPlayers: ReleasedPlayer[];
  tradedPlayers: TradedPlayer[];
  purchasedPlayers?: PurchasedPlayer[];
  unsoldPool?: AuctionPlayer[];
  skippedIds?: string[];
  notAuctionedIds?: string[];
  isCompleted?: boolean;
  currentAuctionPlayerId?: string | null;
  activeSetNo?: number | null;
  onInspectPlayer: (p: InspectablePlayer) => void;
}

type PoolTab = "auction" | "retained" | "released" | "traded";
type AuctionStatusFilter = "ALL" | "UPCOMING" | "CURRENT" | "SOLD" | "UNSOLD" | "SKIPPED" | "NOT AUCTIONED";
type LivePlayerStatus = "UPCOMING" | "CURRENT" | "SOLD" | "UNSOLD" | "SKIPPED" | "NOT AUCTIONED";

interface OfficialSetGroup {
  setNo: number;
  setCode: string;
  category: string;
  players: AuctionPlayer[];
}

export function PlayerPoolView({
  auctionList,
  retainedPlayers,
  releasedPlayers,
  tradedPlayers,
  purchasedPlayers = [],
  unsoldPool = [],
  skippedIds = [],
  notAuctionedIds = [],
  isCompleted = false,
  currentAuctionPlayerId = null,
  activeSetNo = null,
  onInspectPlayer,
}: Props) {
  const [tab, setTab] = useState<PoolTab>("auction");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [nationalityFilter, setNationalityFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<AuctionStatusFilter>("ALL");

  const [expandedSets, setExpandedSets] = useState<Record<number, boolean>>(() => {
    const initial: Record<number, boolean> = {};
    initial[activeSetNo ?? 1] = true;
    return initial;
  });

  const q = search.trim().toLowerCase();
  const hasActiveFilters =
    q.length > 0 ||
    roleFilter !== "ALL" ||
    nationalityFilter !== "ALL" ||
    statusFilter !== "ALL";

  const clearFilters = () => {
    setSearch("");
    setRoleFilter("ALL");
    setNationalityFilter("ALL");
    setStatusFilter("ALL");
  };

  const soldById = useMemo(
    () => new Map(purchasedPlayers.map((p) => [p.id, p])),
    [purchasedPlayers]
  );
  const unsoldIds = useMemo(
    () => new Set(unsoldPool.map((p) => p.id)),
    [unsoldPool]
  );
  const skippedIdSet = useMemo(() => new Set(skippedIds), [skippedIds]);
  const notAuctionedIdSet = useMemo(() => new Set(notAuctionedIds), [notAuctionedIds]);

  const getPlayerStatus = (p: AuctionPlayer): LivePlayerStatus => {
    if (soldById.has(p.id)) return "SOLD";
    if (!isCompleted && currentAuctionPlayerId === p.id) return "CURRENT";
    if (unsoldIds.has(p.id)) return "UNSOLD";
    if (skippedIdSet.has(p.id)) return "SKIPPED";
    if (notAuctionedIdSet.has(p.id) || isCompleted) return "NOT AUCTIONED";
    return "UPCOMING";
  };

  // Distinct countries from official PDF list for nationality filter
  const availableCountries = useMemo(() => {
    const set = new Set<string>();
    for (const p of auctionList) {
      if (p.country) set.add(p.country);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [auctionList]);

  // Group all 282 official players strictly by official setNo & setCode from the PDF
  const officialSets: OfficialSetGroup[] = useMemo(() => {
    const bySet = new Map<number, OfficialSetGroup>();
    const seenIds = new Set<string>();

    for (const p of auctionList) {
      if (!p?.id || seenIds.has(p.id)) continue;
      seenIds.add(p.id);
      const existing = bySet.get(p.setNo);
      if (existing) {
        existing.players.push(p);
      } else {
        bySet.set(p.setNo, {
          setNo: p.setNo,
          setCode: p.setCode,
          category: getOfficialSetCategory(p.setCode),
          players: [p],
        });
      }
    }

    return Array.from(bySet.values())
      .sort((a, b) => a.setNo - b.setNo)
      .map((group) => ({
        ...group,
        players: [...group.players].sort((a, b) => a.srNo - b.srNo),
      }));
  }, [auctionList]);

  const filteredSets = useMemo(() => {
    return officialSets
      .map((setGroup) => {
        const matchingPlayers = setGroup.players.filter((p) => {
          if (q && !p.name.toLowerCase().includes(q)) {
            return false;
          }
          if (roleFilter !== "ALL" && p.role !== roleFilter) return false;
          if (nationalityFilter === "IND" && p.isOverseas) return false;
          if (nationalityFilter === "OS" && !p.isOverseas) return false;
          if (
            nationalityFilter !== "ALL" &&
            nationalityFilter !== "IND" &&
            nationalityFilter !== "OS" &&
            p.country !== nationalityFilter
          ) {
            return false;
          }
          if (statusFilter !== "ALL") {
            const st = getPlayerStatus(p);
            if (st !== statusFilter) return false;
          }
          return true;
        });

        return {
          ...setGroup,
          totalCount: setGroup.players.length,
          matchingPlayers,
        };
      })
      .filter((s) => !hasActiveFilters || s.matchingPlayers.length > 0);
  }, [
    officialSets,
    q,
    roleFilter,
    nationalityFilter,
    statusFilter,
    hasActiveFilters,
    soldById,
    unsoldIds,
    currentAuctionPlayerId,
  ]);

  const totalMatchingPlayers = useMemo(
    () => filteredSets.reduce((sum, s) => sum + s.matchingPlayers.length, 0),
    [filteredSets]
  );

  const soldCountTotal = purchasedPlayers.length;
  const unsoldCountTotal = unsoldPool.length;
  const remainingCountTotal = Math.max(
    0,
    auctionList.length - soldCountTotal - unsoldCountTotal
  );

  const toggleSet = (setNo: number) => {
    setExpandedSets((prev) => ({ ...prev, [setNo]: !prev[setNo] }));
  };

  const expandAllSets = () => {
    const next: Record<number, boolean> = {};
    for (const s of officialSets) next[s.setNo] = true;
    setExpandedSets(next);
  };

  const collapseAllSets = () => {
    setExpandedSets({});
  };

  const jumpToSet = (setNo: number) => {
    setExpandedSets((prev) => ({ ...prev, [setNo]: true }));
    const el = document.getElementById(`official-set-${setNo}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const filteredRetained = useMemo(() => {
    return retainedPlayers.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q) && !p.team.toLowerCase().includes(q)) {
        return false;
      }
      if (roleFilter !== "ALL" && p.role !== roleFilter) return false;
      if (nationalityFilter === "OS" && !p.isOverseas) return false;
      if (nationalityFilter === "IND" && p.isOverseas) return false;
      return true;
    });
  }, [retainedPlayers, q, roleFilter, nationalityFilter]);

  const filteredReleased = useMemo(() => {
    return releasedPlayers.filter((p) => {
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.releasedFromTeam.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (nationalityFilter === "OS" && !p.isOverseas) return false;
      if (nationalityFilter === "IND" && p.isOverseas) return false;
      return true;
    });
  }, [releasedPlayers, q, nationalityFilter]);

  return (
    <div className="space-y-6">
      {/* A. EDITORIAL PAGE HEADER */}
      <header className="border-b border-white/[0.1] pb-5">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-400">
              TATA IPL 2027 • Official Auction Register
            </p>
            <h1 className="mt-1 text-3xl font-black uppercase tracking-tight text-white sm:text-5xl">
              PLAYER POOL
            </h1>
          </div>

          {/* Clean Inline Ledger Metrics */}
          <dl className="flex flex-wrap items-center gap-x-7 gap-y-2 text-xs">
            <div>
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Registered
              </dt>
              <dd className="mt-0.5 text-lg font-black tabular-nums text-white">
                {auctionList.length}
              </dd>
            </div>
            <div className="border-l border-white/[0.08] pl-6">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Official Sets
              </dt>
              <dd className="mt-0.5 text-lg font-black tabular-nums text-white">
                {officialSets.length}
              </dd>
            </div>
            <div className="border-l border-white/[0.08] pl-6">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Sold
              </dt>
              <dd className="mt-0.5 text-lg font-black tabular-nums text-emerald-400">
                {soldCountTotal}
              </dd>
            </div>
            <div className="border-l border-white/[0.08] pl-6">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Unsold
              </dt>
              <dd className="mt-0.5 text-lg font-black tabular-nums text-rose-400">
                {unsoldCountTotal}
              </dd>
            </div>
            <div className="border-l border-white/[0.08] pl-6">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Remaining
              </dt>
              <dd className="mt-0.5 text-lg font-black tabular-nums text-amber-400">
                {remainingCountTotal}
              </dd>
            </div>
          </dl>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <nav className="flex flex-wrap gap-6 border-b border-transparent">
            {[
              { id: "auction" as const, label: `Auction Sets (${auctionList.length})` },
              { id: "retained" as const, label: `Retained (${retainedPlayers.length})` },
              { id: "released" as const, label: `Released (${releasedPlayers.length})` },
              { id: "traded" as const, label: `Trades (${tradedPlayers.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`border-b-2 pb-2 text-xs font-bold uppercase tracking-[0.1em] transition ${
                  tab === t.id
                    ? "border-amber-400 text-amber-400"
                    : "border-transparent text-slate-400 hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>

          {tab === "auction" && (
            <div className="flex items-center gap-4 text-[11px] font-bold uppercase tracking-wider">
              <button
                type="button"
                onClick={expandAllSets}
                className="text-slate-300 transition hover:text-amber-400"
              >
                Expand All
              </button>
              <span className="text-white/15">|</span>
              <button
                type="button"
                onClick={collapseAllSets}
                className="text-slate-400 transition hover:text-white"
              >
                Collapse All
              </button>
            </div>
          )}
        </div>
      </header>

      {/* E. INTEGRATED SEARCH & FILTER BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search player by name..."
              className="w-full border border-white/15 bg-[#090f1d] py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            aria-label="Filter by role"
            className="border border-white/15 bg-[#090f1d] px-3 py-2 text-xs text-slate-200 focus:border-amber-400 focus:outline-none"
          >
            <option value="ALL">All Roles</option>
            <option value="Batter">Batter</option>
            <option value="Bowler">Bowler</option>
            <option value="All-Rounder">All-Rounder</option>
            <option value="Wicketkeeper">Wicketkeeper</option>
          </select>

          <select
            value={nationalityFilter}
            onChange={(e) => setNationalityFilter(e.target.value)}
            aria-label="Filter by nationality"
            className="border border-white/15 bg-[#090f1d] px-3 py-2 text-xs text-slate-200 focus:border-amber-400 focus:outline-none"
          >
            <option value="ALL">All Nationalities</option>
            <option value="IND">India (Domestic)</option>
            <option value="OS">All Overseas</option>
            {availableCountries
              .filter((c) => c !== "India")
              .map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
          </select>

          {tab === "auction" && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as AuctionStatusFilter)}
              aria-label="Filter by auction status"
              className="border border-white/15 bg-[#090f1d] px-3 py-2 text-xs text-slate-200 focus:border-amber-400 focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="UPCOMING">Upcoming</option>
              <option value="CURRENT">Current</option>
              <option value="SOLD">Sold</option>
              <option value="UNSOLD">Unsold</option>
              <option value="SKIPPED">Skipped</option>
              <option value="NOT AUCTIONED">Not Auctioned</option>
            </select>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 border border-white/15 px-2.5 py-2 text-xs font-semibold text-slate-300 transition hover:border-amber-400/50 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
              Clear Filters
            </button>
          )}
        </div>

        {tab === "auction" && (
          <div className="text-xs tabular-nums text-slate-400">
            {totalMatchingPlayers} players in {filteredSets.length} sets
          </div>
        )}
      </div>

      {/* B & C. SET NAVIGATION + OFFICIAL SET-WISE PLAYER CATALOGUE */}
      {tab === "auction" && (
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          {/* Mobile / Tablet Compact Horizontal Set Rail */}
          <div className="lg:hidden">
            <div className="flex gap-1.5 overflow-x-auto pb-2">
              {officialSets.map((s) => {
                const isActive = activeSetNo === s.setNo;
                const isExpanded = Boolean(expandedSets[s.setNo]);
                return (
                  <button
                    key={s.setNo}
                    type="button"
                    onClick={() => jumpToSet(s.setNo)}
                    className={`shrink-0 border px-2.5 py-1.5 text-[11px] font-bold tabular-nums transition ${
                      isActive
                        ? "border-amber-400 bg-amber-400/15 text-amber-300"
                        : isExpanded
                        ? "border-white/25 bg-[#0b1222] text-white"
                        : "border-white/10 bg-[#090f1d] text-slate-400"
                    }`}
                  >
                    {String(s.setNo).padStart(2, "0")} • {s.setCode} ({s.players.length})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Desktop Sticky Set Index Rail */}
          <aside className="hidden lg:sticky lg:top-20 lg:col-span-3 lg:block">
            <div className="border border-white/[0.08] bg-[#090f1d]">
              <div className="border-b border-white/[0.08] px-4 py-2.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-slate-400">
                Official Sets ({officialSets.length})
              </div>
              <div className="max-h-[70vh] divide-y divide-white/[0.04] overflow-y-auto">
                {officialSets.map((s) => {
                  const isActive = activeSetNo === s.setNo;
                  const isCompleted = s.players.every(
                    (p) => soldById.has(p.id) || unsoldIds.has(p.id)
                  );
                  const isExpanded = Boolean(expandedSets[s.setNo]);

                  return (
                    <button
                      key={s.setNo}
                      type="button"
                      onClick={() => jumpToSet(s.setNo)}
                      className={`flex w-full items-center justify-between px-4 py-2.5 text-left text-xs transition ${
                        isActive
                          ? "bg-amber-400/10 text-amber-300"
                          : isExpanded
                          ? "bg-white/[0.03] text-white"
                          : "text-slate-400 hover:bg-white/[0.02] hover:text-slate-200"
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-bold">
                            {String(s.setNo).padStart(2, "0")} • {s.setCode}
                          </span>
                          {isActive && (
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
                          )}
                          {isCompleted && !isActive && (
                            <Check className="h-3 w-3 text-emerald-400" />
                          )}
                        </div>
                        <div className="truncate text-[10px] text-slate-500">
                          {s.category}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-500">
                        {s.players.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>

          {/* Main Set-Wise Catalogue */}
          <div className="space-y-4 lg:col-span-9">
            {filteredSets.length === 0 ? (
              <div className="border border-white/[0.08] bg-[#090f1d] p-10 text-center">
                <p className="text-sm font-semibold text-slate-300">
                  No players match your current filters.
                </p>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-3 border border-white/15 px-4 py-2 text-xs font-bold uppercase tracking-wider text-amber-400 hover:border-amber-400/50"
                >
                  Clear Filters
                </button>
              </div>
            ) : (
              filteredSets.map((setGroup) => {
                const isExpanded = hasActiveFilters || Boolean(expandedSets[setGroup.setNo]);
                const isActiveSet = activeSetNo === setGroup.setNo;
                const isCompletedSet = setGroup.players.every(
                  (p) => soldById.has(p.id) || unsoldIds.has(p.id)
                );

                return (
                  <section
                    key={setGroup.setNo}
                    id={`official-set-${setGroup.setNo}`}
                    className={`border transition ${
                      isActiveSet
                        ? "border-amber-400/50 bg-[#090f1d]"
                        : "border-white/[0.08] bg-[#090f1d]"
                    }`}
                  >
                    {/* Set Section Header */}
                    <button
                      type="button"
                      onClick={() => toggleSet(setGroup.setNo)}
                      className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-left transition hover:bg-white/[0.02]"
                    >
                      <div className="flex items-center gap-3">
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4 shrink-0 text-amber-400" />
                        ) : (
                          <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
                        )}
                        <span className="font-mono text-xs font-extrabold uppercase tracking-wider text-amber-400">
                          SET {String(setGroup.setNo).padStart(2, "0")} • {setGroup.setCode}
                        </span>
                        <span className="text-sm font-black uppercase tracking-tight text-white">
                          {setGroup.category}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-wider">
                        {isActiveSet ? (
                          <span className="bg-amber-400 px-2 py-0.5 text-[10px] font-black text-slate-950">
                            Active Set
                          </span>
                        ) : isCompletedSet ? (
                          <span className="text-emerald-400">Completed</span>
                        ) : (
                          <span className="text-slate-500">Upcoming</span>
                        )}
                        <span className="tabular-nums text-slate-400">
                          {hasActiveFilters
                            ? `${setGroup.matchingPlayers.length} / ${setGroup.totalCount}`
                            : `${setGroup.totalCount}`}{" "}
                          Players
                        </span>
                      </div>
                    </button>

                    {/* Player Rows */}
                    {isExpanded && (
                      <div className="divide-y divide-white/[0.05] border-t border-white/[0.08] bg-[#060a14]/75">
                        {setGroup.matchingPlayers.map((p) => {
                          const status = getPlayerStatus(p);
                          const soldInfo = soldById.get(p.id);

                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => onInspectPlayer({ kind: "auction", data: p })}
                              className={`grid w-full grid-cols-12 items-center gap-3 px-5 py-2.5 text-left transition hover:bg-white/[0.03] ${
                                status === "CURRENT" ? "bg-amber-400/[0.07]" : ""
                              }`}
                            >
                              {/* Sr. # + Photo + Name */}
                              <div className="col-span-12 flex min-w-0 items-center gap-3 sm:col-span-5">
                                <span className="w-7 shrink-0 font-mono text-[11px] tabular-nums text-slate-500">
                                  #{p.srNo}
                                </span>
                                <img
                                  src={p.photoPath || "/assets/players/placeholder.svg"}
                                  onError={(e) => {
                                    e.currentTarget.src = "/assets/players/placeholder.svg";
                                  }}
                                  alt={p.name}
                                  className="h-11 w-11 shrink-0 border border-white/10 bg-[#050811] object-cover object-top"
                                />
                                <div className="min-w-0">
                                  <div className="truncate text-sm font-bold text-white">
                                    {p.name}
                                  </div>
                                  <div className="text-[11px] text-slate-400 sm:hidden">
                                    {p.role} • {p.country}
                                  </div>
                                </div>
                              </div>

                              {/* Nationality */}
                              <div className="hidden text-xs text-slate-300 sm:col-span-2 sm:block">
                                <span className="truncate">{p.country}</span>
                              </div>

                              {/* Playing Role */}
                              <div className="hidden text-xs text-slate-400 sm:col-span-2 sm:block">
                                {p.role}
                              </div>

                              {/* Base Price */}
                              <div className="col-span-6 text-left sm:col-span-1 sm:text-right">
                                <span className="text-xs font-bold tabular-nums text-amber-400">
                                  {formatCr(p.reservePriceCr)}
                                </span>
                              </div>

                              {/* Auction Status */}
                              <div className="col-span-6 text-right sm:col-span-2">
                                {status === "SOLD" && soldInfo ? (
                                  <span className="inline-block text-[11px] font-extrabold uppercase tracking-wider text-emerald-400">
                                    SOLD • {soldInfo.soldToTeam}{" "}
                                    <span className="tabular-nums">
                                      {formatCr(soldInfo.soldPriceCr)}
                                    </span>
                                  </span>
                                ) : status === "CURRENT" ? (
                                  <span className="inline-block bg-amber-400 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-950">
                                    CURRENT
                                  </span>
                                ) : status === "UNSOLD" ? (
                                  <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-rose-400">
                                    UNSOLD
                                  </span>
                                ) : status === "SKIPPED" ? (
                                  <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-amber-400">
                                    SKIPPED
                                  </span>
                                ) : status === "NOT AUCTIONED" ? (
                                  <span className="inline-block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                    NOT AUCTIONED
                                  </span>
                                ) : (
                                  <span className="inline-block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                    UPCOMING
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })
            )}
          </div>
        </div>
      )}

      {tab === "retained" && (
        <div className="divide-y divide-white/[0.06] border border-white/[0.08] bg-[#090f1d]">
          {filteredRetained.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onInspectPlayer({ kind: "retained", data: p })}
              className="flex w-full items-center justify-between gap-4 px-5 py-2.5 text-left transition hover:bg-white/[0.03]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <img
                  src={p.photoPath || "/assets/players/placeholder.svg"}
                  onError={(e) => {
                    e.currentTarget.src = "/assets/players/placeholder.svg";
                  }}
                  alt={p.name}
                  className="h-10 w-10 shrink-0 border border-white/10 bg-[#050811] object-cover object-top"
                />
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-white">{p.name}</div>
                  <div className="text-[11px] text-slate-400">
                    {p.role} • {p.nationality}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-4 text-xs">
                <span className="font-bold text-emerald-400">
                  {p.team} {p.isTraded ? "(T)" : ""}
                </span>
                <span className="w-20 text-right font-bold tabular-nums text-amber-400">
                  {formatCr(p.salaryCr)}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {tab === "released" && (
        <div className="divide-y divide-white/[0.06] border border-white/[0.08] bg-[#090f1d]">
          {filteredReleased.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onInspectPlayer({ kind: "released", data: p })}
              className="flex w-full items-center justify-between gap-4 px-5 py-2.5 text-left transition hover:bg-white/[0.03]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <img
                  src={p.photoPath || "/assets/players/placeholder.svg"}
                  onError={(e) => {
                    e.currentTarget.src = "/assets/players/placeholder.svg";
                  }}
                  alt={p.name}
                  className="h-10 w-10 shrink-0 border border-white/10 bg-[#050811] object-cover object-top"
                />
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-white">{p.name}</div>
                  <div className="text-[11px] text-slate-400">
                    Released by {p.releasedFromTeam} • Prev {formatCr(p.previousSalaryCr)}
                  </div>
                </div>
              </div>
              <span
                className={`shrink-0 text-[11px] font-bold uppercase tracking-wider ${
                  p.eligibleForAuction ? "text-emerald-400" : "text-slate-500"
                }`}
              >
                {p.eligibleForAuction ? "In Auction List" : "Not Listed"}
              </span>
            </button>
          ))}
        </div>
      )}

      {tab === "traded" && (
        <div className="divide-y divide-white/[0.06] border border-white/[0.08] bg-[#090f1d]">
          {tradedPlayers.map((t) => (
            <div
              key={t.playerId}
              className="flex items-center justify-between gap-4 px-5 py-3"
            >
              <div>
                <div className="text-sm font-bold text-white">{t.name}</div>
                <div className="text-xs text-slate-400">
                  Acquired by <strong className="text-sky-300">{t.toTeam}</strong> • {t.role} •{" "}
                  {t.verifiedSource}
                </div>
              </div>
              <div className="text-sm font-bold tabular-nums text-amber-400">
                {formatCr(t.salaryCr)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
