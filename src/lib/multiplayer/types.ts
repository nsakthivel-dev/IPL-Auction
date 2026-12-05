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

export interface RoomChatMessage {
  id: string;
  roomId: string;
  userId?: string;
  displayName?: string;
  type: "CHAT" | "SYSTEM";
  message: string;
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

export interface MultiplayerAuctionState {
  round: "initial" | "accelerated";
  queueIds: string[];
  currentIndex: number;
  purchased: PurchasedPlayer[];
  unsoldIds: string[];
  skippedIds?: string[];
  lot: LotMachineState;
  countdownMs: number;
  phaseDurationMs: number;
  feed: AuctionFeedItem[];
}

export interface PublicRoomSnapshot {
  roomId: string;
  roomCode: string;
  hostUserId: string;
  status: RoomStatus;
  maxHumans: number;
  visibility: "PRIVATE";
  paceMode: SimulationPace;
  participants: RoomParticipant[];
  bots: RoomBot[];
  chat: RoomChatMessage[];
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
  unsoldCount: number;
  skippedCount: number;
  skipPoll: SkipSetPoll | null;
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
