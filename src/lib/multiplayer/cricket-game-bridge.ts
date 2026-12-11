import crypto from "crypto";
import { loadIplDataset } from "../data-loader";
import { loadMegaAuctionDataset } from "../mega-auction-loader";
import { getPlayerIntelligence } from "../player-intelligence";
import { normalizeTeamCode } from "../team-config";
import type { PublicRoomSnapshot } from "./types";
import { persistFinalResultsIfCompleted } from "./results-store";
import { getRoomDatabase, type StoredRoomRecord } from "./room-db";

const inFlightLaunchLocks = new Map<string, Promise<any>>();

export function getCricketGameConfig() {
  const apiUrl = (
    process.env.CRICKET_GAME_API_URL ||
    process.env.CRICKET_GAME_URL ||
    "http://localhost:5000"
  ).replace(/\/+$/, "");

  const publicUrl = (
    process.env.CRICKET_GAME_PUBLIC_URL ||
    process.env.NEXT_PUBLIC_CRICKET_GAME_URL ||
    process.env.CRICKET_GAME_URL ||
    "http://localhost:5000"
  ).replace(/\/+$/, "");

  const apiKey = process.env.AUCTION_IMPORT_API_KEY || "dev-auction-import-secret-key";

  return { apiUrl, publicUrl, apiKey };
}

async function queryRemoteHandoffStatus(apiUrl: string, apiKey: string, auctionRoomId: string) {
  try {
    const res = await fetch(
      `${apiUrl}/api/auction/handoff-status/${encodeURIComponent(auctionRoomId)}`,
      {
        method: "GET",
        headers: { "x-auction-api-key": apiKey },
        signal: AbortSignal.timeout(15000),
      }
    );
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (data?.ok && data?.launched && data?.leagueId) {
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

function getSocketIo(): any | null {
  return (globalThis as any).__iplAuctionSocketIo || null;
}

export function emitCricketGameInvitesForRoom(roomId: string) {
  const io = getSocketIo();
  if (!io) return;

  const db = getRoomDatabase();
  const integration = db.getGameIntegration(roomId);
  if (!integration || integration.importStatus !== "COMPLETED") return;

  const invites = db.getGameInvites(roomId);
  io.to(roomId).emit("cricket_game:created", {
    roomId,
    leagueId: integration.cricketLeagueId,
    roomCode: integration.cricketRoomCode,
  });

  for (const inv of invites) {
    io.to(`user:${roomId}:${inv.auctionUserId}`).emit("cricket_game:invitation", {
      roomId,
      leagueId: integration.cricketLeagueId,
      franchiseId: inv.franchiseId,
      inviteToken: inv.inviteToken,
      joinUrl: inv.joinUrl,
      title: "🏏 The IPL Cricket Season is ready!",
      message:
        "Your auction is complete. Your franchise squad has been imported successfully. Join your friends and continue the IPL season.",
    });
  }
}

export function emitCricketGameInviteToUser(roomId: string, userId: string) {
  const io = getSocketIo();
  if (!io) return;

  const db = getRoomDatabase();
  const integration = db.getGameIntegration(roomId);
  if (!integration || integration.importStatus !== "COMPLETED") return;

  const invites = db.getGameInvites(roomId);
  const inv = invites.find((i) => i.auctionUserId === userId);
  if (!inv) return;

  io.to(`user:${roomId}:${userId}`).emit("cricket_game:invitation", {
    roomId,
    leagueId: integration.cricketLeagueId,
    franchiseId: inv.franchiseId,
    inviteToken: inv.inviteToken,
    joinUrl: inv.joinUrl,
    title: "🏏 The IPL Cricket Season is ready!",
    message:
      "Your auction is complete. Your franchise squad has been imported successfully. Join your friends and continue the IPL season.",
  });
}

function loadStoredRoom(roomId: string): StoredRoomRecord | null {
  const db = getRoomDatabase();
  const all = db.loadAllRooms();
  return all.find((r) => r.roomId === roomId) ?? null;
}

export async function getParticipantIntegrationState(
  roomId: string,
  userId: string,
  sessionToken: string
) {
  const room = loadStoredRoom(roomId);
  if (!room) {
    return { ok: false as const, error: "Auction room not found." };
  }
  const participant = room.participants.find(
    (p) => p.userId === userId && p.sessionToken === sessionToken
  );
  if (!participant) {
    return { ok: false as const, error: "Unauthorized room session." };
  }

  const db = getRoomDatabase();
  let integration = db.getGameIntegration(roomId);
  if (!integration || integration.importStatus !== "COMPLETED") {
    // Check if the host already completed league creation on IPL Simulator via pending-handoff
    const { apiUrl, publicUrl, apiKey } = getCricketGameConfig();
    const remote = await queryRemoteHandoffStatus(apiUrl, apiKey, roomId);
    if (remote && remote.leagueId) {
      db.saveGameIntegration({
        id: remote.integrationId || `agi_${crypto.randomUUID()}`,
        auctionRoomId: room.roomId,
        roomCode: remote.roomCode || room.roomCode,
        cricketLeagueId: remote.leagueId,
        cricketRoomCode: remote.roomCode || room.roomCode,
        hostUserId: room.hostUserId,
        importStatus: "COMPLETED",
        dataVersion: "1.0",
      });
      const now = Date.now();
      const inviteRecords = (remote.participantInvites || []).map((inv: any) => ({
        id: `inv_${crypto.randomUUID()}`,
        auctionRoomId: room.roomId,
        auctionUserId: inv.auctionUserId,
        displayName: inv.displayName,
        franchiseId: inv.franchiseCode,
        inviteToken: inv.inviteToken,
        joinUrl: `${publicUrl}/auction-join/${inv.inviteToken}`,
        notifiedAt: now,
      }));
      if (inviteRecords.length > 0) {
        db.saveGameInvites(inviteRecords);
      }
      emitCricketGameInvitesForRoom(room.roomId);
      integration = db.getGameIntegration(roomId);
    }
  }

  if (!integration || integration.importStatus !== "COMPLETED") {
    return { ok: true as const, launched: false as const, integration: null, invite: null };
  }

  const invites = db.getGameInvites(roomId);
  const myInvite = invites.find((i) => i.auctionUserId === userId) || null;
  return {
    ok: true as const,
    launched: true as const,
    integration,
    invite: myInvite,
    invitesCount: invites.length,
  };
}

export async function launchCricketGameForRoom(params: {
  roomId: string;
  userId: string;
  sessionToken: string;
}) {
  const lockKey = `mp:${params.roomId}:${params.userId}`;
  const inFlight = inFlightLaunchLocks.get(lockKey);
  if (inFlight) return inFlight;

  const task = launchCricketGameForRoomImpl(params).finally(() => {
    inFlightLaunchLocks.delete(lockKey);
  });
  inFlightLaunchLocks.set(lockKey, task);
  return task;
}

async function launchCricketGameForRoomImpl(params: {
  roomId: string;
  userId: string;
  sessionToken: string;
}) {
  const room = loadStoredRoom(params.roomId);
  if (!room) {
    return { ok: false as const, status: 404, error: "Auction room not found." };
  }

  const participant = room.participants.find(
    (p) => p.userId === params.userId && p.sessionToken === params.sessionToken
  );
  if (!participant) {
    return { ok: false as const, status: 401, error: "Unauthorized room session." };
  }

  if (room.status !== "COMPLETED") {
    return {
      ok: false as const,
      status: 400,
      error: "Auction is not completed yet. Complete the auction before launching the Cricket Game.",
    };
  }

  const db = getRoomDatabase();
  const existing = db.getGameIntegration(room.roomId);
  if (existing && existing.importStatus === "COMPLETED") {
    const invites = db.getGameInvites(room.roomId);
    const myInvite = invites.find((i) => i.auctionUserId === params.userId) || null;
    // Re-notify all participants idempotently
    emitCricketGameInvitesForRoom(room.roomId);
    return {
      ok: true as const,
      idempotent: true,
      leagueId: existing.cricketLeagueId,
      roomCode: existing.cricketRoomCode,
      joinUrl: myInvite?.joinUrl || null,
      myInvite,
      invitesCount: invites.length,
    };
  }

  if (room.hostUserId !== params.userId) {
    return {
      ok: false as const,
      status: 403,
      error: "Only the auction host can launch the Cricket Game league.",
    };
  }

  const results = persistFinalResultsIfCompleted(room);
  if (!results) {
    return {
      ok: false as const,
      status: 400,
      error: "Final auction results could not be verified.",
    };
  }

  const franchiseList = Object.values(results.franchises);
  if (franchiseList.length !== 10) {
    return {
      ok: false as const,
      status: 400,
      error: `Expected 10 franchises, found ${franchiseList.length}.`,
    };
  }

  const roomAuctionType = room.auctionType === "mega" ? "mega" : "normal";
  const dataset = roomAuctionType === "mega" ? loadMegaAuctionDataset() : loadIplDataset();
  const auctionPoolById = new Map(dataset.finalAuctionList.map((p) => [p.id, p]));

  const humanParticipants = room.participants
    .filter((p) => Boolean(p.franchiseId))
    .map((p) => ({
      auctionUserId: p.userId,
      displayName: p.displayName,
      franchiseCode: normalizeTeamCode(p.franchiseId!),
      isHost: p.isHost,
    }));

  const humanFranchiseCodes = new Set(humanParticipants.map((p) => p.franchiseCode));
  const bots = franchiseList
    .map((fr) => normalizeTeamCode(fr.franchise.shortName))
    .filter((code) => !humanFranchiseCodes.has(code))
    .map((code) => ({ franchiseCode: code }));

  const franchisesPayload = franchiseList.map((fr) => {
    const code = normalizeTeamCode(fr.franchise.shortName);
    const retainedPlayers = fr.retained.map((r) => {
      const intel = getPlayerIntelligence(r.id);
      return {
        id: r.id,
        name: r.name,
        role: r.role || "Batter",
        nationality: r.nationality || "India",
        isOverseas: Boolean(r.isOverseas),
        priceCr: r.salaryCr,
        purchaseType: "RETAINED" as const,
        battingHand: null,
        bowlingStyle: null,
        age: null,
        photoPath: r.photoPath || null,
        ovr: intel?.ovr ?? null,
        primaryTrait: intel?.primaryTrait ?? null,
        secondaryTrait: intel?.secondaryTrait ?? null,
        weakness: intel?.weakness ?? null,
        originalSourceData: r as unknown as Record<string, unknown>,
      };
    });

    const purchasedPlayers = fr.purchased.map((p) => {
      const poolMeta = auctionPoolById.get(p.id);
      const intel = getPlayerIntelligence(p.id);
      const rawAge = (p as any).age ?? poolMeta?.age ?? null;
      return {
        id: p.id,
        name: p.name,
        role: p.role || poolMeta?.role || "Batter",
        secondaryRole: (p as any).secondaryRole ?? poolMeta?.secondaryRole ?? null,
        nationality: p.nationality || poolMeta?.country || "India",
        isOverseas: Boolean(p.isOverseas),
        priceCr: p.soldPriceCr,
        purchaseType: "PURCHASED" as const,
        battingHand: (p as any).battingHand ?? poolMeta?.battingHand ?? null,
        bowlingStyle: (p as any).bowlingStyle ?? poolMeta?.bowlingStyle ?? null,
        bowlingArm: (p as any).bowlingArm ?? poolMeta?.bowlingArm ?? null,
        age: typeof rawAge === "number" && Number.isFinite(rawAge) ? rawAge : null,
        photoPath: p.photoPath || poolMeta?.photoPath || null,
        ovr: (p as any).ovr ?? poolMeta?.ovr ?? intel?.ovr ?? null,
        primaryTrait: (p as any).primaryTrait ?? poolMeta?.primaryTrait ?? intel?.primaryTrait ?? null,
        secondaryTrait: (p as any).secondaryTrait ?? poolMeta?.secondaryTrait ?? intel?.secondaryTrait ?? null,
        weakness: (p as any).weakness ?? poolMeta?.weakness ?? intel?.weakness ?? null,
        isLegend: Boolean((p as any).isLegend ?? poolMeta?.isLegend),
        legendOrigin: (p as any).legendOrigin ?? poolMeta?.legendOrigin ?? null,
        originalSourceData: p as unknown as Record<string, unknown>,
      };
    });

    return {
      franchiseCode: code,
      name: fr.franchise.name,
      purseTotalCr: fr.purseTotalCr,
      purseSpentCr: fr.purseSpentCr,
      purseRemainingCr: fr.purseRemainingCr,
      squadSize: fr.squadSize,
      overseasCount: fr.overseasCount,
      players: [...retainedPlayers, ...purchasedPlayers],
    };
  });

  const { apiUrl, publicUrl, apiKey } = getCricketGameConfig();
  if (process.env.NODE_ENV === "production" && apiUrl.includes("localhost")) {
    return {
      ok: false as const,
      status: 500,
      error:
        "IPL Simulator production URL is not configured. Set CRICKET_GAME_API_URL and CRICKET_GAME_PUBLIC_URL on the Auction server.",
    };
  }

  // Check destination status first in case a previous timed-out request already succeeded
  let responseData: any = await queryRemoteHandoffStatus(apiUrl, apiKey, room.roomId);
  if (!responseData) {
    try {
      const res = await fetch(`${apiUrl}/api/auction/pending-handoff`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-auction-api-key": apiKey,
          "Idempotency-Key": room.roomId,
        },
        signal: AbortSignal.timeout(90000),
        body: JSON.stringify({
          auctionRoomId: room.roomId,
          auctionResultId: results.auctionId,
          roomCode: room.roomCode,
          seasonName: "TATA IPL 2027",
          auctionType: roomAuctionType,
          auctionMode: "multiplayer",
          dataVersion: "1.0",
          hostUserId: room.hostUserId,
          participants: humanParticipants,
          bots,
          franchises: franchisesPayload,
        }),
      });

      responseData = await res.json().catch(() => ({}));
      if (!res.ok || !responseData?.ok) {
        const errMsg = responseData?.error || `Cricket Game returned HTTP ${res.status}`;
        db.saveGameIntegration({
          id: existing?.id || `agi_${crypto.randomUUID()}`,
          auctionRoomId: room.roomId,
          roomCode: room.roomCode,
          cricketLeagueId: "",
          cricketRoomCode: "",
          hostUserId: room.hostUserId,
          importStatus: "FAILED",
          errorMessage: errMsg,
        });
        return { ok: false as const, status: 502, error: errMsg };
      }

      if (!responseData.alreadyCreated && responseData.pendingToken) {
        return {
          ok: true as const,
          idempotent: false,
          pending: true,
          pendingToken: responseData.pendingToken as string,
          joinUrl: `${publicUrl}/auction-import/${responseData.pendingToken}`,
          leagueId: null,
          roomCode: room.roomCode,
          myInvite: null,
          invitesCount: 0,
        };
      }
    } catch (err: any) {
      // Recover if IPL Game completed creation right as the connection timed out
      const recovered = await queryRemoteHandoffStatus(apiUrl, apiKey, room.roomId);
      if (recovered) {
        responseData = recovered;
      } else {
        const errMsg = `Cricket Game server is unavailable (${apiUrl}): ${err?.message || "Connection failed"}`;
        db.saveGameIntegration({
          id: existing?.id || `agi_${crypto.randomUUID()}`,
          auctionRoomId: room.roomId,
          roomCode: room.roomCode,
          cricketLeagueId: "",
          cricketRoomCode: "",
          hostUserId: room.hostUserId,
          importStatus: "FAILED",
          errorMessage: errMsg,
        });
        return { ok: false as const, status: 503, error: errMsg };
      }
    }
  }

  db.saveGameIntegration({
    id: responseData.integrationId || `agi_${crypto.randomUUID()}`,
    auctionRoomId: room.roomId,
    roomCode: room.roomCode,
    cricketLeagueId: responseData.leagueId,
    cricketRoomCode: responseData.roomCode,
    hostUserId: room.hostUserId,
    importStatus: "COMPLETED",
    dataVersion: "1.0",
  });

  const now = Date.now();
  const inviteRecords = (responseData.participantInvites || []).map((inv: any) => ({
    id: `inv_${crypto.randomUUID()}`,
    auctionRoomId: room.roomId,
    auctionUserId: inv.auctionUserId,
    displayName: inv.displayName,
    franchiseId: inv.franchiseCode,
    inviteToken: inv.inviteToken,
    joinUrl: `${publicUrl}/auction-join/${inv.inviteToken}`,
    notifiedAt: now,
  }));
  db.saveGameInvites(inviteRecords);

  // Emit real-time Socket.IO events to all connected participants
  const io = getSocketIo();
  if (io) {
    io.to(room.roomId).emit("cricket_game:squads_imported", {
      roomId: room.roomId,
      leagueId: responseData.leagueId,
      franchiseCount: 10,
    });
  }
  emitCricketGameInvitesForRoom(room.roomId);

  const myInvite = inviteRecords.find((i: any) => i.auctionUserId === params.userId) || null;
  return {
    ok: true as const,
    idempotent: Boolean(responseData.idempotent),
    leagueId: responseData.leagueId,
    roomCode: responseData.roomCode,
    joinUrl: myInvite?.joinUrl || null,
    myInvite,
    invitesCount: inviteRecords.length,
    missingPlayerReport: responseData.missingPlayerReport || [],
  };
}

export async function launchSoloCricketGameFromSnapshot(params: {
  snapshot: PublicRoomSnapshot;
  humanFranchiseCode?: string;
  displayName?: string;
}) {
  const { snapshot } = params;
  if (!snapshot || snapshot.status !== "COMPLETED") {
    return {
      ok: false as const,
      status: 400,
      error: "Complete the solo auction before creating a league in IPL Game.",
    };
  }

  const runtimeEntries = Object.values(snapshot.runtimeMap || {});
  if (runtimeEntries.length !== 10) {
    return {
      ok: false as const,
      status: 400,
      error: `Expected 10 franchise squads, found ${runtimeEntries.length}.`,
    };
  }

  const humanParticipant = snapshot.participants?.[0];
  const rawHumanCode =
    params.humanFranchiseCode || humanParticipant?.franchiseId || "";
  if (!rawHumanCode) {
    return {
      ok: false as const,
      status: 400,
      error: "Selected human franchise could not be determined from the auction session.",
    };
  }
  const humanCode = normalizeTeamCode(rawHumanCode);
  const humanDisplayName =
    (params.displayName && params.displayName.trim()) ||
    humanParticipant?.displayName ||
    "Solo Captain";

  const snapshotId = snapshot.roomId || `solo-${Date.now()}`;
  const db = getRoomDatabase();
  const existing = db.getGameIntegration(snapshotId);
  if (existing && existing.importStatus === "COMPLETED") {
    const invites = db.getGameInvites(snapshotId);
    const myInvite = invites[0] || null;
    return {
      ok: true as const,
      idempotent: true,
      snapshotId,
      leagueId: existing.cricketLeagueId,
      roomCode: existing.cricketRoomCode,
      joinUrl: myInvite?.joinUrl || null,
      myInvite,
      franchiseCount: 10,
    };
  }

  const soloAuctionType = snapshot.auctionType === "mega" ? "mega" : "normal";
  const dataset = soloAuctionType === "mega" ? loadMegaAuctionDataset() : loadIplDataset();
  const auctionPoolById = new Map(dataset.finalAuctionList.map((p) => [p.id, p]));

  const franchisesPayload = runtimeEntries.map((fr) => {
    const code = normalizeTeamCode(fr.franchise.shortName);
    const retainedPlayers = (fr.retained || []).map((r) => {
      const intel = getPlayerIntelligence(r.id);
      return {
        id: r.id,
        name: r.name,
        role: r.role || "Batter",
        nationality: r.nationality || "India",
        isOverseas: Boolean(r.isOverseas),
        priceCr: r.salaryCr,
        purchaseType: "RETAINED" as const,
        battingHand: null,
        bowlingStyle: null,
        age: null,
        photoPath: r.photoPath || null,
        ovr: intel?.ovr ?? null,
        primaryTrait: intel?.primaryTrait ?? null,
        secondaryTrait: intel?.secondaryTrait ?? null,
        weakness: intel?.weakness ?? null,
        originalSourceData: r as unknown as Record<string, unknown>,
      };
    });

    const purchasedPlayers = (fr.purchased || []).map((p) => {
      const poolMeta = auctionPoolById.get(p.id);
      const intel = getPlayerIntelligence(p.id);
      const rawAge = p.age ?? poolMeta?.age ?? null;
      return {
        id: p.id,
        name: p.name,
        role: p.role || poolMeta?.role || "Batter",
        secondaryRole: p.secondaryRole ?? poolMeta?.secondaryRole ?? null,
        nationality: p.country || poolMeta?.country || "India",
        isOverseas: Boolean(p.isOverseas),
        priceCr: p.soldPriceCr,
        purchaseType: "PURCHASED" as const,
        battingHand: p.battingHand ?? poolMeta?.battingHand ?? null,
        bowlingStyle: p.bowlingStyle ?? poolMeta?.bowlingStyle ?? null,
        bowlingArm: p.bowlingArm ?? poolMeta?.bowlingArm ?? null,
        age: typeof rawAge === "number" && Number.isFinite(rawAge) ? rawAge : null,
        photoPath: p.photoPath || poolMeta?.photoPath || null,
        ovr: p.ovr ?? poolMeta?.ovr ?? intel?.ovr ?? null,
        primaryTrait: p.primaryTrait ?? poolMeta?.primaryTrait ?? intel?.primaryTrait ?? null,
        secondaryTrait: p.secondaryTrait ?? poolMeta?.secondaryTrait ?? intel?.secondaryTrait ?? null,
        weakness: p.weakness ?? poolMeta?.weakness ?? intel?.weakness ?? null,
        isLegend: Boolean(p.isLegend ?? poolMeta?.isLegend),
        legendOrigin: p.legendOrigin ?? poolMeta?.legendOrigin ?? null,
        originalSourceData: p as unknown as Record<string, unknown>,
      };
    });

    return {
      franchiseCode: code,
      name: fr.franchise.name,
      purseTotalCr: fr.franchise.purseTotalCr,
      purseSpentCr: fr.purseSpentCr,
      purseRemainingCr: fr.purseRemainingCr,
      squadSize: fr.totalPlayers,
      overseasCount: fr.overseasCount,
      players: [...retainedPlayers, ...purchasedPlayers],
    };
  });

  const franchiseCodes = new Set(franchisesPayload.map((f) => f.franchiseCode));
  if (!franchiseCodes.has(humanCode)) {
    return {
      ok: false as const,
      status: 400,
      error: `Selected franchise ${humanCode} was not found in the 10 auction squads.`,
    };
  }

  const bots = franchisesPayload
    .map((f) => f.franchiseCode)
    .filter((code) => code !== humanCode)
    .map((code) => ({ franchiseCode: code }));

  const shortRef = snapshotId.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase() || "SOLO";
  const { apiUrl, publicUrl, apiKey } = getCricketGameConfig();
  if (process.env.NODE_ENV === "production" && apiUrl.includes("localhost")) {
    return {
      ok: false as const,
      status: 500,
      error:
        "IPL Simulator production URL is not configured. Set CRICKET_GAME_API_URL and CRICKET_GAME_PUBLIC_URL on the Auction server.",
    };
  }

  // Check destination status first in case a previous timed-out request already succeeded
  let responseData: any = await queryRemoteHandoffStatus(apiUrl, apiKey, snapshotId);
  if (!responseData) {
    try {
      const res = await fetch(`${apiUrl}/api/auction/pending-handoff`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-auction-api-key": apiKey,
          "Idempotency-Key": snapshotId,
        },
        signal: AbortSignal.timeout(90000),
        body: JSON.stringify({
          auctionRoomId: snapshotId,
          auctionResultId: snapshotId,
          snapshotId,
          roomCode: shortRef,
          seasonName: "TATA IPL 2027",
          leagueName: soloAuctionType === "mega" ? "IPL 2027 — Mega Auction League" : "IPL 2027 — Auction League",
          auctionType: soloAuctionType,
          auctionMode: "solo",
          completedAt: new Date().toISOString(),
          selectedHumanFranchise: humanCode,
          dataVersion: "2.0",
          hostUserId: humanParticipant?.userId || "solo-user",
          participants: [
            {
              auctionUserId: humanParticipant?.userId || "solo-user",
              displayName: humanDisplayName,
              franchiseCode: humanCode,
              isHost: true,
            },
          ],
          bots,
          franchises: franchisesPayload,
        }),
      });

      responseData = await res.json().catch(() => ({}));
      if (!res.ok || !responseData?.ok) {
        const errMsg = responseData?.error || `IPL Game returned HTTP ${res.status}`;
        db.saveGameIntegration({
          id: existing?.id || `agi_${crypto.randomUUID()}`,
          auctionRoomId: snapshotId,
          roomCode: shortRef,
          cricketLeagueId: "",
          cricketRoomCode: "",
          hostUserId: humanParticipant?.userId || "solo-user",
          importStatus: "FAILED",
          errorMessage: errMsg,
        });
        return { ok: false as const, status: 502, error: errMsg };
      }

      if (!responseData.alreadyCreated && responseData.pendingToken) {
        return {
          ok: true as const,
          idempotent: false,
          pending: true,
          pendingToken: responseData.pendingToken as string,
          snapshotId,
          leagueId: null,
          leagueMode: "single_player",
          leagueName: "IPL 2027 — Auction League",
          roomCode: shortRef,
          joinUrl: `${publicUrl}/auction-import/${responseData.pendingToken}`,
          myInvite: null,
          franchiseCount: franchisesPayload.length,
          missingPlayerReport: [],
        };
      }
    } catch (err: any) {
      // Recover if IPL Game completed creation right as the connection timed out
      const recovered = await queryRemoteHandoffStatus(apiUrl, apiKey, snapshotId);
      if (recovered) {
        responseData = recovered;
      } else {
        const errMsg = `IPL Game server is unavailable (${apiUrl}): ${err?.message || "Connection failed"}`;
        db.saveGameIntegration({
          id: existing?.id || `agi_${crypto.randomUUID()}`,
          auctionRoomId: snapshotId,
          roomCode: shortRef,
          cricketLeagueId: "",
          cricketRoomCode: "",
          hostUserId: humanParticipant?.userId || "solo-user",
          importStatus: "FAILED",
          errorMessage: errMsg,
        });
        return { ok: false as const, status: 503, error: errMsg };
      }
    }
  }

  db.saveGameIntegration({
    id: responseData.integrationId || `agi_${crypto.randomUUID()}`,
    auctionRoomId: snapshotId,
    roomCode: shortRef,
    cricketLeagueId: responseData.leagueId,
    cricketRoomCode: responseData.roomCode,
    hostUserId: humanParticipant?.userId || "solo-user",
    importStatus: "COMPLETED",
    dataVersion: "2.0",
  });

  const now = Date.now();
  const inviteRecords = (responseData.participantInvites || []).map((inv: any) => ({
    id: `inv_${crypto.randomUUID()}`,
    auctionRoomId: snapshotId,
    auctionUserId: inv.auctionUserId,
    displayName: inv.displayName,
    franchiseId: inv.franchiseCode,
    inviteToken: inv.inviteToken,
    joinUrl: `${publicUrl}/auction-join/${inv.inviteToken}`,
    notifiedAt: now,
  }));
  db.saveGameInvites(inviteRecords);

  const myInvite = inviteRecords[0] || null;
  return {
    ok: true as const,
    idempotent: Boolean(responseData.idempotent),
    snapshotId,
    leagueId: responseData.leagueId,
    leagueMode: responseData.leagueMode || "single_player",
    leagueName: responseData.leagueName || "IPL 2027 — Auction League",
    roomCode: responseData.roomCode,
    joinUrl: myInvite?.joinUrl || null,
    myInvite,
    franchiseCount: franchisesPayload.length,
    missingPlayerReport: responseData.missingPlayerReport || [],
  };
}
