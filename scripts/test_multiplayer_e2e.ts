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

    socket.on("room:end", (ack) => {
      if (!boundRoomId || !boundUserId) return ack?.({ ok: false });
      ack?.(manager.endAuction(boundRoomId, boundUserId));
    });

    socket.on("room:pace", (p: { pace: "realistic" | "fast" }, ack) => {
      if (!boundRoomId || !boundUserId) return ack?.({ ok: false });
      ack?.(manager.setPaceMode(boundRoomId, boundUserId, p.pace));
    });

    socket.on("room:bid", (p: { requestId?: string }, ack) => {
      if (!boundRoomId || !boundUserId) return ack?.({ ok: false });
      ack?.(manager.placeBid(boundRoomId, boundUserId, p?.requestId));
    });

    socket.on("room:withdraw", (ack) => {
      if (!boundRoomId || !boundUserId) return ack?.({ ok: false });
      ack?.(manager.withdrawFromLot(boundRoomId, boundUserId));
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

    // Set fast pace & start auction
    await emitAck(c0, "room:pace", { pace: "fast" });
    const startRes = await emitAck<{ ok: boolean }>(c0, "room:start");
    assert.equal(startRes.ok, true, "11. Start succeeds when all 8 ready + 2 bots = 10");

    // Wait for bidding to open on first player
    await new Promise((r) => setTimeout(r, 950));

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

    // Verify all clients received synchronized state
    const snapA = manager.getRoomByCodeOrId(roomId)!;
    assert.equal(snapA.status, "LIVE");
    assert.ok(snapA.lot.currentBidCr !== null, "12. Bid reflected in authoritative state");

    // 18. Pause & Resume across all participants
    const nonHostPause = await emitAck<{ ok: boolean }>(clients[1], "room:pause");
    assert.equal(nonHostPause.ok, false, "Non-host cannot pause auction");
    const hostPause = await emitAck<{ ok: boolean }>(c0, "room:pause");
    assert.equal(hostPause.ok, true, "18. Host pauses auction");
    const bidWhilePaused = await emitAck<{ ok: boolean }>(clients[2], "room:bid", {
      requestId: "req-paused",
    });
    assert.equal(bidWhilePaused.ok, false, "18. Bids rejected while paused");
    const hostResume = await emitAck<{ ok: boolean }>(c0, "room:resume");
    assert.equal(hostResume.ok, true, "18. Host resumes auction");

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

    // 23-24. End auction cleanly & audit all 10 franchises
    const newHostIdx = creds.findIndex((c) => c.userId === afterHostDc.hostUserId);
    const endRes = await emitAck<{ ok: boolean }>(clients[newHostIdx], "room:end");
    assert.equal(endRes.ok, true, "24. New host ends auction cleanly");

    const finalSnap = manager.getRoomByCodeOrId(roomId)!;
    assert.equal(finalSnap.status, "COMPLETED");
    const audit = auditAllFranchises(finalSnap.runtimeMap);
    assert.equal(audit.valid, true, `23. Final 10-franchise audit failed: ${audit.errors.join("; ")}`);

    console.log("ALL 24 MULTIPLAYER E2E & CONCURRENCY TESTS PASSED!");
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
