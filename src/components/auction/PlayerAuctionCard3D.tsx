"use client";

import React, { useEffect, useState } from "react";
import { Crown, RotateCw, ShieldAlert, Sparkles, Star } from "lucide-react";
import { formatCr } from "@/lib/auction-engine";
import { getMegaMarketValuation } from "@/lib/ai/mega/market-valuation";
import {
  getCardRarity,
  getCountryFlag,
  getPlayerIntelligence,
  getTraitExplanation,
} from "@/lib/player-intelligence";
import type { AuctionPlayer, Franchise } from "@/lib/types";
import { PlayerPhotoPlaceholder } from "../ui/PlayerPhotoPlaceholder";

interface PlayerAuctionCard3DProps {
  player: AuctionPlayer;
  currentBidCr: number | null;
  leaderTeamId: string | null;
  leaderFranchise?: Franchise | null;
  bidCount: number;
}

/**
 * Interactive 3D-flippable collectible player card for the Auction War Room.
 * - Compact, balanced proportions that fit cleanly inside the central panel at all laptop/desktop viewports.
 * - Exclusive Pearl White & Platinum Silver theme applied strictly to Legend Set players.
 * - Front: Photo, rarity/set header, identity, role, batting/bowling/age/lot, and bid strip.
 * - Back: Scouting Traits (Primary Trait, Secondary Trait, Weakness) + confidence.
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
  const intel =
    lookupIntel ??
    (player.primaryTrait || player.secondaryTrait || player.weakness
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

  // Authoritative Legend Set detection (never inferred from name, OVR, or popularity)
  const isLegendSet = Boolean(
    player.isLegend ||
      player.poolType === "LEGEND_POOL" ||
      player.setCode?.startsWith("LEG-")
  );

  const rarity = getCardRarity(intel?.ovr ?? player.ovr);
  const flag = getCountryFlag(player.country);
  const displayBidCr = currentBidCr ?? player.reservePriceCr;
  const isMegaPlayer = Boolean(
    isLegendSet || player.poolType === "EXISTING_POOL" || player.poolType === "NEW_NORMAL_AUCTION_POOL"
  );
  const marketVal = isMegaPlayer ? getMegaMarketValuation(player, intel?.ovr ?? player.ovr) : null;

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -y * 4, ry: x * 5 });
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

  // Surface tokens: Exclusive Pearl White & Platinum Silver for Legend Set, existing rarity themes otherwise
  const cardSurfaceClass = isLegendSet
    ? "border-[#b8c2d0] bg-gradient-to-br from-[#ffffff] via-[#f4f6fa] to-[#e3e8f0] ring-1 ring-inset ring-white/90 shadow-[0_12px_32px_-10px_rgba(148,163,184,0.45)] text-slate-900"
    : `${rarity.borderClass} bg-gradient-to-br ${rarity.bgClass} ${rarity.glowClass} text-white`;

  const headerDividerClass = isLegendSet ? "border-slate-300/80" : "border-white/[0.08]";

  return (
    <div
      className="card-3d-perspective mx-auto w-full min-w-0 max-w-[520px] select-none"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <div
        role="button"
        tabIndex={0}
        aria-pressed={isFlipped}
        aria-label={`Player card for ${player.name}. ${
          isFlipped
            ? "Showing traits. Activate to view profile."
            : "Showing profile. Activate to view traits."
        }`}
        onClick={toggleFlip}
        onKeyDown={handleKeyDown}
        style={{
          transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          transition: "transform 180ms ease-out",
        }}
        className="w-full min-w-0 cursor-pointer focus-visible:outline-none"
      >
        <div
          className={`card-3d-inner relative grid w-full min-w-0 grid-cols-1 ${isFlipped ? "is-flipped" : ""}`}
        >
          {/* ================= FRONT SIDE — PLAYER PROFILE ================= */}
          <div
            aria-hidden={isFlipped}
            className={`card-3d-face relative col-start-1 row-start-1 flex w-full min-w-0 flex-col justify-between rounded-xl border p-2.5 sm:p-3 transition-opacity duration-200 ${cardSurfaceClass} ${
              isFlipped ? "pointer-events-none opacity-0" : "opacity-100"
            }`}
          >
            {/* Subtle brushed platinum sheen on Legend Set cards */}
            {isLegendSet && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[linear-gradient(125deg,rgba(255,255,255,0.65)_0%,rgba(226,232,240,0.18)_42%,rgba(255,255,255,0.5)_72%,rgba(203,213,225,0.22)_100%)]"
              />
            )}

            {/* Top Rarity + Set + OVR Strip */}
            <div
              className={`relative z-10 flex flex-wrap items-center justify-between gap-2 border-b pb-2 ${headerDividerClass}`}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {isLegendSet ? (
                  <span className="inline-flex items-center gap-1 rounded border border-slate-400/70 bg-gradient-to-r from-slate-200 via-white to-slate-200 px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.12em] text-slate-900 shadow-xs">
                    <Crown className="h-2.5 w-2.5 text-slate-700" />
                    LEGEND
                  </span>
                ) : (
                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${rarity.badgeClass}`}
                  >
                    {rarity.tier}
                  </span>
                )}

                <span
                  className={
                    isLegendSet
                      ? "rounded border border-slate-300/90 bg-slate-200/70 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700"
                      : "rounded bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-300"
                  }
                >
                  SET {player.setNo} • {player.setCode}
                </span>

                <span
                  className={
                    isLegendSet
                      ? "rounded border border-slate-300/80 bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700"
                      : "rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-semibold text-slate-300"
                  }
                >
                  {player.cappedStatus}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {intel && (
                  <div
                    className={
                      isLegendSet
                        ? "flex items-center gap-1 rounded border border-slate-400/70 bg-slate-900 px-2 py-0.5 text-white"
                        : "flex items-center gap-1 rounded border border-amber-400/40 bg-amber-400/10 px-2 py-0.5"
                    }
                  >
                    <span
                      className={`text-[9px] font-bold uppercase tracking-wider ${
                        isLegendSet ? "text-slate-300" : "text-amber-300"
                      }`}
                    >
                      OVR
                    </span>
                    <span
                      className={`font-mono text-xs font-black ${
                        isLegendSet ? "text-white" : "text-amber-300"
                      }`}
                    >
                      {intel.ovr}
                    </span>
                  </div>
                )}
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
                    isLegendSet ? "text-slate-600" : "text-slate-400"
                  }`}
                >
                  <RotateCw
                    className={`h-3 w-3 ${isLegendSet ? "text-slate-700" : "text-sky-400"}`}
                  />
                  <span className="hidden sm:inline">Flip</span>
                </span>
              </div>
            </div>

            {/* Middle Portrait + Identity (compact, balanced proportions) */}
            <div className="relative z-10 my-2 flex min-w-0 flex-col items-center gap-2.5 sm:flex-row sm:items-center sm:gap-3">
              <div
                className={`w-24 shrink-0 overflow-hidden rounded-lg border shadow-sm sm:w-28 ${
                  isLegendSet
                    ? "border-slate-300 bg-gradient-to-b from-slate-100 to-slate-200 ring-1 ring-white/80"
                    : "border-white/15 bg-[#060912]"
                }`}
              >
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

              <div className="flex min-w-0 flex-1 flex-col gap-1.5 text-center sm:text-left">
                <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] sm:justify-start">
                  <span className={isLegendSet ? "text-slate-800" : "text-amber-400"}>
                    {player.role}
                  </span>
                  <span className={isLegendSet ? "text-slate-400" : "text-slate-600"}>•</span>
                  <span
                    className={
                      isLegendSet
                        ? "text-slate-600"
                        : player.isOverseas
                          ? "text-sky-300"
                          : "text-emerald-300"
                    }
                  >
                    {flag} {player.country}
                  </span>
                </div>

                <h2
                  title={player.name}
                  className={`font-display break-words text-[clamp(1.1rem,1.5vw,1.5rem)] font-black uppercase leading-[1.1] tracking-tight ${
                    isLegendSet ? "text-slate-900" : "text-[#f5f2eb]"
                  }`}
                >
                  {player.name}
                </h2>

                <div
                  className={`mt-0.5 grid grid-cols-2 gap-x-3 gap-y-1.5 border-t pt-2 text-left text-[11px] ${headerDividerClass}`}
                >
                  <div className="min-w-0">
                    <div
                      className={`whitespace-nowrap text-[9px] font-semibold uppercase tracking-wider ${
                        isLegendSet ? "text-slate-500" : "text-slate-500"
                      }`}
                    >
                      Batting
                    </div>
                    <div
                      title={player.battingHand || "N/A"}
                      className={`mt-0.5 truncate font-semibold ${
                        isLegendSet ? "text-slate-800" : "text-slate-200"
                      }`}
                    >
                      {player.battingHand || "N/A"}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div
                      className={`whitespace-nowrap text-[9px] font-semibold uppercase tracking-wider ${
                        isLegendSet ? "text-slate-500" : "text-slate-500"
                      }`}
                    >
                      Bowling
                    </div>
                    <div
                      title={player.bowlingStyle || "None"}
                      className={`mt-0.5 truncate font-semibold ${
                        isLegendSet ? "text-slate-800" : "text-slate-200"
                      }`}
                    >
                      {player.bowlingStyle || "None"}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="whitespace-nowrap text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                      Age
                    </div>
                    <div
                      className={`mt-0.5 whitespace-nowrap font-semibold tabular-nums ${
                        isLegendSet ? "text-slate-800" : "text-slate-200"
                      }`}
                    >
                      {player.age} yrs
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="whitespace-nowrap text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                      Lot #
                    </div>
                    <div
                      className={`mt-0.5 whitespace-nowrap font-mono font-semibold tabular-nums ${
                        isLegendSet ? "text-slate-700" : "text-slate-300"
                      }`}
                    >
                      #{player.srNo}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Bid Bar */}
            <div
              className={`relative z-10 grid grid-cols-3 items-center gap-2 rounded-lg border px-2.5 py-1.5 sm:px-3 ${
                isLegendSet
                  ? "border-slate-300/90 bg-gradient-to-r from-slate-100 via-white to-slate-100"
                  : "border-white/[0.1] bg-[#070a12]/90"
              }`}
            >
              <div className="min-w-0">
                <div
                  className={`whitespace-nowrap text-[9px] font-bold uppercase tracking-wider ${
                    isLegendSet ? "text-slate-500" : "text-slate-400"
                  }`}
                >
                  Base Price
                </div>
                <div
                  className={`mt-0.5 whitespace-nowrap font-mono text-xs font-bold tabular-nums sm:text-sm ${
                    isLegendSet ? "text-slate-800" : "text-slate-200"
                  }`}
                >
                  {formatCr(player.reservePriceCr)}
                </div>
                {marketVal && (
                  <div
                    className={`mt-0.5 whitespace-nowrap font-mono text-[9px] font-semibold ${
                      isLegendSet ? "text-slate-500" : "text-sky-300/80"
                    }`}
                  >
                    Est. ₹{marketVal.minCr}–{marketVal.maxCr} Cr
                  </div>
                )}
              </div>

              <div
                key={`card-bid-${bidCount}`}
                className={`min-w-0 ${bidCount > 0 ? "animate-bid-pulse" : ""}`}
              >
                <div
                  className={`whitespace-nowrap text-[9px] font-bold uppercase tracking-wider ${
                    isLegendSet ? "text-slate-600" : "text-amber-400"
                  }`}
                >
                  {currentBidCr !== null ? "Current Bid" : "Opening At"}
                </div>
                <div
                  className={`mt-0.5 whitespace-nowrap font-mono text-[clamp(0.9rem,1.15vw,1.1rem)] font-black tabular-nums ${
                    isLegendSet ? "text-slate-900" : "text-amber-400"
                  }`}
                >
                  {formatCr(displayBidCr)}
                </div>
              </div>

              <div className="min-w-0 text-right">
                <div
                  className={`whitespace-nowrap text-[9px] font-bold uppercase tracking-wider ${
                    isLegendSet ? "text-slate-500" : "text-slate-400"
                  }`}
                >
                  {leaderTeamId ? "Leading" : isLegendSet ? "Edition" : "Leading"}
                </div>
                {leaderTeamId ? (
                  <div className="mt-0.5 flex items-center justify-end gap-1.5">
                    {leaderFranchise?.logoPath && (
                      <img
                        src={leaderFranchise.logoPath}
                        alt={leaderTeamId}
                        className="h-4 w-4 shrink-0 rounded-full object-contain"
                      />
                    )}
                    <span
                      className={`truncate font-mono text-xs font-black sm:text-sm ${
                        isLegendSet ? "text-slate-900" : "text-white"
                      }`}
                    >
                      {leaderTeamId}
                    </span>
                  </div>
                ) : (
                  <div
                    className={`mt-0.5 whitespace-nowrap text-[10px] font-bold uppercase tracking-wider ${
                      isLegendSet ? "text-slate-700" : "font-normal normal-case text-slate-500"
                    }`}
                  >
                    {isLegendSet ? "Legend Set" : "No bids yet"}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ================= BACK SIDE — SCOUTING TRAITS ================= */}
          <div
            aria-hidden={!isFlipped}
            className={`card-3d-face card-3d-back relative col-start-1 row-start-1 flex w-full min-w-0 flex-col justify-between rounded-xl border p-2.5 sm:p-3 transition-opacity duration-200 ${cardSurfaceClass} ${
              isFlipped ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
          >
            {isLegendSet && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[linear-gradient(125deg,rgba(255,255,255,0.65)_0%,rgba(226,232,240,0.18)_42%,rgba(255,255,255,0.5)_72%,rgba(203,213,225,0.22)_100%)]"
              />
            )}

            {/* Header */}
            <div
              className={`relative z-10 flex flex-wrap items-center justify-between gap-2 border-b pb-2 ${headerDividerClass}`}
            >
              <div className="min-w-0">
                <div
                  className={`text-[9px] font-bold uppercase tracking-[0.14em] ${
                    isLegendSet ? "text-slate-500" : "text-sky-400"
                  }`}
                >
                  Scouting Traits
                </div>
                <div
                  className={`truncate font-display text-base font-black uppercase ${
                    isLegendSet ? "text-slate-900" : "text-white"
                  }`}
                >
                  {player.name}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {intel && (
                  <div
                    className={
                      isLegendSet
                        ? "rounded border border-slate-400/70 bg-slate-900 px-2 py-0.5 font-mono text-xs font-black text-white"
                        : "rounded border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 font-mono text-xs font-black text-amber-300"
                    }
                  >
                    OVR {intel.ovr}
                  </div>
                )}
                <span
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold ${
                    isLegendSet
                      ? "border-slate-300 bg-white/80 text-slate-700"
                      : "border-white/10 bg-white/[0.04] text-slate-300"
                  }`}
                >
                  <RotateCw
                    className={`h-3 w-3 ${isLegendSet ? "text-slate-700" : "text-sky-400"}`}
                  />
                  Front
                </span>
              </div>
            </div>

            {/* Three Distinct Trait Sections */}
            <div className="relative z-10 my-1.5 flex min-w-0 flex-1 flex-col justify-center gap-1.5">
              {/* PRIMARY TRAIT */}
              <div
                className={`min-w-0 rounded-lg border px-2.5 py-1.5 ${
                  isLegendSet
                    ? "border-slate-300 bg-white/85"
                    : "border-amber-400/35 bg-amber-500/10"
                }`}
              >
                <div
                  className={`flex items-center gap-1.5 text-[9px] font-black uppercase tracking-[0.14em] ${
                    isLegendSet ? "text-slate-600" : "text-amber-300"
                  }`}
                >
                  <Star className="h-3 w-3 shrink-0" />
                  <span>Primary Trait</span>
                </div>
                <div
                  className={`mt-0.5 truncate text-xs font-extrabold sm:text-sm ${
                    isLegendSet ? "text-slate-900" : "text-white"
                  }`}
                >
                  {intel?.primaryTrait || "Not available"}
                </div>
                <div
                  className={`mt-0.5 line-clamp-2 text-[10.5px] leading-snug ${
                    isLegendSet ? "text-slate-600" : "text-slate-300"
                  }`}
                >
                  {intel?.primaryTrait
                    ? getTraitExplanation(intel.primaryTrait, "primary")
                    : "Verified primary trait data is not available for this player."}
                </div>
              </div>

              {/* SECONDARY TRAIT */}
              <div
                className={`min-w-0 rounded-lg border px-2.5 py-1.5 ${
                  isLegendSet
                    ? "border-slate-300 bg-slate-100/80"
                    : "border-sky-400/35 bg-sky-500/10"
                }`}
              >
                <div
                  className={`flex items-center gap-1.5 text-[9px] font-black uppercase tracking-[0.14em] ${
                    isLegendSet ? "text-slate-600" : "text-sky-300"
                  }`}
                >
                  <Sparkles className="h-3 w-3 shrink-0" />
                  <span>Secondary Trait</span>
                </div>
                <div
                  className={`mt-0.5 truncate text-xs font-extrabold sm:text-sm ${
                    isLegendSet ? "text-slate-900" : "text-white"
                  }`}
                >
                  {intel?.secondaryTrait || "Not available"}
                </div>
                <div
                  className={`mt-0.5 line-clamp-2 text-[10.5px] leading-snug ${
                    isLegendSet ? "text-slate-600" : "text-slate-300"
                  }`}
                >
                  {intel?.secondaryTrait
                    ? getTraitExplanation(intel.secondaryTrait, "secondary")
                    : "Verified secondary trait data is not available for this player."}
                </div>
              </div>

              {/* WEAKNESS */}
              <div
                className={`min-w-0 rounded-lg border px-2.5 py-1.5 ${
                  isLegendSet
                    ? "border-slate-300/90 bg-slate-200/55"
                    : intel?.weakness &&
                        intel.weakness !== "No Clearly Established Weakness"
                      ? "border-rose-400/35 bg-rose-500/10"
                      : "border-slate-700/80 bg-slate-900/70"
                }`}
              >
                <div
                  className={`flex items-center gap-1.5 text-[9px] font-black uppercase tracking-[0.14em] ${
                    isLegendSet
                      ? "text-slate-700"
                      : intel?.weakness &&
                          intel.weakness !== "No Clearly Established Weakness"
                        ? "text-rose-300"
                        : "text-slate-400"
                  }`}
                >
                  <ShieldAlert className="h-3 w-3 shrink-0" />
                  <span>Weakness</span>
                </div>
                <div
                  className={`mt-0.5 truncate text-xs font-extrabold sm:text-sm ${
                    isLegendSet ? "text-slate-900" : "text-white"
                  }`}
                >
                  {intel?.weakness || "Not available"}
                </div>
                <div
                  className={`mt-0.5 line-clamp-2 text-[10.5px] leading-snug ${
                    isLegendSet ? "text-slate-600" : "text-slate-300"
                  }`}
                >
                  {intel?.weakness
                    ? getTraitExplanation(intel.weakness, "weakness")
                    : "Insufficient verified match data."}
                </div>
              </div>
            </div>

            {/* Footer Evidence & Confidence */}
            <div
              className={`relative z-10 flex min-w-0 items-center justify-between gap-2 border-t pt-1.5 text-[10px] ${headerDividerClass} ${
                isLegendSet ? "text-slate-600" : "text-slate-400"
              }`}
            >
              <span className="min-w-0 flex-1 truncate">
                {intel?.traitEvidence || `${player.role} • ${player.country}`}
              </span>
              <span
                className={`shrink-0 font-mono font-bold uppercase ${
                  isLegendSet ? "text-slate-800" : "text-slate-300"
                }`}
              >
                {intel ? `${intel.traitConfidence} Conf.` : "Unrated"}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
