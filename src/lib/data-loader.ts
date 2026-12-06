import fs from "fs";
import path from "path";
import { applyTeamBranding, normalizeTeamCode } from "./team-config";
import type {
  AssetManifestEntry,
  AuctionPlayer,
  AuctionRegister,
  Franchise,
  MasterPlayer,
  PlayerCareerStats,
  PlayerStatistics,
  ReleasedPlayer,
  RetainedPlayer,
  SyncState,
  TradedPlayer,
  ValidationReport,
} from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const ASSETS_MANIFEST = path.join(process.cwd(), "public", "assets", "manifest.json");
const CAREER_STATS_JSON = path.join(process.cwd(), "IPL_2027_Auction_282_Players_Statistics.json");

interface RawCareerStatsFile {
  players: Array<{
    no: number;
    player_name: string;
    dob: string;
    ipl_career: {
      matches: number | "N/A";
      runs: number | "N/A";
      batting_strike_rate: number | "N/A";
      verification_status: string;
    };
    t20i_career: {
      matches: number | "N/A";
      runs: number | "N/A";
      batting_strike_rate: number | "N/A";
      verification_status: string;
    };
    sources: string[];
    notes: string;
  }>;
}

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function readJson<T>(filePath: string): T {
  const raw = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(raw) as T;
}

export interface IplDataset {
  players: MasterPlayer[];
  franchises: Franchise[];
  retainedPlayers: RetainedPlayer[];
  releasedPlayers: ReleasedPlayer[];
  tradedPlayers: TradedPlayer[];
  auctionRegister: AuctionRegister;
  finalAuctionList: AuctionPlayer[];
  playerStatistics: Record<string, PlayerStatistics>;
  careerStatsMap: Record<string, PlayerCareerStats>;
  syncState: SyncState;
  validationReport: ValidationReport | null;
  assetManifest: AssetManifestEntry[];
}

export function loadIplDataset(): IplDataset {
  const playersPath = path.join(DATA_DIR, "players.json");
  const players = fs.existsSync(playersPath)
    ? readJson<MasterPlayer[]>(playersPath)
    : [];
  const franchises = readJson<Franchise[]>(path.join(DATA_DIR, "franchises.json")).map(
    applyTeamBranding
  );
  const retainedPlayers = readJson<RetainedPlayer[]>(
    path.join(DATA_DIR, "retained-players.json")
  ).map((p) => ({ ...p, team: normalizeTeamCode(p.team) }));
  const releasedPlayers = readJson<ReleasedPlayer[]>(
    path.join(DATA_DIR, "released-players.json")
  ).map((p) => ({ ...p, releasedFromTeam: normalizeTeamCode(p.releasedFromTeam) }));
  const tradedPlayers = readJson<TradedPlayer[]>(
    path.join(DATA_DIR, "traded-players.json")
  ).map((p) => ({
    ...p,
    toTeam: normalizeTeamCode(p.toTeam),
    fromTeam: p.fromTeam ? normalizeTeamCode(p.fromTeam) : null,
  }));
  const auctionRegister = readJson<AuctionRegister>(path.join(DATA_DIR, "auction-register.json"));
  const finalAuctionList = readJson<AuctionPlayer[]>(path.join(DATA_DIR, "final-auction-list.json"));
  const playerStatistics = readJson<Record<string, PlayerStatistics>>(path.join(DATA_DIR, "player-statistics.json"));
  const syncState = readJson<SyncState>(path.join(DATA_DIR, "sync-state.json"));
  const reportPath = path.join(DATA_DIR, "validation-report.json");
  const validationReport = fs.existsSync(reportPath)
    ? readJson<ValidationReport>(reportPath)
    : null;
  const assetManifest = fs.existsSync(ASSETS_MANIFEST)
    ? readJson<AssetManifestEntry[]>(ASSETS_MANIFEST)
    : [];

  const careerStatsMap: Record<string, PlayerCareerStats> = {};
  if (fs.existsSync(CAREER_STATS_JSON)) {
    const rawStats = readJson<RawCareerStatsFile>(CAREER_STATS_JSON);
    const byNo = new Map<number, RawCareerStatsFile["players"][number]>();
    const byNameDob = new Map<string, RawCareerStatsFile["players"][number]>();
    for (const entry of rawStats.players || []) {
      byNo.set(entry.no, entry);
      byNameDob.set(`${normalizeName(entry.player_name)}::${entry.dob}`, entry);
    }

    for (const p of finalAuctionList) {
      const matched =
        byNo.get(p.srNo) ??
        byNameDob.get(`${normalizeName(p.name)}::${p.dob}`);
      if (!matched) continue;
      const mapped: PlayerCareerStats = {
        playerId: p.id,
        no: matched.no,
        playerName: matched.player_name,
        ipl: {
          matches: matched.ipl_career.matches,
          runs: matched.ipl_career.runs,
          battingStrikeRate: matched.ipl_career.batting_strike_rate,
          verificationStatus: matched.ipl_career.verification_status,
        },
        t20i: {
          matches: matched.t20i_career.matches,
          runs: matched.t20i_career.runs,
          battingStrikeRate: matched.t20i_career.batting_strike_rate,
          verificationStatus: matched.t20i_career.verification_status,
        },
        sources: matched.sources || [],
        notes: matched.notes || "",
      };
      p.careerStats = mapped;
      careerStatsMap[p.id] = mapped;
    }
  }

  return {
    players,
    franchises,
    retainedPlayers,
    releasedPlayers,
    tradedPlayers,
    auctionRegister,
    finalAuctionList,
    playerStatistics,
    careerStatsMap,
    syncState,
    validationReport,
    assetManifest,
  };
}
