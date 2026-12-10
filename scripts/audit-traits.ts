import { loadIplDataset } from "../src/lib/data-loader";
import { loadMegaAuctionDataset } from "../src/lib/mega-auction-loader";
import { getPlayerIntelligence } from "../src/lib/player-intelligence";
import intelJson from "../IPL_498_Player_Intelligence_Corrected.json";

const isMissing = (v?: string | null) =>
  !v || ["not available", "unknown", "n/a", "none", ""].includes(v.trim().toLowerCase());

const records = (intelJson as { records?: Record<string, any> }).records || {};
const normalDs = loadIplDataset();
const megaDs = loadMegaAuctionDataset();

let intelMissing = 0;
const intelSamples: string[] = [];
for (const [id, r] of Object.entries(records)) {
  if (isMissing(r.primaryTrait) || isMissing(r.secondaryTrait) || isMissing(r.weakness)) {
    intelMissing++;
    if (intelSamples.length < 10) intelSamples.push(`${id} (${r.playerName}): ${r.primaryTrait} | ${r.secondaryTrait} | ${r.weakness}`);
  }
}

let normHit = 0, normMiss = 0;
const normMissSamples: string[] = [];
for (const p of normalDs.finalAuctionList) {
  const i = getPlayerIntelligence(p.id);
  if (i && !isMissing(i.primaryTrait) && !isMissing(i.secondaryTrait) && !isMissing(i.weakness)) normHit++;
  else {
    normMiss++;
    if (normMissSamples.length < 10) normMissSamples.push(`${p.id} (${p.name})`);
  }
}

const legends = megaDs.finalAuctionList.filter((p) => p.isLegend);
const regulars = megaDs.finalAuctionList.filter((p) => !p.isLegend);

let legCsvComplete = 0, legIntelHit = 0;
const legMissSamples: string[] = [];
for (const p of legends) {
  const csvOk = !isMissing(p.primaryTrait) && !isMissing(p.secondaryTrait) && !isMissing(p.weakness);
  if (csvOk) legCsvComplete++;
  const i = getPlayerIntelligence(p.id);
  if (i && !isMissing(i.primaryTrait) && !isMissing(i.secondaryTrait) && !isMissing(i.weakness)) legIntelHit++;
  if (!csvOk || !i) {
    legMissSamples.push(`${p.id} (${p.name}) -> CSV:[${p.primaryTrait || "MISSING"} | ${p.secondaryTrait || "MISSING"} | ${p.weakness || "MISSING"}], IntelJSON:${Boolean(i)}`);
  }
}

let regCsvComplete = 0, regIntelHit = 0;
const regMissSamples: string[] = [];
for (const p of regulars) {
  const csvOk = !isMissing(p.primaryTrait) && !isMissing(p.secondaryTrait) && !isMissing(p.weakness);
  if (csvOk) regCsvComplete++;
  const i = getPlayerIntelligence(p.id);
  if (i && !isMissing(i.primaryTrait) && !isMissing(i.secondaryTrait) && !isMissing(i.weakness)) regIntelHit++;
  if (!csvOk || !i) {
    if (regMissSamples.length < 10) regMissSamples.push(`${p.id} (${p.name}) [${p.poolType}] -> CSV:[${p.primaryTrait || "MISSING"} | ${p.secondaryTrait || "MISSING"} | ${p.weakness || "MISSING"}], IntelJSON:${Boolean(i)}`);
  }
}

console.log("=== PLAYER INTELLIGENCE AUDIT ===");
console.log("IPL_498_Player_Intelligence_Corrected.json total:", Object.keys(records).length, "missing/placeholder:", intelMissing);
console.log("Intel missing samples:", intelSamples);
console.log("Normal Auction (finalAuctionList):", normalDs.finalAuctionList.length, "complete:", normHit, "missing:", normMiss);
console.log("Normal missing samples:", normMissSamples);
console.log("Mega Auction Legends:", legends.length, "CSV complete:", legCsvComplete, "getPlayerIntelligence complete:", legIntelHit);
console.log("Legend samples:", legMissSamples.slice(0, 10));
console.log("Mega Auction Regulars:", regulars.length, "CSV complete:", regCsvComplete, "getPlayerIntelligence complete:", regIntelHit);
console.log("Mega Regular missing samples:", regMissSamples);

const recs498 = Object.values(records) as any[];
const noWeak498 = recs498.filter(
  (r) => !r.weakness || r.weakness.toLowerCase().includes("no clearly") || isMissing(r.weakness)
);
const same498 = recs498.filter((r) => r.primaryTrait === r.secondaryTrait);
console.log("498 JSON noWeak/placeholder:", noWeak498.length, "same pri/sec:", same498.length);
if (noWeak498.length > 0) {
  console.log("Sample noWeak498:", noWeak498.slice(0, 8).map((r) => `${r.playerId} (${r.playerName}): ${r.weakness}`));
}

const megaNoWeak = megaDs.finalAuctionList.filter(
  (p) => !p.weakness || p.weakness.toLowerCase().includes("no clearly") || isMissing(p.weakness)
);
const megaSame = megaDs.finalAuctionList.filter((p) => p.primaryTrait === p.secondaryTrait);
console.log("Mega CSV noWeak/placeholder:", megaNoWeak.length, "same pri/sec:", megaSame.length);
if (megaNoWeak.length > 0) {
  console.log("Sample megaNoWeak:", megaNoWeak.slice(0, 8).map((p) => `${p.id} (${p.name}): ${p.weakness}`));
}
