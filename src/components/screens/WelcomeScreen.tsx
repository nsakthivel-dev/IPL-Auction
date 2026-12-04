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
    <div className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-[#050811] text-white">
      {/* Full-bleed authentic cricket stadium photograph */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <img
          src={WELCOME_STADIUM_IMAGE}
          alt="TATA IPL Night Stadium Atmosphere"
          className="h-full w-full object-cover object-center"
        />
        {/* Controlled cinematic scrim for editorial contrast */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#050811] via-[#050811]/60 to-[#050811]/45" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#050811]/85 via-[#050811]/35 to-transparent" />
      </div>

      {/* Minimal IPL-branded header (no admin navigation) */}
      <header className="relative z-10 mx-auto flex w-full max-w-[1400px] items-center justify-between px-6 py-6 sm:px-10">
        <div className="flex items-center gap-3">
          <img
            src="/assets/logo.png"
            alt="TATA IPL 2027"
            className="h-11 w-11 object-contain"
          />
          <div className="leading-tight">
            <div className="text-xs font-extrabold uppercase tracking-[0.22em] text-amber-400">
              TATA IPL 2027
            </div>
            <div className="text-[11px] font-medium text-slate-300">
              Official Player Auction Simulator
            </div>
          </div>
        </div>

        <div className="hidden text-right text-xs tracking-wider text-slate-300 sm:block">
          <span className="font-semibold text-white">{venue}</span>
          <span className="mx-2 text-slate-500">•</span>
          <span>{auctionDate}</span>
        </div>
      </header>

      {/* Editorial Full-Bleed Hero Content (No boxed hero card) */}
      <main className="relative z-10 mx-auto flex w-full max-w-[1400px] flex-1 flex-col justify-end px-6 pb-16 pt-12 sm:px-10 sm:pb-24">
        <div className="max-w-3xl">
          <p className="text-xs font-extrabold uppercase tracking-[0.28em] text-amber-400 sm:text-sm">
            TATA IPL 2027
          </p>

          <h1 className="mt-3 text-4xl font-black uppercase leading-[0.98] tracking-tight text-white sm:text-6xl lg:text-7xl">
            WELCOME TO THE AUCTION
          </h1>

          <p className="mt-5 text-lg font-semibold text-slate-100 sm:text-2xl">
            10 Franchises. One Auction. One Championship.
          </p>

          <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
            Choose your franchise, compete for the finest cricketing talent and build your
            championship-winning squad.
          </p>

          <div className="mt-9">
            <Link
              href="/mode"
              className="group inline-flex items-center gap-3 rounded-lg bg-amber-400 px-7 py-4 text-xs font-black uppercase tracking-[0.18em] text-slate-950 transition duration-200 hover:bg-amber-300 sm:text-sm"
            >
              <span>ENTER THE EXPERIENCE</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
        </div>
      </main>

      {/* Bottom editorial metadata strip */}
      <footer className="relative z-10 border-t border-white/10 bg-[#050811]/70 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-6 py-3.5 text-[11px] uppercase tracking-[0.16em] text-slate-400 sm:px-10">
          <span>10 Official Franchises</span>
          <span>184 Retained • 282 Eligible Auction Players</span>
          <span>₹130 Cr Salary Cap</span>
        </div>
      </footer>
    </div>
  );
}
