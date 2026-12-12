import { NextRequest, NextResponse } from "next/server";
import { getSoloSessionDb, type SoloAuctionMode } from "@/lib/solo-session-db";
import type { SoloAuctionSession } from "@/lib/solo-session";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const modeParam = req.nextUrl.searchParams.get("mode");
    const modeFilter: SoloAuctionMode | undefined =
      modeParam === "mega" ? "mega" : modeParam === "normal" ? "normal" : undefined;

    const sessions = getSoloSessionDb().listResumableSessions(modeFilter);
    return NextResponse.json({
      ok: true,
      sessions: sessions.map((s) => ({
        sessionId: s.sessionId,
        auctionMode: s.auctionMode,
        auctionStatus: s.auctionStatus,
        teamId: s.teamId,
        version: s.version,
        currentIndex: s.state.currentIndex,
        totalPlayers: s.state.queueIds.length,
        purchasedCount: s.state.purchased.length,
        updatedAt: s.updatedAt,
      })),
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Failed to list solo sessions" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { session?: SoloAuctionSession };
    const session = body?.session;
    if (!session || !session.sessionId || !session.teamId || !Array.isArray(session.queueIds)) {
      return NextResponse.json(
        { ok: false, error: "Invalid solo session payload" },
        { status: 400 }
      );
    }

    const res = getSoloSessionDb().saveSession(session);
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: res.error || "Failed to create solo session" },
        { status: res.modeMismatch ? 409 : 400 }
      );
    }
    return NextResponse.json({ ok: true, record: res.record }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Failed to create solo session" },
      { status: 500 }
    );
  }
}
