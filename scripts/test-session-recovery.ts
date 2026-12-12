import fs from "fs";
import os from "os";
import path from "path";
import assert from "assert";
import { getSoloSessionDb } from "../src/lib/solo-session-db";
import { getRoomManager } from "../src/lib/multiplayer/room-manager";
import { loadMegaAuctionDataset } from "../src/lib/mega-auction-loader";
import { loadIplDataset } from "../src/lib/data-loader";

const tmpDb = path.join(os.tmpdir(), `auction_recovery_test_${Date.now()}.db`);
const db = getSoloSessionDb(tmpDb);

const megaDs = loadMegaAuctionDataset();
const normDs = loadIplDataset();

const normSession = {
  sessionId: "solo_norm_test_1",
  auctionType: "normal" as const,
  teamId: "MI",
  createdAt: Date.now() - 5000,
  updatedAt: Date.now() - 5000,
  auctionStarted: true,
  round: "initial" as const,
  queueIds: normDs.finalAuctionList.slice(0, 20).map((p) => p.id),
  currentIndex: 3,
  purchased: [
    {
      playerId: normDs.finalAuctionList[0].id,
      teamId: "MI",
      priceCr: 5,
      round: "initial" as const,
    },
  ],
  unsoldIds: [],
};

const megaSession = {
  sessionId: "solo_mega_test_1",
  auctionType: "mega" as const,
  teamId: "CSK",
  createdAt: Date.now(),
  updatedAt: Date.now(),
  auctionStarted: true,
  round: "initial" as const,
  queueIds: megaDs.finalAuctionList.slice(0, 30).map((p) => p.id),
  currentIndex: 5,
  purchased: [
    {
      playerId: "legend-ms-dhoni",
      teamId: "CSK",
      priceCr: 12,
      round: "initial" as const,
    },
  ],
  unsoldIds: [],
};

// Test A & B & C: Persist both Normal & Mega and verify independent retrieval
const rNorm = db.saveSession(normSession);
assert(rNorm.ok && rNorm.record?.auctionMode === "normal");
const rMega = db.saveSession(megaSession);
assert(rMega.ok && rMega.record?.auctionMode === "mega");

const fetchedMega = db.getSession("solo_mega_test_1");
const fetchedNorm = db.getSession("solo_norm_test_1");
assert.strictEqual(fetchedMega?.auctionMode, "mega");
assert.strictEqual(fetchedMega?.state.currentIndex, 5);
assert.strictEqual(fetchedMega?.state.purchased[0].playerId, "legend-ms-dhoni");
assert.strictEqual(fetchedNorm?.auctionMode, "normal");
assert.strictEqual(fetchedNorm?.state.currentIndex, 3);

// Test: Prevent cross-mode overwrite
const crossOverwrite = db.saveSession({ ...megaSession, auctionType: "normal" });
assert.strictEqual(crossOverwrite.ok, false);
assert.strictEqual(crossOverwrite.modeMismatch, true);

// Test F: Concurrent stale write rejection
const update1 = db.saveSession({ ...megaSession, currentIndex: 6 }, { expectedVersion: 1 });
assert.strictEqual(update1.ok, true);
assert.strictEqual(update1.record?.version, 2);
const staleWrite = db.saveSession({ ...megaSession, currentIndex: 4 }, { expectedVersion: 1 });
assert.strictEqual(staleWrite.ok, false);
assert.strictEqual(staleWrite.conflict, true);
assert.strictEqual(db.getSession("solo_mega_test_1")?.state.currentIndex, 6);

// Test G: Complete Mega & create fresh Normal without inheriting state
db.updateStatus("solo_mega_test_1", "completed");
const freshNorm = db.saveSession({
  ...normSession,
  sessionId: "solo_norm_fresh_2",
  currentIndex: 0,
  purchased: [],
});
assert.strictEqual(freshNorm.ok, true);
assert.strictEqual(freshNorm.record?.state.purchased.length, 0);
assert.strictEqual(db.getSession("solo_mega_test_1")?.auctionStatus, "completed");

// Test E: Multiplayer Mega room mode persistence & recovery
const rm = getRoomManager();
const mpMega = rm.createRoom("TestHost", "mega");
assert(mpMega.ok);
assert.strictEqual(rm.getRoomAuctionType(mpMega.credentials.roomId), "mega");
assert.strictEqual(mpMega.snapshot.auctionType, "mega");

console.log("ALL TESTS A-G PASSED");
try {
  fs.unlinkSync(tmpDb);
  fs.unlinkSync(`${tmpDb}-wal`);
  fs.unlinkSync(`${tmpDb}-shm`);
} catch {
  // Ignore temp cleanup errors
}
process.exit(0);
