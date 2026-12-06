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
    <div className={`min-w-0 border ${borderClass} bg-[#070b15] px-3 py-2.5 sm:px-3.5`}>
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className={`text-[11px] font-extrabold uppercase tracking-[0.14em] ${accentClass}`}>
          {title}
        </span>
        {extraLabel ? (
          <span className="font-mono text-[10px] font-semibold text-slate-300">
            {extraLabel}
          </span>
        ) : status ? (
          <span
            title={status}
            className={`text-[9px] font-bold uppercase tracking-wider ${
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

      <div className="mt-2 grid grid-cols-3 gap-1.5 border-t border-white/[0.08] pt-2 sm:gap-2">
        <div className="min-w-0">
          <div className="break-words text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Matches
          </div>
          <div className="mt-0.5 font-mono text-base font-black tabular-nums text-white sm:text-xl 2xl:text-2xl">
            {fmtInt(stats?.matches)}
          </div>
        </div>
        <div className="min-w-0 border-l border-white/[0.08] pl-2 sm:pl-2.5">
          <div className="break-words text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Runs
          </div>
          <div className="mt-0.5 font-mono text-base font-black tabular-nums text-white sm:text-xl 2xl:text-2xl">
            {fmtInt(stats?.runs)}
          </div>
        </div>
        <div className="min-w-0 border-l border-white/[0.08] pl-2 sm:pl-2.5">
          <div className="break-words text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Strike Rate
          </div>
          <div className="mt-0.5 font-mono text-base font-black tabular-nums text-white sm:text-xl 2xl:text-2xl">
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
    <div className="grid shrink-0 grid-cols-1 gap-2.5 sm:grid-cols-2">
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
