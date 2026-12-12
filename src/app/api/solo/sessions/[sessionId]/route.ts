import { NextRequest, NextResponse } from "next/server";
import { getSoloSessionDb, type SoloAuctionStatus } from "@/lib/solo-session-db";
import type { SoloAuctionSession } from "@/lib/solo-session";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ sessionId: string }> }
) {
  try {
    const { sessionId } = await context.params;
    const record = getSoloSessionDb().getSession(sessionId);
    if (!record) {
      return NextResponse.json(
        { ok: false, error: `Auction session ${sessionId} was not found.` },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, record });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Failed to fetch solo session" },
      { status: 500 }
    );
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ sessionId: string }> }
) {
  try {
    const { sessionId } = await context.params;
    const body = (await req.json()) as {
      session?: SoloAuctionSession;
      expectedVersion?: number;
      status?: SoloAuctionStatus;
    };
    const session = body?.session;
    if (!session || session.sessionId !== sessionId) {
      return NextResponse.json(
        { ok: false, error: "Session ID mismatch" },
        { status: 400 }
      );
    }

    const res = getSoloSessionDb().saveSession(session, {
      expectedVersion: body.expectedVersion,
      status: body.status,
    });
    if (!res.ok) {
      const status = res.conflict || res.modeMismatch ? 409 : 400;
      return NextResponse.json(
        { ok: false, error: res.error, conflict: res.conflict, modeMismatch: res.modeMismatch, record: res.record },
        { status }
      );
    }
    return NextResponse.json({ ok: true, record: res.record });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Failed to persist solo session" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ sessionId: string }> }
) {
  try {
    const { sessionId } = await context.params;
    const body = (await req.json()) as { status?: SoloAuctionStatus };
    if (!body?.status) {
      return NextResponse.json({ ok: false, error: "Missing status" }, { status: 400 });
    }
    const ok = getSoloSessionDb().updateStatus(sessionId, body.status);
    if (!ok) {
      return NextResponse.json({ ok: false, error: "Session not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Failed to update session status" },
      { status: 500 }
    );
  }
}
