import assert from "node:assert/strict";
import { loadMegaAuctionDataset } from "../src/lib/mega-auction-loader";
import { loadIplDataset } from "../src/lib/data-loader";
import { runBackgroundAuction } from "../src/lib/ai/background-auction";
import {
  MEGA_FRANCHISE_PERSONALITIES,
  MegaAuctionAIController,
  MegaAuctionPersonalityEngine,
  normalizeMegaTeamCode,
} from "../src/lib/ai/mega";

async function main() {
  console.log("=== 1. Testing 10 Franchise Personalities ===");
  const expectedTeams = ["CHE", "MUM", "BLR", "KOL", "HYD", "RAJ", "DEL", "PUN", "GUJ", "LKO"] as const;
  assert.equal(Object.keys(MEGA_FRANCHISE_PERSONALITIES).length, 10);
  for (const code of expectedTeams) {
    const p = MegaAuctionPersonalityEngine.getPersonality(code);
    assert.equal(p.teamCode, code);
  }
  assert.equal(normalizeMegaTeamCode("CSK"), "CHE");
  assert.equal(normalizeMegaTeamCode("MI"), "MUM");
  assert.equal(normalizeMegaTeamCode("RCB"), "BLR");
  assert.equal(normalizeMegaTeamCode("KKR"), "KOL");
  assert.equal(normalizeMegaTeamCode("SRH"), "HYD");
  assert.equal(normalizeMegaTeamCode("RR"), "RAJ");
  assert.equal(normalizeMegaTeamCode("DC"), "DEL");
  assert.equal(normalizeMegaTeamCode("PBKS"), "PUN");
  assert.equal(normalizeMegaTeamCode("GT"), "GUJ");
  assert.equal(normalizeMegaTeamCode("LSG"), "LKO");
  console.log("PASS: All 10 personalities and IPL alias mappings verified.");

  console.log("\n=== 2. Testing Async Background Preparation & Target Books ===");
  const megaDs = loadMegaAuctionDataset();
  const ctrl = new MegaAuctionAIController();
  const prepMetrics = await ctrl.prepareAsync(
    megaDs.franchises,
    megaDs.finalAuctionList,
    megaDs.playerStatistics
  );
  console.log("Prep metrics:", prepMetrics);
  assert.equal(prepMetrics.prepared, true);
  assert.equal(prepMetrics.playersAnalyzed, megaDs.finalAuctionList.length);
  assert.equal(prepMetrics.franchisesPrepared, 10);

  const cskBook = ctrl.targetManager.getBook("CHE");
  assert.ok(cskBook, "CHE target book should exist");
  assert.ok(cskBook.entries.LEGEND.primaryPlayerId, "CHE should have primary LEGEND target");
  assert.equal(cskBook.entries.LEGEND.backupPlayerIds.length, 3, "CHE should have 3 LEGEND backups");
  console.log("PASS: Async preparation and 1 primary + 3 backup targets verified.");

  console.log("\n=== 3. Testing Primary -> Backup 1 -> Backup 2 Switching ===");
  const origPrimary = cskBook.entries.LEGEND.activePlayerId!;
  const origBackup1 = cskBook.entries.LEGEND.backupPlayerIds[0]!;
  const origBackup2 = cskBook.entries.LEGEND.backupPlayerIds[1]!;
  const origPlayerObj = megaDs.finalAuctionList.find((p) => p.id === origPrimary)!;
  const dummyRuntime = Object.fromEntries(
    megaDs.franchises.map((f) => [
      f.id,
      {
        franchise: f,
        retained: [],
        purchased: [],
        purseRemainingCr: 130,
        purseSpentCr: 0,
        totalPlayers: 0,
        overseasCount: 0,
        availableSlots: 25,
        overseasSlots: 8,
        legendCount: 0,
        legends: [],
        roleCounts: { Batter: 0, Bowler: 0, "All-Rounder": 0, Wicketkeeper: 0 },
      },
    ])
  );
  ctrl.onPlayerSold(origPlayerObj, "MUM", 12.5, dummyRuntime);
  assert.equal(cskBook.entries.LEGEND.activePlayerId, origBackup1, "Should switch to Backup 1");
  const backup1Obj = megaDs.finalAuctionList.find((p) => p.id === origBackup1)!;
  ctrl.onPlayerSold(backup1Obj, "BLR", 11.0, dummyRuntime);
  assert.equal(cskBook.entries.LEGEND.activePlayerId, origBackup2, "Should switch to Backup 2");
  console.log("PASS: Backup switching verified:", {
    origPrimary,
    switchedTo1: origBackup1,
    switchedTo2: origBackup2,
  });

  console.log("\n=== 4. Testing Full 10-Franchise AI Mega Auction Simulation ===");
  // Simulate all 20 legends + first 250 normal players (270 total) across 10 AI franchises
  const legends = megaDs.finalAuctionList.filter((p) => p.isLegend);
  const normals = megaDs.finalAuctionList.filter((p) => !p.isLegend).slice(0, 260);
  const simPool = [...legends, ...normals];
  const simResult = runBackgroundAuction({
    operationId: "verify-mega-sim",
    franchises: megaDs.franchises,
    retainedPlayers: [],
    initialPurchased: [],
    playersToProcess: simPool,
    remainingQueueAfterScope: [],
    excludedTeamIds: new Set(),
    statsMap: megaDs.playerStatistics,
    round: "initial",
    auctionType: "mega",
  });

  const seenPlayerIds = new Set<string>();
  for (const [tid, st] of Object.entries(simResult.runtimeMap)) {
    console.log(
      `${tid}: players=${st.totalPlayers}, legends=${st.legendCount}, overseas=${st.overseasCount}, purseLeft=₹${st.purseRemainingCr}Cr`
    );
    assert.ok(st.purseRemainingCr >= 0, `${tid} purse must never be negative`);
    assert.ok(st.totalPlayers <= 25, `${tid} must not exceed 25 players`);
    assert.ok(st.overseasCount <= 8, `${tid} must not exceed 8 overseas`);
    assert.ok(st.legendCount <= 2, `${tid} must not exceed 2 legends`);
    assert.ok(
      st.totalPlayers >= 19,
      `${tid} should reach at least 19 players (got ${st.totalPlayers})`
    );
    assert.equal(st.legendCount, 2, `${tid} must have exactly 2 legends (got ${st.legendCount})`);
    for (const p of st.purchased) {
      assert.equal(seenPlayerIds.has(p.id), false, `Duplicate player ${p.id} found!`);
      seenPlayerIds.add(p.id);
    }
  }
  console.log("PASS: All 10 AI franchises built valid 19-25 player squads with 2 legends each!");

  console.log("\n=== 5. Testing Normal/Mini Auction AI Regression ===");
  const normalDs = loadIplDataset();
  const normalSim = runBackgroundAuction({
    operationId: "verify-normal-reg",
    franchises: normalDs.franchises,
    retainedPlayers: normalDs.retainedPlayers,
    initialPurchased: [],
    playersToProcess: normalDs.finalAuctionList.slice(0, 25),
    remainingQueueAfterScope: normalDs.finalAuctionList.slice(25, 60),
    excludedTeamIds: new Set(["CHE"]),
    statsMap: normalDs.playerStatistics,
    round: "initial",
    auctionType: "normal",
  });
  assert.ok(normalSim.soldResults.length > 0, "Normal auction AI should still buy players");
  console.log(`PASS: Normal auction regression passed (${normalSim.soldResults.length} sold).`);
}

main().catch((err) => {
  console.error("VERIFICATION FAILED:", err);
  process.exit(1);
});
