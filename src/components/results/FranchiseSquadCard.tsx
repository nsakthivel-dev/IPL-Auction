"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Globe2, Shield, Sparkles } from "lucide-react";
import { formatCr } from "@/lib/auction-engine";
import type { PublicFranchiseResult } from "@/lib/multiplayer/types";
import { SquadShareControls } from "./SquadShareControls";

interface Props {
  result: PublicFranchiseResult;
  auctionId: string;
  isHighlighted?: boolean;
  ownerBadge?: string | null;
  showPublicLink?: boolean;
  expandedList?: boolean;
}

function PlayerThumb({ src, name }: { src: string; name: string }) {
  const [imgSrc, setImgSrc] = useState(src || "/assets/players/placeholder.svg");
  return (
    <img
      src={imgSrc}
      alt={name}
      onError={() => setImgSrc("/assets/players/placeholder.svg")}
      className="h-7 w-7 shrink-0 rounded-full border border-white/10 bg-[#040710] object-cover"
    />
  );
}

export function FranchiseSquadCard({
  result,
  auctionId,
  isHighlighted = false,
  ownerBadge = null,
  showPublicLink = true,
  expandedList = false,
}: Props) {
  const { franchise } = result;
  const primary = franchise.primaryColor || "#f59e0b";
  const [logoError, setLogoError] = useState(false);

  return (
    <article
      className={`relative overflow-hidden border bg-[#090f1d] ${
        isHighlighted ? "border-amber-400/70" : "border-white/[0.1]"
      }`}
      style={{
        boxShadow: isHighlighted ? `0 0 0 1px ${primary}40` : undefined,
      }}
    >
      {/* Top Franchise Accent Bar */}
      <div className="h-1.5 w-full" style={{ backgroundColor: primary }} />

      <div className="p-5 space-y-4">
        {/* Poster Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-3.5">
            {franchise.logoPath && !logoError ? (
              <img
                src={franchise.logoPath}
                alt={franchise.shortName}
                onError={() => setLogoError(true)}
                className="h-12 w-12 shrink-0 object-contain"
              />
            ) : (
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center border text-sm font-black text-white"
                style={{ borderColor: primary, backgroundColor: `${primary}25` }}
              >
                {franchise.shortName}
              </div>
            )}

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="text-[10px] font-black uppercase tracking-[0.18em]"
                  style={{ color: primary }}
                >
                  OUR IPL 2027 SQUAD
                </span>
                {ownerBadge && (
                  <span className="bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                    {ownerBadge}
                  </span>
                )}
              </div>
              <h2 className="mt-0.5 text-lg font-black tracking-tight text-white sm:text-xl">
                {franchise.name}
              </h2>
              <div className="text-[11px] font-semibold text-slate-400">
                IPL 2027 Auction Simulator • {franchise.shortName}
              </div>
            </div>
          </div>

          {showPublicLink && (
            <Link
              href={`/results/${auctionId}/${franchise.shortName}`}
              className="inline-flex items-center gap-1 border border-white/15 bg-[#060a14] px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-200 hover:border-amber-400/50 hover:text-amber-300"
            >
              <span>Open Squad</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>

        {/* Squad KPI Grid */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="border border-white/[0.07] bg-[#060a14] px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Squad Size
            </div>
            <div className="mt-0.5 text-base font-black tabular-nums text-white">
              {result.squadSize}/25
            </div>
          </div>
          <div className="border border-white/[0.07] bg-[#060a14] px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Overseas
            </div>
            <div className="mt-0.5 text-base font-black tabular-nums text-sky-300">
              {result.overseasCount}/8
            </div>
          </div>
          <div className="border border-white/[0.07] bg-[#060a14] px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Purse Spent
            </div>
            <div className="mt-0.5 text-base font-black tabular-nums text-emerald-300">
              {formatCr(result.purseSpentCr)}
            </div>
          </div>
          <div className="border border-white/[0.07] bg-[#060a14] px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Remaining
            </div>
            <div className="mt-0.5 text-base font-black tabular-nums text-amber-400">
              {formatCr(result.purseRemainingCr)}
            </div>
          </div>
        </div>

        {/* Auction Buys */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-emerald-400">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              Auction Purchases ({result.purchased.length})
            </span>
          </div>

          {result.purchased.length === 0 ? (
            <div className="border border-white/[0.06] bg-[#060a14]/70 px-3 py-2 text-xs text-slate-500">
              No auction purchases made.
            </div>
          ) : (
            <div
              className={`grid gap-1.5 sm:grid-cols-2 ${
                expandedList ? "" : "max-h-56 overflow-y-auto pr-1"
              }`}
            >
              {result.purchased.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 border border-emerald-500/25 bg-[#060a14] px-2.5 py-1.5 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <PlayerThumb src={p.photoPath} name={p.name} />
                    <div className="min-w-0">
                      <div className="truncate font-bold text-white">{p.name}</div>
                      <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                        <span>{p.role}</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-0.5">
                          {p.isOverseas && <Globe2 className="h-2.5 w-2.5 text-sky-400" />}
                          {p.nationality}
                        </span>
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] font-extrabold tabular-nums text-emerald-300">
                    {formatCr(p.soldPriceCr)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Retained Players */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5 text-slate-400" />
              Retained Squad ({result.retained.length})
            </span>
          </div>

          <div
            className={`grid gap-1.5 sm:grid-cols-2 ${
              expandedList ? "" : "max-h-44 overflow-y-auto pr-1"
            }`}
          >
            {result.retained.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-2 border border-white/[0.06] bg-[#060a14]/70 px-2.5 py-1.5 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <PlayerThumb src={r.photoPath} name={r.name} />
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-200">
                      {r.name}{" "}
                      {r.isTraded && (
                        <span className="text-[10px] font-bold text-sky-400">(T)</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
                      <span>{r.role}</span>
                      <span>•</span>
                      <span>{r.nationality}</span>
                    </div>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-slate-400">
                  {formatCr(r.salaryCr)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Social Media Sharing & Poster Export */}
        <SquadShareControls result={result} auctionId={auctionId} />
      </div>
    </article>
  );
}
