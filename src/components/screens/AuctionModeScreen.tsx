"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Bot, RotateCcw, Users } from "lucide-react";
import { getLatestResumableSoloSession, type SoloAuctionSession } from "@/lib/solo-session";
import { MULTIPLAYER_MODE_BACKGROUND, SOLO_MODE_BACKGROUND } from "@/lib/stadiums";

type AuctionMode = "solo" | "multiplayer";

const MODE_STORAGE_KEY = "ipl2027_selected_mode";

export function AuctionModeScreen() {
  const router = useRouter();
  const [selectedMode, setSelectedMode] = useState<AuctionMode>("solo");
  const [resumableSolo, setResumableSolo] = useState<SoloAuctionSession | null>(null);

  // Preload both backgrounds and restore last selected mode
  useEffect(() => {
    const soloImg = new Image();
    soloImg.src = SOLO_MODE_BACKGROUND;
    const mpImg = new Image();
    mpImg.src = MULTIPLAYER_MODE_BACKGROUND;

    setResumableSolo(getLatestResumableSoloSession());

    try {
      const saved = window.sessionStorage.getItem(MODE_STORAGE_KEY);
      if (saved === "solo" || saved === "multiplayer") {
        setSelectedMode(saved);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleModeFocus = (mode: AuctionMode) => {
    setSelectedMode(mode);
    try {
      window.sessionStorage.setItem(MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  };

  const handleEnterMode = (mode: AuctionMode) => {
    handleModeFocus(mode);
    router.push(mode === "solo" ? "/select-franchise" : "/multiplayer");
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#060a14] text-slate-100">
      {/* Crossfading Full-Screen Mode Backgrounds */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <img
          src={SOLO_MODE_BACKGROUND}
          alt="Solo Auction War Room"
          className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-500 ease-in-out ${
            selectedMode === "solo" ? "opacity-100" : "opacity-0"
          }`}
        />
        <img
          src={MULTIPLAYER_MODE_BACKGROUND}
          alt="Multiplayer Auction Arena"
          className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-500 ease-in-out ${
            selectedMode === "multiplayer" ? "opacity-100" : "opacity-0"
          }`}
        />
        {/* Consistent dark editorial overlays for crisp text readability */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#060a14]/80 via-[#060a14]/65 to-[#060a14]/92" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#060a14]/80 via-[#060a14]/45 to-[#060a14]/75" />
      </div>

      <header className="relative z-10 border-b border-white/[0.08] bg-[#070c18]/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-3">
            <img
              src="/assets/logo.png"
              alt="TATA IPL 2027"
              className="h-10 w-10 object-contain"
            />
            <div>
              <div className="text-xs font-extrabold uppercase tracking-[0.2em] text-amber-400">
                TATA IPL 2027
              </div>
              <div className="text-[11px] text-slate-400">Select Auction Mode</div>
            </div>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </Link>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1200px] px-6 py-14 sm:py-20">
        <div className="max-w-2xl">
          <p className="text-xs font-extrabold uppercase tracking-[0.22em] text-amber-400">
            AUCTION FORMAT
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-5xl">
            CHOOSE YOUR AUCTION ROOM
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-300">
            Both modes run on the official TATA IPL 2027 player registration list (282 players across 39 sets) with full purse, 25-player squad, and 8-overseas limits.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {/* SOLO AUCTION */}
          <div
            onMouseEnter={() => handleModeFocus("solo")}
            onFocus={() => handleModeFocus("solo")}
            onClick={() => handleEnterMode("solo")}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleEnterMode("solo");
              }
            }}
            className={`group flex cursor-pointer flex-col justify-between border p-8 text-left backdrop-blur-md transition duration-300 ${
              selectedMode === "solo"
                ? "border-amber-400 bg-[#090f1d]/85 shadow-2xl shadow-amber-500/10"
                : "border-white/[0.12] bg-[#090f1d]/70 hover:border-amber-400/60"
            }`}
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.16em] text-sky-400">
                  <Bot className="h-4 w-4" />
                  1 Human • 9 AI Franchises
                </span>
                <span className="border border-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-300">
                  Single Player
                </span>
              </div>

              <h2 className="mt-5 text-2xl font-black tracking-tight text-white">
                SOLO AUCTION
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
                Take control of one IPL franchise and compete against nine AI-controlled franchises with distinct bidding strategies and squad needs.
              </p>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.16em] text-amber-400">
                <span>New Solo Auction</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </div>

              {resumableSolo && (
                <Link
                  href={`/auction?team=${encodeURIComponent(
                    resumableSolo.teamId
                  )}&session=${encodeURIComponent(resumableSolo.sessionId)}&mode=resume`}
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1.5 border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-300 transition hover:bg-emerald-500/25"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Resume ({resumableSolo.teamId} • Lot {Math.min(resumableSolo.currentIndex + 1, resumableSolo.queueIds.length)})
                </Link>
              )}
            </div>
          </div>

          {/* MULTIPLAYER AUCTION */}
          <button
            type="button"
            onMouseEnter={() => handleModeFocus("multiplayer")}
            onFocus={() => handleModeFocus("multiplayer")}
            onClick={() => handleEnterMode("multiplayer")}
            className={`group flex flex-col justify-between border p-8 text-left backdrop-blur-md transition duration-300 ${
              selectedMode === "multiplayer"
                ? "border-amber-400 bg-[#090f1d]/85 shadow-2xl shadow-amber-500/10"
                : "border-white/[0.12] bg-[#090f1d]/70 hover:border-amber-400/60"
            }`}
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.16em] text-amber-400">
                  <Users className="h-4 w-4" />
                  Up to 8 Humans + AI Bots
                </span>
                <span className="bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  Live Room
                </span>
              </div>

              <h2 className="mt-5 text-2xl font-black tracking-tight text-white">
                MULTIPLAYER AUCTION
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
                Create a private auction room, invite friends via room code or link, claim your franchises, fill remaining teams with AI bots, and bid live together.
              </p>
            </div>

            <div className="mt-8 flex items-center gap-2 text-xs font-black uppercase tracking-[0.16em] text-amber-400">
              <span>Create or Join Room</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </button>
        </div>
      </main>
    </div>
  );
}
