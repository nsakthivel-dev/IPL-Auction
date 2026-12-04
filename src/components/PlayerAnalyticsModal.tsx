"use client";

import React from "react";
import { X, ShieldCheck, Globe, Calendar, Award, Users, Info } from "lucide-react";
import { formatCr } from "@/lib/auction-engine";
import type { AuctionPlayer, PlayerStatistics, ReleasedPlayer, RetainedPlayer } from "@/lib/types";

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
  const photoPath = player.data.photoPath || "/assets/players/placeholder.svg";
  const isOfficialPhoto = !photoPath.endsWith("placeholder.svg");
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700/80 bg-[#0b1324] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg border border-slate-700 bg-slate-800/80 p-2 text-slate-300 hover:bg-slate-700 hover:text-white"
          aria-label="Close player analytics"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Header */}
        <div className="flex flex-col gap-5 border-b border-slate-800 bg-gradient-to-r from-slate-900 via-[#0f1a33] to-slate-900 p-6 sm:flex-row sm:items-center">
          <div className="relative h-32 w-32 shrink-0 overflow-hidden rounded-2xl border border-slate-700 bg-slate-900">
            <img
              src={photoPath}
              alt={name}
              className="h-full w-full object-cover object-top"
            />
            <span
              className={`absolute bottom-1.5 left-1.5 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                isOfficialPhoto
                  ? "bg-emerald-500/90 text-slate-950"
                  : "bg-slate-700/90 text-slate-200"
              }`}
            >
              {isOfficialPhoto ? "Official IPL" : "Placeholder"}
            </span>
          </div>

          <div className="flex-1 space-y-2">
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

            <h2 className="text-2xl font-bold tracking-tight text-white">{name}</h2>

            <div className="flex flex-wrap gap-4 text-xs text-slate-400">
              {isAuction && (
                <>
                  <span className="flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-slate-500" />
                    Age {player.data.age} ({player.data.dob})
                  </span>
                  {player.data.stateAssociation && (
                    <span className="flex items-center gap-1">
                      <Globe className="h-3.5 w-3.5 text-slate-500" />
                      {player.data.stateAssociation}
                    </span>
                  )}
                </>
              )}
              <span className="flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                ID: {player.data.id}
              </span>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-6 p-6">
          {/* Financial & Status Summary */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                {isAuction ? "Base Price" : isRetained ? "Retained Salary" : "Prev Salary"}
              </div>
              <div className="mt-1 text-lg font-bold text-amber-400">
                {isAuction
                  ? formatCr(player.data.reservePriceCr)
                  : isRetained
                  ? formatCr(player.data.salaryCr)
                  : formatCr(player.data.previousSalaryCr)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                {isAuction ? "2026 Franchise" : isRetained ? "Current Team" : "Released By"}
              </div>
              <div className="mt-1 text-lg font-bold text-white">
                {isAuction
                  ? player.data.ipl2026Team || "Free Agent"
                  : isRetained
                  ? player.data.team
                  : player.data.releasedFromTeam}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Category</div>
              <div className="mt-1 text-lg font-bold text-slate-100">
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

            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Status</div>
              <div className="mt-1 text-sm font-semibold capitalize text-emerald-400">
                {player.data.status}
              </div>
            </div>
          </div>

          {/* Technical Profile */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Users className="h-4 w-4 text-sky-400" />
              Playing Profile
            </h3>
            <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
              <div>
                <span className="text-xs text-slate-400">Batting Hand</span>
                <p className="font-medium text-white">
                  {(isAuction ? player.data.battingHand : stats?.battingHand) || "Not specified in PDF"}
                </p>
              </div>
              <div>
                <span className="text-xs text-slate-400">Bowling Style</span>
                <p className="font-medium text-white">
                  {(isAuction ? player.data.bowlingStyle : stats?.bowlingStyle) || "Not specified / N/A"}
                </p>
              </div>
              <div>
                <span className="text-xs text-slate-400">Primary Specialism</span>
                <p className="font-medium text-white">{role}</p>
              </div>
            </div>
          </div>

          {/* Official Career Appearances */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Award className="h-4 w-4 text-amber-400" />
              Official Career Appearances & Recent IPL Form
            </h3>
            <div className="grid grid-cols-5 gap-2 text-center">
              {[
                { label: "IPL Career", val: caps?.ipl },
                { label: "IPL 2026", val: caps?.ipl2026 },
                { label: "T20I Caps", val: caps?.t20 },
                { label: "ODI Caps", val: caps?.odi },
                { label: "Test Caps", val: caps?.test },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5"
                >
                  <div className="text-[11px] text-slate-400">{item.label}</div>
                  <div className="mt-1 text-base font-bold text-white">
                    {item.val !== null && item.val !== undefined ? item.val : "—"}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 flex items-start gap-2 text-xs text-slate-400">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span>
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
