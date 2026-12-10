import crypto from "crypto";
import { loadIplDataset, type IplDataset } from "../data-loader";
import { loadMegaAuctionDataset, type MegaAuctionDataset } from "../mega-auction-loader";
import { buildFranchiseRuntimeMap, formatCr, getNextBidAmount, roundCr } from "../auction-engine";
import { buildSetOrderedQueue, getOfficialSetCategory } from "../set-manager";
import { commitAtomicPurchase, validatePurchase } from "../squad-rules";
import { runBackgroundAuction } from "../ai/background-auction";
import { evaluateAllAiFranchises } from "../ai/bidding-engine";
import { MegaAuctionAIController } from "../ai/mega";
import { analyzeFranchiseSquad } from "../ai/squad-analyzer";
import {
  createInitialLotState,
  getFranchiseLotStatuses,
  type AuctionStatePhase,
  type SimulationPace,
} from "../ai/state-machine";
import type { AuctionPlayer, FranchiseRuntimeState } from "../types";
import { getRoomDatabase, type StoredParticipant, type StoredRoomRecord } from "./room-db";
import { persistFinalResultsIfCompleted } from "./results-store";
import { normalizeTeamCode } from "../team-config";
import type {
  ChatPlayerMention,
  ClientSessionCredentials,
  EndAuctionPoll,
  EndPollVote,
  MultiplayerAuctionState,
  PublicRoomSnapshot,
  RemainingSetPlayer,
  RoomChatMessage,
  SkipPollVote,
  SkipSetPoll,
} from "./types";

const MAX_HUMANS = 8;
const TOTAL_FRANCHISES = 10;
const BID_RATE_LIMIT_MS = 160;

const AVATARS = ["🏏", "⚡", "🔥", "👑", "🛡️", "🎯", "🏆", "🦁"];

function getPhaseDurationMs(phase: AuctionStatePhase): number {
  switch (phase) {
    case "PLAYER_INTRODUCTION":
      return 5000;
    case "OPEN_FOR_BIDDING":
      return 10000;
    case "BID_UPDATE":
      return 8000;
    case "GOING_ONCE":
      return 3000;
    case "GOING_TWICE":
      return 3000;
    case "FINAL_CALL":
      return 3000;
    default:
      return 0;
  }
}

function generateRoomCode(existingCodes: Set<string>): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += chars[crypto.randomInt(0, chars.length)];
    }
    if (!existingCodes.has(code)) return code;
  }
  return `IPL${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

export type RoomBroadcastListener = (roomId: string, snapshot: PublicRoomSnapshot) => void;

export class MultiplayerRoomManager {
  private dataset: IplDataset;
  private megaDataset: MegaAuctionDataset;
  private playerById: Map<string, AuctionPlayer>;
  private megaPlayerById: Map<string, AuctionPlayer>;
  private validFranchiseIds: Set<string>;
  private rooms = new Map<string, StoredRoomRecord>();
  private roomTimers = new Map<string, NodeJS.Timeout>();
  private pollTimers = new Map<string, NodeJS.Timeout>();
  private activePolls = new Map<string, SkipSetPoll>();
  private endPollTimers = new Map<string, NodeJS.Timeout>();
  private endPolls = new Map<string, EndAuctionPoll>();
  private aiCheckCountdown = new Map<string, number>();
  private lastBidAt = new Map<string, number>();
  private processedRequestIds = new Set<string>();
  private backgroundOpLocks = new Map<string, { operationId: string; statusLabel: string }>();
  private megaControllers = new Map<string, MegaAuctionAIController>();
  private listeners = new Set<RoomBroadcastListener>();

  private getMegaController(roomId: string): MegaAuctionAIController {
    let ctrl = this.megaControllers.get(roomId);
    if (!ctrl) {
      ctrl = new MegaAuctionAIController();
      this.megaControllers.set(roomId, ctrl);
    }
    return ctrl;
  }

  constructor() {
    this.dataset = loadIplDataset();
    this.megaDataset = loadMegaAuctionDataset();
    this.playerById = new Map(this.dataset.finalAuctionList.map((p) => [p.id, p]));
    this.megaPlayerById = new Map(this.megaDataset.finalAuctionList.map((p) => [p.id, p]));
    this.validFranchiseIds = new Set(this.dataset.franchises.map((f) => f.shortName));
    this.hydrateFromDatabase();
  }

  getRoomAuctionType(roomId: string): "normal" | "mega" {
    const room = this.rooms.get(roomId);
    return room?.auctionType === "mega" ? "mega" : "normal";
  }

  private validateMegaSetSequence(finalAuctionList: AuctionPlayer[]): {
    ok: boolean;
    error?: string;
  } {
    const legInd = finalAuctionList.filter((p) => p.setNo === 1 && p.setCode === "LEG-IND");
    const legOvs = finalAuctionList.filter((p) => p.setNo === 2 && p.setCode === "LEG-OVS");
    if (legInd.length === 0 || legOvs.length === 0) {
      return {
        ok: false,
        error:
          "Mega Auction configuration error: Legend Set (Set 01 LEG-IND / Set 02 LEG-OVS) is empty or missing. Cannot start auction.",
      };
    }
    return { ok: true };
  }

  private getRoomDataset(room: StoredRoomRecord) {
    if (room.auctionType === "mega") {
      return {
        auctionType: "mega" as const,
        franchises: this.megaDataset.franchises,
        retainedPlayers: this.megaDataset.retainedPlayers,
        finalAuctionList: this.megaDataset.finalAuctionList,
        playerById: this.megaPlayerById,
        playerStatistics: this.dataset.playerStatistics,
      };
    }
    return {
      auctionType: "normal" as const,
      franchises: this.dataset.franchises,
      retainedPlayers: this.dataset.retainedPlayers,
      finalAuctionList: this.dataset.finalAuctionList,
      playerById: this.playerById,
      playerStatistics: this.dataset.playerStatistics,
    };
  }

  private hydrateFromDatabase() {
    const db = getRoomDatabase();
    const stored = db.loadAllRooms();
    for (const room of stored) {
      let migrated = false;
      for (const p of room.participants) {
        if (p.franchiseId) {
          const norm = normalizeTeamCode(p.franchiseId);
          if (norm !== p.franchiseId) {
            p.franchiseId = norm;
            migrated = true;
          }
        }
      }
      for (const b of room.bots) {
        const norm = normalizeTeamCode(b.franchiseId);
        if (norm !== b.franchiseId) {
          b.franchiseId = norm;
          migrated = true;
        }
      }
      if (room.auctionState) {
        for (const pur of room.auctionState.purchased) {
          const norm = normalizeTeamCode(pur.soldToTeam);
          if (norm !== pur.soldToTeam) {
            pur.soldToTeam = norm;
            migrated = true;
          }
        }
        const lot = room.auctionState.lot;
        if (lot.leaderTeamId) {
          const norm = normalizeTeamCode(lot.leaderTeamId);
          if (norm !== lot.leaderTeamId) {
            lot.leaderTeamId = norm;
            migrated = true;
          }
        }
        if (Array.isArray(lot.withdrawnTeams)) {
          const normWithdrawn = lot.withdrawnTeams.map(normalizeTeamCode);
          if (normWithdrawn.some((t, i) => t !== lot.withdrawnTeams[i])) {
            lot.withdrawnTeams = normWithdrawn;
            migrated = true;
          }
        }
      }
      // If a room was LIVE when server stopped, pause it safely for recovery
      if (room.status === "LIVE") {
        room.status = "PAUSED";
        migrated = true;
      }
      if (migrated) {
        db.saveRoom(room);
      }
      this.rooms.set(room.roomId, room);
    }
  }

  onBroadcast(listener: RoomBroadcastListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emitRoomUpdate(room: StoredRoomRecord) {
    const snap = this.buildPublicSnapshot(room);
    for (const listener of this.listeners) {
      listener(room.roomId, snap);
    }
  }

  private persist(room: StoredRoomRecord) {
    room.updatedAt = Date.now();
    getRoomDatabase().saveRoom(room);
  }

  private pushSystemChat(room: StoredRoomRecord, message: string) {
    const msg: RoomChatMessage = {
      id: crypto.randomUUID(),
      roomId: room.roomId,
      type: "SYSTEM",
      message,
      timestamp: Date.now(),
    };
    room.chat = [...room.chat.slice(-1999), msg];
    getRoomDatabase().appendChat(msg);
  }

  private findRoomByCode(code: string): StoredRoomRecord | null {
    const norm = code.trim().toUpperCase();
    for (const room of this.rooms.values()) {
      if (room.roomCode === norm) return room;
    }
    return null;
  }

  getRoomByCodeOrId(codeOrId: string): PublicRoomSnapshot | null {
    const direct = this.rooms.get(codeOrId);
    if (direct) return this.buildPublicSnapshot(direct);
    const byCode = this.findRoomByCode(codeOrId);
    return byCode ? this.buildPublicSnapshot(byCode) : null;
  }

  authenticateSession(
    roomId: string,
    userId: string,
    sessionToken: string
  ): StoredParticipant | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const p = room.participants.find(
      (part) => part.userId === userId && part.sessionToken === sessionToken
    );
    return p ?? null;
  }

  createRoom(displayName: string, auctionType: "normal" | "mega" = "normal"): {
    ok: true;
    credentials: ClientSessionCredentials;
    snapshot: PublicRoomSnapshot;
  } | { ok: false; error: string } {
    const cleanName = displayName.trim().slice(0, 24);
    if (cleanName.length < 2) {
      return { ok: false, error: "Display name must be at least 2 characters." };
    }

    const existingCodes = new Set(Array.from(this.rooms.values()).map((r) => r.roomCode));
    const roomId = crypto.randomUUID();
    const roomCode = generateRoomCode(existingCodes);
    const userId = crypto.randomUUID();
    const sessionToken = crypto.randomBytes(24).toString("hex");
    const now = Date.now();

    const host: StoredParticipant = {
      userId,
      sessionToken,
      displayName: cleanName,
      avatar: AVATARS[0],
      franchiseId: null,
      isHost: true,
      isReady: false,
      isConnected: true,
      joinedAt: now,
    };

    const room: StoredRoomRecord = {
      roomId,
      roomCode,
      auctionType,
      hostUserId: userId,
      status: "WAITING",
      maxHumans: MAX_HUMANS,
      visibility: "PRIVATE",
      paceMode: "realistic",
      auctionState: null,
      createdAt: now,
      updatedAt: now,
      participants: [host],
      bots: [],
      chat: [],
    };

    this.rooms.set(roomId, room);
    this.persist(room);
    this.pushSystemChat(room, `${cleanName} created room ${roomCode}.`);

    return {
      ok: true,
      credentials: {
        roomId,
        roomCode,
        userId,
        sessionToken,
        displayName: cleanName,
      },
      snapshot: this.buildPublicSnapshot(room),
    };
  }

  validateInvite(
    roomCode: string,
    existingSession?: { userId?: string; sessionToken?: string }
  ):
    | {
        ok: true;
        canReconnect: boolean;
        roomId: string;
        roomCode: string;
        humanCount: number;
        maxHumans: number;
      }
    | { ok: false; error: string; errorCode: string } {
    const normalizedCode = roomCode.trim().toUpperCase();
    if (!normalizedCode || normalizedCode.length < 4) {
      return {
        ok: false,
        errorCode: "INVALID_CODE",
        error: "Invalid invitation link. Room code is missing or malformed.",
      };
    }

    const room = this.findRoomByCode(normalizedCode);
    if (!room) {
      return {
        ok: false,
        errorCode: "ROOM_NOT_FOUND",
        error: "Room not found. Please check the invitation code.",
      };
    }

    if (existingSession?.userId && existingSession?.sessionToken) {
      const existing = room.participants.find(
        (p) =>
          p.userId === existingSession.userId &&
          p.sessionToken === existingSession.sessionToken
      );
      if (existing) {
        return {
          ok: true,
          canReconnect: true,
          roomId: room.roomId,
          roomCode: room.roomCode,
          humanCount: room.participants.length,
          maxHumans: room.maxHumans,
        };
      }
    }

    if (room.status === "COMPLETED" || room.participants.length === 0) {
      return {
        ok: false,
        errorCode: "ROOM_CLOSED",
        error: "This auction room is closed and no longer available.",
      };
    }

    if (room.status !== "WAITING") {
      return {
        ok: false,
        errorCode: "ROOM_STARTED",
        error: "This room is no longer accepting participants because the auction has already started.",
      };
    }

    if (room.participants.length >= room.maxHumans) {
      return {
        ok: false,
        errorCode: "ROOM_FULL",
        error: `Room is full (${room.maxHumans}/${room.maxHumans} human players).`,
      };
    }

    return {
      ok: true,
      canReconnect: false,
      roomId: room.roomId,
      roomCode: room.roomCode,
      humanCount: room.participants.length,
      maxHumans: room.maxHumans,
    };
  }

  joinRoom(
    roomCode: string,
    displayName: string,
    existingSession?: { userId?: string; sessionToken?: string }
  ): {
    ok: true;
    credentials: ClientSessionCredentials;
    snapshot: PublicRoomSnapshot;
  } | { ok: false; error: string; errorCode?: string } {
    const normalizedCode = roomCode.trim().toUpperCase();
    if (!normalizedCode || normalizedCode.length < 4) {
      return {
        ok: false,
        errorCode: "INVALID_CODE",
        error: "Invalid invitation link. Room code is missing or malformed.",
      };
    }

    const room = this.findRoomByCode(normalizedCode);
    if (!room) {
      return {
        ok: false,
        errorCode: "ROOM_NOT_FOUND",
        error: "Room not found. Please check the invitation code.",
      };
    }

    // Reconnection path via valid sessionToken
    if (existingSession?.userId && existingSession?.sessionToken) {
      const existing = room.participants.find(
        (p) =>
          p.userId === existingSession.userId &&
          p.sessionToken === existingSession.sessionToken
      );
      if (existing) {
        existing.isConnected = true;
        this.persist(room);
        this.emitRoomUpdate(room);
        return {
          ok: true,
          credentials: {
            roomId: room.roomId,
            roomCode: room.roomCode,
            userId: existing.userId,
            sessionToken: existing.sessionToken,
            displayName: existing.displayName,
          },
          snapshot: this.buildPublicSnapshot(room),
        };
      }
    }

    if (room.status === "COMPLETED") {
      return {
        ok: false,
        errorCode: "ROOM_CLOSED",
        error: "This auction room is closed and no longer available.",
      };
    }

    if (room.participants.length === 0) {
      return {
        ok: false,
        errorCode: "ROOM_CLOSED",
        error: "This auction room is closed and no longer available.",
      };
    }

    if (room.status !== "WAITING") {
      return {
        ok: false,
        errorCode: "ROOM_STARTED",
        error: "This room is no longer accepting participants because the auction has already started.",
      };
    }

    if (room.participants.length >= room.maxHumans) {
      return {
        ok: false,
        errorCode: "ROOM_FULL",
        error: `Room is full (${room.maxHumans}/${room.maxHumans} human players).`,
      };
    }

    const cleanName = displayName.trim().slice(0, 20);
    if (cleanName.length < 2) {
      return {
        ok: false,
        errorCode: "INVALID_NAME",
        error: "Please enter a display name (at least 2 characters).",
      };
    }

    if (
      room.participants.some(
        (p) => p.displayName.toLowerCase() === cleanName.toLowerCase()
      )
    ) {
      return {
        ok: false,
        errorCode: "DUPLICATE_NAME",
        error: "A participant with that display name is already in this room. Please choose another name.",
      };
    }

    const userId = crypto.randomUUID();
    const sessionToken = crypto.randomBytes(24).toString("hex");
    const avatar = AVATARS[room.participants.length % AVATARS.length];

    const participant: StoredParticipant = {
      userId,
      sessionToken,
      displayName: cleanName,
      avatar,
      franchiseId: null,
      isHost: false,
      isReady: false,
      isConnected: true,
      joinedAt: Date.now(),
    };

    room.participants.push(participant);
    this.pushSystemChat(room, `${cleanName} joined the room.`);
    this.persist(room);
    this.emitRoomUpdate(room);

    return {
      ok: true,
      credentials: {
        roomId: room.roomId,
        roomCode: room.roomCode,
        userId,
        sessionToken,
        displayName: cleanName,
      },
      snapshot: this.buildPublicSnapshot(room),
    };
  }

  markConnected(roomId: string, userId: string, connected: boolean) {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const p = room.participants.find((x) => x.userId === userId);
    if (!p) return;

    p.isConnected = connected;

    if (!connected && p.isHost) {
      // Transfer host authority to earliest-joined connected human if available
      const nextHost = room.participants.find(
        (x) => x.userId !== userId && x.isConnected
      );
      if (nextHost) {
        p.isHost = false;
        nextHost.isHost = true;
        room.hostUserId = nextHost.userId;
        this.pushSystemChat(
          room,
          `${p.displayName} disconnected. Host transferred to ${nextHost.displayName}.`
        );
      } else if (room.status === "LIVE") {
        // Nobody connected: pause safely for recovery
        room.status = "PAUSED";
        this.stopTimer(room.roomId);
        this.pushSystemChat(
          room,
          `All participants disconnected. Auction paused for recovery.`
        );
      }
    } else if (!connected && room.status === "LIVE") {
      const anyConnected = room.participants.some((x) => x.isConnected);
      if (!anyConnected) {
        room.status = "PAUSED";
        this.stopTimer(room.roomId);
        this.pushSystemChat(
          room,
          `All participants disconnected. Auction paused for recovery.`
        );
      }
    }

    this.persist(room);
    this.emitRoomUpdate(room);
  }

  leaveRoom(roomId: string, userId: string): { ok: true } | { ok: false; error: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    const idx = room.participants.findIndex((p) => p.userId === userId);
    if (idx === -1) return { ok: false, error: "Not a member of this room." };

    if (room.status === "LIVE" || room.status === "PAUSED") {
      // During live auction, leaving marks disconnected so franchise/purse/squad remain intact
      this.markConnected(roomId, userId, false);
      return { ok: true };
    }

    const [removed] = room.participants.splice(idx, 1);
    if (removed.isHost && room.participants.length > 0) {
      room.participants[0].isHost = true;
      room.hostUserId = room.participants[0].userId;
      this.pushSystemChat(
        room,
        `${removed.displayName} left. ${room.participants[0].displayName} is now host.`
      );
    } else {
      this.pushSystemChat(room, `${removed.displayName} left the room.`);
    }

    this.persist(room);
    this.emitRoomUpdate(room);
    return { ok: true };
  }

  selectFranchise(
    roomId: string,
    userId: string,
    franchiseId: string | null
  ): { ok: true } | { ok: false; error: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (room.status !== "WAITING") {
      return { ok: false, error: "Franchise selection is locked once auction starts." };
    }

    const participant = room.participants.find((p) => p.userId === userId);
    if (!participant) return { ok: false, error: "Participant not found." };

    if (franchiseId !== null) {
      if (!this.validFranchiseIds.has(franchiseId)) {
        return { ok: false, error: "Invalid franchise ID." };
      }
      const claimedByHuman = room.participants.some(
        (p) => p.userId !== userId && p.franchiseId === franchiseId
      );
      if (claimedByHuman) {
        return { ok: false, error: `${franchiseId} is already selected by another player.` };
      }
      // If an AI bot currently holds this franchise, release the bot so the human can take it
      const botIdx = room.bots.findIndex((b) => b.franchiseId === franchiseId);
      if (botIdx !== -1) {
        room.bots.splice(botIdx, 1);
      }
    }

    participant.franchiseId = franchiseId;
    participant.isReady = false;
    this.persist(room);
    this.emitRoomUpdate(room);
    return { ok: true };
  }

  setReady(
    roomId: string,
    userId: string,
    ready: boolean
  ): { ok: true } | { ok: false; error: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (room.status !== "WAITING") {
      return { ok: false, error: "Auction has already started." };
    }

    const participant = room.participants.find((p) => p.userId === userId);
    if (!participant) return { ok: false, error: "Participant not found." };

    if (ready && !participant.franchiseId) {
      return { ok: false, error: "Select a franchise before marking ready." };
    }

    participant.isReady = ready;
    this.persist(room);
    this.emitRoomUpdate(room);
    return { ok: true };
  }

  addBot(
    roomId: string,
    hostUserId: string,
    franchiseId: string
  ): { ok: true } | { ok: false; error: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (room.hostUserId !== hostUserId) {
      return { ok: false, error: "Only the room host can manage bots." };
    }
    if (room.status !== "WAITING") {
      return { ok: false, error: "Cannot modify bots after auction starts." };
    }
    if (!this.validFranchiseIds.has(franchiseId)) {
      return { ok: false, error: "Invalid franchise ID." };
    }
    if (room.participants.some((p) => p.franchiseId === franchiseId)) {
      return { ok: false, error: `${franchiseId} is controlled by a human player.` };
    }
    if (room.bots.some((b) => b.franchiseId === franchiseId)) {
      return { ok: false, error: `${franchiseId} already has a bot.` };
    }
    if (room.participants.length + room.bots.length >= TOTAL_FRANCHISES) {
      return { ok: false, error: "All 10 franchises are already assigned." };
    }

    room.bots.push({ franchiseId, addedAt: Date.now() });
    this.pushSystemChat(room, `AI Bot assigned to ${franchiseId}.`);
    this.persist(room);
    this.emitRoomUpdate(room);
    return { ok: true };
  }

  removeBot(
    roomId: string,
    hostUserId: string,
    franchiseId: string
  ): { ok: true } | { ok: false; error: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (room.hostUserId !== hostUserId) {
      return { ok: false, error: "Only the room host can manage bots." };
    }
    if (room.status !== "WAITING") {
      return { ok: false, error: "Cannot modify bots after auction starts." };
    }

    const before = room.bots.length;
    room.bots = room.bots.filter((b) => b.franchiseId !== franchiseId);
    if (room.bots.length === before) {
      return { ok: false, error: `No bot assigned to ${franchiseId}.` };
    }

    this.pushSystemChat(room, `Removed AI Bot from ${franchiseId}.`);
    this.persist(room);
    this.emitRoomUpdate(room);
    return { ok: true };
  }

  autoFillBots(
    roomId: string,
    hostUserId: string
  ): { ok: true } | { ok: false; error: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (room.hostUserId !== hostUserId) {
      return { ok: false, error: "Only the room host can manage bots." };
    }
    if (room.status !== "WAITING") {
      return { ok: false, error: "Cannot modify bots after auction starts." };
    }

    const taken = new Set<string>([
      ...room.participants.map((p) => p.franchiseId).filter((x): x is string => Boolean(x)),
      ...room.bots.map((b) => b.franchiseId),
    ]);

    const ds = this.getRoomDataset(room);
    const maxBotsAllowed = Math.max(0, TOTAL_FRANCHISES - room.participants.length);
    let added = 0;
    const now = Date.now();
    for (const f of ds.franchises) {
      if (room.bots.length >= maxBotsAllowed) break;
      if (!taken.has(f.shortName)) {
        room.bots.push({ franchiseId: f.shortName, addedAt: now });
        taken.add(f.shortName);
        added++;
      }
    }

    if (added > 0) {
      this.pushSystemChat(room, `Auto-filled ${added} remaining franchises with AI bots.`);
      this.persist(room);
      this.emitRoomUpdate(room);
    }
    return { ok: true };
  }

  kickParticipant(
    roomId: string,
    hostUserId: string,
    targetUserId: string
  ): { ok: true } | { ok: false; error: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (room.hostUserId !== hostUserId) {
      return { ok: false, error: "Only the room host can remove participants." };
    }
    if (targetUserId === hostUserId) {
      return { ok: false, error: "Host cannot remove themselves." };
    }
    if (room.status !== "WAITING") {
      return { ok: false, error: "Cannot remove participants once auction is live." };
    }

    const idx = room.participants.findIndex((p) => p.userId === targetUserId);
    if (idx === -1) return { ok: false, error: "Participant not found." };
    const [removed] = room.participants.splice(idx, 1);
    this.pushSystemChat(room, `${removed.displayName} was removed by the host.`);
    this.persist(room);
    this.emitRoomUpdate(room);
    return { ok: true };
  }

  evaluateStartReadiness(room: StoredRoomRecord): {
    canStart: boolean;
    reason: string | null;
  } {
    if (room.status !== "WAITING" && room.status !== "STARTING") {
      return { canStart: false, reason: "Auction already started" };
    }
    if (room.participants.length === 0) {
      return { canStart: false, reason: "At least 1 human participant required" };
    }
    const missingFranchise = room.participants.filter((p) => !p.franchiseId);
    if (missingFranchise.length > 0) {
      return {
        canStart: false,
        reason: `Waiting for ${missingFranchise[0].displayName} to select a franchise`,
      };
    }
    const notReady = room.participants.filter((p) => !p.isReady);
    if (notReady.length > 0) {
      return {
        canStart: false,
        reason: `Waiting for ${notReady[0].displayName} to confirm Ready`,
      };
    }

    const assigned = new Set<string>();
    for (const p of room.participants) {
      if (p.franchiseId) {
        if (assigned.has(p.franchiseId)) {
          return { canStart: false, reason: `Duplicate franchise: ${p.franchiseId}` };
        }
        assigned.add(p.franchiseId);
      }
    }
    for (const b of room.bots) {
      if (assigned.has(b.franchiseId)) {
        return { canStart: false, reason: `Duplicate franchise: ${b.franchiseId}` };
      }
      assigned.add(b.franchiseId);
    }

    if (assigned.size !== TOTAL_FRANCHISES) {
      return {
        canStart: false,
        reason: `${TOTAL_FRANCHISES - assigned.size} franchise(s) unassigned — add or auto-fill bots`,
      };
    }

    return { canStart: true, reason: null };
  }

  enterAuctionFloor(
    roomId: string,
    hostUserId: string
  ): { ok: true } | { ok: false; error: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (room.hostUserId !== hostUserId) {
      return { ok: false, error: "Only the room host can enter the auction floor." };
    }
    if (room.status !== "WAITING") {
      return { ok: false, error: "Room has already entered the auction floor." };
    }

    const check = this.evaluateStartReadiness(room);
    if (!check.canStart) {
      return { ok: false, error: check.reason || "Room is not ready to start." };
    }

    const ds = this.getRoomDataset(room);
    if (ds.auctionType === "mega") {
      const seqCheck = this.validateMegaSetSequence(ds.finalAuctionList);
      if (!seqCheck.ok) {
        return { ok: false, error: seqCheck.error! };
      }
    }
    const queue = buildSetOrderedQueue(ds.finalAuctionList);
    const firstPlayer = queue[0] ?? null;
    const initLot = {
      ...createInitialLotState(firstPlayer),
      phase: "READY" as AuctionStatePhase,
    };

    room.status = "STARTING";
    room.auctionState = {
      round: "initial",
      queueIds: queue.map((p) => p.id),
      currentIndex: 0,
      purchased: [],
      unsoldIds: [],
      skippedIds: [],
      currentLotBids: [],
      soldBidHistories: {},
      lot: initLot,
      countdownMs: 0,
      phaseDurationMs: 0,
      feed: [],
    };

    this.pushSystemChat(
      room,
      "All 10 franchises locked. Waiting for the host to start the auction."
    );
    this.persist(room);
    this.emitRoomUpdate(room);
    return { ok: true };
  }

  startAuction(
    roomId: string,
    hostUserId: string
  ): { ok: true } | { ok: false; error: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (room.hostUserId !== hostUserId) {
      return { ok: false, error: "Only the room host can start the auction." };
    }
    if (room.status !== "WAITING" && room.status !== "STARTING") {
      return { ok: false, error: "Auction has already started." };
    }

    const check = this.evaluateStartReadiness(room);
    if (!check.canStart) {
      return { ok: false, error: check.reason || "Room is not ready to start." };
    }

    const ds = this.getRoomDataset(room);
    if (ds.auctionType === "mega") {
      const seqCheck = this.validateMegaSetSequence(ds.finalAuctionList);
      if (!seqCheck.ok) {
        return { ok: false, error: seqCheck.error! };
      }
    }
    if (room.status === "STARTING" && room.auctionState && room.auctionState.queueIds.length > 0) {
      const firstId = room.auctionState.queueIds[0];
      const firstPlayer = firstId ? ds.playerById.get(firstId) ?? null : null;
      const initLot = createInitialLotState(firstPlayer);
      const dur = getPhaseDurationMs(initLot.phase);

      room.status = "LIVE";
      room.auctionState.lot = initLot;
      room.auctionState.currentLotBids = [];
      room.auctionState.soldBidHistories = room.auctionState.soldBidHistories ?? {};
      room.auctionState.countdownMs = dur;
      room.auctionState.phaseDurationMs = dur;
      room.auctionState.feed = firstPlayer
        ? [
            {
              id: crypto.randomUUID(),
              type: "INTRO",
              message: `SET ${firstPlayer.setNo} • ${firstPlayer.setCode}: ${firstPlayer.name} (${firstPlayer.role}) • Base ${formatCr(
                firstPlayer.reservePriceCr
              )}`,
              timestamp: Date.now(),
            },
          ]
        : [];
    } else {
      const queue = buildSetOrderedQueue(ds.finalAuctionList);
      const firstPlayer = queue[0] ?? null;
      const initLot = createInitialLotState(firstPlayer);
      const dur = getPhaseDurationMs(initLot.phase);

      room.status = "LIVE";
      room.auctionState = {
        round: "initial",
        queueIds: queue.map((p) => p.id),
        currentIndex: 0,
        purchased: [],
        unsoldIds: [],
        skippedIds: [],
        currentLotBids: [],
        soldBidHistories: {},
        lot: initLot,
        countdownMs: dur,
        phaseDurationMs: dur,
        feed: firstPlayer
          ? [
              {
                id: crypto.randomUUID(),
                type: "INTRO",
                message: `SET ${firstPlayer.setNo} • ${firstPlayer.setCode}: ${firstPlayer.name} (${firstPlayer.role}) • Base ${formatCr(
                  firstPlayer.reservePriceCr
                )}`,
                timestamp: Date.now(),
              },
            ]
          : [],
      };
    }

    this.pushSystemChat(room, "Auction started! All 10 franchises locked.");
    this.persist(room);
    this.emitRoomUpdate(room);
    this.startTimer(room.roomId);
    return { ok: true };
  }

  pauseAuction(
    roomId: string,
    hostUserId: string
  ): { ok: true } | { ok: false; error: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (room.hostUserId !== hostUserId) {
      return { ok: false, error: "Only the room host can pause the auction." };
    }
    if (room.status !== "LIVE") {
      return { ok: false, error: "Auction is not currently live." };
    }

    room.status = "PAUSED";
    this.stopTimer(room.roomId);
    this.pushSystemChat(room, "Auction paused by host.");
    this.persist(room);
    this.emitRoomUpdate(room);
    return { ok: true };
  }

  resumeAuction(
    roomId: string,
    hostUserId: string
  ): { ok: true } | { ok: false; error: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (room.hostUserId !== hostUserId) {
      return { ok: false, error: "Only the room host can resume the auction." };
    }
    if (room.status !== "PAUSED") {
      return { ok: false, error: "Auction is not paused." };
    }

    room.status = "LIVE";
    this.pushSystemChat(room, "Auction resumed by host.");
    this.persist(room);
    this.emitRoomUpdate(room);
    this.startTimer(room.roomId);
    return { ok: true };
  }

  endAuction(
    roomId: string,
    userId: string
  ): { ok: true; poll?: EndAuctionPoll | null; endedImmediately?: boolean } | { ok: false; error: string } {
    return this.requestEndAuction(roomId, userId);
  }

  requestEndAuction(
    roomId: string,
    userId: string,
    durationMs = 20000
  ): { ok: true; poll: EndAuctionPoll | null; endedImmediately?: boolean } | { ok: false; error: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (room.status === "COMPLETED") {
      return { ok: false, error: "Auction is already completed." };
    }
    if (room.status === "WAITING") {
      return { ok: false, error: "Auction has not started yet." };
    }
    if (!room.auctionState) {
      return { ok: false, error: "Auction state is not initialized." };
    }
    if (this.backgroundOpLocks.has(roomId)) {
      return { ok: false, error: "Background auction processing is already in progress." };
    }

    const participant = room.participants.find((p) => p.userId === userId);
    if (!participant) {
      return { ok: false, error: "Only human room participants can request to end the auction." };
    }

    const totalHumans = Math.max(1, room.participants.length);

    // Solo / 1-human room: simulate remaining auction immediately after confirmation
    if (totalHumans <= 1) {
      this.stopPollTimer(roomId);
      this.stopEndPollTimer(roomId);
      this.activePolls.delete(roomId);
      this.endPolls.delete(roomId);
      this.executeEndAuctionWithAi(room);
      return { ok: true, poll: null, endedImmediately: true };
    }

    const existing = this.endPolls.get(roomId);
    if (existing && existing.status === "ACTIVE") {
      return { ok: false, error: "An End Auction vote is already in progress." };
    }

    this.stopEndPollTimer(roomId);
    const now = Date.now();
    const requiredMajority = Math.floor(totalHumans / 2) + 1;
    const poll: EndAuctionPoll = {
      pollId: crypto.randomUUID(),
      requestedByUserId: participant.userId,
      requestedByName: participant.displayName,
      status: "ACTIVE",
      votes: { [participant.userId]: "END" },
      endCount: 1,
      continueCount: 0,
      remainingVoters: Math.max(0, totalHumans - 1),
      requiredMajority,
      totalHumans,
      remainingMs: durationMs,
      createdAt: now,
      expiresAt: now + durationMs,
      resolvedMessage: null,
    };

    this.endPolls.set(roomId, poll);
    this.pushSystemChat(
      room,
      `${participant.displayName} requested a majority vote to End Auction and simulate remaining players (${poll.endCount}/${poll.requiredMajority} needed).`
    );
    this.startEndPollTimer(roomId, poll.pollId);
    this.emitRoomUpdate(room);
    return { ok: true, poll };
  }

  castEndVote(
    roomId: string,
    userId: string,
    pollId: string,
    vote: EndPollVote
  ): { ok: true; poll: EndAuctionPoll } | { ok: false; error: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if ((room.status !== "LIVE" && room.status !== "PAUSED" && room.status !== "STARTING") || !room.auctionState) {
      return { ok: false, error: "Auction is not active." };
    }
    const participant = room.participants.find((p) => p.userId === userId);
    if (!participant) {
      return { ok: false, error: "Only human room participants can vote." };
    }
    if (vote !== "END" && vote !== "CONTINUE") {
      return { ok: false, error: "Invalid vote option." };
    }

    const poll = this.endPolls.get(roomId);
    if (!poll || poll.pollId !== pollId) {
      return { ok: false, error: "End Auction poll not found." };
    }
    if (poll.status !== "ACTIVE") {
      return { ok: false, error: "This End Auction vote has already closed." };
    }
    if (Date.now() >= poll.expiresAt) {
      this.expireEndPoll(room, poll);
      return { ok: false, error: "This End Auction vote has expired." };
    }
    if (poll.votes[participant.userId]) {
      return { ok: false, error: "You have already voted in this End Auction poll." };
    }

    poll.votes[participant.userId] = vote;
    const humanIds = new Set(room.participants.map((p) => p.userId));
    const totalHumans = Math.max(1, humanIds.size);
    const requiredMajority = Math.floor(totalHumans / 2) + 1;
    poll.totalHumans = totalHumans;
    poll.requiredMajority = requiredMajority;

    let endCount = 0;
    let continueCount = 0;
    for (const [voterId, v] of Object.entries(poll.votes)) {
      if (!humanIds.has(voterId)) continue;
      if (v === "END") endCount += 1;
      else if (v === "CONTINUE") continueCount += 1;
    }

    poll.endCount = endCount;
    poll.continueCount = continueCount;
    poll.remainingVoters = Math.max(0, totalHumans - (endCount + continueCount));

    if (endCount >= requiredMajority) {
      poll.status = "APPROVED";
      poll.remainingMs = 0;
      poll.resolvedMessage = "END AUCTION APPROVED — COMPLETING AUCTION VIA AI";
      this.stopEndPollTimer(roomId);
      this.scheduleEndPollCleanup(roomId, poll.pollId);
      this.executeEndAuctionWithAi(room);
      return { ok: true, poll };
    }

    const totalVoted = endCount + continueCount;
    if (continueCount >= requiredMajority || totalVoted >= totalHumans) {
      poll.status = "REJECTED";
      poll.remainingMs = 0;
      poll.resolvedMessage = "Majority voted to continue the auction.";
      this.stopEndPollTimer(roomId);
      this.scheduleEndPollCleanup(roomId, poll.pollId);
      this.pushSystemChat(room, "End Auction vote rejected by majority. Auction continues.");
      this.emitRoomUpdate(room);
      return { ok: true, poll };
    }

    this.emitRoomUpdate(room);
    return { ok: true, poll };
  }

  private startEndPollTimer(roomId: string, pollId: string) {
    this.stopEndPollTimer(roomId);
    const interval = setInterval(() => {
      const room = this.rooms.get(roomId);
      const poll = this.endPolls.get(roomId);
      if (!room || !poll || poll.pollId !== pollId || poll.status !== "ACTIVE") {
        this.stopEndPollTimer(roomId);
        return;
      }
      const remaining = Math.max(0, poll.expiresAt - Date.now());
      poll.remainingMs = remaining;
      if (remaining <= 0) {
        this.expireEndPoll(room, poll);
      } else {
        this.emitRoomUpdate(room);
      }
    }, 500);
    if (typeof interval.unref === "function") interval.unref();
    this.endPollTimers.set(roomId, interval);
  }

  private stopEndPollTimer(roomId: string) {
    const t = this.endPollTimers.get(roomId);
    if (t) {
      clearInterval(t);
      this.endPollTimers.delete(roomId);
    }
  }

  private scheduleEndPollCleanup(roomId: string, pollId: string) {
    const timer = setTimeout(() => {
      const current = this.endPolls.get(roomId);
      if (current && current.pollId === pollId && current.status !== "ACTIVE") {
        this.endPolls.delete(roomId);
        const room = this.rooms.get(roomId);
        if (room) this.emitRoomUpdate(room);
      }
    }, 6000);
    if (typeof timer.unref === "function") timer.unref();
  }

  private expireEndPoll(room: StoredRoomRecord, poll: EndAuctionPoll) {
    if (poll.status !== "ACTIVE") return;
    poll.status = "EXPIRED";
    poll.remainingMs = 0;
    poll.resolvedMessage = "End Auction vote expired. Auction continues.";
    this.stopEndPollTimer(room.roomId);
    this.scheduleEndPollCleanup(room.roomId, poll.pollId);
    this.pushSystemChat(room, "End Auction vote expired. Auction continues.");
    this.emitRoomUpdate(room);
  }

  private executeEndAuctionWithAi(room: StoredRoomRecord) {
    const st = room.auctionState;
    if (!st || room.status === "COMPLETED" || this.backgroundOpLocks.has(room.roomId)) return;

    const operationId = crypto.randomUUID();
    this.backgroundOpLocks.set(room.roomId, {
      operationId,
      statusLabel: "COMPLETING AUCTION",
    });

    try {
      this.stopTimer(room.roomId);
      this.stopPollTimer(room.roomId);
      this.stopEndPollTimer(room.roomId);
      this.activePolls.delete(room.roomId);
      this.aiCheckCountdown.set(room.roomId, 0);

      const humanFranchiseIds = new Set(
        room.participants
          .map((p) => p.franchiseId)
          .filter((fid): fid is string => Boolean(fid))
      );

      const alreadyProcessed = new Set<string>([
        ...st.purchased.map((p) => p.id),
        ...st.unsoldIds,
        ...(st.skippedIds ?? []),
      ]);

      const ds = this.getRoomDataset(room);
      const playersToProcess: AuctionPlayer[] = [];
      const seen = new Set<string>();
      for (let i = st.currentIndex; i < st.queueIds.length; i++) {
        const pid = st.queueIds[i];
        if (!pid || seen.has(pid)) continue;
        const isUnresolvedCurrent =
          i === st.currentIndex && st.lot.player?.id === pid && !st.lot.resolved;
        if (!isUnresolvedCurrent && alreadyProcessed.has(pid)) continue;
        const player = ds.playerById.get(pid);
        if (!player) continue;
        seen.add(pid);
        playersToProcess.push(player);
      }

      const initialLot =
        st.lot.player && !st.lot.resolved
          ? {
              playerId: st.lot.player.id,
              currentBidCr: st.lot.currentBidCr,
              leaderTeamId: st.lot.leaderTeamId,
              withdrawnTeams: new Set<string>([
                ...st.lot.withdrawnTeams,
                ...humanFranchiseIds,
              ]),
              initialBids: [...(st.currentLotBids ?? [])],
            }
          : null;

      const bgResult = runBackgroundAuction({
        operationId,
        franchises: ds.franchises,
        retainedPlayers: ds.retainedPlayers,
        initialPurchased: st.purchased,
        playersToProcess,
        remainingQueueAfterScope: [],
        excludedTeamIds: humanFranchiseIds,
        statsMap: ds.playerStatistics,
        round: st.round,
        auctionType: room.auctionType,
        initialLot,
      });

      st.purchased = bgResult.purchasedPlayers;
      if (Object.keys(bgResult.bidHistoriesByPlayerId).length > 0) {
        st.soldBidHistories = {
          ...(st.soldBidHistories ?? {}),
          ...bgResult.bidHistoriesByPlayerId,
        };
      }
      const unsoldSet = new Set(st.unsoldIds);
      for (const u of bgResult.unsoldResults) {
        if (!unsoldSet.has(u.id)) {
          unsoldSet.add(u.id);
          st.unsoldIds.push(u.id);
        }
      }

      st.currentLotBids = [];
      st.currentIndex = st.queueIds.length;
      st.aiOnlySetNo = null;
      st.aiOnlySetCode = null;
      st.aiOnlySetName = null;
      st.userSkippedTeams = [];
      st.lot = createInitialLotState(null);
      st.countdownMs = 0;
      st.phaseDurationMs = 0;

      const purchasedIds = new Set(st.purchased.map((p) => p.id));
      const allUnsoldIds = new Set(st.unsoldIds);
      const skippedSet = new Set(st.skippedIds ?? []);
      st.notAuctionedIds = st.queueIds.filter(
        (id) => !purchasedIds.has(id) && !allUnsoldIds.has(id) && !skippedSet.has(id)
      );

      room.status = "COMPLETED";
      this.pushSystemChat(
        room,
        `Auction completed via AI simulation: ${bgResult.soldResults.length} additional sold, ${bgResult.unsoldResults.length} unsold.`
      );
      this.persist(room);
      persistFinalResultsIfCompleted(room);
      this.emitRoomUpdate(room);
    } finally {
      this.backgroundOpLocks.delete(room.roomId);
    }
  }

  requestSkipSet(
    roomId: string,
    userId: string,
    durationMs = 20000
  ): { ok: true; poll: SkipSetPoll | null; skippedImmediately?: boolean } | { ok: false; error: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if ((room.status !== "LIVE" && room.status !== "PAUSED") || !room.auctionState) {
      return { ok: false, error: "Skip Set is only available during an active auction." };
    }
    if (this.backgroundOpLocks.has(roomId)) {
      return { ok: false, error: "Background auction processing is already in progress." };
    }
    const participant = room.participants.find((p) => p.userId === userId);
    if (!participant) {
      return { ok: false, error: "Only human room participants can request a set skip." };
    }

    const st = room.auctionState;
    const ds = this.getRoomDataset(room);
    const currentId = st.queueIds[st.currentIndex];
    const currentPlayer = currentId ? ds.playerById.get(currentId) ?? null : null;
    if (!currentPlayer) {
      return { ok: false, error: "No active auction set to skip." };
    }

    const totalHumans = Math.max(1, room.participants.length);
    const setName = getOfficialSetCategory(currentPlayer.setCode);

    // Solo mode (1 human in room): skip voting entirely and process immediately
    if (totalHumans <= 1) {
      this.stopPollTimer(roomId);
      this.activePolls.delete(roomId);
      this.executeSkipCurrentSet(room, currentPlayer.setNo, currentPlayer.setCode, setName);
      return { ok: true, poll: null, skippedImmediately: true };
    }

    const existing = this.activePolls.get(roomId);
    if (existing && existing.status === "ACTIVE") {
      return { ok: false, error: "A skip-set vote is already in progress." };
    }

    this.stopPollTimer(roomId);
    const now = Date.now();
    const requiredMajority = Math.floor(totalHumans / 2) + 1;
    const poll: SkipSetPoll = {
      pollId: crypto.randomUUID(),
      setNo: currentPlayer.setNo,
      setCode: currentPlayer.setCode,
      setName,
      requestedByUserId: participant.userId,
      requestedByName: participant.displayName,
      status: "ACTIVE",
      votes: { [participant.userId]: "SKIP" },
      skipCount: 1,
      continueCount: 0,
      remainingVoters: Math.max(0, totalHumans - 1),
      requiredMajority,
      totalHumans,
      remainingMs: durationMs,
      createdAt: now,
      expiresAt: now + durationMs,
      resolvedMessage: null,
    };

    this.activePolls.set(roomId, poll);
    this.pushSystemChat(
      room,
      `${participant.displayName} requested a vote to skip SET ${poll.setNo} (${poll.setCode} • ${poll.setName}).`
    );
    this.startPollTimer(roomId, poll.pollId);
    this.emitRoomUpdate(room);
    return { ok: true, poll };
  }

  castSkipVote(
    roomId: string,
    userId: string,
    pollId: string,
    vote: SkipPollVote
  ): { ok: true; poll: SkipSetPoll } | { ok: false; error: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if ((room.status !== "LIVE" && room.status !== "PAUSED") || !room.auctionState) {
      return { ok: false, error: "Auction is not active." };
    }
    const participant = room.participants.find((p) => p.userId === userId);
    if (!participant) {
      return { ok: false, error: "Only human room participants can vote." };
    }
    if (vote !== "SKIP" && vote !== "CONTINUE") {
      return { ok: false, error: "Invalid vote option." };
    }

    const poll = this.activePolls.get(roomId);
    if (!poll || poll.pollId !== pollId) {
      return { ok: false, error: "Skip-set poll not found." };
    }
    if (poll.status !== "ACTIVE") {
      return { ok: false, error: "This skip-set vote has already closed." };
    }
    if (Date.now() >= poll.expiresAt) {
      this.expireSkipPoll(room, poll);
      return { ok: false, error: "This skip-set vote has expired." };
    }
    if (poll.votes[participant.userId]) {
      return { ok: false, error: "You have already voted in this skip-set poll." };
    }

    poll.votes[participant.userId] = vote;
    const humanIds = new Set(room.participants.map((p) => p.userId));
    const totalHumans = Math.max(1, humanIds.size);
    const requiredMajority = Math.floor(totalHumans / 2) + 1;
    poll.totalHumans = totalHumans;
    poll.requiredMajority = requiredMajority;

    let skipCount = 0;
    let continueCount = 0;
    for (const [voterId, v] of Object.entries(poll.votes)) {
      if (!humanIds.has(voterId)) continue;
      if (v === "SKIP") skipCount += 1;
      else if (v === "CONTINUE") continueCount += 1;
    }

    poll.skipCount = skipCount;
    poll.continueCount = continueCount;
    poll.remainingVoters = Math.max(0, totalHumans - (skipCount + continueCount));

    if (skipCount >= requiredMajority) {
      poll.status = "APPROVED";
      poll.remainingMs = 0;
      poll.resolvedMessage = `SKIPPING SET ${poll.setNo} — PROCESSING AI RESULTS`;
      this.stopPollTimer(roomId);
      this.schedulePollCleanup(roomId, poll.pollId);
      this.executeSkipCurrentSet(room, poll.setNo, poll.setCode, poll.setName);
      return { ok: true, poll };
    }

    const totalVoted = skipCount + continueCount;
    if (continueCount >= requiredMajority || totalVoted >= totalHumans) {
      poll.status = "REJECTED";
      poll.remainingMs = 0;
      poll.resolvedMessage = "Majority voted to continue the current set.";
      this.stopPollTimer(roomId);
      this.schedulePollCleanup(roomId, poll.pollId);
      this.pushSystemChat(
        room,
        `SET ${poll.setNo} (${poll.setCode}) continues by majority vote.`
      );
      this.emitRoomUpdate(room);
      return { ok: true, poll };
    }

    this.emitRoomUpdate(room);
    return { ok: true, poll };
  }

  private startPollTimer(roomId: string, pollId: string) {
    this.stopPollTimer(roomId);
    const interval = setInterval(() => {
      const room = this.rooms.get(roomId);
      const poll = this.activePolls.get(roomId);
      if (!room || !poll || poll.pollId !== pollId || poll.status !== "ACTIVE") {
        this.stopPollTimer(roomId);
        return;
      }
      const remaining = Math.max(0, poll.expiresAt - Date.now());
      poll.remainingMs = remaining;
      if (remaining <= 0) {
        this.expireSkipPoll(room, poll);
      } else {
        this.emitRoomUpdate(room);
      }
    }, 500);
    if (typeof interval.unref === "function") interval.unref();
    this.pollTimers.set(roomId, interval);
  }

  private stopPollTimer(roomId: string) {
    const t = this.pollTimers.get(roomId);
    if (t) {
      clearInterval(t);
      this.pollTimers.delete(roomId);
    }
  }

  private schedulePollCleanup(roomId: string, pollId: string) {
    const timer = setTimeout(() => {
      const current = this.activePolls.get(roomId);
      if (current && current.pollId === pollId && current.status !== "ACTIVE") {
        this.activePolls.delete(roomId);
        const room = this.rooms.get(roomId);
        if (room) this.emitRoomUpdate(room);
      }
    }, 6000);
    if (typeof timer.unref === "function") timer.unref();
  }

  private expireSkipPoll(room: StoredRoomRecord, poll: SkipSetPoll) {
    if (poll.status !== "ACTIVE") return;
    poll.status = "EXPIRED";
    poll.remainingMs = 0;
    poll.resolvedMessage = "Skip vote expired. Continuing current set.";
    this.stopPollTimer(room.roomId);
    this.schedulePollCleanup(room.roomId, poll.pollId);
    this.pushSystemChat(
      room,
      `Skip vote for SET ${poll.setNo} (${poll.setCode}) expired. Auction continues.`
    );
    this.emitRoomUpdate(room);
  }

  private resolveLotInBackground(
    room: StoredRoomRecord,
    player: AuctionPlayer,
    remainingPool: AuctionPlayer[],
    initialBid: number | null,
    initialLeader: string | null,
    initialBids: Array<{
      sequence: number;
      teamId: string;
      amountCr: number;
      timestamp: number;
    }>,
    withdrawnTeams: Set<string>,
    excludedTeamIds: Set<string>
  ): {
    outcome: "SOLD" | "UNSOLD";
    leader: string | null;
    amountCr: number | null;
    lotBids: Array<{
      sequence: number;
      teamId: string;
      amountCr: number;
      timestamp: number;
    }>;
  } {
    const st = room.auctionState!;
    const ds = this.getRoomDataset(room);
    const runtimeMap = buildFranchiseRuntimeMap(
      ds.franchises,
      ds.retainedPlayers,
      st.purchased
    );
    const analysesCache = Object.fromEntries(
      Object.entries(runtimeMap).map(([tid, rt]) => [
        tid,
        analyzeFranchiseSquad(rt, ds.playerStatistics),
      ])
    );

    let currentBid = initialBid;
    let leader = initialLeader;
    const lotBids = [...initialBids];
    const withdrawn = new Set<string>(withdrawnTeams);

    const megaCtrl = room.auctionType === "mega" ? this.getMegaController(room.roomId) : null;

    for (let step = 0; step < 75; step++) {
      const res = megaCtrl
        ? megaCtrl.evaluateLiveStep(
            runtimeMap,
            "",
            player,
            remainingPool,
            currentBid,
            leader,
            withdrawn,
            ds.playerStatistics,
            undefined,
            excludedTeamIds
          )
        : evaluateAllAiFranchises(
            runtimeMap,
            "",
            player,
            remainingPool,
            currentBid,
            leader,
            withdrawn,
            ds.playerStatistics,
            analysesCache,
            undefined,
            excludedTeamIds
          );
      for (const w of res.newlyWithdrawn) {
        withdrawn.add(w.teamId);
      }
      if (!res.winningBid) break;
      currentBid = res.winningBid.amountCr;
      leader = res.winningBid.teamId;
      lotBids.push({
        sequence: lotBids.length + 1,
        teamId: leader,
        amountCr: currentBid,
        timestamp: Date.now(),
      });
    }

    if (leader && currentBid !== null) {
      const commit = commitAtomicPurchase(
        ds.franchises,
        ds.retainedPlayers,
        st.purchased,
        player,
        leader,
        currentBid,
        st.round,
        ds.auctionType
      );
      if (commit.ok) {
        st.purchased = commit.purchasedPlayers;
        st.soldBidHistories = {
          ...(st.soldBidHistories ?? {}),
          [player.id]: lotBids,
        };
        st.feed = [
          {
            id: crypto.randomUUID(),
            type: "SOLD",
            teamId: leader,
            amountCr: currentBid,
            message: `Player sold to ${leader} for ${formatCr(currentBid)}.`,
            timestamp: Date.now(),
          },
          ...st.feed.slice(0, 79),
        ];
        this.pushSystemChat(
          room,
          `SOLD: ${player.name} → ${leader} for ${formatCr(currentBid)}`
        );
        return { outcome: "SOLD", leader, amountCr: currentBid, lotBids };
      }
    }

    if (!st.unsoldIds.includes(player.id)) {
      st.unsoldIds = [...st.unsoldIds, player.id];
    }
    st.feed = [
      {
        id: crypto.randomUUID(),
        type: "UNSOLD",
        message: `${player.name} goes UNSOLD.`,
        timestamp: Date.now(),
      },
      ...st.feed.slice(0, 79),
    ];
    return { outcome: "UNSOLD", leader: null, amountCr: null, lotBids };
  }

  private executeSkipCurrentSet(
    room: StoredRoomRecord,
    targetSetNo: number,
    targetSetCode: string,
    targetSetName: string
  ) {
    const st = room.auctionState;
    if (!st || this.backgroundOpLocks.has(room.roomId)) return;

    const operationId = crypto.randomUUID();
    this.backgroundOpLocks.set(room.roomId, {
      operationId,
      statusLabel: "PROCESSING REMAINING SET",
    });

    try {
      this.aiCheckCountdown.set(room.roomId, 0);

      const humanFranchiseIds = new Set(
        room.participants
          .map((p) => p.franchiseId)
          .filter((fid): fid is string => Boolean(fid))
      );

      const alreadyProcessed = new Set<string>([
        ...st.purchased.map((p) => p.id),
        ...st.unsoldIds,
        ...(st.skippedIds ?? []),
      ]);

      let nextSetIdx = -1;
      const setPlayersToProcess: AuctionPlayer[] = [];
      const seenSetIds = new Set<string>();

      for (let i = st.currentIndex; i < st.queueIds.length; i++) {
        const pid = st.queueIds[i];
        const player = this.playerById.get(pid);
        if (!player) continue;

        if (player.setNo !== targetSetNo) {
          nextSetIdx = i;
          break;
        }

        const isUnresolvedCurrent =
          i === st.currentIndex && st.lot.player?.id === pid && !st.lot.resolved;
        if (!isUnresolvedCurrent && alreadyProcessed.has(pid)) continue;
        if (seenSetIds.has(pid)) continue;
        seenSetIds.add(pid);
        setPlayersToProcess.push(player);
      }

      const remainingAfterSet: AuctionPlayer[] = [];
      if (nextSetIdx !== -1) {
        for (let i = nextSetIdx; i < st.queueIds.length; i++) {
          const p = this.playerById.get(st.queueIds[i]);
          if (p) remainingAfterSet.push(p);
        }
      }

      const initialLot =
        st.lot.player &&
        st.lot.player.setNo === targetSetNo &&
        !st.lot.resolved
          ? {
              playerId: st.lot.player.id,
              currentBidCr: st.lot.currentBidCr,
              leaderTeamId: st.lot.leaderTeamId,
              withdrawnTeams: new Set<string>([
                ...st.lot.withdrawnTeams,
                ...humanFranchiseIds,
              ]),
              initialBids: [...(st.currentLotBids ?? [])],
            }
          : null;

      const bgResult = runBackgroundAuction({
        operationId,
        franchises: this.dataset.franchises,
        retainedPlayers: this.dataset.retainedPlayers,
        initialPurchased: st.purchased,
        playersToProcess: setPlayersToProcess,
        remainingQueueAfterScope: remainingAfterSet,
        excludedTeamIds: humanFranchiseIds,
        statsMap: this.dataset.playerStatistics,
        round: st.round,
        auctionType: room.auctionType,
        initialLot,
      });

      st.purchased = bgResult.purchasedPlayers;
      if (Object.keys(bgResult.bidHistoriesByPlayerId).length > 0) {
        st.soldBidHistories = {
          ...(st.soldBidHistories ?? {}),
          ...bgResult.bidHistoriesByPlayerId,
        };
      }

      const unsoldSet = new Set(st.unsoldIds);
      for (const u of bgResult.unsoldResults) {
        if (!unsoldSet.has(u.id)) {
          unsoldSet.add(u.id);
          st.unsoldIds.push(u.id);
        }
      }

      for (const s of bgResult.soldResults) {
        st.feed = [
          {
            id: crypto.randomUUID(),
            type: "SOLD",
            teamId: s.teamId,
            amountCr: s.priceCr,
            message: `Player sold to ${s.teamId} for ${formatCr(s.priceCr)}.`,
            timestamp: Date.now(),
          },
          ...st.feed.slice(0, 79),
        ];
      }

      st.aiOnlySetNo = null;
      st.aiOnlySetCode = null;
      st.aiOnlySetName = null;
      st.userSkippedTeams = [];

      this.pushSystemChat(
        room,
        `SET ${targetSetNo} (${targetSetCode} • ${targetSetName}) skipped — AI processed ${bgResult.soldResults.length} sold, ${bgResult.unsoldResults.length} unsold.`
      );

      if (nextSetIdx !== -1) {
        st.currentIndex = nextSetIdx - 1;
      } else {
        st.currentIndex = st.queueIds.length - 1;
      }
      this.advanceToNextLot(room);
    } finally {
      this.backgroundOpLocks.delete(room.roomId);
    }
  }

  skipCurrentPlayer(
    roomId: string,
    userId: string
  ): { ok: true } | { ok: false; error: string } {
    const room = this.rooms.get(roomId);
    if (!room || !room.auctionState) {
      return { ok: false, error: "Auction room not active." };
    }
    if (room.status !== "LIVE") {
      return { ok: false, error: "Auction is paused." };
    }

    const participant = room.participants.find((p) => p.userId === userId);
    if (!participant || !participant.franchiseId) {
      return { ok: false, error: "No franchise assigned." };
    }

    if (this.backgroundOpLocks.has(roomId)) {
      return { ok: false, error: "Background auction processing is in progress." };
    }

    const teamId = participant.franchiseId;
    const st = room.auctionState;
    if (st.aiOnlySetNo && st.lot.player?.setNo === st.aiOnlySetNo) {
      return { ok: false, error: "Set skipped by human teams — AI auctions in progress." };
    }
    const player = st.lot.player;
    if (
      !player ||
      st.lot.resolved ||
      st.lot.phase === "SOLD" ||
      st.lot.phase === "UNSOLD" ||
      st.lot.phase === "SKIPPED"
    ) {
      return { ok: false, error: "Lot is already closed." };
    }
    if (st.lot.leaderTeamId === teamId) {
      return { ok: false, error: "Cannot skip while holding the highest bid." };
    }
    if ((st.userSkippedTeams ?? []).includes(teamId)) {
      return { ok: true };
    }

    const wasAlreadyWithdrawn = st.lot.withdrawnTeams.includes(teamId);
    const nextWithdrawn = wasAlreadyWithdrawn
      ? [...st.lot.withdrawnTeams]
      : [...st.lot.withdrawnTeams, teamId];
    const nextReasons = { ...st.lot.withdrawnReasons, [teamId]: "Skipped" };
    st.userSkippedTeams = Array.from(new Set([...(st.userSkippedTeams ?? []), teamId]));

    // Only human participants (with assigned franchises) count toward unanimous withdrawal; bots never count.
    const activeHumans = room.participants.filter((p) => Boolean(p.franchiseId));
    const humanFranchiseIds = new Set(
      activeHumans.map((p) => p.franchiseId!).filter(Boolean)
    );
    const allHumansSkipped =
      activeHumans.length > 0 &&
      activeHumans.every((p) => st.userSkippedTeams!.includes(p.franchiseId!));

    if (allHumansSkipped) {
      const operationId = crypto.randomUUID();
      this.backgroundOpLocks.set(room.roomId, {
        operationId,
        statusLabel: "AI AUCTION IN PROGRESS",
      });
      try {
        this.aiCheckCountdown.set(room.roomId, 0);

        const ds = this.getRoomDataset(room);
        const remainingPool = st.queueIds
          .slice(st.currentIndex + 1)
          .map((id) => ds.playerById.get(id))
          .filter((p): p is AuctionPlayer => Boolean(p));

        const bgResult = runBackgroundAuction({
          operationId,
          franchises: ds.franchises,
          retainedPlayers: ds.retainedPlayers,
          initialPurchased: st.purchased,
          playersToProcess: [player],
          remainingQueueAfterScope: remainingPool,
          excludedTeamIds: humanFranchiseIds,
          statsMap: ds.playerStatistics,
          round: st.round,
          auctionType: room.auctionType,
          initialLot: {
            playerId: player.id,
            currentBidCr: st.lot.currentBidCr,
            leaderTeamId: st.lot.leaderTeamId,
            withdrawnTeams: new Set<string>([
              ...nextWithdrawn,
              ...humanFranchiseIds,
            ]),
            initialBids: [...(st.currentLotBids ?? [])],
          },
        });

        const sold = bgResult.soldResults[0];
        if (sold) {
          st.purchased = bgResult.purchasedPlayers;
          st.soldBidHistories = {
            ...(st.soldBidHistories ?? {}),
            [player.id]: sold.lotBids,
          };
          st.currentLotBids = sold.lotBids;
          st.lot = {
            ...st.lot,
            phase: "SOLD",
            resolved: true,
            currentBidCr: sold.priceCr,
            leaderTeamId: sold.teamId,
            bidCount: sold.lotBids.length,
            withdrawnTeams: nextWithdrawn,
            withdrawnReasons: nextReasons,
          };
          st.feed = [
            {
              id: crypto.randomUUID(),
              type: "SOLD",
              teamId: sold.teamId,
              amountCr: sold.priceCr,
              message: `Player sold to ${sold.teamId} for ${formatCr(sold.priceCr)}.`,
              timestamp: Date.now(),
            },
            ...st.feed.slice(0, 79),
          ];
          this.pushSystemChat(
            room,
            `SOLD: ${player.name} → ${sold.teamId} for ${formatCr(sold.priceCr)}`
          );
        } else {
          if (!st.unsoldIds.includes(player.id)) {
            st.unsoldIds = [...st.unsoldIds, player.id];
          }
          st.currentLotBids = [];
          st.lot = {
            ...st.lot,
            phase: "UNSOLD",
            resolved: true,
            currentBidCr: null,
            leaderTeamId: null,
            bidCount: 0,
            withdrawnTeams: nextWithdrawn,
            withdrawnReasons: nextReasons,
          };
          st.feed = [
            {
              id: crypto.randomUUID(),
              type: "UNSOLD",
              message: `${player.name} goes UNSOLD.`,
              timestamp: Date.now(),
            },
            ...st.feed.slice(0, 79),
          ];
          this.pushSystemChat(room, `UNSOLD: ${player.name} (no AI franchise bid)`);
        }

        st.countdownMs = 1500;
        st.phaseDurationMs = 1500;
        this.persist(room);
        this.emitRoomUpdate(room);
        return { ok: true };
      } finally {
        this.backgroundOpLocks.delete(room.roomId);
      }
    }

    st.lot = {
      ...st.lot,
      withdrawnTeams: nextWithdrawn,
      withdrawnReasons: nextReasons,
    };
    if (!wasAlreadyWithdrawn) {
      st.feed = [
        {
          id: crypto.randomUUID(),
          type: "WITHDRAW",
          teamId,
          message: `${teamId} withdrew.`,
          timestamp: Date.now(),
        },
        ...st.feed.slice(0, 79),
      ];
    }

    this.aiCheckCountdown.set(room.roomId, 150);
    this.persist(room);
    this.emitRoomUpdate(room);
    return { ok: true };
  }

  placeBid(
    roomId: string,
    userId: string,
    requestId?: string
  ): { ok: true; amountCr: number } | { ok: false; error: string } {
    if (requestId) {
      if (this.processedRequestIds.has(requestId)) {
        return { ok: false, error: "Duplicate bid request ignored." };
      }
      this.processedRequestIds.add(requestId);
      if (this.processedRequestIds.size > 5000) {
        const first = this.processedRequestIds.values().next().value;
        if (first) this.processedRequestIds.delete(first);
      }
    }

    // Rate limiting
    const now = Date.now();
    const rateKey = `${roomId}:${userId}`;
    const last = this.lastBidAt.get(rateKey) ?? 0;
    if (now - last < BID_RATE_LIMIT_MS) {
      return { ok: false, error: "Bidding too fast. Please wait a moment." };
    }
    this.lastBidAt.set(rateKey, now);

    const room = this.rooms.get(roomId);
    if (!room || !room.auctionState) {
      return { ok: false, error: "Auction room not active." };
    }
    if (room.status !== "LIVE") {
      return { ok: false, error: "Auction is paused or not live." };
    }

    const participant = room.participants.find((p) => p.userId === userId);
    if (!participant || !participant.franchiseId) {
      return { ok: false, error: "You do not control a franchise in this room." };
    }

    const teamId = participant.franchiseId;
    const st = room.auctionState;
    if (st.aiOnlySetNo && st.lot.player?.setNo === st.aiOnlySetNo) {
      return { ok: false, error: "Set skipped by human teams — AI auctions in progress." };
    }
    const lot = st.lot;
    if (!lot.player || lot.resolved) {
      return { ok: false, error: "Current lot is already resolved." };
    }
    if (
      lot.phase === "READY" ||
      lot.phase === "PLAYER_INTRODUCTION" ||
      lot.phase === "COUNTDOWN" ||
      lot.phase === "SOLD" ||
      lot.phase === "UNSOLD"
    ) {
      return { ok: false, error: "Bidding is not open yet." };
    }
    if (lot.leaderTeamId === teamId) {
      return { ok: false, error: "Your franchise already holds the highest bid." };
    }
    if (lot.withdrawnTeams.includes(teamId)) {
      return { ok: false, error: "Your franchise already withdrew from this lot." };
    }

    const ds = this.getRoomDataset(room);
    const runtimeMap = buildFranchiseRuntimeMap(
      ds.franchises,
      ds.retainedPlayers,
      st.purchased
    );
    const teamState = runtimeMap[teamId];
    if (!teamState) {
      return { ok: false, error: "Franchise state unavailable." };
    }

    const nextBidCr = getNextBidAmount(
      lot.currentBidCr,
      lot.player.reservePriceCr,
      ds.auctionType
    );
    const check = validatePurchase(teamState, lot.player, nextBidCr, undefined, ds.auctionType);
    if (!check.allowed) {
      return { ok: false, error: check.reason || "Bid rejected by squad rules." };
    }

    const isOpening = lot.currentBidCr === null;
    const inc = isOpening ? nextBidCr : roundCr(nextBidCr - lot.currentBidCr!);

    st.lot = {
      ...lot,
      phase: "BID_UPDATE",
      currentBidCr: nextBidCr,
      leaderTeamId: teamId,
      teamBids: { ...lot.teamBids, [teamId]: nextBidCr },
      bidCount: lot.bidCount + 1,
    };

    const dur = getPhaseDurationMs("BID_UPDATE");
    st.countdownMs = dur;
    st.phaseDurationMs = dur;
    this.aiCheckCountdown.set(room.roomId, 1000);

    const nextSeq = (st.currentLotBids?.length ?? 0) + 1;
    st.currentLotBids = [
      ...(st.currentLotBids ?? []),
      {
        sequence: nextSeq,
        teamId,
        amountCr: nextBidCr,
        timestamp: Date.now(),
      },
    ];

    st.feed = [
      {
        id: crypto.randomUUID(),
        type: "BID",
        teamId,
        amountCr: nextBidCr,
        incrementCr: inc,
        message: `${teamId} ${isOpening ? "opened at" : "raised to"} ${formatCr(nextBidCr)}.`,
        timestamp: Date.now(),
      },
      ...st.feed.slice(0, 79),
    ];

    this.persist(room);
    this.emitRoomUpdate(room);
    return { ok: true, amountCr: nextBidCr };
  }

  withdrawFromLot(
    roomId: string,
    userId: string
  ): { ok: true } | { ok: false; error: string } {
    const room = this.rooms.get(roomId);
    if (!room || !room.auctionState) {
      return { ok: false, error: "Auction room not active." };
    }
    if (room.status !== "LIVE") {
      return { ok: false, error: "Auction is paused." };
    }

    const participant = room.participants.find((p) => p.userId === userId);
    if (!participant || !participant.franchiseId) {
      return { ok: false, error: "No franchise assigned." };
    }

    const teamId = participant.franchiseId;
    const st = room.auctionState;
    if (st.aiOnlySetNo && st.lot.player?.setNo === st.aiOnlySetNo) {
      return { ok: false, error: "Set skipped by human teams — AI auctions in progress." };
    }
    if (!st.lot.player || st.lot.resolved) {
      return { ok: false, error: "Lot is already closed." };
    }
    if (st.lot.leaderTeamId === teamId) {
      return { ok: false, error: "Cannot withdraw while holding the highest bid." };
    }
    if (st.lot.withdrawnTeams.includes(teamId)) {
      return { ok: true };
    }

    st.lot = {
      ...st.lot,
      withdrawnTeams: [...st.lot.withdrawnTeams, teamId],
      withdrawnReasons: { ...st.lot.withdrawnReasons, [teamId]: "Withdrew" },
    };
    st.feed = [
      {
        id: crypto.randomUUID(),
        type: "WITHDRAW",
        teamId,
        message: `${teamId} withdrew.`,
        timestamp: Date.now(),
      },
      ...st.feed.slice(0, 79),
    ];

    this.persist(room);
    this.emitRoomUpdate(room);
    return { ok: true };
  }

  sendChat(
    roomId: string,
    userId: string,
    message: string,
    mentions?: ChatPlayerMention[]
  ): { ok: true } | { ok: false; error: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    const participant = room.participants.find((p) => p.userId === userId);
    if (!participant) return { ok: false, error: "Not a member of this room." };

    const clean = [...message.trim()].slice(0, 500).join("");
    if (!clean) return { ok: false, error: "Empty message." };

    const validMentions: ChatPlayerMention[] = [];
    if (Array.isArray(mentions) && mentions.length > 0) {
      const seen = new Set<string>();
      for (const m of mentions) {
        if (!m?.playerId || seen.has(m.playerId)) continue;
        const p = this.playerById.get(m.playerId);
        if (!p) continue;
        seen.add(p.id);
        validMentions.push({
          playerId: p.id,
          playerName: p.name,
          role: p.role,
          photoPath: p.photoPath,
        });
      }
    }

    const msg: RoomChatMessage = {
      id: crypto.randomUUID(),
      roomId,
      userId,
      displayName: participant.displayName,
      type: "CHAT",
      message: clean,
      mentions: validMentions.length > 0 ? validMentions : undefined,
      timestamp: Date.now(),
    };
    room.chat = [...room.chat.slice(-1999), msg];
    getRoomDatabase().appendChat(msg);
    this.emitRoomUpdate(room);
    return { ok: true };
  }

  private startTimer(roomId: string) {
    this.stopTimer(roomId);
    const interval = setInterval(() => {
      this.tickRoom(roomId);
    }, 100);
    this.roomTimers.set(roomId, interval);
  }

  private stopTimer(roomId: string) {
    const t = this.roomTimers.get(roomId);
    if (t) {
      clearInterval(t);
      this.roomTimers.delete(roomId);
    }
  }

  private tickRoom(roomId: string) {
    if (this.backgroundOpLocks.has(roomId)) {
      return;
    }
    const room = this.rooms.get(roomId);
    if (!room || room.status !== "LIVE" || !room.auctionState) {
      this.stopTimer(roomId);
      return;
    }

    const st = room.auctionState;
    const lot = st.lot;

    if (lot.resolved) {
      if (st.countdownMs > 100) {
        st.countdownMs -= 100;
        return;
      }
      this.advanceToNextLot(room);
      return;
    }

    if (st.countdownMs > 100) {
      st.countdownMs -= 100;
    } else {
      st.countdownMs = 0;
    }

    const aiCd = this.aiCheckCountdown.get(roomId) ?? 0;
    if (aiCd > 100) {
      this.aiCheckCountdown.set(roomId, aiCd - 100);
    } else {
      this.aiCheckCountdown.set(roomId, 0);
    }

    // Periodic AI check during active bidding
    if (
      (lot.phase === "OPEN_FOR_BIDDING" || lot.phase === "BID_UPDATE") &&
      (this.aiCheckCountdown.get(roomId) ?? 0) === 0 &&
      st.countdownMs > 0 &&
      st.countdownMs <= st.phaseDurationMs - 800
    ) {
      const bidPlaced = this.runBotStep(room, false);
      if (!bidPlaced) {
        this.aiCheckCountdown.set(roomId, 1100);
      }
      return;
    }

    if (st.countdownMs > 0) return;

    if (lot.phase === "PLAYER_INTRODUCTION" || lot.phase === "COUNTDOWN") {
      const dur = getPhaseDurationMs("OPEN_FOR_BIDDING");
      st.countdownMs = dur;
      st.phaseDurationMs = dur;
      this.aiCheckCountdown.set(roomId, 750);
      st.lot = { ...lot, phase: "OPEN_FOR_BIDDING" };
      this.emitRoomUpdate(room);
      return;
    }

    if (lot.phase === "OPEN_FOR_BIDDING" || lot.phase === "BID_UPDATE") {
      this.runBotStep(room, true);
      return;
    }

    if (lot.phase === "GOING_ONCE") {
      const lateBid = this.runBotStep(room, false);
      if (lateBid) return;
      const dur = getPhaseDurationMs("GOING_TWICE");
      st.countdownMs = dur;
      st.phaseDurationMs = dur;
      st.lot = { ...lot, phase: "GOING_TWICE" };
      st.feed = [
        {
          id: crypto.randomUUID(),
          type: "GOING_TWICE",
          teamId: lot.leaderTeamId ?? undefined,
          message: `Going twice${lot.leaderTeamId ? ` to ${lot.leaderTeamId}` : ""}...`,
          timestamp: Date.now(),
        },
        ...st.feed.slice(0, 79),
      ];
      this.emitRoomUpdate(room);
      return;
    }

    if (lot.phase === "GOING_TWICE") {
      const lastBid = this.runBotStep(room, false);
      if (lastBid) return;
      const dur = getPhaseDurationMs("FINAL_CALL");
      st.countdownMs = dur;
      st.phaseDurationMs = dur;
      st.lot = { ...lot, phase: "FINAL_CALL" };
      st.feed = [
        {
          id: crypto.randomUUID(),
          type: "FINAL_CALL",
          teamId: lot.leaderTeamId ?? undefined,
          message: `Final call${lot.leaderTeamId ? ` — ${lot.leaderTeamId} at ${formatCr(lot.currentBidCr!)}` : ""
            }...`,
          timestamp: Date.now(),
        },
        ...st.feed.slice(0, 79),
      ];
      this.emitRoomUpdate(room);
      return;
    }

    if (lot.phase === "FINAL_CALL") {
      this.finalizeCurrentLot(room);
    }
  }

  private runBotStep(room: StoredRoomRecord, advanceOnNoBid: boolean): boolean {
    const st = room.auctionState;
    if (!st || !st.lot.player || st.lot.resolved) return false;

    const ds = this.getRoomDataset(room);
    const runtimeMap = buildFranchiseRuntimeMap(
      ds.franchises,
      ds.retainedPlayers,
      st.purchased
    );
    const humanFranchiseIds = new Set(
      room.participants
        .map((p) => p.franchiseId)
        .filter((x): x is string => Boolean(x))
    );

    const remainingPool = st.queueIds
      .slice(st.currentIndex + 1)
      .map((id) => ds.playerById.get(id))
      .filter((p): p is AuctionPlayer => Boolean(p));

    const analysesCache: Record<string, ReturnType<typeof analyzeFranchiseSquad>> = {};
    for (const [tid, fState] of Object.entries(runtimeMap)) {
      analysesCache[tid] = analyzeFranchiseSquad(fState, ds.playerStatistics);
    }

    const res =
      room.auctionType === "mega"
        ? this.getMegaController(room.roomId).evaluateLiveStep(
            runtimeMap,
            "",
            st.lot.player,
            remainingPool,
            st.lot.currentBidCr,
            st.lot.leaderTeamId,
            new Set(st.lot.withdrawnTeams),
            ds.playerStatistics,
            st.lot.phase,
            humanFranchiseIds
          )
        : evaluateAllAiFranchises(
            runtimeMap,
            "",
            st.lot.player,
            remainingPool,
            st.lot.currentBidCr,
            st.lot.leaderTeamId,
            new Set(st.lot.withdrawnTeams),
            ds.playerStatistics,
            analysesCache,
            st.lot.phase,
            humanFranchiseIds
          );

    const newReasons: Record<string, string> = {};
    for (const w of res.newlyWithdrawn) {
      newReasons[w.teamId] = "Withdrew";
      st.feed = [
        {
          id: crypto.randomUUID(),
          type: "WITHDRAW",
          teamId: w.teamId,
          message: `${w.teamId} withdrew.`,
          timestamp: Date.now(),
        },
        ...st.feed.slice(0, 79),
      ];
    }

    if (res.winningBid) {
      const { teamId, amountCr } = res.winningBid;
      // Double-check bot never bids for human franchise & passes validatePurchase
      if (!humanFranchiseIds.has(teamId)) {
        const check = validatePurchase(runtimeMap[teamId], st.lot.player, amountCr, undefined, ds.auctionType);
        if (check.allowed) {
          const isOpening = st.lot.currentBidCr === null;
          const inc = isOpening ? amountCr : roundCr(amountCr - st.lot.currentBidCr!);
          st.lot = {
            ...st.lot,
            phase: "BID_UPDATE",
            currentBidCr: amountCr,
            leaderTeamId: teamId,
            teamBids: { ...st.lot.teamBids, [teamId]: amountCr },
            bidCount: st.lot.bidCount + 1,
            withdrawnTeams: Array.from(
              new Set([
                ...st.lot.withdrawnTeams,
                ...res.newlyWithdrawn.map((w) => w.teamId),
              ])
            ),
            withdrawnReasons: { ...st.lot.withdrawnReasons, ...newReasons },
          };
          const dur = getPhaseDurationMs("BID_UPDATE");
          st.countdownMs = dur;
          st.phaseDurationMs = dur;
          this.aiCheckCountdown.set(
            room.roomId,
            Math.max(250, Math.round(res.winningBid.delayMs * 0.5))
          );
          const nextSeq = (st.currentLotBids?.length ?? 0) + 1;
          st.currentLotBids = [
            ...(st.currentLotBids ?? []),
            {
              sequence: nextSeq,
              teamId,
              amountCr,
              timestamp: Date.now(),
            },
          ];
          st.feed = [
            {
              id: crypto.randomUUID(),
              type: "BID",
              teamId,
              amountCr,
              incrementCr: inc,
              message: `${teamId} ${isOpening ? "opened at" : "raised to"} ${formatCr(
                amountCr
              )}.`,
              timestamp: Date.now(),
            },
            ...st.feed.slice(0, 79),
          ];
          this.persist(room);
          this.emitRoomUpdate(room);
          return true;
        }
      }
    }

    if (advanceOnNoBid) {
      if (!st.lot.leaderTeamId) {
        st.lot = {
          ...st.lot,
          withdrawnTeams: Array.from(
            new Set([
              ...st.lot.withdrawnTeams,
              ...res.newlyWithdrawn.map((w) => w.teamId),
            ])
          ),
          withdrawnReasons: { ...st.lot.withdrawnReasons, ...newReasons },
        };
        this.finalizeCurrentLot(room);
        return false;
      }
      const dur = getPhaseDurationMs("GOING_ONCE");
      st.countdownMs = dur;
      st.phaseDurationMs = dur;
      st.lot = {
        ...st.lot,
        phase: "GOING_ONCE",
        withdrawnTeams: Array.from(
          new Set([
            ...st.lot.withdrawnTeams,
            ...res.newlyWithdrawn.map((w) => w.teamId),
          ])
        ),
        withdrawnReasons: { ...st.lot.withdrawnReasons, ...newReasons },
      };
      st.feed = [
        {
          id: crypto.randomUUID(),
          type: "GOING_ONCE",
          teamId: st.lot.leaderTeamId ?? undefined,
          message: `Going once${st.lot.leaderTeamId ? ` to ${st.lot.leaderTeamId}` : ""}...`,
          timestamp: Date.now(),
        },
        ...st.feed.slice(0, 79),
      ];
      this.emitRoomUpdate(room);
    } else if (res.newlyWithdrawn.length > 0) {
      st.lot = {
        ...st.lot,
        withdrawnTeams: Array.from(
          new Set([
            ...st.lot.withdrawnTeams,
            ...res.newlyWithdrawn.map((w) => w.teamId),
          ])
        ),
        withdrawnReasons: { ...st.lot.withdrawnReasons, ...newReasons },
      };
      this.emitRoomUpdate(room);
    }

    return false;
  }

  private finalizeCurrentLot(room: StoredRoomRecord) {
    const st = room.auctionState;
    if (!st || !st.lot.player || st.lot.resolved) return;

    const ds = this.getRoomDataset(room);
    const player = st.lot.player;
    if (st.lot.leaderTeamId && st.lot.currentBidCr !== null) {
      const winTeam = st.lot.leaderTeamId;
      const winPrice = st.lot.currentBidCr;
      const commit = commitAtomicPurchase(
        ds.franchises,
        ds.retainedPlayers,
        st.purchased,
        player,
        winTeam,
        winPrice,
        st.round,
        ds.auctionType
      );

      if (!commit.ok) {
        st.lot = {
          ...st.lot,
          phase: "OPEN_FOR_BIDDING",
          leaderTeamId: null,
          currentBidCr: null,
          withdrawnTeams: Array.from(new Set([...st.lot.withdrawnTeams, winTeam])),
        };
        const dur = getPhaseDurationMs("OPEN_FOR_BIDDING");
        st.countdownMs = dur;
        st.phaseDurationMs = dur;
        this.emitRoomUpdate(room);
        return;
      }

      st.purchased = commit.purchasedPlayers;
      st.soldBidHistories = {
        ...(st.soldBidHistories ?? {}),
        [player.id]: [...(st.currentLotBids ?? [])],
      };
      st.lot = { ...st.lot, phase: "SOLD", resolved: true };
      st.countdownMs = 1500;
      st.phaseDurationMs = st.countdownMs;
      st.feed = [
        {
          id: crypto.randomUUID(),
          type: "SOLD",
          teamId: winTeam,
          amountCr: winPrice,
          message: `Player sold to ${winTeam} for ${formatCr(winPrice)}.`,
          timestamp: Date.now(),
        },
        ...st.feed.slice(0, 79),
      ];
      this.pushSystemChat(
        room,
        `SOLD: ${player.name} → ${winTeam} for ${formatCr(winPrice)}`
      );
    } else {
      if (ds.auctionType === "mega" && player.isLegend) {
        // Re-queue unsold legend right before Set 03 (normal sets)
        const firstNormalIdx = st.queueIds.findIndex((pid, idx) => {
          if (idx <= st.currentIndex) return false;
          const p = ds.playerById.get(pid);
          return Boolean(p && !p.isLegend);
        });
        const insertAt = firstNormalIdx >= 0 ? firstNormalIdx : st.queueIds.length;
        st.queueIds.splice(insertAt, 0, player.id);
      } else {
        st.unsoldIds = st.unsoldIds.includes(player.id)
          ? st.unsoldIds
          : [...st.unsoldIds, player.id];
      }
      st.lot = { ...st.lot, phase: "UNSOLD", resolved: true };
      st.countdownMs = 1500;
      st.phaseDurationMs = st.countdownMs;
      st.feed = [
        {
          id: crypto.randomUUID(),
          type: "UNSOLD",
          message: `${player.name} goes UNSOLD.`,
          timestamp: Date.now(),
        },
        ...st.feed.slice(0, 79),
      ];
    }

    this.persist(room);
    this.emitRoomUpdate(room);
  }

  private advanceToNextLot(room: StoredRoomRecord) {
    const st = room.auctionState;
    if (!st) return;

    const ds = this.getRoomDataset(room);
    const nextIdx = st.currentIndex + 1;
    if (nextIdx < st.queueIds.length) {
      st.currentIndex = nextIdx;
      const nextPlayer = ds.playerById.get(st.queueIds[nextIdx]) ?? null;
      const initLot = createInitialLotState(nextPlayer);

      const inAiOnlySet =
        st.aiOnlySetNo !== null &&
        st.aiOnlySetNo !== undefined &&
        nextPlayer?.setNo === st.aiOnlySetNo;

      if (st.aiOnlySetNo !== null && st.aiOnlySetNo !== undefined && !inAiOnlySet) {
        const finishedSetNo = st.aiOnlySetNo;
        const finishedSetCode = st.aiOnlySetCode ?? "";
        st.aiOnlySetNo = null;
        st.aiOnlySetCode = null;
        st.aiOnlySetName = null;
        this.pushSystemChat(
          room,
          `AI auctions for SET ${finishedSetNo} (${finishedSetCode}) completed. Normal auction resumed.`
        );
      }

      if (inAiOnlySet) {
        const humanFranchiseIds = room.participants
          .map((p) => p.franchiseId)
          .filter((fid): fid is string => Boolean(fid));
        initLot.withdrawnTeams = [...humanFranchiseIds];
        initLot.withdrawnReasons = Object.fromEntries(
          humanFranchiseIds.map((fid) => [fid, "Withdrew"])
        );
        st.userSkippedTeams = [...humanFranchiseIds];
      } else {
        st.userSkippedTeams = [];
      }

      const dur = getPhaseDurationMs(initLot.phase);
      st.lot = initLot;
      st.currentLotBids = [];
      st.countdownMs = dur;
      st.phaseDurationMs = dur;
      if (nextPlayer) {
        st.feed = [
          {
            id: crypto.randomUUID(),
            type: "INTRO",
            message: `SET ${nextPlayer.setNo} • ${nextPlayer.setCode}: ${nextPlayer.name} (${nextPlayer.role}) • Base ${formatCr(
              nextPlayer.reservePriceCr
            )}`,
            timestamp: Date.now(),
          },
          ...st.feed.slice(0, 79),
        ];
      }
      this.persist(room);
      this.emitRoomUpdate(room);
      return;
    }

    // Initial round finished -> if unsold players exist, run accelerated round, else complete!
    if (st.round === "initial" && st.unsoldIds.length > 0) {
      const unsoldPlayers = st.unsoldIds
        .map((id) => this.playerById.get(id))
        .filter((p): p is AuctionPlayer => Boolean(p));
      const accelQueue = buildSetOrderedQueue(unsoldPlayers);
      st.round = "accelerated";
      st.aiOnlySetNo = null;
      st.aiOnlySetCode = null;
      st.aiOnlySetName = null;
      st.userSkippedTeams = [];
      st.queueIds = accelQueue.map((p) => p.id);
      st.unsoldIds = [];
      st.currentIndex = 0;
      const firstAccel = accelQueue[0] ?? null;
      const initLot = createInitialLotState(firstAccel);
      const dur = getPhaseDurationMs(initLot.phase);
      st.lot = initLot;
      st.currentLotBids = [];
      st.countdownMs = dur;
      st.phaseDurationMs = dur;
      this.pushSystemChat(
        room,
        `Accelerated Re-Entry Round started (${accelQueue.length} unsold players).`
      );
      this.persist(room);
      this.emitRoomUpdate(room);
      return;
    }

    // All done!
    this.stopTimer(room.roomId);
    this.stopPollTimer(room.roomId);
    this.stopEndPollTimer(room.roomId);
    this.activePolls.delete(room.roomId);
    this.endPolls.delete(room.roomId);
    room.status = "COMPLETED";
    this.pushSystemChat(room, "IPL 2027 Multiplayer Auction Completed!");
    this.persist(room);
    persistFinalResultsIfCompleted(room);
    this.emitRoomUpdate(room);
  }

  buildPublicSnapshot(room: StoredRoomRecord): PublicRoomSnapshot {
    const ds = this.getRoomDataset(room);
    const st = room.auctionState;
    const purchased = st?.purchased ?? [];
    const runtimeMap = buildFranchiseRuntimeMap(
      ds.franchises,
      ds.retainedPlayers,
      purchased
    );
    const currentPlayer = st?.lot.player ?? null;
    const lot = st?.lot ?? createInitialLotState(null);
    const lotStatuses = getFranchiseLotStatuses(
      runtimeMap,
      "",
      currentPlayer,
      lot.currentBidCr,
      lot.leaderTeamId,
      lot.teamBids,
      new Set(lot.withdrawnTeams),
      lot.withdrawnReasons
    );

    const readiness = this.evaluateStartReadiness(room);

    // Remaining un-auctioned players in the currently active official set, sorted A-Z for reference display only
    const remainingSetPlayers: RemainingSetPlayer[] = [];
    if (st && currentPlayer) {
      const processedIds = new Set<string>([
        ...purchased.map((p) => p.id),
        ...st.unsoldIds,
        ...(st.skippedIds ?? []),
      ]);
      const seenIds = new Set<string>();
      for (let i = st.currentIndex + 1; i < st.queueIds.length; i++) {
        const pid = st.queueIds[i];
        if (processedIds.has(pid) || seenIds.has(pid)) continue;
        const p = ds.playerById.get(pid);
        if (!p || p.setNo !== currentPlayer.setNo) continue;
        seenIds.add(pid);
        remainingSetPlayers.push({
          id: p.id,
          name: p.name,
          role: p.role,
          country: p.country,
          isOverseas: p.isOverseas,
          reservePriceCr: p.reservePriceCr,
          photoPath: p.photoPath || "/assets/players/placeholder.svg",
          setNo: p.setNo,
          setCode: p.setCode,
        });
      }
      remainingSetPlayers.sort((a, b) => a.name.localeCompare(b.name));
    }

    const activeAuctionPlayerIds: string[] = [];
    if (st) {
      const finishedIds = new Set<string>([
        ...purchased.map((p) => p.id),
        ...st.unsoldIds,
        ...(st.skippedIds ?? []),
      ]);
      const seenActive = new Set<string>();
      for (let i = st.currentIndex; i < st.queueIds.length; i++) {
        const pid = st.queueIds[i];
        if (!pid || seenActive.has(pid)) continue;
        if (i > st.currentIndex && finishedIds.has(pid)) continue;
        seenActive.add(pid);
        activeAuctionPlayerIds.push(pid);
      }
    }

    const orderedSetNos: number[] = [];
    const setMetaByNo = new Map<number, { setCode: string; setName: string }>();
    for (const p of ds.finalAuctionList) {
      if (!setMetaByNo.has(p.setNo)) {
        orderedSetNos.push(p.setNo);
        setMetaByNo.set(p.setNo, {
          setCode: p.setCode,
          setName: p.setName || getOfficialSetCategory(p.setCode),
        });
      }
    }
    orderedSetNos.sort((a, b) => a - b);

    const activeSetNo = currentPlayer?.setNo ?? null;
    const activeMeta = activeSetNo !== null ? setMetaByNo.get(activeSetNo) : undefined;
    const activeSetPos = activeSetNo !== null ? orderedSetNos.indexOf(activeSetNo) : -1;
    const nextSetNo =
      activeSetPos >= 0 && activeSetPos + 1 < orderedSetNos.length
        ? orderedSetNos[activeSetPos + 1]
        : null;
    const nextMeta = nextSetNo !== null ? setMetaByNo.get(nextSetNo) : undefined;
    const completedSetNos =
      activeSetPos > 0
        ? orderedSetNos.slice(0, activeSetPos)
        : room.status === "COMPLETED"
          ? orderedSetNos
          : [];

    return {
      roomId: room.roomId,
      roomCode: room.roomCode,
      auctionType: ds.auctionType,
      hostUserId: room.hostUserId,
      status: room.status,
      maxHumans: room.maxHumans,
      visibility: room.visibility,
      paceMode: room.paceMode,
      participants: room.participants.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        avatar: p.avatar,
        franchiseId: p.franchiseId,
        isHost: p.isHost,
        isReady: p.isReady,
        isConnected: p.isConnected,
        joinedAt: p.joinedAt,
      })),
      bots: [...room.bots],
      chat: [...room.chat],
      totalChatCount: room.chat.length,
      runtimeMap,
      currentPlayer,
      totalQueueCount: st?.queueIds.length ?? 0,
      currentIndex: st?.currentIndex ?? 0,
      round: st?.round ?? "initial",
      lot,
      lotStatuses,
      countdownMs: st?.countdownMs ?? 0,
      phaseDurationMs: st?.phaseDurationMs ?? 0,
      purchasedPlayers: purchased,
      soldBidHistories: st?.soldBidHistories ?? {},
      remainingSetPlayers,
      activeAuctionPlayerIds,
      unsoldCount: st?.unsoldIds.length ?? 0,
      skippedCount: st?.skippedIds?.length ?? 0,
      notAuctionedCount: st?.notAuctionedIds?.length ?? 0,
      unsoldIds: st?.unsoldIds ?? [],
      skippedIds: st?.skippedIds ?? [],
      notAuctionedIds: st?.notAuctionedIds ?? [],
      aiOnlySetNo: st?.aiOnlySetNo ?? null,
      aiOnlySetCode: st?.aiOnlySetCode ?? null,
      aiOnlySetName: st?.aiOnlySetName ?? null,
      activeSetNo,
      activeSetCode: activeMeta?.setCode ?? currentPlayer?.setCode ?? null,
      activeSetName: activeMeta?.setName ?? currentPlayer?.setName ?? null,
      nextSetNo,
      nextSetCode: nextMeta?.setCode ?? null,
      nextSetName: nextMeta?.setName ?? null,
      completedSetNos,
      setProgressionVersion: (st?.currentIndex ?? 0) + purchased.length + (st?.unsoldIds.length ?? 0),
      userSkippedTeams: st?.userSkippedTeams ?? [],
      skipPoll: this.activePolls.get(room.roomId) ?? null,
      endPoll: this.endPolls.get(room.roomId) ?? null,
      backgroundProcessingStatus: this.backgroundOpLocks.get(room.roomId)?.statusLabel ?? null,
      feed: st?.feed ?? [],
      canStart: readiness.canStart,
      startBlockedReason: readiness.reason,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
    };
  }
}

declare global {
  var __iplMultiplayerManager: MultiplayerRoomManager | undefined;
}

export function getRoomManager(): MultiplayerRoomManager {
  if (!globalThis.__iplMultiplayerManager) {
    globalThis.__iplMultiplayerManager = new MultiplayerRoomManager();
  }
  return globalThis.__iplMultiplayerManager;
}
