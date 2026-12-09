import { NextRequest, NextResponse } from "next/server";
import { launchSoloCricketGameFromSnapshot } from "@/lib/multiplayer/cricket-game-bridge";
import type { PublicRoomSnapshot } from "@/lib/multiplayer/types";

export async function POST(req: NextRequest) {
  let body: {
    snapshot?: PublicRoomSnapshot;
    humanFranchiseCode?: string;
    displayName?: string;
  } = {};

  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload." },
      { status: 400 }
    );
  }

  if (!body.snapshot) {
    return NextResponse.json(
      { ok: false, error: "Missing completed auction snapshot." },
      { status: 400 }
    );
  }

  const result = await launchSoloCricketGameFromSnapshot({
    snapshot: body.snapshot,
    humanFranchiseCode: body.humanFranchiseCode,
    displayName: body.displayName,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status || 400 }
    );
  }

  return NextResponse.json(result);
}
