import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { MultiplayerRoomManager } from "../src/lib/multiplayer/room-manager";

const testDbPath = path.join(process.cwd(), "data", "test-skip-set.db");
for (const suffix of ["", "-wal", "-shm"]) {
  const p = `${testDbPath}${suffix}`;
  if (fs.existsSync(p)) fs.unlinkSync(p);
}
process.env.MULTIPLAYER_DB_PATH = testDbPath;

async function run() {
  console.log("Running Multiplayer Mega Auction Skip Set verification...");
  const manager = new MultiplayerRoomManager();

  const created = manager.createRoom("HostCaptain", "mega");
  if (!created.ok) throw new Error("Failed to create Mega room");
  const roomId = created.snapshot.roomId;
  const hostId = created.credentials.userId;

  const joined = manager.joinRoom(created.snapshot.roomCode, "PlayerTwo");
  if (!joined.ok) throw new Error(joined.error);
  const p2Id = joined.credentials.userId;

  const sel1 = manager.selectFranchise(roomId, hostId, "CHE");
  assert.equal(sel1.ok, true, `Host selects CHE: ${!sel1.ok ? sel1.error : ""}`);
  const sel2 = manager.selectFranchise(roomId, p2Id, "MUM");
  assert.equal(sel2.ok, true, `PlayerTwo selects MUM: ${!sel2.ok ? sel2.error : ""}`);
  assert.equal(manager.autoFillBots(roomId, hostId).ok, true, "Auto-fill 8 bots");
  assert.equal(manager.setReady(roomId, hostId, true).ok, true, "Host ready");
  assert.equal(manager.setReady(roomId, p2Id, true).ok, true, "PlayerTwo ready");
  assert.equal(manager.enterAuctionFloor(roomId, hostId).ok, true, "Enter floor");
  assert.equal(manager.startAuction(roomId, hostId).ok, true, "Start Mega Auction");

  const snapBefore = manager.getRoomByCodeOrId(roomId)!;
  assert.equal(snapBefore.status, "LIVE", "Room is LIVE");
  assert.equal(snapBefore.auctionType, "mega", "Room is Mega Auction");
  assert.equal(snapBefore.activeSetNo, 1, "Initial active set is Set 1");
  assert.equal(snapBefore.activeSetCode, "LEG-IND", "Initial active set code is LEG-IND");

  // 1. Non-host skip attempt must be rejected
  const nonHostSkip = manager.requestSkipSet(roomId, p2Id);
  assert.equal(nonHostSkip.ok, false, "Non-host cannot skip set");
  assert.equal(
    manager.getRoomByCodeOrId(roomId)!.activeSetNo,
    1,
    "Set remains 1 after rejected non-host skip"
  );

  // 2. Host skips Set 1
  const hostSkip = manager.requestSkipSet(roomId, hostId);
  assert.equal(hostSkip.ok, true, "Host skip succeeds");
  if (hostSkip.ok) {
    assert.equal(hostSkip.skippedImmediately, true, "Host skip executes immediately");
  }

  const snapAfter = manager.getRoomByCodeOrId(roomId)!;
  assert.equal(snapAfter.activeSetNo, 2, "Next configured set (Set 2 LEG-OVS) is now active");
  assert.equal(snapAfter.activeSetCode, "LEG-OVS", "Active set code is LEG-OVS");
  assert.ok(snapAfter.skippedSetNos?.includes(1), "Set 1 is recorded in skippedSetNos");
  assert.ok(
    !snapAfter.completedSetNos?.includes(1),
    "Skipped Set 1 is distinguished from completedSetNos"
  );

  // 3. Rehydration / refresh / reconnect persistence check
  const rehydratedManager = new MultiplayerRoomManager();
  const snapRehydrated = rehydratedManager.getRoomByCodeOrId(roomId)!;
  assert.equal(snapRehydrated.activeSetNo, 2, "Rehydrated activeSetNo is Set 2");
  assert.ok(
    snapRehydrated.skippedSetNos?.includes(1),
    "Rehydrated skippedSetNos preserves Set 1"
  );

  console.log("ALL MULTIPLAYER MEGA AUCTION SKIP SET TESTS PASSED!");
  process.exit(0);
}

run().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
