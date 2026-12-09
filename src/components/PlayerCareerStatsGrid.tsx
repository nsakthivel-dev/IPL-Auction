"use client";

import React from "react";
import type { AuctionPlayer, FormatCareerStats } from "@/lib/types";

interface Props {
  player: AuctionPlayer;
}

function fmtInt(val: number | "N/A" | undefined): string {
  if (val === undefined) return "—";
  if (val === "N/A") return "N/A";
  return val.toLocaleString("en-IN");
}

function fmtSr(val: number | "N/A" | undefined): string {
  if (val === undefined) return "—";
  if (val === "N/A") return "N/A";
  return val.toFixed(2);
}

function FormatStatBlock({
  title,
  accentClass,
  borderClass,
  stats,
  extraLabel,
}: {
  title: string;
  accentClass: string;
  borderClass: string;
  stats?: FormatCareerStats;
  extraLabel?: string | null;
}) {
  const status = stats?.verificationStatus;
  return (
    <div className={`min-w-0 rounded-lg border ${borderClass} bg-[#070b15] px-2.5 py-2 sm:px-3`}>
      <div className="flex items-center justify-between gap-1.5">
        <span className={`truncate text-[10px] font-extrabold uppercase tracking-[0.12em] ${accentClass}`}>
          {title}
        </span>
        {extraLabel ? (
          <span className="shrink-0 whitespace-nowrap font-mono text-[10px] font-semibold text-slate-300">
            {extraLabel}
          </span>
        ) : status ? (
          <span
            title={status}
            className={`shrink-0 whitespace-nowrap text-[9px] font-bold uppercase tracking-wider ${
              status === "Verified"
                ? "text-emerald-400/90"
                : status === "Not played"
                  ? "text-slate-400"
                  : "text-amber-400/80"
            }`}
          >
            {status === "Requires manual verification" ? "PDF Only" : status}
          </span>
        ) : null}
      </div>

      <div className="mt-1.5 grid grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)_minmax(0,1.15fr)] gap-1.5 border-t border-white/[0.08] pt-1.5">
        <div className="min-w-0">
          <div className="whitespace-nowrap text-[9px] font-semibold uppercase tracking-wider text-slate-400">
            Matches
          </div>
          <div className="mt-0.5 whitespace-nowrap font-mono text-[clamp(0.8125rem,1.05vw,1.125rem)] font-black tabular-nums leading-tight text-white">
            {fmtInt(stats?.matches)}
          </div>
        </div>
        <div className="min-w-0 border-l border-white/[0.08] pl-2">
          <div className="whitespace-nowrap text-[9px] font-semibold uppercase tracking-wider text-slate-400">
            Runs
          </div>
          <div className="mt-0.5 whitespace-nowrap font-mono text-[clamp(0.8125rem,1.05vw,1.125rem)] font-black tabular-nums leading-tight text-white">
            {fmtInt(stats?.runs)}
          </div>
        </div>
        <div className="min-w-0 border-l border-white/[0.08] pl-2">
          <div className="whitespace-nowrap text-[9px] font-semibold uppercase tracking-wider text-slate-400">
            Strike Rate
          </div>
          <div className="mt-0.5 whitespace-nowrap font-mono text-[clamp(0.8125rem,1.05vw,1.125rem)] font-black tabular-nums leading-tight text-white">
            {fmtSr(stats?.battingStrikeRate)}
          </div>
        </div>
      </div>
    </div>
  );
}

export function PlayerCareerStatsGrid({ player }: Props) {
  const cs = player.careerStats;
  const ipl2026Extra =
    player.caps.ipl2026 !== null && player.caps.ipl2026 !== undefined
      ? `2026: ${player.caps.ipl2026}M`
      : null;

  return (
    <div className="grid shrink-0 grid-cols-1 gap-2 sm:grid-cols-2">
      <FormatStatBlock
        title="IPL Career"
        accentClass="text-amber-400"
        borderClass="border-amber-400/25"
        stats={cs?.ipl}
        extraLabel={ipl2026Extra}
      />
      <FormatStatBlock
        title="T20I Career"
        accentClass="text-sky-400"
        borderClass="border-sky-400/25"
        stats={cs?.t20i}
      />
    </div>
  );
}
