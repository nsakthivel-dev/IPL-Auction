import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadIplDataset } from "../src/lib/data-loader";
import { loadMegaAuctionDataset } from "../src/lib/mega-auction-loader";
import { getPlayerIntelligence, getTraitExplanation } from "../src/lib/player-intelligence";
import intel498 from "../IPL_498_Player_Intelligence_Corrected.json";
import megaIntel from "../data/mega-player-intelligence.json";

const PLACEHOLDERS = new Set([
  "",
  "not available",
  "unknown",
  "n/a",
  "none",
  "no clearly established weakness",
]);

function isInvalid(v?: string | null): boolean {
  return !v || PLACEHOLDERS.has(v.trim().toLowerCase());
}

function main() {
  const normalDs = loadIplDataset();
  const megaDs = loadMegaAuctionDataset();

  const regularPlayers = megaDs.finalAuctionList.filter((p) => !p.isLegend);
  const legendPlayers = megaDs.finalAuctionList.filter((p) => p.isLegend);

  const iplGamePath = path.resolve(__dirname, "../../IPLGame/shared/playerIntelligence.json");
  const iplGameRecords: Record<string, any> | null = fs.existsSync(iplGamePath)
    ? (JSON.parse(fs.readFileSync(iplGamePath, "utf8")).records ?? null)
    : null;

  let regComplete = 0;
  for (const p of regularPlayers) {
    const aIntel = getPlayerIntelligence(p.id, p.name);
    assert.ok(aIntel, `Missing Auction intel for regular player ${p.id}`);
    if (iplGameRecords) {
      assert.ok(iplGameRecords[p.id], `Missing IPLGame intel for regular player ${p.id}`);
    }
    assert.equal(isInvalid(aIntel.primaryTrait), false, `Invalid primaryTrait for ${p.id}`);
    assert.equal(isInvalid(aIntel.secondaryTrait), false, `Invalid secondaryTrait for ${p.id}`);
    assert.equal(isInvalid(aIntel.weakness), false, `Invalid weakness for ${p.id}`);
    assert.notEqual(aIntel.primaryTrait, aIntel.secondaryTrait, `Same primary/secondary for ${p.id}`);
    assert.notEqual(getTraitExplanation(aIntel.primaryTrait, "primary"), "Not available.");
    regComplete++;
  }

  let legComplete = 0;
  for (const p of legendPlayers) {
    const aIntel = getPlayerIntelligence(p.id, p.name);
    assert.ok(aIntel, `Missing Auction intel for legend ${p.id}`);
    if (iplGameRecords) {
      assert.ok(iplGameRecords[p.id], `Missing IPLGame intel for legend ${p.id}`);
    }
    assert.equal(isInvalid(aIntel.primaryTrait), false, `Invalid primaryTrait for legend ${p.id}`);
    assert.equal(isInvalid(aIntel.secondaryTrait), false, `Invalid secondaryTrait for legend ${p.id}`);
    assert.equal(isInvalid(aIntel.weakness), false, `Invalid weakness for legend ${p.id}`);
    assert.notEqual(aIntel.primaryTrait, aIntel.secondaryTrait, `Same primary/secondary for legend ${p.id}`);
    legComplete++;
  }

  // Also check Normal Auction list & retained players
  for (const p of normalDs.finalAuctionList) {
    const aIntel = getPlayerIntelligence(p.id, p.name);
    assert.ok(aIntel && !isInvalid(aIntel.primaryTrait) && !isInvalid(aIntel.secondaryTrait) && !isInvalid(aIntel.weakness));
  }
  for (const p of normalDs.retainedPlayers) {
    const aIntel = getPlayerIntelligence(p.id, p.name);
    assert.ok(aIntel && !isInvalid(aIntel.primaryTrait) && !isInvalid(aIntel.secondaryTrait) && !isInvalid(aIntel.weakness));
  }

  const total498 = Object.keys((intel498 as any).records || {}).length;
  const totalMegaExtra = Object.keys((megaIntel as any).records || {}).length;
  const totalGame = iplGameRecords ? Object.keys(iplGameRecords).length : 0;

  console.log("=== VALIDATION REPORT ===");
  console.log(`Regular Players (Mega Pool): ${regComplete}/${regularPlayers.length} (100%)`);
  console.log(`Legend Set: ${legComplete}/${legendPlayers.length} (100%)`);
  console.log(`Combined Unique Records (Auction): ${total498} + ${totalMegaExtra} = ${total498 + totalMegaExtra}`);
  console.log(`Combined Unique Records (IPLGame): ${totalGame}`);
  console.log("Sample Legend Lookup (Ambati Rayudu):", getPlayerIntelligence("legend-ambati-rayudu"));
  console.log("Sample New Player Lookup (Sachin Tendulkar):", getPlayerIntelligence("sachin-tendulkar"));
  console.log("Sample Fixed Weakness (Aarya Desai):", getPlayerIntelligence("aarya-desai"));
}

main();
