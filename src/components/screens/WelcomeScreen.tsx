"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { WELCOME_STADIUM_IMAGE } from "@/lib/stadiums";

interface Props {
  venue: string;
  auctionDate: string;
}

export function WelcomeScreen({ venue, auctionDate }: Props) {
  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-[#0b0c10] text-[#f5f2eb]">
      {/* Full-bleed stadium atmosphere with crisp architectural scrim */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <img
          src={WELCOME_STADIUM_IMAGE}
          alt="TATA IPL Night Stadium Atmosphere"
          className="h-full w-full object-cover object-center opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0b0c10] via-[#0b0c10]/70 to-[#0b0c10]/60" />
        <div className="bg-broadcast-grid absolute inset-0 opacity-60" />
      </div>

      {/* Top Broadcast Masthead */}
      <header className="relative z-10 border-b border-white/[0.1] bg-[#0b0c10]/85 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between px-6 py-4 sm:px-10">
          <div className="flex items-center gap-3.5">
            <img
              src="/assets/logo.png"
              alt="TATA IPL 2027"
              className="h-10 w-10 object-contain"
            />
            <div className="border-l border-white/15 pl-3.5">
              <div className="font-display text-sm font-extrabold uppercase tracking-[0.22em] text-[#e8a838]">
                TATA IPL 2027
              </div>
              <div className="text-[11px] font-medium tracking-wide text-neutral-400">
                Official Player Auction Desk
              </div>
            </div>
          </div>

          <div className="hidden items-center gap-4 font-mono text-[11px] uppercase tracking-wider text-neutral-300 sm:flex">
            <span>{venue}</span>
            <span className="text-neutral-600">|</span>
            <span className="text-[#e8a838]">{auctionDate}</span>
          </div>
        </div>
      </header>

      {/* Split-Screen Editorial Broadcast Cover */}
      <main className="relative z-10 mx-auto grid w-full max-w-[1440px] flex-1 items-end gap-8 px-6 py-12 sm:px-10 lg:grid-cols-12 lg:items-center lg:py-16">
        <div className="lg:col-span-7">
          <div className="inline-flex items-center gap-2 border-l-2 border-[#e8a838] pl-3 text-[11px] font-bold uppercase tracking-[0.25em] text-[#e8a838]">
            AUCTION WAR ROOM // SEASON 2027
          </div>

          <h1 className="font-display mt-4 text-5xl font-extrabold uppercase leading-[0.9] tracking-tight text-[#f5f2eb] sm:text-7xl lg:text-8xl">
            EVERY BID.
            <br />
            <span className="text-[#e8a838]">EVERY SET.</span>
            <br />
            ONE CHAMPIONSHIP.
          </h1>

          <p className="mt-5 max-w-xl text-sm leading-relaxed text-neutral-300 sm:text-base">
            Step into the official IPL 2027 auction floor. Compete solo against nine distinct franchise AI war rooms or host a synchronized live multiplayer room with friends.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              href="/mode"
              className="group inline-flex items-center gap-3 bg-[#e8a838] px-7 py-4 text-xs font-extrabold uppercase tracking-[0.2em] text-[#0b0c10] transition hover:bg-[#f2ba54]"
            >
              <span>ENTER AUCTION DESK</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
        </div>

        {/* Right: Official Auction Register Dossier */}
        <div className="lg:col-span-5">
          <div className="border border-white/[0.14] bg-[#12141a]/92 backdrop-blur-md">
            <div className="flex items-center justify-between border-b border-white/[0.1] bg-[#0b0c10] px-5 py-3">
              <span className="font-display text-xs font-extrabold uppercase tracking-[0.18em] text-[#e8a838]">
                OFFICIAL AUCTION REGISTER
              </span>
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-400">
                VERIFIED 2027
              </span>
            </div>

            <div className="grid grid-cols-2 divide-x divide-y divide-white/[0.08]">
              <div className="p-5">
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-neutral-400">
                  Franchises
                </div>
                <div className="font-mono mt-1 text-3xl font-extrabold tabular-nums text-[#f5f2eb]">
                  10
                </div>
              </div>
              <div className="p-5">
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-neutral-400">
                  Auction Pool
                </div>
                <div className="font-mono mt-1 text-3xl font-extrabold tabular-nums text-[#e8a838]">
                  282
                </div>
              </div>
              <div className="p-5">
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-neutral-400">
                  Official Sets
                </div>
                <div className="font-mono mt-1 text-3xl font-extrabold tabular-nums text-[#f5f2eb]">
                  39
                </div>
              </div>
              <div className="p-5">
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-neutral-400">
                  Salary Cap
                </div>
                <div className="font-mono mt-1 text-3xl font-extrabold tabular-nums text-emerald-400">
                  ₹130 Cr
                </div>
              </div>
            </div>

            <div className="border-t border-white/[0.1] bg-[#0b0c10]/70 px-5 py-3 text-[11px] text-neutral-400">
              184 Retained Players • Max 25 Squad • Max 8 Overseas
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 border-t border-white/[0.08] bg-[#0b0c10]/90">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-6 py-3 font-mono text-[10px] uppercase tracking-[0.16em] text-neutral-500 sm:px-10">
          <span>TATA IPL 2027 AUCTION SIMULATOR</span>
          <span>SOLO AI WAR ROOM • LIVE MULTIPLAYER SOCKET ENGINE</span>
        </div>
      </footer>
    </div>
  );
}
