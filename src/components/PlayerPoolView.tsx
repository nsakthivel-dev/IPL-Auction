"use client";

import React, { useMemo, useState } from "react";
import { Search, Globe, ShieldCheck, ArrowRightLeft } from "lucide-react";
import { formatCr } from "@/lib/auction-engine";
import type {
  AuctionPlayer,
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
  onInspectPlayer: (p: InspectablePlayer) => void;
}

type PoolTab = "auction" | "retained" | "released" | "traded";

export function PlayerPoolView({
  auctionList,
  retainedPlayers,
  releasedPlayers,
  tradedPlayers,
  onInspectPlayer,
}: Props) {
  const [tab, setTab] = useState<PoolTab>("auction");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [originFilter, setOriginFilter] = useState("ALL");

  const q = search.trim().toLowerCase();

  const filteredAuction = useMemo(() => {
    return auctionList.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q) && !p.setCode.toLowerCase().includes(q)) {
        return false;
      }
      if (roleFilter !== "ALL" && p.role !== roleFilter) return false;
      if (originFilter === "OS" && !p.isOverseas) return false;
      if (originFilter === "IND" && p.isOverseas) return false;
      return true;
    });
  }, [auctionList, q, roleFilter, originFilter]);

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
    <div className="space-y-5">
      {/* Sub-navigation & Filters */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-[#0b1324] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {[
              { id: "auction" as const, label: `Final Auction List (${auctionList.length})` },
              { id: "retained" as const, label: `Retained Squads (${retainedPlayers.length})` },
              { id: "released" as const, label: `Released List (${releasedPlayers.length})` },
              { id: "traded" as const, label: `Confirmed Trades (${tradedPlayers.length})` },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                  tab === t.id
                    ? "bg-amber-500 text-slate-950"
                    : "border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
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
                placeholder="Search player, team, set..."
                className="rounded-xl border border-slate-700 bg-slate-900 py-2 pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:outline-none"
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
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:outline-none"
            >
              <option value="ALL">All Origins</option>
              <option value="IND">Indian</option>
              <option value="OS">Overseas</option>
            </select>
          </div>
        </div>

        <p className="text-xs text-slate-400">
          {tab === "auction" &&
            "Only players verified in the official TATA IPL 2027 Final Auction List (3rd December 2026) are eligible to enter the auction."}
          {tab === "retained" &&
            "Retained players are locked to their franchises and excluded from the auction pool."}
          {tab === "released" &&
            "Being released does not automatically grant auction eligibility; each player's presence in the Final Auction List is verified below."}
          {tab === "traded" &&
            "Official pre-auction trades marked (T) in the IPL 2027 Retained Player List."}
        </p>
      </div>

      {/* Content Grid */}
      {tab === "auction" && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredAuction.map((p) => (
            <button
              key={p.id}
              onClick={() => onInspectPlayer({ kind: "auction", data: p })}
              className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#0b1324] p-3 text-left transition hover:border-amber-500/40 hover:bg-[#101a30]"
            >
              <img
                src={p.photoPath || "/assets/players/placeholder.svg"}
                alt={p.name}
                className="h-14 w-14 shrink-0 rounded-xl object-cover object-top bg-slate-900"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                    {p.setCode}
                  </span>
                  <span className="text-xs font-bold text-amber-400">
                    {formatCr(p.reservePriceCr)}
                  </span>
                </div>
                <div className="mt-1 truncate text-sm font-bold text-white">
                  {p.name}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <span>{p.role}</span>
                  <span>•</span>
                  <span className="truncate">{p.country}</span>
                  {p.isOverseas && <Globe className="h-3 w-3 shrink-0 text-indigo-400" />}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {tab === "retained" && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredRetained.map((p) => (
            <button
              key={p.id}
              onClick={() => onInspectPlayer({ kind: "retained", data: p })}
              className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#0b1324] p-3 text-left transition hover:border-slate-600"
            >
              <img
                src={p.photoPath || "/assets/players/placeholder.svg"}
                alt={p.name}
                className="h-14 w-14 shrink-0 rounded-xl object-cover object-top bg-slate-900"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                    {p.team} {p.isTraded ? "(T)" : ""}
                  </span>
                  <span className="text-xs font-bold text-amber-400">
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
              className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#0b1324] p-3 text-left transition hover:border-slate-600"
            >
              <img
                src={p.photoPath || "/assets/players/placeholder.svg"}
                alt={p.name}
                className="h-12 w-12 shrink-0 rounded-xl object-cover object-top bg-slate-900"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-bold text-white">
                    {p.name}
                  </span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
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
              className="flex items-center justify-between rounded-2xl border border-slate-800 bg-[#0b1324] p-4"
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
              <div className="text-sm font-bold text-amber-400">
                {formatCr(t.salaryCr)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
