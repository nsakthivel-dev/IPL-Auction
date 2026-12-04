"use client";

import React, { useMemo, useState } from "react";
import {
  Search,
  Globe,
  ShieldCheck,
  ArrowRightLeft,
  ChevronDown,
  ChevronRight,
  Layers,
  ChevronsUpDown,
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
  currentAuctionPlayerId?: string | null;
  activeSetNo?: number | null;
  onInspectPlayer: (p: InspectablePlayer) => void;
}

type PoolTab = "auction" | "retained" | "released" | "traded";
type AuctionStatusFilter = "ALL" | "UPCOMING" | "LIVE" | "SOLD" | "UNSOLD";
type LivePlayerStatus = "UPCOMING" | "LIVE" | "SOLD" | "UNSOLD";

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
  currentAuctionPlayerId = null,
  activeSetNo = null,
  onInspectPlayer,
}: Props) {
  const [tab, setTab] = useState<PoolTab>("auction");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [originFilter, setOriginFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<AuctionStatusFilter>("ALL");

  // Default: first set (or active set) expanded, keeping the page clean and compact
  const [expandedSets, setExpandedSets] = useState<Record<number, boolean>>(() => {
    const initial: Record<number, boolean> = {};
    initial[activeSetNo ?? 1] = true;
    return initial;
  });

  const q = search.trim().toLowerCase();
  const isFiltering =
    q.length > 0 ||
    roleFilter !== "ALL" ||
    originFilter !== "ALL" ||
    statusFilter !== "ALL";

  const soldById = useMemo(
    () => new Map(purchasedPlayers.map((p) => [p.id, p])),
    [purchasedPlayers]
  );
  const unsoldIds = useMemo(
    () => new Set(unsoldPool.map((p) => p.id)),
    [unsoldPool]
  );

  const getPlayerStatus = (p: AuctionPlayer): LivePlayerStatus => {
    if (soldById.has(p.id)) return "SOLD";
    if (currentAuctionPlayerId === p.id) return "LIVE";
    if (unsoldIds.has(p.id)) return "UNSOLD";
    return "UPCOMING";
  };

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

  // Filter players within their original sets (never moving players between sets)
  const filteredSets = useMemo(() => {
    return officialSets
      .map((setGroup) => {
        const setLabel = `set ${setGroup.setNo} ${setGroup.setCode} ${setGroup.category}`.toLowerCase();
        const matchingPlayers = setGroup.players.filter((p) => {
          if (
            q &&
            !p.name.toLowerCase().includes(q) &&
            !p.setCode.toLowerCase().includes(q) &&
            !setLabel.includes(q)
          ) {
            return false;
          }
          if (roleFilter !== "ALL" && p.role !== roleFilter) return false;
          if (originFilter === "OS" && !p.isOverseas) return false;
          if (originFilter === "IND" && p.isOverseas) return false;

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
      .filter((s) => !isFiltering || s.matchingPlayers.length > 0);
  }, [officialSets, q, roleFilter, originFilter, statusFilter, isFiltering, soldById, unsoldIds, currentAuctionPlayerId]);

  const totalMatchingPlayers = useMemo(
    () => filteredSets.reduce((sum, s) => sum + s.matchingPlayers.length, 0),
    [filteredSets]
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
      if (originFilter === "OS" && !p.isOverseas) return false;
      if (originFilter === "IND" && p.isOverseas) return false;
      return true;
    });
  }, [retainedPlayers, q, roleFilter, originFilter]);

  const filteredReleased = useMemo(() => {
    return releasedPlayers.filter((p) => {
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.releasedFromTeam.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (originFilter === "OS" && !p.isOverseas) return false;
      if (originFilter === "IND" && p.isOverseas) return false;
      return true;
    });
  }, [releasedPlayers, q, originFilter]);

  return (
    <div className="space-y-4">
      {/* Sub-navigation & Filters */}
      <div className="flex flex-col gap-3.5 border border-white/[0.08] bg-[#090f1d] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "auction" as const, label: `Official Auction Sets (${auctionList.length})` },
              { id: "retained" as const, label: `Retained Squads (${retainedPlayers.length})` },
              { id: "released" as const, label: `Released List (${releasedPlayers.length})` },
              { id: "traded" as const, label: `Confirmed Trades (${tradedPlayers.length})` },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`px-3.5 py-2 text-xs font-bold transition ${
                  tab === t.id
                    ? "bg-amber-400 text-slate-950"
                    : "border border-white/10 bg-[#060a14] text-slate-300 hover:border-white/25 hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search player or set..."
                className="border border-white/15 bg-[#050811] py-2 pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="border border-white/15 bg-[#050811] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
            >
              <option value="ALL">All Roles</option>
              <option value="Batter">Batters</option>
              <option value="Bowler">Bowlers</option>
              <option value="All-Rounder">All-Rounders</option>
              <option value="Wicketkeeper">Wicketkeepers</option>
            </select>

            <select
              value={originFilter}
              onChange={(e) => setOriginFilter(e.target.value)}
              className="border border-white/15 bg-[#050811] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
            >
              <option value="ALL">All Origins</option>
              <option value="IND">Indian</option>
              <option value="OS">Overseas</option>
            </select>

            {tab === "auction" && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as AuctionStatusFilter)}
                className="border border-white/15 bg-[#050811] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="UPCOMING">Upcoming</option>
                <option value="LIVE">Live Now</option>
                <option value="SOLD">Sold</option>
                <option value="UNSOLD">Unsold</option>
              </select>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3 text-xs text-slate-400">
          <span>
            {tab === "auction" &&
              `Showing ${totalMatchingPlayers} of ${auctionList.length} registered players across ${filteredSets.length} of ${officialSets.length} official sets (TATA IPL 2027 Auction List).`}
            {tab === "retained" &&
              "Retained players are locked to their franchises and excluded from the auction pool."}
            {tab === "released" &&
              "Being released does not automatically grant auction eligibility; each player's presence in the Final Auction List is verified below."}
            {tab === "traded" &&
              "Official pre-auction trades marked (T) in the IPL 2027 Retained Player List."}
          </span>

          {tab === "auction" && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={expandAllSets}
                className="inline-flex items-center gap-1 border border-white/10 bg-[#060a14] px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:border-amber-400/50 hover:text-white"
              >
                <ChevronsUpDown className="h-3 w-3 text-amber-400" />
                Expand All
              </button>
              <button
                type="button"
                onClick={collapseAllSets}
                className="inline-flex items-center gap-1 border border-white/10 bg-[#060a14] px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:border-white/25 hover:text-white"
              >
                Collapse All
              </button>
            </div>
          )}
        </div>
      </div>

      {/* OFFICIAL SET-WISE AUCTION LIST */}
      {tab === "auction" && (
        <div className="space-y-4">
          {/* Compact Set Navigation Strip */}
          <div className="border border-white/[0.08] bg-[#090f1d] p-3">
            <div className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
              <Layers className="h-3.5 w-3.5 text-amber-400" />
              <span>Official Set Navigation ({officialSets.length} Sets)</span>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {officialSets.map((s) => {
                const isActive = activeSetNo === s.setNo;
                const isExpanded = Boolean(expandedSets[s.setNo]);
                return (
                  <button
                    key={s.setNo}
                    type="button"
                    onClick={() => jumpToSet(s.setNo)}
                    className={`shrink-0 border px-2.5 py-1 text-[11px] font-bold tabular-nums transition ${
                      isActive
                        ? "border-amber-400 bg-amber-400/20 text-amber-300"
                        : isExpanded
                        ? "border-sky-500/40 bg-sky-500/10 text-sky-300"
                        : "border-white/10 bg-[#060a14] text-slate-400 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    {String(s.setNo).padStart(2, "0")} • {s.setCode} ({s.players.length})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Expandable Set Sections */}
          {filteredSets.length === 0 ? (
            <div className="border border-white/[0.08] bg-[#090f1d] p-8 text-center text-xs text-slate-400">
              No players match your current search or filter criteria.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredSets.map((setGroup) => {
                const isExpanded = isFiltering || Boolean(expandedSets[setGroup.setNo]);
                const isActiveSet = activeSetNo === setGroup.setNo;
                const soldCount = setGroup.players.filter((p) => soldById.has(p.id)).length;
                const unsoldCount = setGroup.players.filter((p) => unsoldIds.has(p.id)).length;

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
                    {/* Set Heading */}
                    <button
                      type="button"
                      onClick={() => toggleSet(setGroup.setNo)}
                      className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-white/[0.02]"
                    >
                      <div className="flex items-center gap-3">
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4 shrink-0 text-amber-400" />
                        ) : (
                          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                        )}
                        <span className="bg-sky-500/15 px-2 py-0.5 font-mono text-xs font-extrabold text-sky-300">
                          SET {String(setGroup.setNo).padStart(2, "0")} • {setGroup.setCode}
                        </span>
                        <span className="text-sm font-black uppercase tracking-tight text-white">
                          {setGroup.category}
                        </span>
                        {isActiveSet && (
                          <span className="bg-amber-400 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-950">
                            Active Set
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 text-xs tabular-nums">
                        {soldCount > 0 && (
                          <span className="font-semibold text-emerald-400">
                            {soldCount} Sold
                          </span>
                        )}
                        {unsoldCount > 0 && (
                          <span className="font-semibold text-rose-400">
                            {unsoldCount} Unsold
                          </span>
                        )}
                        <span className="font-bold text-slate-300">
                          {isFiltering
                            ? `${setGroup.matchingPlayers.length} / ${setGroup.totalCount} Players`
                            : `${setGroup.totalCount} Players`}
                        </span>
                      </div>
                    </button>

                    {/* Player Rows inside Set */}
                    {isExpanded && (
                      <div className="divide-y divide-white/[0.05] border-t border-white/[0.08] bg-[#060a14]/70">
                        {setGroup.matchingPlayers.map((p) => {
                          const status = getPlayerStatus(p);
                          const soldInfo = soldById.get(p.id);

                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => onInspectPlayer({ kind: "auction", data: p })}
                              className={`flex w-full flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-left transition hover:bg-white/[0.03] ${
                                status === "LIVE" ? "bg-amber-400/10" : ""
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <span className="w-8 shrink-0 font-mono text-[11px] tabular-nums text-slate-500">
                                  #{p.srNo}
                                </span>
                                <img
                                  src={p.photoPath || "/assets/players/placeholder.svg"}
                                  alt={p.name}
                                  className="h-10 w-10 shrink-0 border border-white/10 bg-slate-900 object-cover object-top"
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="truncate text-sm font-bold text-white">
                                      {p.name}
                                    </span>
                                    <span className="text-[10px] font-semibold uppercase text-slate-500">
                                      {p.cappedStatus}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                                    <span>{p.role}</span>
                                    <span>•</span>
                                    <span>{p.country}</span>
                                    {p.isOverseas && (
                                      <Globe className="h-3 w-3 shrink-0 text-sky-400" />
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-4 text-xs">
                                <div className="text-right">
                                  <div className="text-[10px] uppercase tracking-wider text-slate-500">
                                    Base Price
                                  </div>
                                  <div className="font-bold tabular-nums text-amber-400">
                                    {formatCr(p.reservePriceCr)}
                                  </div>
                                </div>

                                <div className="min-w-[110px] text-right">
                                  {status === "SOLD" && soldInfo ? (
                                    <span className="inline-block border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                                      Sold • {soldInfo.soldToTeam} {formatCr(soldInfo.soldPriceCr)}
                                    </span>
                                  ) : status === "LIVE" ? (
                                    <span className="inline-block bg-amber-400 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-slate-950">
                                      Live
                                    </span>
                                  ) : status === "UNSOLD" ? (
                                    <span className="inline-block border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-rose-300">
                                      Unsold
                                    </span>
                                  ) : (
                                    <span className="inline-block border border-white/10 bg-slate-900 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                      Upcoming
                                    </span>
                                  )}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === "retained" && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredRetained.map((p) => (
            <button
              key={p.id}
              onClick={() => onInspectPlayer({ kind: "retained", data: p })}
              className="flex items-center gap-3 border border-white/[0.08] bg-[#090f1d] p-3 text-left transition hover:border-white/25"
            >
              <img
                src={p.photoPath || "/assets/players/placeholder.svg"}
                alt={p.name}
                className="h-14 w-14 shrink-0 bg-slate-900 object-cover object-top"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <span className="bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                    {p.team} {p.isTraded ? "(T)" : ""}
                  </span>
                  <span className="text-xs font-bold tabular-nums text-amber-400">
                    {formatCr(p.salaryCr)}
                  </span>
                </div>
                <div className="mt-1 truncate text-sm font-bold text-white">
                  {p.name}
                </div>
                <div className="text-[11px] text-slate-400">
                  {p.role} • {p.nationality}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {tab === "released" && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredReleased.map((p) => (
            <button
              key={p.id}
              onClick={() => onInspectPlayer({ kind: "released", data: p })}
              className="flex items-center gap-3 border border-white/[0.08] bg-[#090f1d] p-3 text-left transition hover:border-white/25"
            >
              <img
                src={p.photoPath || "/assets/players/placeholder.svg"}
                alt={p.name}
                className="h-12 w-12 shrink-0 bg-slate-900 object-cover object-top"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-bold text-white">
                    {p.name}
                  </span>
                  <span
                    className={`shrink-0 px-1.5 py-0.5 text-[10px] font-semibold ${
                      p.eligibleForAuction
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    {p.eligibleForAuction ? "In Auction List" : "Not Listed"}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  Released by {p.releasedFromTeam} • Prev {formatCr(p.previousSalaryCr)}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {tab === "traded" && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tradedPlayers.map((t) => (
            <div
              key={t.playerId}
              className="flex items-center justify-between border border-white/[0.08] bg-[#090f1d] p-4"
            >
              <div>
                <div className="flex items-center gap-2">
                  <ArrowRightLeft className="h-4 w-4 text-purple-400" />
                  <span className="text-sm font-bold text-white">{t.name}</span>
                </div>
                <div className="mt-1 text-xs text-slate-400">
                  Acquired by <strong className="text-purple-300">{t.toTeam}</strong> •{" "}
                  {t.role}
                </div>
                <div className="mt-1 flex items-center gap-1 text-[10px] text-emerald-400">
                  <ShieldCheck className="h-3 w-3" /> {t.verifiedSource}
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
