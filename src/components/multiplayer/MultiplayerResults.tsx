"use client";

import React from "react";
import Link from "next/link";
import { PlusCircle, Trophy, Users } from "lucide-react";
import { formatCr, roundCr } from "@/lib/auction-engine";
import type { PublicRoomSnapshot } from "@/lib/multiplayer/types";

interface Props {
  snapshot: PublicRoomSnapshot;
  currentUserId: string;
}

export function MultiplayerResults({ snapshot, currentUserId }: Props) {
  const humanByTeam = new Map<string, string>();
  for (const p of snapshot.participants) {
    if (p.franchiseId) humanByTeam.set(p.franchiseId, p.displayName);
  }
  const myTeamId =
    snapshot.participants.find((p) => p.userId === currentUserId)?.franchiseId ?? null;

  const totalSpend = roundCr(
    snapshot.purchasedPlayers.reduce((sum, p) => sum + p.soldPriceCr, 0)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-amber-400/30 bg-[#090f1d] p-6">
        <div>
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.2em] text-amber-400">
            <Trophy className="h-4 w-4" />
            <span>TATA IPL 2027 • Final Auction Results</span>
          </div>
          <h1 className="mt-1.5 text-3xl font-black tracking-tight text-white">
            ROOM {snapshot.roomCode} COMPLETE
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            {snapshot.purchasedPlayers.length} players sold • Total auction spend{" "}
            <strong className="text-amber-400">{formatCr(totalSpend)}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/multiplayer"
            className="inline-flex items-center gap-2 bg-amber-400 px-5 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-300"
          >
            <PlusCircle className="h-4 w-4" />
            Create New Room
          </Link>
          <Link
            href="/mode"
            className="inline-flex items-center gap-2 border border-white/15 bg-[#060a14] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-200 hover:border-white/30"
          >
            <Users className="h-4 w-4" />
            Auction Modes
          </Link>
        </div>
      </div>

      {/* ALL 10 FRANCHISE FINAL SQUADS */}
      <div className="grid gap-4 md:grid-cols-2">
        {Object.values(snapshot.runtimeMap).map((st) => {
          const sn = st.franchise.shortName;
          const ownerName = humanByTeam.get(sn);
          const isMine = sn === myTeamId;

          return (
            <div
              key={sn}
              className={`border p-5 ${
                isMine
                  ? "border-amber-400/60 bg-[#0b1324]"
                  : "border-white/[0.08] bg-[#090f1d]"
              }`}
            >
              <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-3.5">
                <div className="flex items-center gap-3">
                  {st.franchise.logoPath && (
                    <img
                      src={st.franchise.logoPath}
                      alt={sn}
                      className="h-10 w-10 object-contain"
                    />
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-base font-black text-white">{sn}</span>
                      {ownerName ? (
                        <span className="bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                          {ownerName}
                        </span>
                      ) : (
                        <span className="bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-400">
                          AI Bot
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400">{st.franchise.name}</div>
                  </div>
                </div>

                <div className="text-right text-xs">
                  <div className="font-black tabular-nums text-amber-400">
                    Left: {formatCr(st.purseRemainingCr)}
                  </div>
                  <div className="tabular-nums text-slate-400">
                    Spent: {formatCr(st.purseSpentCr)}
                  </div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                <span className="tabular-nums">
                  Squad: <strong>{st.totalPlayers}/25</strong> • Overseas:{" "}
                  <strong>{st.overseasCount}/8</strong>
                </span>
                <span className="tabular-nums text-slate-400">
                  BAT {st.roleCounts.Batter} • BOWL {st.roleCounts.Bowler} • AR{" "}
                  {st.roleCounts["All-Rounder"]} • WK {st.roleCounts.Wicketkeeper}
                </span>
              </div>

              <div className="mt-3 space-y-2">
                {st.purchased.length > 0 && (
                  <div>
                    <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                      Auction Buys ({st.purchased.length})
                    </div>
                    <div className="grid gap-1 sm:grid-cols-2">
                      {st.purchased.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between border border-emerald-500/20 bg-[#060a14] px-2.5 py-1 text-[11px]"
                        >
                          <span className="truncate font-semibold text-white">
                            {p.name}
                          </span>
                          <span className="shrink-0 font-bold tabular-nums text-emerald-400">
                            {formatCr(p.soldPriceCr)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Retained ({st.retained.length})
                  </div>
                  <div className="grid max-h-32 gap-1 overflow-y-auto pr-1 sm:grid-cols-2">
                    {st.retained.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between border border-white/[0.05] bg-[#060a14]/70 px-2.5 py-1 text-[11px]"
                      >
                        <span className="truncate text-slate-300">
                          {r.name} {r.isTraded ? "(T)" : ""}
                        </span>
                        <span className="shrink-0 tabular-nums text-slate-400">
                          {formatCr(r.salaryCr)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
