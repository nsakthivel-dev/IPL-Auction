"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight, PlusCircle, Trophy, Users } from "lucide-react";
import { formatCr, roundCr } from "@/lib/auction-engine";
import type { PublicFranchiseResult, PublicRoomSnapshot } from "@/lib/multiplayer/types";
import { FranchiseSquadCard } from "../results/FranchiseSquadCard";

interface Props {
  snapshot: PublicRoomSnapshot;
  currentUserId: string;
  isSoloMode?: boolean;
  onResetAuction?: () => void;
}

export function MultiplayerResults({
  snapshot,
  currentUserId,
  isSoloMode = false,
  onResetAuction,
}: Props) {
  const humanByTeam = new Map<string, string>();
  for (const p of snapshot.participants) {
    if (p.franchiseId) humanByTeam.set(p.franchiseId, p.displayName);
  }
  const myTeamId =
    snapshot.participants.find((p) => p.userId === currentUserId)?.franchiseId ?? null;

  const totalSpend = roundCr(
    snapshot.purchasedPlayers.reduce((sum, p) => sum + p.soldPriceCr, 0)
  );

  // Convert runtimeMap into PublicFranchiseResult[]
  const franchiseResults: PublicFranchiseResult[] = Object.values(snapshot.runtimeMap).map(
    (st) => ({
      franchise: {
        id: st.franchise.id,
        officialId: st.franchise.officialId,
        name: st.franchise.name,
        shortName: st.franchise.shortName,
        primaryColor: st.franchise.primaryColor,
        secondaryColor: st.franchise.secondaryColor,
        logoPath: st.franchise.logoPath,
        logoDarkPath: st.franchise.logoDarkPath,
        homeVenue: st.franchise.homeVenue,
        titlesCount: st.franchise.titlesCount,
      },
      squadSize: st.totalPlayers,
      overseasCount: st.overseasCount,
      purseTotalCr: st.franchise.purseTotalCr,
      purseSpentCr: st.purseSpentCr,
      purseRemainingCr: st.purseRemainingCr,
      roleCounts: { ...st.roleCounts },
      purchased: st.purchased.map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        nationality: p.country,
        isOverseas: p.isOverseas,
        soldPriceCr: p.soldPriceCr,
        photoPath: p.photoPath || "/assets/players/placeholder.svg",
        setCode: p.setCode,
      })),
      retained: st.retained.map((r) => ({
        id: r.id,
        name: r.name,
        role: r.role,
        nationality: r.nationality,
        isOverseas: r.isOverseas,
        salaryCr: r.salaryCr,
        isTraded: r.isTraded,
        photoPath: r.photoPath || "/assets/players/placeholder.svg",
      })),
    })
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#e8a838]/35 bg-[#12141a] p-6">
        <div>
          <div className="font-mono flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-[#e8a838]">
            <Trophy className="h-4 w-4" />
            <span>TATA IPL 2027 • Final Auction Results</span>
          </div>
          <h1 className="font-display mt-1.5 text-3xl font-extrabold uppercase tracking-tight text-[#f5f2eb] sm:text-4xl">
            {isSoloMode ? "SOLO AUCTION COMPLETE" : `ROOM ${snapshot.roomCode} COMPLETE`}
          </h1>
          <p className="font-mono mt-1 text-xs text-neutral-400">
            {snapshot.purchasedPlayers.length} sold • {snapshot.unsoldCount} unsold
            {(snapshot.skippedCount ?? 0) > 0 ? ` • ${snapshot.skippedCount} skipped` : ""}
            {(snapshot.notAuctionedCount ?? 0) > 0 ? ` • ${snapshot.notAuctionedCount} not auctioned` : ""} • Total spend{" "}
            <strong className="text-[#e8a838]">{formatCr(totalSpend)}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isSoloMode && (
            <Link
              href={`/results/${snapshot.roomId}`}
              className="inline-flex items-center gap-1.5 border border-[#e8a838]/50 bg-[#e8a838]/15 px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#e8a838] hover:bg-[#e8a838]/25"
            >
              <span>Public Results Page</span>
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          )}
          {isSoloMode && onResetAuction ? (
            <button
              type="button"
              onClick={onResetAuction}
              className="inline-flex items-center gap-2 bg-[#e8a838] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0b0c10] hover:bg-[#f2ba54]"
            >
              <PlusCircle className="h-4 w-4" />
              Start New Auction
            </button>
          ) : (
            <Link
              href="/multiplayer"
              className="inline-flex items-center gap-2 bg-[#e8a838] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0b0c10] hover:bg-[#f2ba54]"
            >
              <PlusCircle className="h-4 w-4" />
              Create New Room
            </Link>
          )}
          <Link
            href="/mode"
            className="inline-flex items-center gap-2 border border-white/15 bg-[#0b0c10] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-neutral-200 hover:border-white/30"
          >
            <Users className="h-4 w-4" />
            Auction Modes
          </Link>
        </div>
      </div>

      {/* ALL 10 FRANCHISE SQUAD POSTER CARDS */}
      <div className="grid gap-5 xl:grid-cols-2">
        {franchiseResults.map((res) => {
          const sn = res.franchise.shortName;
          const ownerName = humanByTeam.get(sn);
          const isMine = sn === myTeamId;

          return (
            <FranchiseSquadCard
              key={sn}
              result={res}
              auctionId={snapshot.roomId}
              isHighlighted={isMine}
              ownerBadge={ownerName ? ownerName : "AI Bot"}
            />
          );
        })}
      </div>
    </div>
  );
}
