import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildFranchiseRuntimeMap,
  canFranchiseBid,
  getNextBidAmount,
  roundCr,
} from "../src/lib/auction-engine";
import { simulateIntelligentPlayerAuction } from "../src/lib/ai/bidding-engine";
import {
  auditAllFranchises,
  classifyNationality,
  commitAtomicPurchase,
  validatePurchase,
} from "../src/lib/squad-rules";
import {
  applyUserBid,
  createInitialLotState,
  getFranchiseLotStatuses,
  stepAiAuction,
} from "../src/lib/ai/state-machine";
import {
  buildSetOrderedQueue,
  getActiveSetProgress,
  getSetCatalog,
} from "../src/lib/set-manager";
import {
  activateNewSoloSession,
  createNewSoloSessionId,
  getLatestResumableSoloSession,
  loadSoloSessionById,
  saveSoloSession,
} from "../src/lib/solo-session";
import type { AuctionPlayer, Franchise, PurchasedPlayer, RetainedPlayer } from "../src/lib/types";

const dataDir = path.join(process.cwd(), "data");
const franchises: Franchise[] = JSON.parse(
  fs.readFileSync(path.join(dataDir, "franchises.json"), "utf-8")
);
const retained: RetainedPlayer[] = JSON.parse(
  fs.readFileSync(path.join(dataDir, "retained-players.json"), "utf-8")
);
const auctionList: AuctionPlayer[] = JSON.parse(
  fs.readFileSync(path.join(dataDir, "final-auction-list.json"), "utf-8")
);

console.log("Running Mandatory IPL 2027 Squad & Validation Test Suite...");

const overseasPlayers = auctionList.filter((p) => p.isOverseas && p.reservePriceCr <= 2.0);
const indianPlayers = auctionList.filter((p) => !p.isOverseas && p.reservePriceCr <= 2.0);

// 0. Audit all 10 initial franchises & verify nationality classification
const initMap = buildFranchiseRuntimeMap(franchises, retained, []);
const initAudit = auditAllFranchises(initMap);
assert.equal(initAudit.valid, true, `Initial audit failed: ${initAudit.errors.join("; ")}`);
assert.equal(initMap["CSK"].overseasCount, 6, "CSK starts with 6 overseas");
assert.equal(initMap["CSK"].overseasSlots, 2, "CSK starts with 2 overseas slots");
assert.equal(initMap["CSK"].totalPlayers, 19, "CSK starts with 19 players");

// 1. CSK has 6 overseas and purchases 1 overseas -> allowed (7/8)
let purchased: PurchasedPlayer[] = [];
const c1 = commitAtomicPurchase(franchises, retained, purchased, overseasPlayers[0], "CSK", 1.0, "initial");
assert.equal(c1.ok, true, "Test 1: CSK 6 -> 7 overseas must be allowed");
purchased = c1.purchasedPlayers;
assert.equal(c1.runtimeMap["CSK"].overseasCount, 7);
assert.equal(c1.runtimeMap["CSK"].overseasSlots, 1);

// 2. CSK has 7 overseas and purchases 1 overseas -> allowed, quota becomes 8/8 (0 slots)
const c2 = commitAtomicPurchase(franchises, retained, purchased, overseasPlayers[1], "CSK", 1.0, "initial");
assert.equal(c2.ok, true, "Test 2: CSK 7 -> 8 overseas must be allowed");
purchased = c2.purchasedPlayers;
assert.equal(c2.runtimeMap["CSK"].overseasCount, 8);
assert.equal(c2.runtimeMap["CSK"].overseasSlots, 0);

// 3 & 8 & 12 & 13. CSK has 8 overseas and attempts another overseas purchase -> REJECTED, purse & squad unchanged!
const purseBeforeFail = c2.runtimeMap["CSK"].purseRemainingCr;
const countBeforeFail = c2.runtimeMap["CSK"].totalPlayers;
const c3 = commitAtomicPurchase(franchises, retained, purchased, overseasPlayers[2], "CSK", 1.0, "initial");
assert.equal(c3.ok, false, "Test 3 & 8: CSK at 8/8 overseas must reject another overseas player");
assert.ok(c3.reason?.includes("OVERSEAS QUOTA FULL"), `Expected OVERSEAS QUOTA FULL, got ${c3.reason}`);
assert.equal(c3.auditEntry.status, "INVALID");
assert.equal(c3.runtimeMap["CSK"].purseRemainingCr, purseBeforeFail, "Test 12: Failed purchase must not deduct purse");
assert.equal(c3.runtimeMap["CSK"].totalPlayers, countBeforeFail, "Test 13: Failed purchase must not change squad count");

// 4. CSK has 8 overseas and purchases an Indian player -> allowed
const c4 = commitAtomicPurchase(franchises, retained, purchased, indianPlayers[0], "CSK", 0.5, "initial");
assert.equal(c4.ok, true, "Test 4: CSK at 8/8 overseas can still buy Indian player");
purchased = c4.purchasedPlayers;

// 5 & 6. Fill CSK to 24 -> 25 -> attempt 26th -> REJECTED
let cskFill = c4;
for (let i = 1; i <= 3; i++) {
  cskFill = commitAtomicPurchase(franchises, retained, cskFill.purchasedPlayers, indianPlayers[i], "CSK", 0.3, "initial");
  assert.equal(cskFill.ok, true, `Filling CSK to 25 (step ${i})`);
}
assert.equal(cskFill.runtimeMap["CSK"].totalPlayers, 25, "Test 5: CSK reaches 25/25");
assert.equal(cskFill.runtimeMap["CSK"].availableSlots, 0);

const c6 = commitAtomicPurchase(franchises, retained, cskFill.purchasedPlayers, indianPlayers[4], "CSK", 0.3, "initial");
assert.equal(c6.ok, false, "Test 6: CSK at 25/25 must reject 26th player");
assert.ok(c6.reason?.includes("SQUAD LIMIT REACHED"), `Expected SQUAD LIMIT REACHED, got ${c6.reason}`);

// 7. AI team with full overseas quota (8/8) cannot bid on an overseas player
const aiFullOsMap = { ...initMap, CSK: c2.runtimeMap["CSK"] };
const aiCheck = canFranchiseBid(aiFullOsMap["CSK"], overseasPlayers[3], overseasPlayers[3].reservePriceCr);
assert.equal(aiCheck.allowed, false, "Test 7: AI with 8/8 overseas must be blocked");

// 9 & 10. Sim All across ALL 282 players: never exceeds 25 players, 8 overseas, or negative purse!
let simPurchased: PurchasedPlayer[] = [];
let simMap = buildFranchiseRuntimeMap(franchises, retained, simPurchased);
for (let idx = 0; idx < auctionList.length; idx++) {
  const p = auctionList[idx];
  const res = simulateIntelligentPlayerAuction(simMap, "CSK", p, auctionList.slice(idx + 1));
  if (res.soldToTeam && res.soldPriceCr !== null) {
    const commit = commitAtomicPurchase(franchises, retained, simPurchased, p, res.soldToTeam, res.soldPriceCr, "initial");
    assert.equal(commit.ok, true, `Test 9/10: Sim All produced invalid purchase for ${res.soldToTeam}: ${commit.reason}`);
    simPurchased = commit.purchasedPlayers;
    simMap = commit.runtimeMap;
  }
}
const simAudit = auditAllFranchises(simMap);
assert.equal(simAudit.valid, true, `Test 9/10 Sim All audit failed: ${simAudit.errors.join("; ")}`);

// 11. Two teams attempt to purchase the same player -> only first confirmed, second rejected
const dup1 = commitAtomicPurchase(franchises, retained, [], indianPlayers[0], "MI", 1.0, "initial");
assert.equal(dup1.ok, true);
const dup2 = commitAtomicPurchase(franchises, retained, dup1.purchasedPlayers, indianPlayers[0], "KKR", 1.2, "initial");
assert.equal(dup2.ok, false, "Test 11: Same player cannot be bought by two franchises");
assert.equal(dup2.reason, "PLAYER ALREADY SOLD");

// 14. Confirmed purchase updates every franchise metric consistently
assert.equal(dup1.runtimeMap["MI"].totalPlayers, initMap["MI"].totalPlayers + 1);
assert.equal(dup1.runtimeMap["MI"].purseRemainingCr, roundCr(initMap["MI"].purseRemainingCr - 1.0));

// 15. Trades (e.g. Jack Edwards (T) in CSK) are counted once, never double-counted
const jackCount = initMap["CSK"].retained.filter((p) => p.id === "jack-edwards").length;
assert.equal(jackCount, 1, "Test 15: Traded player counted exactly once");

// Nationality verification blocks unverified records
const badNat = validatePurchase(initMap["CSK"], { ...indianPlayers[0], country: "" }, 0.3);
assert.equal(badNat.allowed, false);
assert.equal(badNat.reason, "UNVERIFIED NATIONALITY");
assert.equal(classifyNationality("India").isOverseas, false);
assert.equal(classifyNationality("Australia").isOverseas, true);

// State machine & bid increments sanity
let lot = createInitialLotState(indianPlayers[0]);
lot.phase = "OPEN_FOR_BIDDING";
const ub = applyUserBid(lot, initMap["CSK"], "CSK");
assert.equal(ub.ok, true);
if (ub.ok) {
  const aiStep = stepAiAuction(ub.nextLot, initMap, "CSK", auctionList.slice(1));
  assert.ok(aiStep);
}
const statuses = getFranchiseLotStatuses(
  { ...initMap, CSK: c2.runtimeMap["CSK"] },
  "MI",
  overseasPlayers[3],
  null,
  null,
  {},
  new Set()
);
assert.equal(statuses["CSK"].status, "INELIGIBLE");
assert.ok(statuses["CSK"].reason?.includes("OVERSEAS QUOTA FULL"));
assert.equal(getNextBidAmount(0.5, 0.3), 0.55);

// 16. Official Set Management: all 282 players accounted for, no duplicates, sets never mixed
const orderedQueue = buildSetOrderedQueue(auctionList);
assert.equal(orderedQueue.length, auctionList.length, "All 282 registered players must be in queue");
assert.equal(new Set(orderedQueue.map((p) => p.id)).size, auctionList.length, "No duplicate players allowed");
for (let i = 1; i < orderedQueue.length; i++) {
  assert.ok(
    orderedQueue[i].setNo >= orderedQueue[i - 1].setNo,
    `Set order violated at index ${i}: set ${orderedQueue[i].setNo} after ${orderedQueue[i - 1].setNo}`
  );
}
const catalog = getSetCatalog(orderedQueue);
assert.ok(catalog.length >= 37, `Expected >= 37 sets, got ${catalog.length}`);
const firstSetProg = getActiveSetProgress(orderedQueue, 0);
assert.equal(firstSetProg?.setNo, 1);

// 17. Start & Pause guards: applyUserBid blocks bids when not started or when paused
const blockedNotStarted = applyUserBid(lot, initMap["CSK"], "CSK", { auctionStarted: false });
assert.equal(blockedNotStarted.ok, false);
const blockedPaused = applyUserBid(lot, initMap["CSK"], "CSK", { auctionStarted: true, isPaused: true });
assert.equal(blockedPaused.ok, false);

// 18. Dynamic pricing & competition diversity across full 282-player simulation:
//     Some players sell at base price, some have competitive bidding, some go unsold
let basePriceSales = 0;
let competitiveSales = 0;
let unsoldCount = 0;
let divPurchased: PurchasedPlayer[] = [];
let divMap = buildFranchiseRuntimeMap(franchises, retained, divPurchased);
for (let idx = 0; idx < orderedQueue.length; idx++) {
  const p = orderedQueue[idx];
  const res = simulateIntelligentPlayerAuction(divMap, null, p, orderedQueue.slice(idx + 1));
  if (res.soldToTeam && res.soldPriceCr !== null) {
    const commit = commitAtomicPurchase(franchises, retained, divPurchased, p, res.soldToTeam, res.soldPriceCr, "initial");
    assert.equal(commit.ok, true);
    divPurchased = commit.purchasedPlayers;
    divMap = commit.runtimeMap;
    if (res.soldPriceCr === p.reservePriceCr) basePriceSales++;
    else competitiveSales++;
  } else {
    unsoldCount++;
  }
}
assert.equal(divPurchased.length + unsoldCount, auctionList.length, "Sold + Unsold must equal 282");
assert.ok(basePriceSales > 0, `Expected some base-price sales, got ${basePriceSales}`);
assert.ok(competitiveSales > 0, `Expected some competitive bidding sales, got ${competitiveSales}`);
assert.ok(unsoldCount > 0, `Expected some unsold players, got ${unsoldCount}`);

console.log(
  `ALL ACCEPTANCE TESTS PASSED! (Sold: ${divPurchased.length} [Base: ${basePriceSales}, Competitive: ${competitiveSales}], Unsold: ${unsoldCount})`
);

// 19. Solo Session Persistence: New Solo Session never loads previous solo state & preserves Multiplayer keys
const mockStore = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = {
  localStorage: {
    get length() {
      return mockStore.size;
    },
    key(i: number) {
      return Array.from(mockStore.keys())[i] ?? null;
    },
    getItem(k: string) {
      return mockStore.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      mockStore.set(k, v);
    },
    removeItem(k: string) {
      mockStore.delete(k);
    },
  },
};

mockStore.set("ipl_2027_mp_session_room1", JSON.stringify({ roomId: "room1" }));
mockStore.set("ipl_2027_auction_state_v1", JSON.stringify({ teamId: "CSK", currentIndex: 12 }));

const s1 = createNewSoloSessionId();
const s2 = createNewSoloSessionId();
assert.notEqual(s1, s2, "Session IDs must be unique");

activateNewSoloSession(s1);
assert.equal(mockStore.has("ipl_2027_auction_state_v1"), false, "Legacy global solo key cleared");
assert.equal(mockStore.has("ipl_2027_mp_session_room1"), true, "Multiplayer session key preserved");

saveSoloSession({
  sessionId: s1,
  teamId: "CSK",
  createdAt: 1000,
  updatedAt: 2000,
  auctionStarted: true,
  round: "initial",
  queueIds: orderedQueue.map((p) => p.id),
  currentIndex: 5,
  purchased: [{ playerId: orderedQueue[0].id, teamId: "CSK", priceCr: 2.0, round: "initial" }],
  unsoldIds: [],
});
assert.equal(getLatestResumableSoloSession()?.sessionId, s1, "Resumable solo session found");
assert.equal(loadSoloSessionById(s1)?.currentIndex, 5);

// Starting a new Solo Auction activates s2 and clears s1
activateNewSoloSession(s2);
assert.equal(loadSoloSessionById(s1), null, "Previous solo session cleared on New Solo Auction");
assert.equal(getLatestResumableSoloSession(), null, "New unstarted session is not resumable yet");
assert.equal(mockStore.has("ipl_2027_mp_session_room1"), true, "Multiplayer session still untouched");

// Stale s1 save cannot overwrite active s2
saveSoloSession({
  sessionId: s1,
  teamId: "CSK",
  createdAt: 1000,
  updatedAt: 3000,
  auctionStarted: true,
  round: "initial",
  queueIds: orderedQueue.map((p) => p.id),
  currentIndex: 99,
  purchased: [],
  unsoldIds: [],
});
assert.equal(loadSoloSessionById(s1), null, "Stale session write blocked when newer session is active");
console.log("ALL SOLO SESSION ISOLATION TESTS PASSED!");
