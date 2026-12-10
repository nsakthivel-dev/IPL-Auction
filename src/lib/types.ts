export type PlayerRole = "Batter" | "Bowler" | "All-Rounder" | "Wicketkeeper" | string;
export type AuctionFormatType = "normal" | "mega";

export interface Franchise {
  id: string;
  officialId: string;
  name: string;
  shortName: string;
  slug: string;
  primaryColor: string;
  secondaryColor: string;
  logoPath: string | null;
  logoDarkPath: string | null;
  captain: string | null;
  coach: string | null;
  owner: string | null;
  homeVenue: string | null;
  titlesCount: number;
  titleYears: number[];
  purseTotalCr: number;
  purseSpentCr: number;
  purseRemainingCr: number;
  retainedCount: number;
  cappedCount: number;
  uncappedCount: number;
  overseasCount: number;
  maxSquadSize: number;
  maxOverseas: number;
  availableSlots: number;
  overseasSlots: number;
}

export interface RetainedPlayer {
  id: string;
  officialIplId: string | null;
  name: string;
  team: string;
  isOverseas: boolean;
  nationality: string;
  role: PlayerRole;
  isTraded: boolean;
  salaryLakh: number;
  salaryCr: number;
  capped: boolean | null;
  status: "retained";
  photoPath: string;
}

export interface ReleasedPlayer {
  id: string;
  officialIplId: string | null;
  name: string;
  releasedFromTeam: string;
  isOverseas: boolean;
  nationality: string;
  role: PlayerRole;
  previousSalaryLakh: number;
  previousSalaryCr: number;
  eligibleForAuction: boolean;
  status: "released";
  photoPath: string;
}

export interface TradedPlayer {
  playerId: string;
  name: string;
  toTeam: string;
  fromTeam: string | null;
  salaryCr: number;
  isOverseas: boolean;
  role: PlayerRole;
  verifiedSource: string;
}

export interface PlayerCaps {
  test: number | null;
  odi: number | null;
  t20: number | null;
  ipl: number | null;
  ipl2026: number | null;
}

export interface FormatCareerStats {
  matches: number | "N/A";
  runs: number | "N/A";
  battingStrikeRate: number | "N/A";
  verificationStatus: string;
}

export interface PlayerCareerStats {
  playerId: string;
  no: number;
  playerName: string;
  ipl: FormatCareerStats;
  t20i: FormatCareerStats;
  sources: string[];
  notes: string;
}

export interface AuctionPlayer {
  id: string;
  officialIplId: string | null;
  srNo: number;
  setNo: number;
  setCode: string;
  firstName: string;
  surname: string;
  name: string;
  country: string;
  isOverseas: boolean;
  stateAssociation: string | null;
  dob: string;
  age: number;
  role: PlayerRole;
  specialism: string;
  battingHand: string | null;
  bowlingStyle: string | null;
  caps: PlayerCaps;
  ipl2026Team: string | null;
  cappedStatus: "Capped" | "Uncapped" | "Associate" | string;
  reservePriceLakh: number;
  reservePriceCr: number;
  status: "eligible" | "sold" | "unsold";
  photoPath: string;
  careerStats?: PlayerCareerStats;
  // Mega Auction metadata
  isLegend?: boolean;
  legendOrigin?: "Indian" | "Overseas";
  setName?: string;
  secondaryRole?: string;
  bowlingArm?: string | null;
  ovr?: number;
  primaryTrait?: string;
  secondaryTrait?: string;
  weakness?: string;
  poolType?: string;
}

export interface PlayerStatistics {
  playerId: string;
  name: string;
  country: string;
  role: PlayerRole;
  battingHand: string | null;
  bowlingStyle: string | null;
  caps: PlayerCaps;
  ipl2026Team: string | null;
  cappedStatus: string | null;
  statsSource: string;
  detailedCareerStatsAvailable: boolean;
}

export interface AuctionRegister {
  season: number;
  venue: string;
  auctionDate: string;
  auctionTime: string;
  totalPursePerTeamCr: number;
  finalAuctionCount: number;
  retainedCount: number;
  releasedCount: number;
  tradedCount: number;
  eligiblePlayerIds: string[];
  officialSourceUpdatedAt: string | null;
}

export interface AssetManifestEntry {
  assetId: string;
  entityType: "franchise" | "player" | "auction";
  entityId: string;
  sourceUrl: string | null;
  localPath: string;
  downloadedAt: string;
  verificationStatus: string;
  copyright: string;
}

export interface SyncState {
  lastSyncAt: string;
  status: "valid" | "warning" | "error";
  primarySource: string;
  sourceDocuments: Record<string, string>;
  previousSnapshot: string | null;
  counts: {
    franchises: number;
    retainedPlayers: number;
    releasedPlayers: number;
    tradedPlayers: number;
    finalAuctionList: number;
    verifiedTeamLogos: number;
    verifiedPlayerPhotos: number;
    placeholderPlayerPhotos: number;
  };
  validation: Record<string, boolean>;
  failedDownloads: Array<{ type: string; id: string; url: string; error: string }>;
}

export interface BidEvent {
  id: string;
  playerId: string;
  playerName: string;
  teamId: string;
  amountCr: number;
  timestamp: number;
  isAi: boolean;
}

export interface PurchasedPlayer extends AuctionPlayer {
  soldToTeam: string;
  soldPriceCr: number;
  round: "initial" | "accelerated";
}

export interface MasterPlayer {
  player_id: string;
  official_uuid: string | null;
  cricviz_id: string | null;
  full_name: string;
  nationality: string;
  is_overseas: boolean;
  role: PlayerRole;
  batting_hand: string | null;
  bowling_style: string | null;
  image_path: string;
  image_source: string | null;
  image_verified: boolean;
  base_price: number | null;
  retained_salary: number | null;
  previous_franchise: string | null;
  current_franchise: string | null;
  auction_status: "retained" | "eligible" | "released_not_listed";
}

export interface ValidationReport {
  generatedAt: string;
  totalUniquePlayers: number;
  verifiedOfficialPhotos: number;
  neutralPlaceholders: number;
  missingImageFilesOnDisk: string[];
  unverifiedRolesCount: number;
  unverifiedNationalitiesCount: number;
  checks: Record<string, boolean>;
  rootCausesFixed: string[];
}

export interface FranchiseRuntimeState {
  franchise: Franchise;
  retained: RetainedPlayer[];
  purchased: PurchasedPlayer[];
  purseRemainingCr: number;
  purseSpentCr: number;
  totalPlayers: number;
  overseasCount: number;
  availableSlots: number;
  overseasSlots: number;
  legendCount: number;
  legends: PurchasedPlayer[];
  roleCounts: {
    Batter: number;
    Bowler: number;
    "All-Rounder": number;
    Wicketkeeper: number;
  };
}
