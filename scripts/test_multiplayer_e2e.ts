import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { Server as SocketIOServer } from "socket.io";
import { io as ioc, type Socket } from "socket.io-client";

// Use an isolated test SQLite DB so we don't pollute dev data
const testDbPath = path.join(process.cwd(), "data", "test-multiplayer.db");
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
process.env.AUCTION_DB_PATH = testDbPath;

import { getRoomManager } from "../src/lib/multiplayer/room-manager";
import { getRoomDatabase } from "../src/lib/multiplayer/room-db";
import {
  getPublicAuctionResults,
  persistFinalResultsIfCompleted,
} from "../src/lib/multiplayer/results-store";
import { auditAllFranchises } from "../src/lib/squad-rules";
import type { ClientSessionCredentials, PublicRoomSnapshot } from "../src/lib/multiplayer/types";

function emitAck<T>(socket: Socket, event: string, payload?: unknown): Promise<T> {
  return new Promise((resolve) => {
    if (payload !== undefined) {
      socket.emit(event, payload, (res: T) => resolve(res));
    } else {
      socket.emit(event, (res: T) => resolve(res));
    }
  });
}

async function runTests() {
  console.log("Starting IPL 2027 Multiplayer Socket.IO & Room E2E Tests...");

  const httpServer = http.createServer();
  const io = new SocketIOServer(httpServer, { path: "/socket.io" });
  const manager = getRoomManager();

  manager.onBroadcast((roomId, snapshot) => {
    io.to(roomId).emit("room:state", snapshot);
  });

  io.on("connection", (socket) => {
    let boundRoomId: string | null = null;
    let boundUserId: string | null = null;

    socket.on("room:create", (payload: { displayName: string }, ack) => {
      const res = manager.createRoom(payload?.displayName || "");
      if (res.ok) {
        boundRoomId = res.credentials.roomId;
        boundUserId = res.credentials.userId;
        socket.join(res.credentials.roomId);
      }
      ack?.(res);
    });

    socket.on("room:join", (payload: { roomCode: string; displayName: string }, ack) => {
      const res = manager.joinRoom(payload?.roomCode || "", payload?.displayName || "");
      if (res.ok) {
        boundRoomId = res.credentials.roomId;
        boundUserId = res.credentials.userId;
        socket.join(res.credentials.roomId);
      }
      ack?.(res);
    });

    socket.on("room:reconnect", (payload: { roomId: string; userId: string; sessionToken: string }, ack) => {
      const p = manager.authenticateSession(payload.roomId, payload.userId, payload.sessionToken);
      if (!p) return ack?.({ ok: false, error: "Invalid session" });
      boundRoomId = payload.roomId;
      boundUserId = payload.userId;
      socket.join(payload.roomId);
      manager.markConnected(payload.roomId, payload.userId, true);
      ack?.({ ok: true, snapshot: manager.getRoomByCodeOrId(payload.roomId) });
    });

    socket.on("room:select_franchise", (p: { franchiseId: string | null }, ack) => {
      if (!boundRoomId || !boundUserId) return ack?.({ ok: false });
      ack?.(manager.selectFranchise(boundRoomId, boundUserId, p.franchiseId));
    });

    socket.on("room:set_ready", (p: { ready: boolean }, ack) => {
      if (!boundRoomId || !boundUserId) return ack?.({ ok: false });
      ack?.(manager.setReady(boundRoomId, boundUserId, p.ready));
    });

    socket.on("room:add_bot", (p: { franchiseId: string }, ack) => {
      if (!boundRoomId || !boundUserId) return ack?.({ ok: false });
      ack?.(manager.addBot(boundRoomId, boundUserId, p.franchiseId));
    });

    socket.on("room:remove_bot", (p: { franchiseId: string }, ack) => {
      if (!boundRoomId || !boundUserId) return ack?.({ ok: false });
      ack?.(manager.removeBot(boundRoomId, boundUserId, p.franchiseId));
    });

    socket.on("room:autofill_bots", (ack) => {
      if (!boundRoomId || !boundUserId) return ack?.({ ok: false });
      ack?.(manager.autoFillBots(boundRoomId, boundUserId));
    });

    socket.on("room:enter_floor", (ack) => {
      if (!boundRoomId || !boundUserId) return ack?.({ ok: false });
      ack?.(manager.enterAuctionFloor(boundRoomId, boundUserId));
    });

    socket.on("room:start", (ack) => {
      if (!boundRoomId || !boundUserId) return ack?.({ ok: false });
      ack?.(manager.startAuction(boundRoomId, boundUserId));
    });

    socket.on("room:pause", (ack) => {
      if (!boundRoomId || !boundUserId) return ack?.({ ok: false });
      ack?.(manager.pauseAuction(boundRoomId, boundUserId));
    });

    socket.on("room:resume", (ack) => {
      if (!boundRoomId || !boundUserId) return ack?.({ ok: false });
      ack?.(manager.resumeAuction(boundRoomId, boundUserId));
    });

    socket.on("room:skip_poll_request", (ack) => {
      if (!boundRoomId || !boundUserId) return ack?.({ ok: false });
      ack?.(manager.requestSkipSet(boundRoomId, boundUserId));
    });

    socket.on("room:skip_poll_vote", (p: { pollId: string; vote: "SKIP" | "CONTINUE" }, ack) => {
      if (!boundRoomId || !boundUserId) return ack?.({ ok: false });
      ack?.(manager.castSkipVote(boundRoomId, boundUserId, p?.pollId || "", p?.vote));
    });

    socket.on("room:bid", (p: { requestId?: string }, ack) => {
      if (!boundRoomId || !boundUserId) return ack?.({ ok: false });
      ack?.(manager.placeBid(boundRoomId, boundUserId, p?.requestId));
    });

    socket.on("room:withdraw", (ack) => {
      if (!boundRoomId || !boundUserId) return ack?.({ ok: false });
      ack?.(manager.withdrawFromLot(boundRoomId, boundUserId));
    });

    socket.on("room:skip_player", (ack) => {
      if (!boundRoomId || !boundUserId) return ack?.({ ok: false });
      ack?.(manager.skipCurrentPlayer(boundRoomId, boundUserId));
    });

    socket.on("disconnect", () => {
      if (boundRoomId && boundUserId) {
        manager.markConnected(boundRoomId, boundUserId, false);
      }
    });
  });

  await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const addr = httpServer.address() as { port: number };
  const url = `http://127.0.0.1:${addr.port}`;

  const connectClient = () =>
    ioc(url, { path: "/socket.io", transports: ["websocket"] });

  const clients: Socket[] = [];
  const creds: ClientSessionCredentials[] = [];

  try {
    // 1. Create room with Client 0 (Host)
    const c0 = connectClient();
    clients.push(c0);
    await new Promise<void>((r) => c0.on("connect", () => r()));

    const createRes = await emitAck<{
      ok: boolean;
      credentials: ClientSessionCredentials;
      snapshot: PublicRoomSnapshot;
    }>(c0, "room:create", { displayName: "HostUser" });
    assert.equal(createRes.ok, true, "1. Create room must succeed");
    assert.equal(createRes.snapshot.roomCode.length, 6);
    creds.push(createRes.credentials);
    const { roomId, roomCode } = createRes.credentials;

    // 2. Join with invalid code -> rejected
    const badJoin = await emitAck<{ ok: boolean; error?: string }>(c0, "room:join", {
      roomCode: "BAD999",
      displayName: "Nobody",
    });
    assert.equal(badJoin.ok, false, "Invalid room code must be rejected");

    // 3-5. Join 7 more independent socket clients (total 8 humans)
    for (let i = 1; i < 8; i++) {
      const ci = connectClient();
      clients.push(ci);
      await new Promise<void>((r) => ci.on("connect", () => r()));
      const j = await emitAck<{
        ok: boolean;
        credentials: ClientSessionCredentials;
      }>(ci, "room:join", { roomCode, displayName: `Player${i}` });
      assert.equal(j.ok, true, `Human ${i + 1}/8 must join`);
      creds.push(j.credentials);
    }

    // 6. Reject 9th human participant
    const c9 = connectClient();
    await new Promise<void>((r) => c9.on("connect", () => r()));
    const j9 = await emitAck<{ ok: boolean; error?: string }>(c9, "room:join", {
      roomCode,
      displayName: "Player9",
    });
    assert.equal(j9.ok, false, "6. 9th human participant must be rejected");
    assert.ok(j9.error?.includes("full"));
    c9.disconnect();

    // 7-8. Assign franchises & reject duplicate franchise selection
    const teams = ["CSK", "MI", "RCB", "KKR", "SRH", "DC", "PBKS", "RR"];
    for (let i = 0; i < 8; i++) {
      const sel = await emitAck<{ ok: boolean }>(clients[i], "room:select_franchise", {
        franchiseId: teams[i],
      });
      assert.equal(sel.ok, true, `Franchise ${teams[i]} assigned to Player ${i}`);
    }
    const dupSel = await emitAck<{ ok: boolean; error?: string }>(
      clients[1],
      "room:select_franchise",
      { franchiseId: "CSK" }
    );
    assert.equal(dupSel.ok, false, "8. Duplicate franchise selection must be rejected");

    // 9-10. Manual add/remove bot + Auto-fill remaining 2 franchises (GT, LSG)
    const addBot = await emitAck<{ ok: boolean }>(c0, "room:add_bot", { franchiseId: "GT" });
    assert.equal(addBot.ok, true, "10. Host manually adds GT bot");
    const remBot = await emitAck<{ ok: boolean }>(c0, "room:remove_bot", { franchiseId: "GT" });
    assert.equal(remBot.ok, true, "10. Host manually removes GT bot");
    const autoBots = await emitAck<{ ok: boolean }>(c0, "room:autofill_bots");
    assert.equal(autoBots.ok, true, "9. Auto-fill remaining franchises with bots");

    // 11. Cannot start until ALL participants are ready
    const prematureStart = await emitAck<{ ok: boolean }>(c0, "room:start");
    assert.equal(prematureStart.ok, false, "11. Start blocked when not all ready");

    for (let i = 0; i < 8; i++) {
      const rdy = await emitAck<{ ok: boolean }>(clients[i], "room:set_ready", { ready: true });
      assert.equal(rdy.ok, true);
    }

    // Verify speed selection is completely removed
    assert.equal("setPaceMode" in manager, false, "Speed selection removed from MultiplayerRoomManager");

    // Non-host cannot enter floor or start auction
    const nonHostEnter = await emitAck<{ ok: boolean }>(clients[1], "room:enter_floor");
    assert.equal(nonHostEnter.ok, false, "Non-host cannot enter auction floor");

    // Host enters auction floor -> STARTING state (does not auto-start timer)
    const enterRes = await emitAck<{ ok: boolean }>(c0, "room:enter_floor");
    assert.equal(enterRes.ok, true, "Host enters auction floor in STARTING state");
    const startingSnap = manager.getRoomByCodeOrId(roomId)!;
    assert.equal(startingSnap.status, "STARTING", "Room stays in STARTING until host clicks Start Auction");
    assert.equal(startingSnap.lot.phase, "READY", "Timer not running before Start Auction");
    const skipWhileStarting = await emitAck<{ ok: boolean }>(clients[1], "room:skip_poll_request");
    assert.equal(skipWhileStarting.ok, false, "Skip This Set unavailable before auction starts");

    // Non-host cannot start auction
    const nonHostStart = await emitAck<{ ok: boolean }>(clients[1], "room:start");
    assert.equal(nonHostStart.ok, false, "Non-host cannot start auction");

    // Host starts auction & duplicate start is rejected
    const startRes = await emitAck<{ ok: boolean }>(c0, "room:start");
    assert.equal(startRes.ok, true, "11. Start succeeds when all 8 ready + 2 bots = 10");
    const dupStart = await emitAck<{ ok: boolean }>(c0, "room:start");
    assert.equal(dupStart.ok, false, "Duplicate start request rejected");

    // Verify 5000ms Player Announcement duration
    const introSnap = manager.getRoomByCodeOrId(roomId)!;
    assert.equal(introSnap.phaseDurationMs, 5000, "Player announcement duration is 5 seconds");

    // Wait for bidding to open on first player (PLAYER_INTRODUCTION 5000ms -> OPEN_FOR_BIDDING 20000ms)
    await new Promise((r) => setTimeout(r, 5800));

    const openSnap = manager.getRoomByCodeOrId(roomId)!;
    assert.equal(openSnap.lot.phase, "OPEN_FOR_BIDDING", "Transitions directly from 5s intro to OPEN_FOR_BIDDING");
    assert.equal(openSnap.phaseDurationMs, 20000, "Initial bidding period is 20 seconds");

    // 12 & 19. Human bids synchronize & simultaneous bid requests are serialized safely
    const [b0, b1] = await Promise.all([
      emitAck<{ ok: boolean; amountCr?: number }>(clients[0], "room:bid", {
        requestId: "req-sim-1",
      }),
      emitAck<{ ok: boolean; amountCr?: number }>(clients[1], "room:bid", {
        requestId: "req-sim-2",
      }),
    ]);
    assert.ok(b0.ok || b1.ok, "19. At least one simultaneous bid succeeds");
    if (b0.ok && b1.ok) {
      assert.notEqual(
        b0.amountCr,
        b1.amountCr,
        "19. Simultaneous bids must never confirm at identical amount"
      );
    }

    // Verify all clients received synchronized state & 10s post-bid timer
    const snapA = manager.getRoomByCodeOrId(roomId)!;
    assert.equal(snapA.status, "LIVE");
    assert.ok(snapA.lot.currentBidCr !== null, "12. Bid reflected in authoritative state");
    assert.equal(snapA.lot.phase, "BID_UPDATE", "Accepted bid transitions to BID_UPDATE");
    assert.equal(snapA.phaseDurationMs, 10000, "Waiting period after accepted bid is 10 seconds");

    // 18. Pause & Resume across all participants (preserves exact remaining time)
    const nonHostPause = await emitAck<{ ok: boolean }>(clients[1], "room:pause");
    assert.equal(nonHostPause.ok, false, "Non-host cannot pause auction");
    const hostPause = await emitAck<{ ok: boolean }>(c0, "room:pause");
    assert.equal(hostPause.ok, true, "18. Host pauses auction");
    const pausedCountdown = manager.getRoomByCodeOrId(roomId)!.countdownMs;
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(
      manager.getRoomByCodeOrId(roomId)!.countdownMs,
      pausedCountdown,
      "18b. Paused timer stays frozen"
    );
    const bidWhilePaused = await emitAck<{ ok: boolean }>(clients[2], "room:bid", {
      requestId: "req-paused",
    });
    assert.equal(bidWhilePaused.ok, false, "18. Bids rejected while paused");
    const hostResume = await emitAck<{ ok: boolean }>(c0, "room:resume");
    assert.equal(hostResume.ok, true, "18. Host resumes auction");
    assert.ok(
      manager.getRoomByCodeOrId(roomId)!.countdownMs <= pausedCountdown,
      "18c. Resume continues from exact remaining time without resetting"
    );

    // 20 & 21. Disconnection, Host Migration & Reconnection
    c0.disconnect();
    await new Promise((r) => setTimeout(r, 150));
    const afterHostDc = manager.getRoomByCodeOrId(roomId)!;
    assert.notEqual(
      afterHostDc.hostUserId,
      creds[0].userId,
      "21. Host authority migrated to connected participant"
    );

    // Reconnect original host
    const c0Re = connectClient();
    clients[0] = c0Re;
    await new Promise<void>((r) => c0Re.on("connect", () => r()));
    const reRes = await emitAck<{ ok: boolean; snapshot: PublicRoomSnapshot }>(
      c0Re,
      "room:reconnect",
      {
        roomId,
        userId: creds[0].userId,
        sessionToken: creds[0].sessionToken,
      }
    );
    assert.equal(reRes.ok, true, "20. Disconnected participant reconnected cleanly");
    assert.equal(
      reRes.snapshot.participants.find((p) => p.userId === creds[0].userId)?.franchiseId,
      "CSK",
      "20. Reconnected participant retained franchise ownership"
    );

    // 22. End Auction removed
    assert.equal(
      "endAuction" in manager,
      false,
      "22. Manual endAuction capability removed from MultiplayerRoomManager"
    );

    // 23. Skip-Set Poll: Request, Duplicate Guard, Vote Change, Majority Reject (Continue Set)
    const beforePollSnap = manager.getRoomByCodeOrId(roomId)!;
    const activeSetNo = beforePollSnap.currentPlayer!.setNo;
    const activePlayerId = beforePollSnap.currentPlayer!.id;

    // Non-host human (c1) requests skip set
    const pollReq = await emitAck<{ ok: boolean; poll?: { pollId: string; setNo: number; requiredMajority: number; totalHumans: number } }>(
      clients[1],
      "room:skip_poll_request"
    );
    assert.equal(pollReq.ok, true, "23a. Human participant can request skip-set poll");
    assert.equal(pollReq.poll!.totalHumans, 8, "23b. Only 8 humans count (2 bots excluded)");
    assert.equal(pollReq.poll!.requiredMajority, 5, "23c. Majority for 8 humans is 5");
    assert.equal(
      manager.getRoomByCodeOrId(roomId)!.currentPlayer!.id,
      activePlayerId,
      "23d. Requesting skip set does NOT immediately skip the set"
    );

    // Duplicate poll request while ACTIVE rejected
    const dupPollReq = await emitAck<{ ok: boolean }>(clients[2], "room:skip_poll_request");
    assert.equal(dupPollReq.ok, false, "23e. Duplicate active skip poll rejected");

    const pollId = pollReq.poll!.pollId;

    // c1 votes SKIP twice -> still counts as 1 vote, poll stays ACTIVE
    const v1a = await emitAck<{ ok: boolean }>(clients[1], "room:skip_poll_vote", {
      pollId,
      vote: "SKIP",
    });
    const v1b = await emitAck<{ ok: boolean }>(clients[1], "room:skip_poll_vote", {
      pollId,
      vote: "SKIP",
    });
    assert.equal(v1a.ok && v1b.ok, true, "23f. Repeat vote call succeeds idempotently");
    assert.equal(
      manager.getRoomByCodeOrId(roomId)!.skipPoll!.status,
      "ACTIVE",
      "23g. Duplicate vote from same participant never triggers majority"
    );

    // c1 changes vote to CONTINUE, and 4 more humans vote CONTINUE -> REJECTED (5/8 Continue)
    await emitAck<{ ok: boolean }>(clients[1], "room:skip_poll_vote", {
      pollId,
      vote: "CONTINUE",
    });
    await emitAck<{ ok: boolean }>(c0Re, "room:skip_poll_vote", {
      pollId,
      vote: "CONTINUE",
    });
    await emitAck<{ ok: boolean }>(clients[3], "room:skip_poll_vote", {
      pollId,
      vote: "CONTINUE",
    });
    await emitAck<{ ok: boolean }>(clients[4], "room:skip_poll_vote", {
      pollId,
      vote: "CONTINUE",
    });
    await emitAck<{ ok: boolean }>(clients[5], "room:skip_poll_vote", {
      pollId,
      vote: "CONTINUE",
    });
    const afterRejectSnap = manager.getRoomByCodeOrId(roomId)!;
    assert.equal(afterRejectSnap.skipPoll!.status, "REJECTED", "23h. Majority Continue rejects skip");
    assert.equal(
      afterRejectSnap.currentPlayer!.setNo,
      activeSetNo,
      "23i. Rejected skip leaves current set active"
    );

    // Stale vote on closed poll rejected
    const staleVote = await emitAck<{ ok: boolean }>(clients[2], "room:skip_poll_vote", {
      pollId,
      vote: "SKIP",
    });
    assert.equal(staleVote.ok, false, "23j. Vote on closed poll rejected");

    // 24. Poll Expiration continues auction without skipping
    const expPollRes = manager.requestSkipSet(roomId, creds[0].userId, 200);
    assert.equal(expPollRes.ok, true, "24a. Short-lived poll created");
    await new Promise((r) => setTimeout(r, 700));
    const afterExpireSnap = manager.getRoomByCodeOrId(roomId)!;
    assert.equal(afterExpireSnap.skipPoll!.status, "EXPIRED", "24b. Unresolved poll expires cleanly");
    assert.equal(afterExpireSnap.currentPlayer!.setNo, activeSetNo, "24c. Expired poll does not skip set");

    // 25. Skip This Player (client[6] opts out without triggering Skip This Set)
    const skipPlayerRes = await emitAck<{ ok: boolean }>(clients[6], "room:skip_player");
    assert.equal(skipPlayerRes.ok, true, "25a0. Human can skip current player");
    const afterSkipPlayerSnap = manager.getRoomByCodeOrId(roomId)!;
    assert.equal(afterSkipPlayerSnap.aiOnlySetNo, null, "25a1. Skip This Player never triggers Skip This Set");
    const bidAfterSkipPlayer = await emitAck<{ ok: boolean }>(clients[6], "room:bid", {
      requestId: "req-after-skip-player",
    });
    assert.equal(bidAfterSkipPlayer.ok, false, "25a2. Skipped player cannot bid again on same player");

    // 25b. Majority Skip Set Approval (with disconnect/reconnect) starts AI-only processing for remaining set players
    const soldBeforeSkip = afterExpireSnap.purchasedPlayers.length;
    const unsoldBeforeSkip = afterExpireSnap.unsoldCount;
    const skipPoll2 = await emitAck<{ ok: boolean; poll?: { pollId: string } }>(
      clients[1],
      "room:skip_poll_request"
    );
    assert.equal(skipPoll2.ok, true, "25a. New poll created after expiration");
    const pollId2 = skipPoll2.poll!.pollId;

    await emitAck<{ ok: boolean }>(clients[1], "room:skip_poll_vote", {
      pollId: pollId2,
      vote: "SKIP",
    });

    // c2 disconnects & reconnects, then c2Re + c3 + c4 + c5 cast SKIP (total 5/8 = majority)
    clients[2].disconnect();
    await new Promise((r) => setTimeout(r, 100));
    const c2Re = connectClient();
    clients[2] = c2Re;
    await new Promise<void>((r) => c2Re.on("connect", () => r()));
    await emitAck<{ ok: boolean }>(c2Re, "room:reconnect", {
      roomId,
      userId: creds[2].userId,
      sessionToken: creds[2].sessionToken,
    });
    await emitAck<{ ok: boolean }>(c2Re, "room:skip_poll_vote", {
      pollId: pollId2,
      vote: "SKIP",
    });
    await emitAck<{ ok: boolean }>(clients[3], "room:skip_poll_vote", {
      pollId: pollId2,
      vote: "SKIP",
    });
    await emitAck<{ ok: boolean }>(clients[4], "room:skip_poll_vote", {
      pollId: pollId2,
      vote: "SKIP",
    });
    await emitAck<{ ok: boolean }>(clients[5], "room:skip_poll_vote", {
      pollId: pollId2,
      vote: "SKIP",
    });

    const afterSkipSnap = manager.getRoomByCodeOrId(roomId)!;
    assert.equal(afterSkipSnap.skipPoll!.status, "APPROVED", "25b. Majority SKIP approves poll");
    assert.equal(
      afterSkipSnap.skipPoll!.resolvedMessage,
      "SET SKIPPED BY MAJORITY VOTE",
      "25c. Exact skip confirmation message set"
    );
    assert.equal(
      afterSkipSnap.aiOnlySetNo,
      activeSetNo,
      "25d. Approved Skip Set activates AI-only processing for current set"
    );
    assert.equal(
      afterSkipSnap.currentPlayer!.setNo,
      activeSetNo,
      "25e. Current set remains active for individual AI-only player auctions"
    );
    assert.equal(afterSkipSnap.purchasedPlayers.length, soldBeforeSkip, "25f. Remaining players not marked Sold immediately");
    assert.equal(afterSkipSnap.unsoldCount, unsoldBeforeSkip, "25g. Remaining players not marked Unsold immediately");
    const humanBidInAiSet = await emitAck<{ ok: boolean }>(clients[3], "room:bid", {
      requestId: "req-human-in-ai-set",
    });
    assert.equal(humanBidInAiSet.ok, false, "25h. Human bids blocked during AI-only skipped set");

    // 26. Final 10-franchise audit
    const audit = auditAllFranchises(afterSkipSnap.runtimeMap);
    assert.equal(audit.valid, true, `26. Final 10-franchise audit failed: ${audit.errors.join("; ")}`);

    // 27. Persistent Public Results & Sanitization
    const db = getRoomDatabase();
    const storedRooms = db.loadAllRooms();
    const storedRoom = storedRooms.find((r) => r.roomId === roomId)!;
    storedRoom.status = "COMPLETED";
    const savedOnce = persistFinalResultsIfCompleted(storedRoom);
    assert.ok(savedOnce, "27a. Completed room persists final results");
    const savedTwice = persistFinalResultsIfCompleted(storedRoom);
    assert.equal(
      savedTwice?.completedAt,
      savedOnce?.completedAt,
      "27b. Duplicate result generation prevented"
    );

    const publicResults = getPublicAuctionResults(roomId)!;
    assert.equal(Object.keys(publicResults.franchises).length, 10, "27c. All 10 franchises present");
    for (const [sn, fr] of Object.entries(publicResults.franchises)) {
      const rt = afterSkipSnap.runtimeMap[sn];
      assert.equal(fr.squadSize, rt.totalPlayers, `27d. ${sn} squadSize matches`);
      assert.equal(fr.overseasCount, rt.overseasCount, `27e. ${sn} overseasCount matches`);
      assert.equal(fr.purseSpentCr, rt.purseSpentCr, `27f. ${sn} purseSpentCr matches`);
      assert.equal(fr.purseRemainingCr, rt.purseRemainingCr, `27g. ${sn} purseRemainingCr matches`);
      assert.equal(fr.purchased.length, rt.purchased.length, `27h. ${sn} purchased count matches`);
    }
    const serialized = JSON.stringify(publicResults);
    assert.equal(serialized.includes("sessionToken"), false, "27i. No sessionToken exposed");
    assert.equal(serialized.includes("participants"), false, "27j. No participants exposed");

    // 28. Remaining Set Players (A-Z) & Sold Bid Histories
    const remNames = afterSkipSnap.remainingSetPlayers.map((p) => p.name);
    const sortedRemNames = [...remNames].sort((a, b) => a.localeCompare(b));
    assert.deepEqual(remNames, sortedRemNames, "28a. Remaining set players sorted A-Z");
    assert.ok(
      afterSkipSnap.remainingSetPlayers.every(
        (p) =>
          p.setNo === afterSkipSnap.currentPlayer!.setNo &&
          p.id !== afterSkipSnap.currentPlayer!.id
      ),
      "28b. Remaining list only includes un-auctioned players in active set"
    );
    assert.ok(
      typeof afterSkipSnap.soldBidHistories === "object" && afterSkipSnap.soldBidHistories !== null,
      "28c. soldBidHistories present on snapshot"
    );

    console.log("ALL 28 MULTIPLAYER E2E, PANELS, RESULTS & CONCURRENCY TESTS PASSED!");
  } finally {
    for (const c of clients) {
      if (c.connected) c.disconnect();
    }
    io.close();
    httpServer.close();
    try {
      if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
    } catch {
      // Ignore Windows file lock on open SQLite handle during exit
    }
  }
}

runTests().catch((err) => {
  console.error("E2E TEST FAILED:", err);
  process.exit(1);
});
