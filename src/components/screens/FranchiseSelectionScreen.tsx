"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, MapPin } from "lucide-react";
import { formatCr } from "@/lib/auction-engine";
import { FRANCHISE_STADIUMS, WELCOME_STADIUM_IMAGE } from "@/lib/stadiums";
import type { Franchise } from "@/lib/types";

interface Props {
  franchises: Franchise[];
  initialTeamId?: string | null;
  auctionType?: "normal" | "mega";
}

export function FranchiseSelectionScreen({ franchises, initialTeamId = null, auctionType = "normal" }: Props) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(
    initialTeamId && franchises.some((f) => f.shortName === initialTeamId)
      ? initialTeamId
      : null
  );

  const sortedFranchises = [...franchises].sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const selectedFranchise = selectedId
    ? sortedFranchises.find((f) => f.shortName === selectedId) || null
    : null;
  const activeStadium = selectedId ? FRANCHISE_STADIUMS[selectedId] : null;

  const handleContinue = () => {
    if (!selectedId) return;
    const qs = auctionType === "mega" ? "&auctionType=mega" : "";
    router.push(`/confirm-franchise?team=${encodeURIComponent(selectedId)}${qs}`);
  };

  return (
    <div className="relative flex min-h-screen flex-col justify-between bg-[#050811] text-white">
      {/* Crossfading Full-Screen Stadium Background */}
      <div className="pointer-events-none fixed inset-0 z-0">
        {/* Default Welcome Stadium */}
        <img
          src={WELCOME_STADIUM_IMAGE}
          alt="IPL Stadium"
          className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700 ${
            activeStadium ? "opacity-0" : "opacity-100"
          }`}
        />
        {/* Pre-rendered 10 Home Stadium layers for instant smooth crossfade */}
        {sortedFranchises.map((f) => {
          const st = FRANCHISE_STADIUMS[f.shortName];
          if (!st) return null;
          const isCurrent = selectedId === f.shortName;
          return (
            <img
              key={f.shortName}
              src={st.imagePath}
              alt={st.venueName}
              className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700 ${
                isCurrent ? "opacity-100" : "opacity-0"
              }`}
            />
          );
        })}

        {/* Controlled dark scrim + subtle franchise color tint */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#050811]/85 via-[#050811]/70 to-[#050811]/95" />
        {selectedFranchise && (
          <div
            className="absolute inset-0 transition-colors duration-700"
            style={{
              background: `radial-gradient(circle at 50% 20%, ${selectedFranchise.primaryColor}22, transparent 65%)`,
            }}
          />
        )}
      </div>

      {/* Minimal Header */}
      <header className="relative z-10 mx-auto flex w-full max-w-[1400px] items-center justify-between px-6 py-5 sm:px-10">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-slate-300 transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back</span>
        </Link>

        <div className="text-xs font-extrabold uppercase tracking-[0.22em] text-amber-400">
          TATA IPL 2027
        </div>

        <div className="hidden items-center gap-1.5 text-xs text-slate-300 sm:flex">
          <MapPin className="h-3.5 w-3.5 text-amber-400" />
          <span>
            {activeStadium ? activeStadium.venueName : "Select a Franchise"}
          </span>
        </div>
      </header>

      {/* Main Franchise Selection Area */}
      <main className="relative z-10 mx-auto w-full max-w-[1400px] flex-1 px-6 py-6 sm:px-10">
        <div className="mb-8 max-w-2xl">
          <h1 className="text-3xl font-black uppercase tracking-tight text-white sm:text-5xl">
            CHOOSE YOUR FRANCHISE
          </h1>
          <p className="mt-2.5 text-sm text-slate-300 sm:text-base">
            Every great auction journey starts with a team. Which franchise will you represent?
          </p>
        </div>

        {/* 10 Franchises Grid (Disciplined editorial sports roster tiles) */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
          {sortedFranchises.map((f) => {
            const isSelected = selectedId === f.shortName;
            return (
              <button
                key={f.shortName}
                type="button"
                onClick={() => setSelectedId(f.shortName)}
                className={`group relative flex flex-col justify-between border p-5 text-left transition-all duration-200 ${
                  isSelected
                    ? "border-amber-400 bg-[#0a1120]/90 ring-1 ring-amber-400"
                    : "border-white/12 bg-[#070b16]/75 hover:border-white/35 hover:bg-[#0a1120]/85"
                }`}
                style={{
                  borderTopWidth: "3px",
                  borderTopColor: isSelected ? "#fbbf24" : f.primaryColor,
                }}
              >
                {isSelected && (
                  <span className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center bg-amber-400 text-slate-950">
                    <Check className="h-3.5 w-3.5 stroke-[3]" />
                  </span>
                )}

                <div>
                  <div className="flex items-center gap-3.5">
                    {f.logoPath && (
                      <img
                        src={f.logoPath}
                        alt={f.name}
                        className="h-14 w-14 shrink-0 object-contain transition-transform duration-200 group-hover:scale-105"
                      />
                    )}
                    <div>
                      <div className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-slate-400">
                        {f.shortName}
                      </div>
                      <h2 className="mt-0.5 text-sm font-extrabold uppercase leading-tight text-white">
                        {f.name}
                      </h2>
                    </div>
                  </div>
                </div>

                <div className="mt-5 space-y-1.5 border-t border-white/10 pt-3.5 text-xs">
                  <div className="flex items-baseline justify-between">
                    <span className="text-slate-400">Remaining Purse</span>
                    <span className="font-extrabold text-amber-400">
                      {formatCr(f.purseRemainingCr)}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-slate-400">Available Slots</span>
                    <span className="font-bold text-white">{f.availableSlots}</span>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-slate-400">Overseas Slots</span>
                    <span className="font-bold text-slate-200">{f.overseasSlots}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </main>

      {/* Bottom Sticky Action Bar */}
      <footer className="sticky bottom-0 z-20 border-t border-white/15 bg-[#050811]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4 px-6 py-4 sm:px-10">
          {selectedFranchise && activeStadium ? (
            <>
              <div className="flex items-center gap-3.5">
                {selectedFranchise.logoPath && (
                  <img
                    src={selectedFranchise.logoPath}
                    alt={selectedFranchise.name}
                    className="h-10 w-10 object-contain"
                  />
                )}
                <div>
                  <div className="text-sm font-extrabold uppercase text-white">
                    {selectedFranchise.name}
                  </div>
                  <div className="text-xs text-slate-300">
                    {activeStadium.venueName} •{" "}
                    <span className="font-bold text-amber-400">
                      {formatCr(selectedFranchise.purseRemainingCr)}
                    </span>{" "}
                    • {selectedFranchise.availableSlots} Slots ({selectedFranchise.overseasSlots} OS)
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleContinue}
                className="inline-flex items-center gap-2.5 rounded-lg bg-amber-400 px-6 py-3 text-xs font-black uppercase tracking-[0.16em] text-slate-950 transition hover:bg-amber-300"
              >
                <span>CONTINUE WITH {selectedFranchise.shortName}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </>
          ) : (
            <div className="w-full text-center text-xs uppercase tracking-[0.16em] text-slate-400">
              Select a franchise above to preview its home stadium and continue
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}
