import type {
  AuctionFeedItem,
  FranchiseCompetitionInfo,
  LotMachineState,
  SimulationPace,
} from "../ai/state-machine";
import type {
  AuctionPlayer,
  FranchiseRuntimeState,
  PurchasedPlayer,
} from "../types";

export type RoomStatus = "WAITING" | "STARTING" | "LIVE" | "PAUSED" | "COMPLETED";

export type ParticipantSlotState =
  | "HOST"
  | "READY"
  | "WAITING"
  | "EMPTY"
  | "DISCONNECTED";

export interface RoomParticipant {
  userId: string;
  displayName: string;
  avatar: string;
  franchiseId: string | null;
  isHost: boolean;
  isReady: boolean;
  isConnected: boolean;
  joinedAt: number;
}

export interface RoomBot {
  franchiseId: string;
  addedAt: number;
}

export interface ChatPlayerMention {
  playerId: string;
  playerName: string;
  role?: string;
  photoPath?: string;
}

export interface RoomChatMessage {
  id: string;
  roomId: string;
  userId?: string;
  displayName?: string;
  type: "CHAT" | "SYSTEM";
  message: string;
  mentions?: ChatPlayerMention[];
  timestamp: number;
}

export type SkipPollVote = "SKIP" | "CONTINUE";
export type SkipPollStatus = "ACTIVE" | "APPROVED" | "REJECTED" | "EXPIRED";

export interface SkipSetPoll {
  pollId: string;
  setNo: number;
  setCode: string;
  setName: string;
  requestedByUserId: string;
  requestedByName: string;
  status: SkipPollStatus;
  requiredMajority: number;
  totalHumans: number;
  votes: Record<string, SkipPollVote>;
  skipCount: number;
  continueCount: number;
  remainingVoters: number;
  createdAt: number;
  expiresAt: number;
  remainingMs: number;
  resolvedMessage: string | null;
}

export type EndPollVote = "END" | "CONTINUE";

export interface EndAuctionPoll {
  pollId: string;
  requestedByUserId: string;
  requestedByName: string;
  status: SkipPollStatus;
  requiredMajority: number;
  totalHumans: number;
  votes: Record<string, EndPollVote>;
  endCount: number;
  continueCount: number;
  remainingVoters: number;
  createdAt: number;
  expiresAt: number;
  remainingMs: number;
  resolvedMessage: string | null;
}

export interface SoldPlayerBidEntry {
  sequence: number;
  teamId: string;
  amountCr: number;
  timestamp: number;
}

export interface RemainingSetPlayer {
  id: string;
  name: string;
  role: string;
  country: string;
  isOverseas: boolean;
  reservePriceCr: number;
  photoPath: string;
  setNo: number;
  setCode: string;
}

export interface MultiplayerAuctionState {
  round: "initial" | "accelerated";
  queueIds: string[];
  currentIndex: number;
  purchased: PurchasedPlayer[];
  unsoldIds: string[];
  skippedIds?: string[];
  notAuctionedIds?: string[];
  aiOnlySetNo?: number | null;
  aiOnlySetCode?: string | null;
  aiOnlySetName?: string | null;
  activeSetNo?: number | null;
  activeSetCode?: string | null;
  activeSetName?: string | null;
  nextSetNo?: number | null;
  nextSetCode?: string | null;
  nextSetName?: string | null;
  completedSetNos?: number[];
  skippedSetNos?: number[];
  setProgressionVersion?: number;
  userSkippedTeams?: string[];
  currentLotBids?: SoldPlayerBidEntry[];
  soldBidHistories?: Record<string, SoldPlayerBidEntry[]>;
  lot: LotMachineState;
  countdownMs: number;
  phaseDurationMs: number;
  feed: AuctionFeedItem[];
}

export interface PublicRoomSnapshot {
  roomId: string;
  roomCode: string;
  auctionType?: "normal" | "mega";
  hostUserId: string;
  status: RoomStatus;
  maxHumans: number;
  visibility: "PRIVATE";
  paceMode: SimulationPace;
  participants: RoomParticipant[];
  bots: RoomBot[];
  chat: RoomChatMessage[];
  totalChatCount?: number;
  runtimeMap: Record<string, FranchiseRuntimeState>;
  currentPlayer: AuctionPlayer | null;
  totalQueueCount: number;
  currentIndex: number;
  round: "initial" | "accelerated";
  lot: LotMachineState;
  lotStatuses: Record<string, FranchiseCompetitionInfo>;
  countdownMs: number;
  phaseDurationMs: number;
  purchasedPlayers: PurchasedPlayer[];
  soldBidHistories: Record<string, SoldPlayerBidEntry[]>;
  remainingSetPlayers: RemainingSetPlayer[];
  activeAuctionPlayerIds?: string[];
  unsoldCount: number;
  skippedCount: number;
  notAuctionedCount?: number;
  unsoldIds?: string[];
  skippedIds?: string[];
  notAuctionedIds?: string[];
  aiOnlySetNo: number | null;
  aiOnlySetCode: string | null;
  aiOnlySetName: string | null;
  activeSetNo?: number | null;
  activeSetCode?: string | null;
  activeSetName?: string | null;
  nextSetNo?: number | null;
  nextSetCode?: string | null;
  nextSetName?: string | null;
  completedSetNos?: number[];
  skippedSetNos?: number[];
  setProgressionVersion?: number;
  userSkippedTeams: string[];
  skipPoll: SkipSetPoll | null;
  endPoll?: EndAuctionPoll | null;
  backgroundProcessingStatus?: string | null;
  feed: AuctionFeedItem[];
  canStart: boolean;
  startBlockedReason: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface ClientSessionCredentials {
  roomId: string;
  roomCode: string;
  userId: string;
  sessionToken: string;
  displayName: string;
}

export interface PublicPurchasedPlayer {
  id: string;
  name: string;
  role: string;
  nationality: string;
  isOverseas: boolean;
  soldPriceCr: number;
  photoPath: string;
  setCode: string;
}

export interface PublicRetainedPlayer {
  id: string;
  name: string;
  role: string;
  nationality: string;
  isOverseas: boolean;
  salaryCr: number;
  isTraded: boolean;
  photoPath: string;
}

export interface PublicFranchiseResult {
  franchise: {
    id: string;
    officialId: string;
    name: string;
    shortName: string;
    primaryColor: string;
    secondaryColor: string;
    logoPath: string | null;
    logoDarkPath: string | null;
    homeVenue: string | null;
    titlesCount: number;
  };
  squadSize: number;
  overseasCount: number;
  purseTotalCr: number;
  purseSpentCr: number;
  purseRemainingCr: number;
  roleCounts: Record<string, number>;
  purchased: PublicPurchasedPlayer[];
  retained: PublicRetainedPlayer[];
}

export interface FinalAuctionResultsPayload {
  auctionId: string;
  roomCode: string;
  completedAt: number;
  summary: {
    totalPlayersSold: number;
    totalUnsold: number;
    totalSkipped: number;
    totalNotAuctioned?: number;
    totalSpendCr: number;
  };
  franchises: Record<string, PublicFranchiseResult>;
}
