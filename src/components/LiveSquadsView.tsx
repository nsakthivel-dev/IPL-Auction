"use client";

import React, { useMemo, useState } from "react";
import { Users, Globe2 } from "lucide-react";
import { formatCr } from "@/lib/auction-engine";
import type { PublicFranchiseResult } from "@/lib/multiplayer/types";
import type { FranchiseRuntimeState } from "@/lib/types";
import { FranchiseSquadCard } from "./results/FranchiseSquadCard";

interface Props {
  runtimeMap: Record<string, FranchiseRuntimeState>;
  auctionId: string;
  initialTeamId?: string | null;
  ownerByTeam?: Record<string, string>;
}

function toPublicResult(st: FranchiseRuntimeState): PublicFranchiseResult {
  return {
    franchise: {
      id: st.franchise.id,
      officialId: st.franchise.officialId,
      name: st.franchise.name,
      shortName: st.franchise.shortName,
      primaryColor: st.franchise.primaryColor,
      secondaryColor: st.franchise.secondaryColor,
      logoPath: st.franchise.logoPath,
      logoDarkPath: st.franchise.logoDarkPath,
      homeVenue: st.franchise.homeVenue,
      titlesCount: st.franchise.titlesCount,
    },
    squadSize: st.totalPlayers,
    overseasCount: st.overseasCount,
    purseTotalCr: st.franchise.purseTotalCr,
    purseSpentCr: st.purseSpentCr,
    purseRemainingCr: st.purseRemainingCr,
    roleCounts: { ...st.roleCounts },
    purchased: st.purchased.map((p) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      nationality: p.country,
      isOverseas: p.isOverseas,
      soldPriceCr: p.soldPriceCr,
      photoPath: p.photoPath || "/assets/players/placeholder.svg",
      setCode: p.setCode,
    })),
    retained: st.retained.map((r) => ({
      id: r.id,
      name: r.name,
      role: r.role,
      nationality: r.nationality,
      isOverseas: r.isOverseas,
      salaryCr: r.salaryCr,
      isTraded: r.isTraded,
      photoPath: r.photoPath || "/assets/players/placeholder.svg",
    })),
  };
}

export function LiveSquadsView({
  runtimeMap,
  auctionId,
  initialTeamId = null,
  ownerByTeam = {},
}: Props) {
  const results = useMemo(
    () => Object.values(runtimeMap).map(toPublicResult),
    [runtimeMap]
  );

  const [selectedShortName, setSelectedShortName] = useState<string>(
    () => initialTeamId || results[0]?.franchise.shortName || "CSK"
  );

  const activeResult =
    results.find((r) => r.franchise.shortName === selectedShortName) ?? results[0];

  if (!activeResult) return null;

  return (
    <div className="space-y-4 overflow-y-auto pb-4">
      {/* 10-FRANCHISE LIVE COMPARISON OVERVIEW */}
      <div className="border border-white/[0.1] bg-[#12141a] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display flex items-center gap-2 text-lg font-extrabold uppercase tracking-wider text-white">
              <Users className="h-4 w-4 text-amber-400" />
              Live Franchise Squads (All 10 Teams)
            </h2>
            <p className="text-xs text-slate-400">
              Updates automatically after every sale. Select any franchise to inspect its full squad and share.
            </p>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {results.map((res) => {
            const sn = res.franchise.shortName;
            const isSelected = sn === activeResult.franchise.shortName;
            const slotsLeft = Math.max(0, 25 - res.squadSize);
            return (
              <button
                key={sn}
                type="button"
                onClick={() => setSelectedShortName(sn)}
                className={`flex flex-col gap-2 border p-3 text-left transition ${
                  isSelected
                    ? "border-amber-400 bg-amber-500/10"
                    : "border-white/[0.08] bg-[#090d18] hover:border-white/25"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {res.franchise.logoPath && (
                      <img
                        src={res.franchise.logoPath}
                        alt={sn}
                        className="h-6 w-6 shrink-0 object-contain"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="font-display truncate text-sm font-extrabold text-white">
                        {sn}
                      </div>
                      <div className="truncate text-[10px] text-slate-400">
                        {ownerByTeam[sn] || "AI"}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-extrabold tabular-nums text-amber-400">
                    {formatCr(res.purseRemainingCr)}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1 border-t border-white/[0.06] pt-1.5 text-[10px]">
                  <div>
                    <span className="text-slate-500">Squad </span>
                    <strong className="font-mono text-white">{res.squadSize}/25</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">OS </span>
                    <strong className="font-mono text-sky-300">{res.overseasCount}/8</strong>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-500">Slots </span>
                    <strong className="font-mono text-emerald-300">{slotsLeft}</strong>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[9px] font-mono text-slate-400">
                  <span>BAT {res.roleCounts.Batter ?? 0}</span>
                  <span>BOWL {res.roleCounts.Bowler ?? 0}</span>
                  <span>AR {res.roleCounts["All-Rounder"] ?? 0}</span>
                  <span>WK {res.roleCounts.Wicketkeeper ?? 0}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* SELECTED FRANCHISE FULL SQUAD + SHARING */}
      <FranchiseSquadCard
        result={activeResult}
        auctionId={auctionId}
        isHighlighted={activeResult.franchise.shortName === initialTeamId}
        ownerBadge={ownerByTeam[activeResult.franchise.shortName] || "AI Bot"}
        showPublicLink={false}
        expandedList
      />
    </div>
  );
}
