import { NextRequest, NextResponse } from "next/server";
import { roundCr } from "@/lib/auction-engine";
import { getRoomDatabase } from "@/lib/multiplayer/room-db";
import type {
  FinalAuctionResultsPayload,
  PublicFranchiseResult,
  PublicRoomSnapshot,
} from "@/lib/multiplayer/types";
import { normalizeTeamCode } from "@/lib/team-config";

export async function POST(req: NextRequest) {
  let body: { snapshot?: PublicRoomSnapshot } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload." }, { status: 400 });
  }

  const snapshot = body.snapshot;
  if (!snapshot || snapshot.status !== "COMPLETED") {
    return NextResponse.json(
      { ok: false, error: "Completed solo auction snapshot is required." },
      { status: 400 }
    );
  }

  const runtimeEntries = Object.values(snapshot.runtimeMap || {});
  if (runtimeEntries.length !== 10) {
    return NextResponse.json(
      { ok: false, error: `Expected 10 franchises, found ${runtimeEntries.length}.` },
      { status: 400 }
    );
  }

  const franchises: Record<string, PublicFranchiseResult> = {};
  for (const rt of runtimeEntries) {
    const code = normalizeTeamCode(rt.franchise.shortName);
    franchises[code] = {
      franchise: {
        id: rt.franchise.id,
        officialId: rt.franchise.officialId,
        name: rt.franchise.name,
        shortName: code,
        primaryColor: rt.franchise.primaryColor,
        secondaryColor: rt.franchise.secondaryColor,
        logoPath: rt.franchise.logoPath,
        logoDarkPath: rt.franchise.logoDarkPath,
        homeVenue: rt.franchise.homeVenue,
        titlesCount: rt.franchise.titlesCount,
      },
      squadSize: rt.totalPlayers,
      overseasCount: rt.overseasCount,
      purseTotalCr: rt.franchise.purseTotalCr,
      purseSpentCr: rt.purseSpentCr,
      purseRemainingCr: rt.purseRemainingCr,
      roleCounts: { ...rt.roleCounts },
      purchased: (rt.purchased || []).map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        nationality: p.country,
        isOverseas: p.isOverseas,
        soldPriceCr: p.soldPriceCr,
        photoPath: p.photoPath || "/assets/players/placeholder.svg",
        setCode: p.setCode,
      })),
      retained: (rt.retained || []).map((r) => ({
        id: r.id,
        name: r.name,
        role: r.role,
        nationality: r.nationality,
        isOverseas: r.isOverseas,
        salaryCr: r.salaryCr,
        isTraded: r.isTraded,
        photoPath: r.photoPath || "/assets/players/placeholder.svg",
      })),
    };
  }

  const totalSpendCr = roundCr(
    (snapshot.purchasedPlayers || []).reduce((sum, p) => sum + p.soldPriceCr, 0)
  );

  const payload: FinalAuctionResultsPayload = {
    auctionId: snapshot.roomId,
    roomCode: snapshot.roomCode || "SOLO",
    completedAt: snapshot.updatedAt || Date.now(),
    summary: {
      totalPlayersSold: snapshot.purchasedPlayers?.length ?? 0,
      totalUnsold: snapshot.unsoldCount ?? 0,
      totalSkipped: snapshot.skippedCount ?? 0,
      totalNotAuctioned: snapshot.notAuctionedCount ?? 0,
      totalSpendCr,
    },
    franchises,
  };

  const db = getRoomDatabase();
  db.saveAuctionResultOnce(payload);

  return NextResponse.json({
    ok: true,
    auctionId: payload.auctionId,
    resultsUrl: `/results/${encodeURIComponent(payload.auctionId)}`,
  });
}
