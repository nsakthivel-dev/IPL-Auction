"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Gavel, MapPin } from "lucide-react";
import { formatCr } from "@/lib/auction-engine";
import { activateNewSoloSession, createNewSoloSessionId } from "@/lib/solo-session";
import { CONFIRMED_TEAM_STORAGE_KEY, FRANCHISE_STADIUMS } from "@/lib/stadiums";
import type { Franchise } from "@/lib/types";

interface Props {
  franchise: Franchise;
  auctionType?: "normal" | "mega";
}

export function FranchiseConfirmationScreen({ franchise, auctionType = "normal" }: Props) {
  const router = useRouter();
  const stadium = FRANCHISE_STADIUMS[franchise.shortName];

  const handleConfirm = () => {
    const newSessionId = createNewSoloSessionId();
    try {
      window.localStorage.setItem(CONFIRMED_TEAM_STORAGE_KEY, franchise.shortName);
    } catch {
      // Ignore storage errors
    }
    activateNewSoloSession(newSessionId);
    const qs = auctionType === "mega" ? "&auctionType=mega" : "";
    router.push(
      `/auction?team=${encodeURIComponent(franchise.shortName)}&session=${encodeURIComponent(
        newSessionId
      )}&mode=new${qs}`
    );
  };

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-[#050811] text-white">
      {/* Full-Screen Selected Team Home Stadium Photograph */}
      <div className="pointer-events-none fixed inset-0 z-0">
        {stadium && (
          <img
            src={stadium.imagePath}
            alt={stadium.venueName}
            className="h-full w-full object-cover object-center"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#050811] via-[#050811]/70 to-[#050811]/55" />
        <div
          className="absolute inset-0"
          style={{
            background: `radial-gradient(circle at 50% 45%, ${franchise.primaryColor}28, transparent 70%)`,
          }}
        />
      </div>

      {/* Minimal Header */}
      <header className="relative z-10 mx-auto flex w-full max-w-[1400px] items-center justify-between px-6 py-6 sm:px-10">
        <Link
          href={`/select-franchise?team=${encodeURIComponent(franchise.shortName)}`}
          className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-slate-300 transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>CHANGE FRANCHISE</span>
        </Link>

        <div className="text-xs font-extrabold uppercase tracking-[0.22em] text-amber-400">
          TATA IPL 2027
        </div>
      </header>

      {/* Editorial Confirmation Centerpiece */}
      <main className="relative z-10 mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-6 py-10 text-center">
        {franchise.logoPath && (
          <img
            src={franchise.logoPath}
            alt={franchise.name}
            className="h-32 w-32 object-contain drop-shadow-2xl sm:h-40 sm:w-40"
          />
        )}

        <p className="mt-6 text-xs font-extrabold uppercase tracking-[0.3em] text-amber-400 sm:text-sm">
          YOU REPRESENT
        </p>

        <h1 className="mt-2 text-4xl font-black uppercase tracking-tight text-white sm:text-6xl">
          {franchise.name}
        </h1>

        {stadium && (
          <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-200">
            <MapPin className="h-4 w-4 text-amber-400" />
            <span>{stadium.venueName}</span>
          </p>
        )}

        <p className="mt-3 text-base text-slate-300">
          Your auction journey starts here.
        </p>

        {/* Clean Horizontal Verified Metrics Strip */}
        <div className="mt-8 grid w-full max-w-xl grid-cols-3 divide-x divide-white/15 border-y border-white/15 bg-[#050811]/60 py-4 backdrop-blur-sm">
          <div className="px-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
              Remaining Purse
            </div>
            <div className="mt-1 text-xl font-black text-amber-400 sm:text-2xl">
              {formatCr(franchise.purseRemainingCr)}
            </div>
          </div>
          <div className="px-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
              Available Slots
            </div>
            <div className="mt-1 text-xl font-black text-white sm:text-2xl">
              {franchise.availableSlots}
            </div>
          </div>
          <div className="px-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
              Overseas Slots
            </div>
            <div className="mt-1 text-xl font-black text-sky-300 sm:text-2xl">
              {franchise.overseasSlots}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
          <button
            type="button"
            onClick={handleConfirm}
            className="inline-flex items-center gap-3 rounded-lg bg-amber-400 px-8 py-4 text-xs font-black uppercase tracking-[0.16em] text-slate-950 transition hover:bg-amber-300 sm:text-sm"
          >
            <Gavel className="h-4 w-4" />
            <span>CONFIRM FRANCHISE &amp; ENTER AUCTION</span>
          </button>

          <Link
            href={`/select-franchise?team=${encodeURIComponent(franchise.shortName)}`}
            className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-[#050811]/60 px-6 py-4 text-xs font-bold uppercase tracking-[0.16em] text-white transition hover:border-white/50 hover:bg-[#050811]/85"
          >
            <span>CHANGE FRANCHISE</span>
          </Link>
        </div>
      </main>

      <footer className="relative z-10 py-4 text-center text-[11px] uppercase tracking-[0.18em] text-slate-400">
        Retained Squad ({franchise.retainedCount} Players) &amp; Tactical AI Ready
      </footer>
    </div>
  );
}
