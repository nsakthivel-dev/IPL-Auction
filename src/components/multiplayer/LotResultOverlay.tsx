"use client";

import React, { useEffect, useState } from "react";
import { Gavel, SkipForward, XCircle } from "lucide-react";
import { formatCr } from "@/lib/auction-engine";

export interface LotResultFranchiseInfo {
  shortName: string;
  name: string;
  logoPath: string | null;
  primaryColor: string;
  secondaryColor: string;
}

interface Props {
  mode: "SOLD" | "UNSOLD" | "SKIPPED";
  saleKey: string;
  playerName: string;
  playerRole: string;
  franchise?: LotResultFranchiseInfo | null;
  finalPriceCr: number;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return null;
  const num = Number.parseInt(clean, 16);
  if (Number.isNaN(num)) return null;
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function getRelativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0.2;
  const [rs, gs, bs] = [rgb.r / 255, rgb.g / 255, rgb.b / 255].map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  );
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function getContrastTextColor(bgHex: string): string {
  return getRelativeLuminance(bgHex) > 0.42 ? "#0b0c10" : "#f5f2eb";
}

function getBrightAccentColor(primary: string, secondary: string): string {
  if (getRelativeLuminance(primary) >= 0.25) return primary;
  if (getRelativeLuminance(secondary) >= 0.25) return secondary;
  return "#f5f2eb";
}

export function LotResultOverlay({
  mode,
  saleKey,
  playerName,
  playerRole,
  franchise,
  finalPriceCr,
}: Props) {
  const [displayPriceCr, setDisplayPriceCr] = useState<number>(finalPriceCr);

  useEffect(() => {
    if (mode !== "SOLD") {
      setDisplayPriceCr(0);
      return;
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced || finalPriceCr <= 0) {
      setDisplayPriceCr(finalPriceCr);
      return;
    }

    let rafId = 0;
    const durationMs = 460;
    const startTime = performance.now();
    setDisplayPriceCr(0);

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextVal = Math.round(finalPriceCr * eased * 100) / 100;
      setDisplayPriceCr(progress >= 1 ? finalPriceCr : nextVal);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [mode, saleKey, finalPriceCr]);

  if (mode === "SKIPPED") {
    return (
      <div
        key={saleKey}
        data-testid="lot-result-skipped"
        className="animate-sold-rtl absolute inset-0 z-20 flex flex-col justify-between border-x-4 border-amber-500/80 bg-[#12141a]/95 p-5 backdrop-blur-sm"
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-amber-400">
            AUCTION LOT RESULT
          </span>
          <span className="border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
            UNANIMOUS SKIP
          </span>
        </div>

        <div className="my-auto flex flex-col items-start gap-2.5">
          <div className="inline-flex items-center gap-2 border border-amber-500/50 bg-amber-500/20 px-3.5 py-1.5 font-display text-xl font-black uppercase tracking-[0.18em] text-amber-200">
            <SkipForward className="h-5 w-5 text-amber-400" />
            PLAYER SKIPPED
          </div>
          <h3 className="font-display text-3xl font-extrabold uppercase leading-none tracking-tight text-[#f5f2eb] sm:text-4xl">
            {playerName}
          </h3>
          <p className="font-mono text-xs uppercase tracking-wider text-slate-400">
            {playerRole} • Skipped by all human participants
          </p>
        </div>

        <div className="border-t border-white/[0.08] pt-2.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          No purse deducted • Advancing to next player...
        </div>
      </div>
    );
  }

  if (mode === "UNSOLD") {
    return (
      <div
        key={saleKey}
        data-testid="lot-result-unsold"
        className="animate-sold-rtl absolute inset-0 z-20 flex flex-col justify-between border-x-4 border-slate-600 bg-[#12141a]/95 p-5 backdrop-blur-sm"
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
            AUCTION LOT RESULT
          </span>
          <span className="border border-slate-600 bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-300">
            PASSED
          </span>
        </div>

        <div className="my-auto flex flex-col items-start gap-2.5">
          <div className="inline-flex items-center gap-2 border border-slate-600 bg-slate-800/90 px-3.5 py-1.5 font-display text-xl font-black uppercase tracking-[0.18em] text-slate-200">
            <XCircle className="h-5 w-5 text-slate-400" />
            UNSOLD
          </div>
          <h3 className="font-display text-3xl font-extrabold uppercase leading-none tracking-tight text-[#f5f2eb] sm:text-4xl">
            {playerName}
          </h3>
          <p className="font-mono text-xs uppercase tracking-wider text-slate-400">
            {playerRole} • No valid bids received
          </p>
        </div>

        <div className="border-t border-white/[0.08] pt-2.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Lot closed • Preparing next player...
        </div>
      </div>
    );
  }

  const primary = franchise?.primaryColor || "#e8a838";
  const secondary = franchise?.secondaryColor || "#191c24";
  const stampText = getContrastTextColor(primary);
  const priceColor = getBrightAccentColor(primary, secondary);

  return (
    <div
      key={saleKey}
      data-testid="lot-result-sold"
      data-winning-team={franchise?.shortName ?? ""}
      className="animate-sold-rtl absolute inset-0 z-20 flex flex-col justify-between p-5 backdrop-blur-sm"
      style={{
        background: `linear-gradient(115deg, rgba(11,12,16,0.97) 0%, rgba(11,12,16,0.90) 48%, ${primary}48 100%)`,
        borderRight: `5px solid ${primary}`,
        borderLeft: `3px solid ${secondary}`,
      }}
    >
      {/* Top Winning Franchise Header */}
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.12] pb-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          {franchise?.logoPath && (
            <img
              src={franchise.logoPath}
              alt={franchise.shortName}
              className="h-9 w-9 shrink-0 object-contain drop-shadow"
            />
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="font-display text-lg font-black uppercase tracking-wider"
                style={{ color: priceColor }}
              >
                {franchise?.shortName}
              </span>
              <span className="truncate text-xs font-semibold text-slate-300">
                {franchise?.name}
              </span>
            </div>
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">
              CONFIRMED ACQUISITION
            </div>
          </div>
        </div>

        <span
          className="shrink-0 px-2.5 py-1 font-display text-xs font-black uppercase tracking-[0.18em]"
          style={{
            backgroundColor: primary,
            color: stampText,
          }}
        >
          OFFICIAL SALE
        </span>
      </div>

      {/* Centerpiece: SOLD OUT + Player + Animated Price */}
      <div className="my-auto flex flex-col items-start gap-2.5 py-2">
        <div
          className="inline-flex items-center gap-2 px-4 py-1.5 font-display text-2xl font-black uppercase tracking-[0.2em] shadow-lg"
          style={{
            backgroundColor: primary,
            color: stampText,
          }}
        >
          <Gavel className="h-5 w-5" />
          SOLD OUT
        </div>

        <div className="mt-1">
          <div className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-slate-300">
            {playerRole}
          </div>
          <h3 className="font-display mt-0.5 text-3xl font-extrabold uppercase leading-none tracking-tight text-[#f5f2eb] sm:text-4xl">
            {playerName}
          </h3>
        </div>

        <div className="mt-1 flex items-baseline gap-3">
          <span
            className="font-mono text-3xl font-black tracking-tight tabular-nums sm:text-4xl 2xl:text-5xl"
            style={{ color: priceColor }}
          >
            {formatCr(displayPriceCr)}
          </span>
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-300">
            FINAL PRICE
          </span>
        </div>
      </div>

      {/* Bottom Broadcast Footer */}
      <div
        className="flex items-center justify-between border-t pt-2.5 font-mono text-[11px] font-bold uppercase tracking-wider text-slate-200"
        style={{ borderColor: `${primary}55` }}
      >
        <span>
          WON BY <strong style={{ color: priceColor }}>{franchise?.shortName}</strong> AT{" "}
          {formatCr(finalPriceCr)}
        </span>
        <span className="text-slate-400">NEXT LOT LOADING...</span>
      </div>
    </div>
  );
}
