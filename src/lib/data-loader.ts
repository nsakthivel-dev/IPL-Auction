import fs from "fs";
import path from "path";
import type {
  AssetManifestEntry,
  AuctionPlayer,
  AuctionRegister,
  Franchise,
  MasterPlayer,
  PlayerStatistics,
  ReleasedPlayer,
  RetainedPlayer,
  SyncState,
  TradedPlayer,
  ValidationReport,
} from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const ASSETS_MANIFEST = path.join(process.cwd(), "public", "assets", "manifest.json");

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
  syncState: SyncState;
  validationReport: ValidationReport | null;
  assetManifest: AssetManifestEntry[];
}

export function loadIplDataset(): IplDataset {
  const playersPath = path.join(DATA_DIR, "players.json");
  const players = fs.existsSync(playersPath)
    ? readJson<MasterPlayer[]>(playersPath)
    : [];
  const franchises = readJson<Franchise[]>(path.join(DATA_DIR, "franchises.json"));
  const retainedPlayers = readJson<RetainedPlayer[]>(path.join(DATA_DIR, "retained-players.json"));
  const releasedPlayers = readJson<ReleasedPlayer[]>(path.join(DATA_DIR, "released-players.json"));
  const tradedPlayers = readJson<TradedPlayer[]>(path.join(DATA_DIR, "traded-players.json"));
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

  return {
    players,
    franchises,
    retainedPlayers,
    releasedPlayers,
    tradedPlayers,
    auctionRegister,
    finalAuctionList,
    playerStatistics,
    syncState,
    validationReport,
    assetManifest,
  };
}
