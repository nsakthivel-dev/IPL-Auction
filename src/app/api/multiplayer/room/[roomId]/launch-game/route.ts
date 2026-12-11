import { NextRequest, NextResponse } from "next/server";
import {
  getParticipantIntegrationState,
  launchCricketGameForRoom,
} from "@/lib/multiplayer/cricket-game-bridge";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ roomId: string }> }
) {
  const { roomId } = await context.params;
  const userId =
    req.headers.get("x-user-id") || req.nextUrl.searchParams.get("userId") || "";
  const sessionToken =
    req.headers.get("x-session-token") ||
    req.nextUrl.searchParams.get("sessionToken") ||
    "";

  if (!userId || !sessionToken) {
    return NextResponse.json({ ok: false, error: "Missing credentials." }, { status: 401 });
  }

  const state = await getParticipantIntegrationState(roomId, userId, sessionToken);
  if (!state.ok) {
    return NextResponse.json(state, { status: 401 });
  }
  return NextResponse.json(state);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ roomId: string }> }
) {
  const { roomId } = await context.params;
  let body: { userId?: string; sessionToken?: string } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const userId = body.userId || req.headers.get("x-user-id") || "";
  const sessionToken =
    body.sessionToken || req.headers.get("x-session-token") || "";

  if (!userId || !sessionToken) {
    return NextResponse.json({ ok: false, error: "Missing credentials." }, { status: 401 });
  }

  const result = await launchCricketGameForRoom({
    roomId,
    userId,
    sessionToken,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status || 400 }
    );
  }

  return NextResponse.json(result);
}
