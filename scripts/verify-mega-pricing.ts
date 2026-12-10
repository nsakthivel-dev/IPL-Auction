import assert from "node:assert/strict";
import { getNextBidAmount } from "../src/lib/auction-engine";
import { loadMegaAuctionDataset } from "../src/lib/mega-auction-loader";
import { runBackgroundAuction } from "../src/lib/ai/background-auction";

function main() {
  // 1. Verify Mega vs Normal bid escalation schedule
  assert.equal(getNextBidAmount(0.5, 0.3, "mega"), 0.6);
  assert.equal(getNextBidAmount(1.0, 0.3, "mega"), 1.2);
  assert.equal(getNextBidAmount(3.0, 0.3, "mega"), 3.25);
  assert.equal(getNextBidAmount(5.0, 0.3, "mega"), 5.5);
  assert.equal(getNextBidAmount(20.0, 0.3, "mega"), 21.0);
  // Normal auction preserved
  assert.equal(getNextBidAmount(0.5, 0.3, "normal"), 0.55);
  assert.equal(getNextBidAmount(1.0, 0.3, "normal"), 1.1);
  assert.equal(getNextBidAmount(5.0, 0.3, "normal"), 5.25);
  console.log("PASS: Bid escalation schedules verified for Mega and Normal auctions.");

  // 2. Simulate full Mega Auction (20 Legends + 260 Normal players across 10 AI franchises)
  const megaDs = loadMegaAuctionDataset();
  const legends = megaDs.finalAuctionList.filter((p) => p.isLegend);
  const normals = megaDs.finalAuctionList.filter((p) => !p.isLegend).slice(0, 260);
  const simPool = [...legends, ...normals];

  const result = runBackgroundAuction({
    operationId: "verify-mega-pricing",
    franchises: megaDs.franchises,
    retainedPlayers: [],
    initialPurchased: [],
    playersToProcess: simPool,
    remainingQueueAfterScope: [],
    excludedTeamIds: new Set(),
    round: "initial",
    auctionType: "mega",
  });

  console.log("\n=== LEGEND SOLD PRICES ===");
  const legendSales = result.soldResults.filter((s) => s.player.isLegend);
  let maxLegendPrice = 0;
  for (const s of legendSales) {
    if (s.priceCr > maxLegendPrice) maxLegendPrice = s.priceCr;
    console.log(`${s.player.name} (OVR ${s.player.ovr}) -> ${s.teamId} @ ₹${s.priceCr} Cr`);
    assert.ok(s.priceCr <= 26, `Legend ${s.player.name} overpriced at ₹${s.priceCr} Cr`);
  }
  console.log(`Max Legend Price: ₹${maxLegendPrice} Cr`);

  const normalSales = result.soldResults.filter((s) => !s.player.isLegend);
  const topNormals = [...normalSales].sort((a, b) => b.priceCr - a.priceCr).slice(0, 8);
  console.log("\n=== TOP 8 NORMAL SOLD PRICES ===");
  for (const s of topNormals) {
    console.log(`${s.player.name} (OVR ${s.player.ovr}) -> ${s.teamId} @ ₹${s.priceCr} Cr`);
    assert.ok(s.priceCr <= 24, `Normal player ${s.player.name} overpriced at ₹${s.priceCr} Cr`);
  }

  console.log("\n=== FRANCHISE BUDGET & SQUAD HEALTH ===");
  for (const [tid, st] of Object.entries(result.runtimeMap)) {
    console.log(
      `${tid}: squad=${st.totalPlayers}, legends=${st.legendCount}, overseas=${st.overseasCount}, spent=₹${st.purseSpentCr}Cr, left=₹${st.purseRemainingCr}Cr`
    );
    assert.ok(st.purseRemainingCr >= 0, `${tid} negative purse`);
    assert.ok(st.totalPlayers >= 19 && st.totalPlayers <= 25, `${tid} invalid squad size ${st.totalPlayers}`);
    assert.equal(st.legendCount, 2, `${tid} must have 2 legends`);
    assert.ok(st.overseasCount <= 8, `${tid} exceeded 8 overseas`);
  }
}

main();
