"use client";

import React, { useRef } from "react";
import { ArrowDown, ArrowRight, CheckCircle2, Sparkles, Gavel } from "lucide-react";
import { formatCr } from "@/lib/auction-engine";
import type { FranchiseRuntimeState } from "@/lib/types";

interface Props {
  runtimeMap: Record<string, FranchiseRuntimeState>;
  selectedTeamId: string | null;
  auctionDate?: string;
  auctionVenue?: string;
  onSelectTeam: (teamId: string) => void;
  onProceedToAuction: () => void;
}

export function FranchiseSelector({
  runtimeMap,
  selectedTeamId,
  auctionDate = "2026-12-16",
  auctionVenue = "Goa",
  onSelectTeam,
  onProceedToAuction,
}: Props) {
  const franchiseSectionRef = useRef<HTMLElement | null>(null);
  const confirmSectionRef = useRef<HTMLDivElement | null>(null);

  const teams = Object.values(runtimeMap).sort((a, b) =>
    a.franchise.name.localeCompare(b.franchise.name)
  );
  const selected = selectedTeamId ? runtimeMap[selectedTeamId] : null;

  const scrollToFranchises = () => {
    franchiseSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleCardClick = (teamId: string) => {
    onSelectTeam(teamId);
    setTimeout(() => {
      confirmSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 80);
  };

  return (
    <div className="-mx-4 -mt-6 space-y-14 pb-16 sm:-mx-6">
      {/* 1. Full-Width Stadium Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-800/80 bg-[#050914] px-4 py-20 sm:px-8 sm:py-28">
        {/* Stadium Floodlight & Atmospheric Lighting */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -left-24 -top-24 h-[420px] w-[420px] rounded-full bg-sky-500/15 blur-[120px] animate-pulse" />
          <div className="absolute -right-24 -top-20 h-[420px] w-[420px] rounded-full bg-amber-500/15 blur-[120px] animate-pulse" />
          <div className="absolute bottom-0 left-1/2 h-[260px] w-[720px] -translate-x-1/2 rounded-full bg-blue-600/10 blur-[110px]" />
          {/* Subtle Stadium Pitch / Floodlight Grid Lines */}
          <div
            className="absolute inset-0 opacity-[0.07]"
            style={{
              backgroundImage:
                "radial-gradient(circle at 50% 0%, rgba(251, 191, 36, 0.35), transparent 60%), linear-gradient(to right, rgba(148, 163, 184, 0.15) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.15) 1px, transparent 1px)",
              backgroundSize: "100% 100%, 64px 64px, 64px 64px",
            }}
          />
        </div>

        <div className="relative mx-auto max-w-5xl text-center">
          {/* Event Pill */}
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-500/10 px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-amber-300 shadow-lg shadow-amber-500/10">
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            <span>
              TATA IPL 2027 • {auctionVenue} • {auctionDate}
            </span>
          </div>

          <h1 className="mt-6 bg-gradient-to-b from-white via-slate-100 to-slate-400 bg-clip-text text-4xl font-black tracking-tight text-transparent sm:text-6xl lg:text-7xl">
            WELCOME TO TATA IPL 2027 AUCTION
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-lg font-semibold text-amber-400 sm:text-2xl">
            10 Franchises. One Auction. Build Your Championship-Winning Squad.
          </p>

          <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
            Step into the auction room, represent your favourite IPL franchise, compete for the
            best players and build your ultimate squad for IPL 2027.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
            <button
              onClick={scrollToFranchises}
              className="group inline-flex items-center gap-3 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 px-8 py-4 text-sm font-black uppercase tracking-wider text-slate-950 shadow-xl shadow-amber-500/25 transition duration-200 hover:scale-[1.02] hover:brightness-110"
            >
              <Gavel className="h-5 w-5" />
              <span>START YOUR AUCTION</span>
              <ArrowDown className="h-4 w-4 transition-transform group-hover:translate-y-0.5" />
            </button>
          </div>
        </div>
      </section>

      {/* 2. Franchise Selection Section */}
      <section
        id="choose-franchise"
        ref={franchiseSectionRef}
        className="mx-auto max-w-[1400px] px-4 sm:px-6"
      >
        <div className="mb-8 text-center">
          <h2 className="text-2xl font-black uppercase tracking-wide text-white sm:text-3xl">
            CHOOSE YOUR FRANCHISE
          </h2>
          <p className="mt-2 text-sm text-slate-400 sm:text-base">
            Select the team you want to represent in the IPL 2027 Auction.
          </p>
        </div>

        {/* 10 Franchise Cards Grid: 5 per row on wide desktop, 2-3 on tablet, 1-2 on mobile */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
          {teams.map((state) => {
            const { franchise } = state;
            const isSelected = selectedTeamId === franchise.shortName;

            return (
              <button
                key={franchise.shortName}
                type="button"
                onClick={() => handleCardClick(franchise.shortName)}
                className={`group relative flex flex-col items-center rounded-2xl border p-5 text-center transition-all duration-200 ${
                  isSelected
                    ? "scale-[1.02] border-amber-400 bg-gradient-to-b from-[#131e38] to-[#0a1122] shadow-2xl ring-2 ring-amber-400/40"
                    : "border-slate-800/90 bg-gradient-to-b from-[#0d1528] to-[#080e1c] hover:-translate-y-1 hover:border-slate-600 hover:shadow-xl"
                }`}
                style={{
                  boxShadow: isSelected
                    ? `0 16px 40px -12px ${franchise.primaryColor}55`
                    : undefined,
                }}
              >
                {/* Top franchise accent bar */}
                <div
                  className="absolute inset-x-6 top-0 h-1 rounded-b-full opacity-80 transition-opacity group-hover:opacity-100"
                  style={{ backgroundColor: franchise.primaryColor }}
                />

                {isSelected && (
                  <CheckCircle2 className="absolute right-3.5 top-3.5 h-5 w-5 text-amber-400" />
                )}

                {/* Prominent Official Logo */}
                <div
                  className="mt-2 flex h-24 w-24 items-center justify-center rounded-2xl border border-slate-700/60 p-3 transition-transform duration-200 group-hover:scale-105"
                  style={{
                    background: `radial-gradient(circle, ${franchise.primaryColor}28 0%, rgba(15,23,42,0.8) 75%)`,
                  }}
                >
                  {franchise.logoPath ? (
                    <img
                      src={franchise.logoPath}
                      alt={franchise.name}
                      className="h-full w-full object-contain drop-shadow-md"
                    />
                  ) : (
                    <span className="text-lg font-black text-white">
                      {franchise.shortName}
                    </span>
                  )}
                </div>

                {/* Abbreviation & Full Name */}
                <div className="mt-4">
                  <span
                    className="inline-block rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tracking-widest text-white"
                    style={{ backgroundColor: `${franchise.primaryColor}35` }}
                  >
                    {franchise.shortName}
                  </span>
                  <h3 className="mt-2 min-h-[2.5rem] text-sm font-bold leading-snug text-white">
                    {franchise.name}
                  </h3>
                </div>

                {/* Verified Purse & Slots */}
                <div className="mt-4 w-full space-y-2 border-t border-slate-800/90 pt-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Auction Purse</span>
                    <span className="font-extrabold text-amber-400">
                      {formatCr(state.purseRemainingCr)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Available Slots</span>
                    <span className="font-bold text-white">{state.availableSlots}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Overseas Slots</span>
                    <span className="font-bold text-sky-300">{state.overseasSlots}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* 3. Selected Franchise Confirmation Experience */}
        <div ref={confirmSectionRef} className="mt-10">
          {selected ? (
            <div
              className="mx-auto max-w-3xl overflow-hidden rounded-3xl border border-amber-400/40 bg-gradient-to-r from-[#0d162c] via-[#111d38] to-[#0d162c] p-6 shadow-2xl sm:p-8"
              style={{
                boxShadow: `0 20px 60px -15px ${selected.franchise.primaryColor}45`,
              }}
            >
              <div className="flex flex-col items-center gap-6 text-center sm:flex-row sm:text-left">
                <div
                  className="flex h-28 w-28 shrink-0 items-center justify-center rounded-2xl border border-slate-700/80 p-3"
                  style={{
                    background: `radial-gradient(circle, ${selected.franchise.primaryColor}35 0%, rgba(15,23,42,0.9) 80%)`,
                  }}
                >
                  {selected.franchise.logoPath && (
                    <img
                      src={selected.franchise.logoPath}
                      alt={selected.franchise.name}
                      className="h-full w-full object-contain"
                    />
                  )}
                </div>

                <div className="flex-1 space-y-2">
                  <div className="text-xs font-extrabold uppercase tracking-widest text-amber-400">
                    YOU ARE REPRESENTING
                  </div>
                  <h3 className="text-2xl font-black text-white sm:text-3xl">
                    {selected.franchise.name}
                  </h3>
                  <p className="text-sm text-slate-300">
                    Your auction journey starts here.
                  </p>

                  <div className="flex flex-wrap justify-center gap-4 pt-2 text-xs sm:justify-start">
                    <div className="rounded-xl border border-slate-700/70 bg-slate-900/70 px-3.5 py-2">
                      <span className="text-slate-400">Auction Purse: </span>
                      <strong className="text-amber-400">
                        {formatCr(selected.purseRemainingCr)}
                      </strong>
                    </div>
                    <div className="rounded-xl border border-slate-700/70 bg-slate-900/70 px-3.5 py-2">
                      <span className="text-slate-400">Available Slots: </span>
                      <strong className="text-white">{selected.availableSlots}</strong>
                    </div>
                    <div className="rounded-xl border border-slate-700/70 bg-slate-900/70 px-3.5 py-2">
                      <span className="text-slate-400">Overseas Slots: </span>
                      <strong className="text-sky-300">{selected.overseasSlots}</strong>
                    </div>
                  </div>
                </div>

                <div className="shrink-0">
                  <button
                    type="button"
                    onClick={onProceedToAuction}
                    className="inline-flex items-center gap-2.5 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 px-7 py-4 text-sm font-black uppercase tracking-wider text-slate-950 shadow-xl shadow-amber-500/25 transition hover:scale-[1.02] hover:brightness-110"
                  >
                    <span>ENTER AUCTION ROOM</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-2xl rounded-2xl border border-dashed border-slate-800 bg-[#080e1c]/80 p-6 text-center">
              <p className="text-sm font-medium text-slate-400">
                Select any of the 10 IPL franchises above to unlock{" "}
                <span className="font-bold text-amber-400">ENTER AUCTION ROOM</span>.
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
