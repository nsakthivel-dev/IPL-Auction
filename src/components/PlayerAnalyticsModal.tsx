"use client";

import React from "react";
import { X, ShieldCheck, Globe, Calendar, Award, Users, Info } from "lucide-react";
import { formatCr } from "@/lib/auction-engine";
import { getPlayerIntelligence, getTraitExplanation } from "@/lib/player-intelligence";
import type { AuctionPlayer, PlayerStatistics, ReleasedPlayer, RetainedPlayer } from "@/lib/types";
import { PlayerPhotoPlaceholder } from "./ui/PlayerPhotoPlaceholder";

export type InspectablePlayer =
  | { kind: "auction"; data: AuctionPlayer }
  | { kind: "retained"; data: RetainedPlayer }
  | { kind: "released"; data: ReleasedPlayer };

interface Props {
  player: InspectablePlayer | null;
  stats?: PlayerStatistics;
  onClose: () => void;
}

export function PlayerAnalyticsModal({ player, stats, onClose }: Props) {
  if (!player) return null;

  const isAuction = player.kind === "auction";
  const isRetained = player.kind === "retained";
  const isReleased = player.kind === "released";

  const name = player.data.name;
  const playerId = player.data.id;
  const photoPath = "photoPath" in player.data ? player.data.photoPath : null;
  const intel = getPlayerIntelligence(playerId, name);
  const isOverseas = player.data.isOverseas;
  const role = player.data.role;

  const country = isAuction
    ? player.data.country
    : isRetained
    ? player.data.nationality
    : player.data.nationality;

  const caps = isAuction ? player.data.caps : stats?.caps;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto overflow-x-hidden rounded-2xl border border-slate-700/80 bg-[#0b1324] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute right-3 top-3 z-10 rounded-lg border border-slate-700 bg-slate-800/80 p-2 text-slate-300 hover:bg-slate-700 hover:text-white sm:right-4 sm:top-4"
          aria-label="Close player analytics"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Header */}
        <div className="flex flex-col gap-4 border-b border-slate-800 bg-gradient-to-r from-slate-900 via-[#0f1a33] to-slate-900 p-4 sm:flex-row sm:items-center sm:gap-5 sm:p-6">
          <PlayerPhotoPlaceholder
            name={name}
            playerId={playerId}
            photoPath={photoPath}
            size="lg"
            className="h-28 w-28 shrink-0 rounded-2xl border border-slate-700 sm:h-32 sm:w-32"
          />

          <div className="min-w-0 flex-1 space-y-2 pr-8 sm:pr-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-400 border border-amber-500/30">
                {role}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold border ${
                  isOverseas
                    ? "bg-indigo-500/15 text-indigo-300 border-indigo-500/30"
                    : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                }`}
              >
                {isOverseas ? `Overseas • ${country}` : `Domestic • ${country}`}
              </span>
              {isAuction && (
                <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-xs font-semibold text-sky-300 border border-sky-500/30">
                  Set {player.data.setCode} (#{player.data.srNo})
                </span>
              )}
              {isRetained && player.data.isTraded && (
                <span className="rounded-full bg-purple-500/20 px-2.5 py-0.5 text-xs font-semibold text-purple-300 border border-purple-500/30">
                  Traded (T)
                </span>
              )}
            </div>

            <h2 className="break-words text-xl font-bold tracking-tight text-white sm:text-2xl">{name}</h2>

            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-400">
              {isAuction && (
                <>
                  <span className="flex min-w-0 items-center gap-1 break-words">
                    <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    <span>Age {player.data.age} ({player.data.dob})</span>
                  </span>
                  {player.data.stateAssociation && (
                    <span className="flex min-w-0 items-center gap-1 break-words">
                      <Globe className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      <span>{player.data.stateAssociation}</span>
                    </span>
                  )}
                </>
              )}
              <span className="flex min-w-0 items-center gap-1 break-all">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span>ID: {player.data.id}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-5 p-4 sm:space-y-6 sm:p-6">
          {/* Financial & Status Summary */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
            <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <div className="break-words text-[11px] uppercase tracking-wider text-slate-400">
                {isAuction ? "Base Price" : isRetained ? "Retained Salary" : "Prev Salary"}
              </div>
              <div className="mt-1 break-words text-lg font-bold text-amber-400">
                {isAuction
                  ? formatCr(player.data.reservePriceCr)
                  : isRetained
                  ? formatCr(player.data.salaryCr)
                  : formatCr(player.data.previousSalaryCr)}
              </div>
            </div>

            <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <div className="break-words text-[11px] uppercase tracking-wider text-slate-400">
                {isAuction ? "2026 Franchise" : isRetained ? "Current Team" : "Released By"}
              </div>
              <div className="mt-1 break-words text-lg font-bold text-white">
                {isAuction
                  ? player.data.ipl2026Team || "Free Agent"
                  : isRetained
                  ? player.data.team
                  : player.data.releasedFromTeam}
              </div>
            </div>

            <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <div className="break-words text-[11px] uppercase tracking-wider text-slate-400">Category</div>
              <div className="mt-1 break-words text-lg font-bold text-slate-100">
                {isAuction
                  ? player.data.cappedStatus
                  : isRetained
                  ? player.data.capped
                    ? "Capped"
                    : player.data.capped === false
                    ? "Uncapped"
                    : "Verified"
                  : player.data.eligibleForAuction
                  ? "In Auction"
                  : "Not Listed"}
              </div>
            </div>

            <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <div className="break-words text-[11px] uppercase tracking-wider text-slate-400">Status</div>
              <div className="mt-1 break-words text-sm font-semibold capitalize text-emerald-400">
                {player.data.status}
              </div>
            </div>
          </div>

          {/* Technical Profile */}
          <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/40 p-4">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Users className="h-4 w-4 shrink-0 text-sky-400" />
              <span className="break-words">Playing Profile</span>
            </h3>
            <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 md:grid-cols-3 md:gap-4">
              <div className="min-w-0">
                <span className="block text-xs text-slate-400">Batting Hand</span>
                <p className="mt-0.5 break-words font-medium text-white [overflow-wrap:anywhere]">
                  {(isAuction ? player.data.battingHand : stats?.battingHand) || "Not specified in PDF"}
                </p>
              </div>
              <div className="min-w-0">
                <span className="block text-xs text-slate-400">Bowling Style</span>
                <p className="mt-0.5 break-words font-medium text-white [overflow-wrap:anywhere]">
                  {(isAuction ? player.data.bowlingStyle : stats?.bowlingStyle) || "Not specified / N/A"}
                </p>
              </div>
              <div className="min-w-0">
                <span className="block text-xs text-slate-400">Primary Specialism</span>
                <p className="mt-0.5 break-words font-medium text-white [overflow-wrap:anywhere]">{role}</p>
              </div>
            </div>
          </div>

          {/* Scouting Intelligence (OVR, Primary, Secondary, Weakness) */}
          {intel && (
            <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/40 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-200">Verified Player Intelligence</h3>
                <span className="rounded border border-amber-400/40 bg-amber-400/10 px-2.5 py-0.5 font-mono text-xs font-black text-amber-300">
                  OVR {intel.ovr} • {intel.ratingConfidence}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 p-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">Primary Trait</div>
                  <div className="mt-0.5 text-xs font-bold text-white">{intel.primaryTrait}</div>
                  <div className="mt-0.5 text-[11px] text-slate-300">{getTraitExplanation(intel.primaryTrait, "primary")}</div>
                </div>
                <div className="rounded-lg border border-sky-400/30 bg-sky-500/10 p-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300">Secondary Trait</div>
                  <div className="mt-0.5 text-xs font-bold text-white">{intel.secondaryTrait}</div>
                  <div className="mt-0.5 text-[11px] text-slate-300">{getTraitExplanation(intel.secondaryTrait, "secondary")}</div>
                </div>
                <div className="rounded-lg border border-rose-400/25 bg-rose-500/10 p-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rose-300">Weakness</div>
                  <div className="mt-0.5 text-xs font-bold text-white">{intel.weakness}</div>
                  <div className="mt-0.5 text-[11px] text-slate-300">{getTraitExplanation(intel.weakness, "weakness")}</div>
                </div>
              </div>
            </div>
          )}

          {/* Official Career Appearances */}
          <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/40 p-4">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Award className="h-4 w-4 shrink-0 text-amber-400" />
              <span className="break-words">Official Career Appearances & Recent IPL Form</span>
            </h3>
            <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-3 md:grid-cols-5">
              {[
                { label: "IPL Career", val: caps?.ipl },
                { label: "IPL 2026", val: caps?.ipl2026 },
                { label: "T20I Caps", val: caps?.t20 },
                { label: "ODI Caps", val: caps?.odi },
                { label: "Test Caps", val: caps?.test },
              ].map((item) => (
                <div
                  key={item.label}
                  className="min-w-0 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5"
                >
                  <div className="whitespace-nowrap text-[10px] uppercase tracking-wider text-slate-400">{item.label}</div>
                  <div className="mt-1 whitespace-nowrap text-base font-bold tabular-nums text-white">
                    {item.val !== null && item.val !== undefined ? item.val : "—"}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 flex items-start gap-2 text-xs text-slate-400">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span className="min-w-0 break-words">
                Source: {stats?.statsSource || "Official iplt20.com 2027 Documents"}. Only verified
                official figures are displayed; unverified granular match-by-match splits are never
                fabricated.
              </span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
