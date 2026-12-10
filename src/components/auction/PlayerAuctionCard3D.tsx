"use client";

import React, { useEffect, useState } from "react";
import { RotateCw, ShieldAlert, Sparkles, Star } from "lucide-react";
import { formatCr } from "@/lib/auction-engine";
import {
  getCardRarity,
  getCountryFlag,
  getPlayerIntelligence,
  getTraitExplanation,
} from "@/lib/player-intelligence";
import type { AuctionPlayer, FranchiseRuntimeState } from "@/lib/types";
import { PlayerPhotoPlaceholder } from "../ui/PlayerPhotoPlaceholder";

interface PlayerAuctionCard3DProps {
  player: AuctionPlayer;
  currentBidCr: number | null;
  leaderTeamId: string | null;
  leaderFranchise?: FranchiseRuntimeState["franchise"] | null;
  bidCount: number;
}

/**
 * Interactive 3D floating collectible player card shared by Solo and Multiplayer.
 * - Front: Genuine player portrait, identity, set, role, batting/bowling styles, base & current bid, rarity, OVR.
 * - Back: Primary Trait, Secondary Trait, Weakness (from corrected 498-player intelligence dataset).
 * - Local-only flip state; resets to front whenever `player.id` changes.
 */
export function PlayerAuctionCard3D({
  player,
  currentBidCr,
  leaderTeamId,
  leaderFranchise,
  bidCount,
}: PlayerAuctionCard3DProps) {
  const [isFlipped, setIsFlipped] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  useEffect(() => {
    setIsFlipped(false);
    setTilt({ rx: 0, ry: 0 });
  }, [player.id]);

  const lookupIntel = getPlayerIntelligence(player.id, player.name);
  const intel = lookupIntel ?? (player.primaryTrait || player.secondaryTrait || player.weakness
    ? {
        playerId: player.id,
        playerName: player.name,
        role: player.role,
        nationality: player.country,
        battingStyle: player.battingHand,
        bowlingStyle: player.bowlingStyle,
        ovr: player.ovr ?? 78,
        ratingConfidence: "Medium" as const,
        primaryTrait: player.primaryTrait || "",
        secondaryTrait: player.secondaryTrait || "",
        weakness: player.weakness || "",
        traitConfidence: (player.isLegend ? "High" : "Medium") as "High" | "Medium",
        traitEvidence: `${player.role} • ${player.country}`,
        gameplayImpact: "",
      }
    : null);
  const rarity = getCardRarity(intel?.ovr ?? player.ovr);
  const flag = getCountryFlag(player.country);
  const displayBidCr = currentBidCr ?? player.reservePriceCr;

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -y * 5, ry: x * 6 });
  };

  const handlePointerLeave = () => {
    setTilt({ rx: 0, ry: 0 });
  };

  const toggleFlip = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
    setIsFlipped((prev) => !prev);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleFlip(e);
    }
  };

  return (
    <div
      className="card-3d-perspective animate-card-float w-full select-none"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <div
        role="button"
        tabIndex={0}
        aria-pressed={isFlipped}
        aria-label={`Player card for ${player.name}. ${isFlipped ? "Showing traits. Activate to view profile." : "Showing profile. Activate to view traits."}`}
        onClick={toggleFlip}
        onKeyDown={handleKeyDown}
        style={{
          transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          transition: "transform 180ms ease-out",
        }}
        className="w-full cursor-pointer focus-visible:outline-none"
      >
        <div
          className={`card-3d-inner relative grid w-full ${isFlipped ? "is-flipped" : ""}`}
        >
          {/* ================= FRONT SIDE — PLAYER PROFILE ================= */}
          <div
            className={`card-3d-face col-start-1 row-start-1 flex flex-col justify-between rounded-xl border bg-gradient-to-br p-3.5 sm:p-4 ${rarity.borderClass} ${rarity.bgClass} ${rarity.glowClass}`}
          >
            {/* Top Rarity + Set + OVR Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded border px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${rarity.badgeClass}`}
                >
                  {rarity.tier}
                </span>
                <span className="rounded bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-300">
                  SET {player.setNo} • {player.setCode}
                </span>
                <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                  {player.cappedStatus}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {intel && (
                  <div className="flex items-center gap-1 rounded border border-amber-400/40 bg-amber-400/10 px-2 py-0.5">
                    <span className="text-[9px] font-bold uppercase tracking-wider text-amber-300">
                      OVR
                    </span>
                    <span className="font-mono text-xs font-black text-amber-300">
                      {intel.ovr}
                    </span>
                  </div>
                )}
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400">
                  <RotateCw className="h-3 w-3 text-sky-400" />
                  <span className="hidden sm:inline">Flip</span>
                </span>
              </div>
            </div>

            {/* Middle Portrait + Identity */}
            <div className="my-3 grid gap-3.5 sm:grid-cols-12 sm:items-center">
              <div className="mx-auto w-40 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-[#060912] shadow-inner sm:col-span-5 sm:w-full">
                <div className="aspect-[4/5] w-full">
                  <PlayerPhotoPlaceholder
                    key={player.id}
                    name={player.name}
                    playerId={player.id}
                    photoPath={player.photoPath}
                    size="lg"
                    priority
                    className="h-full w-full"
                  />
                </div>
              </div>

              <div className="flex min-w-0 flex-col gap-2 sm:col-span-7">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em]">
                  <span className="text-amber-400">{player.role}</span>
                  <span className="text-slate-600">•</span>
                  <span className={player.isOverseas ? "text-sky-300" : "text-emerald-300"}>
                    {flag} {player.country}
                  </span>
                </div>

                <h2
                  title={player.name}
                  className="font-display break-words text-[clamp(1.25rem,1.8vw,1.75rem)] font-black uppercase leading-[1.08] tracking-tight text-[#f5f2eb]"
                >
                  {player.name}
                </h2>

                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-white/[0.08] pt-2 text-xs">
                  <div className="min-w-0">
                    <div className="whitespace-nowrap text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                      Batting
                    </div>
                    <div
                      title={player.battingHand || "N/A"}
                      className="mt-0.5 truncate font-semibold text-slate-200"
                    >
                      {player.battingHand || "N/A"}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="whitespace-nowrap text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                      Bowling
                    </div>
                    <div
                      title={player.bowlingStyle || "None"}
                      className="mt-0.5 truncate font-semibold text-slate-200"
                    >
                      {player.bowlingStyle || "None"}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="whitespace-nowrap text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                      Age
                    </div>
                    <div className="mt-0.5 whitespace-nowrap font-semibold tabular-nums text-slate-200">
                      {player.age} yrs
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="whitespace-nowrap text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                      Lot #
                    </div>
                    <div className="mt-0.5 whitespace-nowrap font-mono font-semibold tabular-nums text-slate-300">
                      #{player.srNo}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Bid Bar */}
            <div className="grid grid-cols-3 items-center gap-2 rounded-lg border border-white/[0.1] bg-[#070a12]/90 px-2.5 py-2 sm:px-3">
              <div className="min-w-0">
                <div className="whitespace-nowrap text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  Base Price
                </div>
                <div className="mt-0.5 whitespace-nowrap font-mono text-xs font-bold tabular-nums text-slate-200 sm:text-sm">
                  {formatCr(player.reservePriceCr)}
                </div>
              </div>

              <div key={`card-bid-${bidCount}`} className={`min-w-0 ${bidCount > 0 ? "animate-bid-pulse" : ""}`}>
                <div className="whitespace-nowrap text-[9px] font-bold uppercase tracking-wider text-amber-400">
                  {currentBidCr !== null ? "Current Bid" : "Opening At"}
                </div>
                <div className="mt-0.5 whitespace-nowrap font-mono text-[clamp(0.95rem,1.25vw,1.2rem)] font-black tabular-nums text-amber-400">
                  {formatCr(displayBidCr)}
                </div>
              </div>

              <div className="min-w-0 text-right">
                <div className="whitespace-nowrap text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  Leading
                </div>
                {leaderTeamId ? (
                  <div className="mt-0.5 flex items-center justify-end gap-1.5">
                    {leaderFranchise?.logoPath && (
                      <img
                        src={leaderFranchise.logoPath}
                        alt={leaderTeamId}
                        className="h-4 w-4 shrink-0 object-contain"
                      />
                    )}
                    <span className="truncate font-display text-sm font-black text-white">
                      {leaderTeamId}
                    </span>
                  </div>
                ) : (
                  <div className="mt-0.5 whitespace-nowrap text-[11px] font-semibold text-slate-500">
                    Awaiting Bid
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ================= BACK SIDE — PLAYER TRAITS ================= */}
          <div
            className={`card-3d-face card-3d-back col-start-1 row-start-1 flex flex-col justify-between rounded-xl border bg-gradient-to-br p-3.5 sm:p-4 ${rarity.borderClass} ${rarity.bgClass} ${rarity.glowClass}`}
          >
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-sky-400">
                  Scouting Traits
                </div>
                <div className="truncate font-display text-lg font-black uppercase text-white">
                  {player.name}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {intel && (
                  <div className="rounded border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 font-mono text-xs font-black text-amber-300">
                    OVR {intel.ovr}
                  </div>
                )}
                <span className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                  <RotateCw className="h-3 w-3 text-sky-400" />
                  Front
                </span>
              </div>
            </div>

            {/* Three Distinct Trait Sections */}
            <div className="my-2.5 flex flex-1 flex-col justify-center gap-2.5">
              {/* PRIMARY TRAIT */}
              <div className="rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-2.5">
                <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.14em] text-amber-300">
                  <Star className="h-3.5 w-3.5" />
                  <span>Primary Trait</span>
                </div>
                <div className="mt-1 text-sm font-extrabold text-white">
                  {intel?.primaryTrait || "Not available"}
                </div>
                <div className="mt-0.5 text-[11px] leading-snug text-slate-300">
                  {intel?.primaryTrait
                    ? getTraitExplanation(intel.primaryTrait, "primary")
                    : "Verified primary trait data is not available for this player."}
                </div>
              </div>

              {/* SECONDARY TRAIT */}
              <div className="rounded-lg border border-sky-400/35 bg-sky-500/10 px-3 py-2.5">
                <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.14em] text-sky-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Secondary Trait</span>
                </div>
                <div className="mt-1 text-sm font-extrabold text-white">
                  {intel?.secondaryTrait || "Not available"}
                </div>
                <div className="mt-0.5 text-[11px] leading-snug text-slate-300">
                  {intel?.secondaryTrait
                    ? getTraitExplanation(intel.secondaryTrait, "secondary")
                    : "Verified secondary trait data is not available for this player."}
                </div>
              </div>

              {/* WEAKNESS */}
              <div
                className={`rounded-lg border px-3 py-2.5 ${
                  intel?.weakness && intel.weakness !== "No Clearly Established Weakness"
                    ? "border-rose-400/35 bg-rose-500/10"
                    : "border-slate-700/80 bg-slate-900/70"
                }`}
              >
                <div
                  className={`flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.14em] ${
                    intel?.weakness && intel.weakness !== "No Clearly Established Weakness"
                      ? "text-rose-300"
                      : "text-slate-400"
                  }`}
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  <span>Weakness</span>
                </div>
                <div className="mt-1 text-sm font-extrabold text-white">
                  {intel?.weakness || "Not available"}
                </div>
                <div className="mt-0.5 text-[11px] leading-snug text-slate-300">
                  {intel?.weakness
                    ? getTraitExplanation(intel.weakness, "weakness")
                    : "Insufficient verified match data."}
                </div>
              </div>
            </div>

            {/* Footer Evidence & Confidence */}
            <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] pt-2 text-[10px] text-slate-400">
              <span className="truncate">
                {intel?.traitEvidence || `${player.role} • ${player.country}`}
              </span>
              <span className="shrink-0 font-mono font-bold uppercase text-slate-300">
                {intel ? `${intel.traitConfidence} Conf.` : "Unrated"}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
