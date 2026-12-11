import { buildFranchiseRuntimeMap, roundCr } from "../auction-engine";
import { loadIplDataset } from "../data-loader";
import { loadMegaAuctionDataset } from "../mega-auction-loader";
import { normalizeTeamCode, TEAM_BY_CODE } from "../team-config";
import { getRoomDatabase, type StoredRoomRecord } from "./room-db";
import type {
  FinalAuctionResultsPayload,
  PublicFranchiseResult,
} from "./types";

export function buildFinalAuctionResults(
  room: StoredRoomRecord
): FinalAuctionResultsPayload {
  const dataset = room.auctionType === "mega" ? loadMegaAuctionDataset() : loadIplDataset();
  const st = room.auctionState;
  const purchased = (st?.purchased ?? []).map((p) => ({
    ...p,
    soldToTeam: normalizeTeamCode(p.soldToTeam),
  }));
  const runtimeMap = buildFranchiseRuntimeMap(
    dataset.franchises,
    dataset.retainedPlayers,
    purchased
  );

  const franchises: Record<string, PublicFranchiseResult> = {};
  for (const [shortName, rt] of Object.entries(runtimeMap)) {
    franchises[shortName] = {
      franchise: {
        id: rt.franchise.id,
        officialId: rt.franchise.officialId,
        name: rt.franchise.name,
        shortName: rt.franchise.shortName,
        primaryColor: rt.franchise.primaryColor,
        secondaryColor: rt.franchise.secondaryColor,
        logoPath: rt.franchise.logoPath,
        logoDarkPath: rt.franchise.logoDarkPath,
        homeVenue: rt.franchise.homeVenue,
        titlesCount: rt.franchise.titlesCount,
      },
      squadSize: rt.totalPlayers,
      overseasCount: rt.overseasCount,
      purseTotalCr: rt.franchise.purseTotalCr,
      purseSpentCr: rt.purseSpentCr,
      purseRemainingCr: rt.purseRemainingCr,
      roleCounts: { ...rt.roleCounts },
      purchased: rt.purchased.map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        nationality: p.country,
        isOverseas: p.isOverseas,
        soldPriceCr: p.soldPriceCr,
        photoPath: p.photoPath || "/assets/players/placeholder.svg",
        setCode: p.setCode,
      })),
      retained: rt.retained.map((r) => ({
        id: r.id,
        name: r.name,
        role: r.role,
        nationality: r.nationality,
        isOverseas: r.isOverseas,
        salaryCr: r.salaryCr,
        isTraded: r.isTraded,
        photoPath: r.photoPath || "/assets/players/placeholder.svg",
      })),
    };
  }

  const totalSpendCr = roundCr(
    purchased.reduce((sum, p) => sum + p.soldPriceCr, 0)
  );

  return {
    auctionId: room.roomId,
    roomCode: room.roomCode,
    completedAt: room.updatedAt || Date.now(),
    summary: {
      totalPlayersSold: purchased.length,
      totalUnsold: st?.unsoldIds.length ?? 0,
      totalSkipped: st?.skippedIds?.length ?? 0,
      totalNotAuctioned: st?.notAuctionedIds?.length ?? 0,
      totalSpendCr,
    },
    franchises,
  };
}

export function persistFinalResultsIfCompleted(
  room: StoredRoomRecord
): FinalAuctionResultsPayload | null {
  if (room.status !== "COMPLETED") return null;
  const db = getRoomDatabase();
  const existing = db.getAuctionResult(room.roomId);
  if (existing) return existing;

  const payload = buildFinalAuctionResults(room);
  db.saveAuctionResultOnce(payload);
  return payload;
}

export function getPublicAuctionResults(
  auctionId: string
): FinalAuctionResultsPayload | null {
  const db = getRoomDatabase();
  const cached = db.getAuctionResult(auctionId);
  if (cached) {
    const updatedFranchises: Record<string, PublicFranchiseResult> = {};
    for (const [key, res] of Object.entries(cached.franchises)) {
      const code = normalizeTeamCode(res.franchise.shortName || key);
      const cfg = TEAM_BY_CODE[code];
      updatedFranchises[code] = cfg
        ? {
            ...res,
            franchise: {
              ...res.franchise,
              id: cfg.internalId,
              name: cfg.name,
              shortName: cfg.code,
              logoPath: cfg.logoPath,
              logoDarkPath: cfg.logoPath,
            },
          }
        : res;
    }
    return { ...cached, franchises: updatedFranchises };
  }

  // Backfill if a completed room exists in rooms table without an auction_results row yet
  const allRooms = db.loadAllRooms();
  const match = allRooms.find(
    (r) =>
      (r.roomId === auctionId || r.roomCode === auctionId.toUpperCase()) &&
      r.status === "COMPLETED"
  );
  if (!match) return null;

  return persistFinalResultsIfCompleted(match);
}
