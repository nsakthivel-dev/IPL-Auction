import { NextRequest, NextResponse } from "next/server";
import { launchSoloCricketGameFromSnapshot } from "@/lib/multiplayer/cricket-game-bridge";
import { getPublicAuctionResults } from "@/lib/multiplayer/results-store";
import { createInitialLotState } from "@/lib/ai/state-machine";
import type { PublicRoomSnapshot } from "@/lib/multiplayer/types";
import type { FranchiseRuntimeState } from "@/lib/types";
import { normalizeTeamCode } from "@/lib/team-config";

export async function POST(req: NextRequest) {
  let body: {
    snapshot?: PublicRoomSnapshot;
    auctionId?: string;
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

  let snapshot = body.snapshot;
  if (!snapshot && body.auctionId) {
    const results = getPublicAuctionResults(body.auctionId);
    if (!results) {
      return NextResponse.json(
        { ok: false, error: `Auction results not found for ${body.auctionId}.` },
        { status: 404 }
      );
    }
    const humanCode = normalizeTeamCode(body.humanFranchiseCode || "CHE");
    const runtimeMap: Record<string, FranchiseRuntimeState> = {};
    const purchasedPlayers: PublicRoomSnapshot["purchasedPlayers"] = [];

    for (const [code, fr] of Object.entries(results.franchises)) {
      const frPurchased = fr.purchased.map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role as any,
        country: p.nationality,
        isOverseas: p.isOverseas,
        age: 26,
        reservePriceCr: p.soldPriceCr,
        setNo: 1,
        setCode: p.setCode,
        photoPath: p.photoPath,
        soldToTeam: code,
        soldPriceCr: p.soldPriceCr,
        round: "initial" as const,
        soldAt: results.completedAt,
      }));
      purchasedPlayers.push(...(frPurchased as any));
      runtimeMap[code] = {
        franchise: fr.franchise as any,
        retained: fr.retained.map((r) => ({ ...r, teamId: code })) as any,
        purchased: frPurchased as any,
        purseRemainingCr: fr.purseRemainingCr,
        purseSpentCr: fr.purseSpentCr,
        totalPlayers: fr.squadSize,
        overseasCount: fr.overseasCount,
        availableSlots: Math.max(0, 25 - fr.squadSize),
        overseasSlots: Math.max(0, 8 - fr.overseasCount),
        legendCount: 0,
        legends: [],
        roleCounts: fr.roleCounts as any,
      };
    }

    snapshot = {
      roomId: results.auctionId,
      roomCode: results.roomCode || "SOLO",
      auctionType: Object.values(results.franchises).every((f) => f.retained.length === 0)
        ? "mega"
        : "normal",
      hostUserId: "solo-user",
      status: "COMPLETED",
      maxHumans: 1,
      visibility: "PRIVATE",
      paceMode: "realistic",
      participants: [
        {
          userId: "solo-user",
          displayName: body.displayName || "Solo Captain",
          avatar: "🏏",
          franchiseId: humanCode,
          isHost: true,
          isReady: true,
          isConnected: true,
          joinedAt: 0,
        },
      ],
      bots: Object.keys(runtimeMap)
        .filter((c) => c !== humanCode)
        .map((c) => ({ franchiseId: c, addedAt: 0 })),
      chat: [],
      runtimeMap,
      currentPlayer: null,
      totalQueueCount: purchasedPlayers.length,
      currentIndex: purchasedPlayers.length,
      round: "initial",
      lot: createInitialLotState(null),
      lotStatuses: {},
      countdownMs: 0,
      phaseDurationMs: 0,
      purchasedPlayers,
      soldBidHistories: {},
      remainingSetPlayers: [],
      unsoldCount: results.summary.totalUnsold,
      skippedCount: results.summary.totalSkipped,
      notAuctionedCount: results.summary.totalNotAuctioned,
      aiOnlySetNo: null,
      aiOnlySetCode: null,
      aiOnlySetName: null,
      userSkippedTeams: [],
      skipPoll: null,
      feed: [],
      canStart: false,
      startBlockedReason: null,
      createdAt: results.completedAt,
      updatedAt: results.completedAt,
    };
  }

  if (!snapshot) {
    return NextResponse.json(
      { ok: false, error: "Missing completed auction snapshot." },
      { status: 400 }
    );
  }

  const result = await launchSoloCricketGameFromSnapshot({
    snapshot,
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
