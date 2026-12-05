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
  stats,
  extraLabel,
}: {
  title: string;
  accentClass: string;
  stats?: FormatCareerStats;
  extraLabel?: string | null;
}) {
  const status = stats?.verificationStatus;
  return (
    <div className="border border-white/[0.08] bg-[#080c16] px-2.5 py-2">
      <div className="flex items-center justify-between gap-1.5">
        <span className={`text-[10px] font-extrabold uppercase tracking-[0.12em] ${accentClass}`}>
          {title}
        </span>
        {extraLabel ? (
          <span className="font-mono text-[10px] font-semibold text-slate-400">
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

      <div className="mt-1.5 grid grid-cols-3 gap-1.5 border-t border-white/[0.06] pt-1.5">
        <div>
          <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
            Matches
          </div>
          <div className="font-mono text-sm font-extrabold tabular-nums text-white 2xl:text-base">
            {fmtInt(stats?.matches)}
          </div>
        </div>
        <div className="border-l border-white/[0.06] pl-2">
          <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
            Runs
          </div>
          <div className="font-mono text-sm font-extrabold tabular-nums text-white 2xl:text-base">
            {fmtInt(stats?.runs)}
          </div>
        </div>
        <div className="border-l border-white/[0.06] pl-2">
          <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
            Strike Rate
          </div>
          <div className="font-mono text-sm font-extrabold tabular-nums text-white 2xl:text-base">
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
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <FormatStatBlock
        title="IPL Career"
        accentClass="text-amber-400"
        stats={cs?.ipl}
        extraLabel={ipl2026Extra}
      />
      <FormatStatBlock
        title="T20I Career"
        accentClass="text-sky-400"
        stats={cs?.t20i}
      />
    </div>
  );
}
