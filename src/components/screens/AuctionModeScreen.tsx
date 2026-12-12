"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, RotateCcw } from "lucide-react";
import { getLatestResumableSoloSession, type SoloAuctionSession } from "@/lib/solo-session";
import { MULTIPLAYER_MODE_BACKGROUND, SOLO_MODE_BACKGROUND } from "@/lib/stadiums";

type AuctionMode = "solo" | "multiplayer";
type AuctionFormat = "normal" | "mega";

const MODE_STORAGE_KEY = "ipl2027_selected_mode";
const FORMAT_STORAGE_KEY = "ipl2027_selected_format";

export function AuctionModeScreen() {
  const router = useRouter();
  const [selectedMode, setSelectedMode] = useState<AuctionMode>("solo");
  const [auctionFormat, setAuctionFormat] = useState<AuctionFormat>("normal");
  const [resumableNormal, setResumableNormal] = useState<SoloAuctionSession | null>(null);
  const [resumableMega, setResumableMega] = useState<SoloAuctionSession | null>(null);

  useEffect(() => {
    const soloImg = new Image();
    soloImg.src = SOLO_MODE_BACKGROUND;
    const mpImg = new Image();
    mpImg.src = MULTIPLAYER_MODE_BACKGROUND;

    setResumableNormal(getLatestResumableSoloSession("normal"));
    setResumableMega(getLatestResumableSoloSession("mega"));

    // Authoritative backend session list (keeps Normal and Mega completely separate)
    fetch("/api/solo/sessions", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.ok || !Array.isArray(data.sessions)) return;
        const latestMega = data.sessions.find((s: any) => s.auctionMode === "mega");
        const latestNormal = data.sessions.find((s: any) => s.auctionMode === "normal");
        if (latestMega) {
          setResumableMega({
            sessionId: latestMega.sessionId,
            auctionType: "mega",
            teamId: latestMega.teamId,
            createdAt: latestMega.updatedAt,
            updatedAt: latestMega.updatedAt,
            auctionStarted: true,
            round: "initial",
            queueIds: new Array(latestMega.totalPlayers || 0).fill(""),
            currentIndex: latestMega.currentIndex || 0,
            purchased: [],
            unsoldIds: [],
          });
        }
        if (latestNormal) {
          setResumableNormal({
            sessionId: latestNormal.sessionId,
            auctionType: "normal",
            teamId: latestNormal.teamId,
            createdAt: latestNormal.updatedAt,
            updatedAt: latestNormal.updatedAt,
            auctionStarted: true,
            round: "initial",
            queueIds: new Array(latestNormal.totalPlayers || 0).fill(""),
            currentIndex: latestNormal.currentIndex || 0,
            purchased: [],
            unsoldIds: [],
          });
        }
      })
      .catch(() => {});

    try {
      const saved = window.sessionStorage.getItem(MODE_STORAGE_KEY);
      if (saved === "solo" || saved === "multiplayer") {
        setSelectedMode(saved);
      }
      const savedFmt = window.sessionStorage.getItem(FORMAT_STORAGE_KEY);
      if (savedFmt === "normal" || savedFmt === "mega") {
        setAuctionFormat(savedFmt);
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

  const handleFormatChange = (fmt: AuctionFormat) => {
    setAuctionFormat(fmt);
    try {
      window.sessionStorage.setItem(FORMAT_STORAGE_KEY, fmt);
    } catch {
      // Ignore storage errors
    }
  };

  const handleEnterMode = (mode: AuctionMode) => {
    handleModeFocus(mode);
    const qs = auctionFormat === "mega" ? "?auctionType=mega" : "";
    router.push(mode === "solo" ? `/select-franchise${qs}` : `/multiplayer${qs}`);
  };

  return (
    <div className="relative flex min-h-screen flex-col bg-[#0b0c10] text-[#f5f2eb]">
      {/* Crossfading Stadium Mode Backgrounds */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <img
          src={SOLO_MODE_BACKGROUND}
          alt="Solo Auction War Room"
          className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-500 ${
            selectedMode === "solo" ? "opacity-45" : "opacity-0"
          }`}
        />
        <img
          src={MULTIPLAYER_MODE_BACKGROUND}
          alt="Multiplayer Auction Arena"
          className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-500 ${
            selectedMode === "multiplayer" ? "opacity-45" : "opacity-0"
          }`}
        />
        <div className="bg-broadcast-grid absolute inset-0 opacity-70" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0b0c10]/80 via-[#0b0c10]/70 to-[#0b0c10]" />
      </div>

      <header className="relative z-10 border-b border-white/[0.1] bg-[#0b0c10]/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-3">
            <img src="/assets/logo.png" alt="TATA IPL 2027" className="h-9 w-9 object-contain" />
            <div className="border-l border-white/15 pl-3">
              <div className="font-display text-xs font-extrabold uppercase tracking-[0.2em] text-[#e8a838]">
                TATA IPL 2027
              </div>
              <div className="text-[11px] text-neutral-400">Select Auction Format</div>
            </div>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 border border-white/15 bg-[#12141a] px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-neutral-300 hover:border-white/30 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Cover
          </Link>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-[1320px] flex-1 flex-col justify-center px-6 py-12">
        <div className="border-l-2 border-[#e8a838] pl-4">
          <div className="font-mono text-[11px] font-bold uppercase tracking-[0.22em] text-[#e8a838]">
            MODE SELECTION
          </div>
          <h1 className="font-display mt-1 text-4xl font-extrabold uppercase tracking-tight text-[#f5f2eb] sm:text-5xl">
            CHOOSE YOUR AUCTION DESK
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-neutral-300">
            {auctionFormat === "mega"
              ? "Mega Auction: ₹130 Cr fresh purse per franchise, 2 compulsory Legends (Set 01 Indian & Set 02 Overseas), and full dynamic category-wise player sets."
              : "Official 282-player registration across 39 sets with ₹130 Cr salary cap, 25-player squad limit, and 8-overseas cap."}
          </p>

          {/* Format Switcher: Normal Auction vs Mega Auction */}
          <div className="mt-5 inline-flex border border-white/15 bg-[#12141a] p-1">
            <button
              type="button"
              onClick={() => handleFormatChange("normal")}
              className={`px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider transition ${
                auctionFormat === "normal"
                  ? "bg-[#e8a838] text-[#0b0c10]"
                  : "text-neutral-300 hover:text-white"
              }`}
            >
              Normal / Mini Auction
            </button>
            <button
              type="button"
              onClick={() => handleFormatChange("mega")}
              className={`px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider transition ${
                auctionFormat === "mega"
                  ? "bg-emerald-400 text-[#0b0c10]"
                  : "text-neutral-300 hover:text-white"
              }`}
            >
              Mega Auction (₹130 Cr • 20 Legends)
            </button>
          </div>
        </div>

        {/* Architectural 2-Column Split Ledger */}
        <div className="mt-8 grid border border-white/[0.12] bg-[#12141a]/95 md:grid-cols-2 md:divide-x md:divide-white/[0.1]">
          {/* 01 SOLO AUCTION */}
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
            className={`group flex cursor-pointer flex-col justify-between p-8 text-left transition ${
              selectedMode === "solo"
                ? "bg-[#171a22] ring-1 ring-inset ring-[#e8a838]/70"
                : "hover:bg-[#161920]"
            }`}
          >
            <div>
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <span className="font-mono text-xs font-bold uppercase tracking-[0.18em] text-[#e8a838]">
                  01 // SINGLE PLAYER
                </span>
                <span className="border border-white/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-neutral-300">
                  1 HUMAN + 9 AI
                </span>
              </div>

              <h2 className="font-display mt-5 text-3xl font-extrabold uppercase tracking-tight text-[#f5f2eb]">
                SOLO AUCTION WAR ROOM
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-neutral-300">
                Take full control of one IPL franchise against nine distinct AI auction desks with dynamic squad balancing and realistic rivalries.
              </p>

              <div className="mt-5 grid grid-cols-2 gap-2 border-t border-white/[0.07] pt-4 font-mono text-[11px] text-neutral-400">
                <div>• Fresh Session Isolation</div>
                <div>• 9 Distinct AI Profiles</div>
                <div>• Instant Background Skip</div>
                <div>• Save &amp; Resume Support</div>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-5">
              <span className="inline-flex items-center gap-2 bg-[#e8a838] px-5 py-2.5 text-xs font-extrabold uppercase tracking-[0.16em] text-[#0b0c10] transition group-hover:bg-[#f2ba54]">
                <span>New Solo Auction</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </span>

              {(() => {
                const target = auctionFormat === "mega" ? resumableMega : resumableNormal;
                const alt = auctionFormat === "mega" ? resumableNormal : resumableMega;
                return (
                  <div className="flex flex-wrap items-center gap-2">
                    {target && (
                      <Link
                        href={`/auction?team=${encodeURIComponent(
                          target.teamId
                        )}&session=${encodeURIComponent(target.sessionId)}&mode=resume${
                          target.auctionType === "mega" ? "&auctionType=mega" : ""
                        }`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1.5 border border-emerald-400/50 bg-emerald-500/15 px-3.5 py-2.5 font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-300 hover:bg-emerald-500/25"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Resume {target.auctionType === "mega" ? "Mega" : "Normal"} ({target.teamId} • Lot {Math.min(target.currentIndex + 1, Math.max(1, target.queueIds.length))})
                      </Link>
                    )}
                    {alt && (
                      <Link
                        href={`/auction?team=${encodeURIComponent(
                          alt.teamId
                        )}&session=${encodeURIComponent(alt.sessionId)}&mode=resume${
                          alt.auctionType === "mega" ? "&auctionType=mega" : ""
                        }`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1.5 border border-white/20 bg-white/5 px-3 py-2.5 font-mono text-[10px] font-bold uppercase tracking-wider text-neutral-300 hover:bg-white/10"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Resume {alt.auctionType === "mega" ? "Mega" : "Normal"} ({alt.teamId})
                      </Link>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>

          {/* 02 MULTIPLAYER AUCTION */}
          <button
            type="button"
            onMouseEnter={() => handleModeFocus("multiplayer")}
            onFocus={() => handleModeFocus("multiplayer")}
            onClick={() => handleEnterMode("multiplayer")}
            className={`group flex flex-col justify-between border-t border-white/[0.1] p-8 text-left transition md:border-t-0 ${
              selectedMode === "multiplayer"
                ? "bg-[#171a22] ring-1 ring-inset ring-[#e8a838]/70"
                : "hover:bg-[#161920]"
            }`}
          >
            <div>
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <span className="font-mono text-xs font-bold uppercase tracking-[0.18em] text-cyan-400">
                  02 // LIVE ROOM
                </span>
                <span className="border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-cyan-300">
                  UP TO 8 HUMANS
                </span>
              </div>

              <h2 className="font-display mt-5 text-3xl font-extrabold uppercase tracking-tight text-[#f5f2eb]">
                MULTIPLAYER AUCTION ROOM
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-neutral-300">
                Host a private room with an invite code, claim franchises with friends, fill remaining slots with AI bots, and compete in real time.
              </p>

              <div className="mt-5 grid grid-cols-2 gap-2 border-t border-white/[0.07] pt-4 font-mono text-[11px] text-neutral-400">
                <div>• Server-Authoritative Timer</div>
                <div>• Majority-Vote Skip Set</div>
                <div>• Public Shareable Posters</div>
                <div>• Auto-Reconnect Recovery</div>
              </div>
            </div>

            <div className="mt-8 flex items-center justify-between border-t border-white/[0.08] pt-5">
              <span className="inline-flex items-center gap-2 border border-cyan-400/60 bg-cyan-500/15 px-5 py-2.5 text-xs font-extrabold uppercase tracking-[0.16em] text-cyan-200 transition group-hover:bg-cyan-500/25">
                <span>Create or Join Room</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </span>
            </div>
          </button>
        </div>
      </main>
    </div>
  );
}
