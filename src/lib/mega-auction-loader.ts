import fs from "fs";
import path from "path";
import { applyTeamBranding } from "./team-config";
import type {
  AssetManifestEntry,
  AuctionPlayer,
  Franchise,
  RetainedPlayer,
} from "./types";

const MEGA_CSV_PATH = path.join(
  process.cwd(),
  "data",
  "IPL_Mega_Auction_Master_Player_Database.csv"
);
const FRANCHISES_PATH = path.join(process.cwd(), "data", "franchises.json");
const ASSETS_MANIFEST_PATH = path.join(process.cwd(), "public", "assets", "manifest.json");

export interface MegaAuctionValidationReport {
  totalSourceRecords: number;
  legendPlayersInspected: number;
  indianLegendsCount: number;
  overseasLegendsCount: number;
  actualLegendOverlaps: number;
  excludedLegendOverlaps: Array<{ playerId: string; name: string; country: string; matchedLegend: string }>;
  duplicateNormalRecordsRemoved: number;
  finalEligibleNormalCount: number;
  totalMegaAuctionPoolCount: number;
  totalSetsGenerated: number;
}

export interface MegaAuctionDataset {
  auctionType: "mega";
  franchises: Franchise[];
  retainedPlayers: RetainedPlayer[];
  finalAuctionList: AuctionPlayer[];
  legends: AuctionPlayer[];
  validationReport: MegaAuctionValidationReport;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur);
  return result;
}

function normName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function basePriceLakhFromOvr(ovr: number, isLegend: boolean): number {
  if (isLegend) return 200; // ₹2.00 Cr
  if (ovr >= 85) return 200;
  if (ovr >= 80) return 150;
  if (ovr >= 75) return 100;
  if (ovr >= 70) return 75;
  if (ovr >= 64) return 50;
  return 30;
}

function classifyMegaRole(
  primaryRole: string,
  secondaryRole: string,
  bowlingStyle: string
): {
  categoryKey:
    | "BAT"
    | "WK"
    | "BAL"
    | "WAL"
    | "FAST"
    | "SPIN";
  displayRole: string;
} {
  const r = primaryRole.toLowerCase();
  const sr = secondaryRole.toLowerCase();
  const bs = bowlingStyle.toLowerCase();

  if (r.includes("wicket") || r.includes("wk")) {
    return { categoryKey: "WK", displayRole: "Wicketkeeper" };
  }
  if (r.includes("batting all")) {
    return { categoryKey: "BAL", displayRole: "All-Rounder" };
  }
  if (r.includes("bowling all")) {
    return { categoryKey: "WAL", displayRole: "All-Rounder" };
  }
  if (r === "all-rounder" || r.includes("all-rounder")) {
    if (sr.includes("batter") || sr.includes("finisher") || sr.includes("opener")) {
      return { categoryKey: "BAL", displayRole: "All-Rounder" };
    }
    return { categoryKey: "WAL", displayRole: "All-Rounder" };
  }
  if (r.includes("fast")) {
    return { categoryKey: "FAST", displayRole: "Bowler" };
  }
  if (r.includes("spin")) {
    return { categoryKey: "SPIN", displayRole: "Bowler" };
  }
  if (r.includes("bowler")) {
    if (
      bs.includes("spin") ||
      bs.includes("break") ||
      bs.includes("orthodox") ||
      bs.includes("chinaman") ||
      bs.includes("googly") ||
      bs.includes("unorthodox")
    ) {
      return { categoryKey: "SPIN", displayRole: "Bowler" };
    }
    return { categoryKey: "FAST", displayRole: "Bowler" };
  }
  return { categoryKey: "BAT", displayRole: "Batter" };
}

let cachedMegaDataset: MegaAuctionDataset | null = null;

export function loadMegaAuctionDataset(): MegaAuctionDataset {
  if (cachedMegaDataset) return cachedMegaDataset;

  const rawFranchises = JSON.parse(fs.readFileSync(FRANCHISES_PATH, "utf-8")) as Franchise[];
  const franchises: Franchise[] = rawFranchises.map((f) => {
    const branded = applyTeamBranding(f);
    return {
      ...branded,
      purseTotalCr: 130,
      purseSpentCr: 0,
      purseRemainingCr: 130,
      retainedCount: 0,
      cappedCount: 0,
      uncappedCount: 0,
      overseasCount: 0,
      maxSquadSize: 25,
      maxOverseas: 8,
      availableSlots: 25,
      overseasSlots: 8,
    };
  });

  const manifest: AssetManifestEntry[] = fs.existsSync(ASSETS_MANIFEST_PATH)
    ? (JSON.parse(fs.readFileSync(ASSETS_MANIFEST_PATH, "utf-8")) as AssetManifestEntry[])
    : [];
  const photoById = new Map<string, string>();
  for (const m of manifest) {
    if (m.entityType === "player" && m.localPath) {
      photoById.set(m.entityId, m.localPath);
      photoById.set(normName(m.entityId), m.localPath);
    }
  }

  const csvText = fs.readFileSync(MEGA_CSV_PATH, "utf-8");
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const headers = parseCsvLine(lines[0]);
  const idx = (name: string) => headers.indexOf(name);

  const rawRows = lines.slice(1).map((line) => {
    const cols = parseCsvLine(line);
    const get = (n: string) => (cols[idx(n)] ?? "").trim();
    return {
      poolType: get("Pool_Type"),
      playerId: get("Player ID"),
      fullName: get("Full Name"),
      country: get("Country") || "India",
      dob: get("Date of Birth") || "1995-01-01",
      age: Number(get("Age")) || 28,
      primaryRole: get("Primary Role"),
      secondaryRole: get("Secondary Role"),
      battingHand: get("Batting Hand") || "Right-Handed",
      bowlingArm: get("Bowling Arm") || "None",
      bowlingStyle: get("Bowling Style") || "None",
      ovr: Number(get("OVR")) || 70,
      primaryTrait: get("Primary Trait"),
      secondaryTrait: get("Secondary Trait"),
      mainWeakness: get("Main Weakness"),
    };
  });

  // 1. Extract the 20 Legends
  const legendRows = rawRows.filter((r) => r.poolType === "LEGEND_POOL");
  const legendIdentityMap = new Map<string, string>(); // normName -> legendFullName
  for (const leg of legendRows) {
    legendIdentityMap.set(normName(leg.fullName), leg.fullName);
  }

  // 2. Compare normal candidates against legends (dynamic duplicate exclusion)
  const excludedLegendOverlaps: MegaAuctionValidationReport["excludedLegendOverlaps"] = [];
  const seenNormalKeys = new Set<string>();
  const seenNormalIds = new Set<string>();
  let duplicateNormalRecordsRemoved = 0;

  const eligibleNormalRows: typeof rawRows = [];
  for (const row of rawRows) {
    if (row.poolType === "LEGEND_POOL") continue;
    const nName = normName(row.fullName);
    const matchedLegend = legendIdentityMap.get(nName);
    if (matchedLegend) {
      excludedLegendOverlaps.push({
        playerId: row.playerId,
        name: row.fullName,
        country: row.country,
        matchedLegend,
      });
      continue;
    }

    const dedupKey = `${nName}::${row.country.toLowerCase()}`;
    if (seenNormalKeys.has(dedupKey) || seenNormalIds.has(row.playerId)) {
      duplicateNormalRecordsRemoved++;
      continue;
    }
    seenNormalKeys.add(dedupKey);
    seenNormalIds.add(row.playerId);
    eligibleNormalRows.push(row);
  }

  const toAuctionPlayer = (
    row: (typeof rawRows)[number],
    setNo: number,
    setCode: string,
    setName: string,
    srNo: number,
    isLegend: boolean
  ): AuctionPlayer => {
    const isOverseas = row.country.toLowerCase() !== "india";
    const { displayRole } = classifyMegaRole(
      row.primaryRole,
      row.secondaryRole,
      row.bowlingStyle
    );
    const parts = row.fullName.split(/\s+/);
    const firstName = parts[0] || row.fullName;
    const surname = parts.slice(1).join(" ") || "";
    const baseLakh = basePriceLakhFromOvr(row.ovr, isLegend);
    const photoPath =
      photoById.get(row.playerId) ||
      photoById.get(normName(row.fullName)) ||
      "/assets/players/placeholder.svg";

    return {
      id: row.playerId,
      officialIplId: row.playerId,
      srNo,
      setNo,
      setCode,
      setName,
      firstName,
      surname,
      name: row.fullName,
      country: row.country,
      isOverseas,
      stateAssociation: null,
      dob: row.dob,
      age: row.age,
      role: displayRole,
      specialism: row.primaryRole,
      secondaryRole: row.secondaryRole,
      battingHand: row.battingHand,
      bowlingArm: row.bowlingArm,
      bowlingStyle: row.bowlingStyle,
      caps: { test: null, odi: null, t20: null, ipl: null, ipl2026: null },
      ipl2026Team: null,
      cappedStatus: row.ovr >= 68 ? "Capped" : "Uncapped",
      reservePriceLakh: baseLakh,
      reservePriceCr: Number((baseLakh / 100).toFixed(2)),
      status: "eligible",
      photoPath,
      isLegend,
      legendOrigin: isLegend ? (isOverseas ? "Overseas" : "Indian") : undefined,
      ovr: row.ovr,
      primaryTrait: row.primaryTrait,
      secondaryTrait: row.secondaryTrait,
      weakness: row.mainWeakness,
      poolType: row.poolType,
    };
  };

  // 3. Build Set 01 (Indian Legends) & Set 02 (Overseas Legends)
  const indianLegends = legendRows
    .filter((r) => r.country.toLowerCase() === "india")
    .sort((a, b) => b.ovr - a.ovr);
  const overseasLegends = legendRows
    .filter((r) => r.country.toLowerCase() !== "india")
    .sort((a, b) => b.ovr - a.ovr);

  const finalAuctionList: AuctionPlayer[] = [];
  let srCounter = 1;

  for (const r of indianLegends) {
    finalAuctionList.push(
      toAuctionPlayer(r, 1, "LEG-IND", "Indian Legends", srCounter++, true)
    );
  }
  for (const r of overseasLegends) {
    finalAuctionList.push(
      toAuctionPlayer(r, 2, "LEG-OVS", "Overseas Legends", srCounter++, true)
    );
  }

  // 4. Build dynamic numbered normal sets (Sets 03..N)
  const bucketSpecs: Array<{
    key: "BAT" | "WK" | "BAL" | "WAL" | "FAST" | "SPIN";
    isOverseas: boolean;
    codePrefix: string;
    label: string;
  }> = [
    { key: "BAT", isOverseas: false, codePrefix: "BAT-IND", label: "Indian Batters" },
    { key: "BAT", isOverseas: true, codePrefix: "BAT-OVS", label: "Overseas Batters" },
    { key: "WK", isOverseas: false, codePrefix: "WK-IND", label: "Indian Wicketkeepers" },
    { key: "WK", isOverseas: true, codePrefix: "WK-OVS", label: "Overseas Wicketkeepers" },
    { key: "BAL", isOverseas: false, codePrefix: "BAL-IND", label: "Indian Batting All-rounders" },
    { key: "BAL", isOverseas: true, codePrefix: "BAL-OVS", label: "Overseas Batting All-rounders" },
    { key: "WAL", isOverseas: false, codePrefix: "WAL-IND", label: "Indian Bowling All-rounders" },
    { key: "WAL", isOverseas: true, codePrefix: "WAL-OVS", label: "Overseas Bowling All-rounders" },
    { key: "FAST", isOverseas: false, codePrefix: "FAST-IND", label: "Indian Fast Bowlers" },
    { key: "FAST", isOverseas: true, codePrefix: "FAST-OVS", label: "Overseas Fast Bowlers" },
    { key: "SPIN", isOverseas: false, codePrefix: "SPIN-IND", label: "Indian Spin Bowlers" },
    { key: "SPIN", isOverseas: true, codePrefix: "SPIN-OVS", label: "Overseas Spin Bowlers" },
  ];

  const BATCH_SIZE = 20;
  let nextSetNo = 3;

  for (const spec of bucketSpecs) {
    const group = eligibleNormalRows
      .filter((r) => {
        const isOvs = r.country.toLowerCase() !== "india";
        const { categoryKey } = classifyMegaRole(
          r.primaryRole,
          r.secondaryRole,
          r.bowlingStyle
        );
        return isOvs === spec.isOverseas && categoryKey === spec.key;
      })
      .sort((a, b) => b.ovr - a.ovr || a.fullName.localeCompare(b.fullName));

    if (group.length === 0) continue;

    const numBatches = Math.ceil(group.length / BATCH_SIZE);
    for (let b = 0; b < numBatches; b++) {
      const slice = group.slice(b * BATCH_SIZE, (b + 1) * BATCH_SIZE);
      const setNo = nextSetNo++;
      const setCode = numBatches > 1 ? `${spec.codePrefix}-${b + 1}` : spec.codePrefix;
      const setName = numBatches > 1 ? `${spec.label} – ${b + 1}` : spec.label;
      for (const r of slice) {
        finalAuctionList.push(
          toAuctionPlayer(r, setNo, setCode, setName, srCounter++, false)
        );
      }
    }
  }

  const totalSetsGenerated = nextSetNo - 1;
  const legends = finalAuctionList.filter((p) => p.isLegend);

  cachedMegaDataset = {
    auctionType: "mega",
    franchises,
    retainedPlayers: [],
    finalAuctionList,
    legends,
    validationReport: {
      totalSourceRecords: rawRows.length,
      legendPlayersInspected: legendRows.length,
      indianLegendsCount: indianLegends.length,
      overseasLegendsCount: overseasLegends.length,
      actualLegendOverlaps: excludedLegendOverlaps.length,
      excludedLegendOverlaps,
      duplicateNormalRecordsRemoved,
      finalEligibleNormalCount: eligibleNormalRows.length,
      totalMegaAuctionPoolCount: finalAuctionList.length,
      totalSetsGenerated,
    },
  };

  return cachedMegaDataset;
}
