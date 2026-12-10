import assert from "node:assert/strict";
import { getRoomManager } from "../src/lib/multiplayer/room-manager";

function main() {
  const rm = getRoomManager();

  // 1. Verify Mega Auction starts strictly at Set 01 LEG-IND (Indian Legends)
  const megaCreated = rm.createRoom("HostMega", "mega");
  assert.equal(megaCreated.ok, true, "Mega room should create");
  if (!megaCreated.ok) return;

  const megaRoomId = megaCreated.snapshot.roomId;
  const hostMegaId = megaCreated.credentials.userId;
  assert.equal(rm.getRoomAuctionType(megaRoomId), "mega");

  const hostSel = rm.selectFranchise(megaRoomId, hostMegaId, "CHE");
  assert.equal(hostSel.ok, true, "Host should select CHE");
  const megaJoin = rm.joinRoom(megaCreated.snapshot.roomCode, "Player2");
  assert.equal(megaJoin.ok, true, "Player2 should join");
  if (megaJoin.ok) {
    rm.selectFranchise(megaRoomId, megaJoin.credentials.userId, "MUM");
    rm.setReady(megaRoomId, megaJoin.credentials.userId, true);
  }
  rm.setReady(megaRoomId, hostMegaId, true);
  rm.autoFillBots(megaRoomId, hostMegaId);

  const startMega = rm.startAuction(megaRoomId, hostMegaId);
  assert.equal(startMega.ok, true, `Mega auction should start: ${!startMega.ok ? startMega.error : ""}`);

  const snapMega = rm.getRoomByCodeOrId(megaRoomId);
  assert.ok(snapMega);
  assert.equal(snapMega.auctionType, "mega");
  assert.equal(snapMega.activeSetNo, 1, "Mega auction must start on Set 01");
  assert.equal(snapMega.activeSetCode, "LEG-IND", "First active set must be LEG-IND");
  assert.equal(snapMega.nextSetNo, 2, "Next set must be Set 02");
  assert.equal(snapMega.nextSetCode, "LEG-OVS", "Next set must be LEG-OVS");
  assert.deepEqual(snapMega.completedSetNos, []);
  console.log("PASS: Mega Auction starts on Set 01 LEG-IND with Set 02 LEG-OVS queued next.");

  // 2. Verify Normal Auction remains completely separated
  const normCreated = rm.createRoom("HostNorm", "normal");
  assert.equal(normCreated.ok, true);
  if (!normCreated.ok) return;
  const normRoomId = normCreated.snapshot.roomId;
  const hostNormId = normCreated.credentials.userId;
  assert.equal(rm.getRoomAuctionType(normRoomId), "normal");

  rm.selectFranchise(normRoomId, hostNormId, "CHE");
  const normJoin = rm.joinRoom(normCreated.snapshot.roomCode, "Player2N");
  if (normJoin.ok) {
    rm.selectFranchise(normRoomId, normJoin.credentials.userId, "MUM");
    rm.setReady(normRoomId, normJoin.credentials.userId, true);
  }
  rm.setReady(normRoomId, hostNormId, true);
  rm.autoFillBots(normRoomId, hostNormId);
  const startNorm = rm.startAuction(normRoomId, hostNormId);
  assert.equal(startNorm.ok, true);

  const snapNorm = rm.getRoomByCodeOrId(normRoomId);
  assert.ok(snapNorm);
  assert.equal(snapNorm.auctionType, "normal");
  assert.equal(snapNorm.activeSetNo, 1);
  assert.equal(snapNorm.activeSetCode, "BA1");
  console.log("PASS: Normal Auction remains isolated on Set 01 BA1.");
}

main();
process.exit(0);
