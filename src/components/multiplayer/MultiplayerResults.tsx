"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Gamepad2,
  Home,
  Loader2,
  PlusCircle,
  RefreshCw,
  Trophy,
} from "lucide-react";
import { formatCr, roundCr } from "@/lib/auction-engine";
import { getMultiplayerSocket } from "@/lib/multiplayer/socket-client";
import type { PublicFranchiseResult, PublicRoomSnapshot } from "@/lib/multiplayer/types";
import { FranchiseSquadCard } from "../results/FranchiseSquadCard";

interface Props {
  snapshot: PublicRoomSnapshot;
  currentUserId: string;
  sessionToken?: string;
  isSoloMode?: boolean;
  onResetAuction?: () => void;
}

interface CricketInviteNotification {
  roomId: string;
  leagueId: string;
  franchiseId: string;
  inviteToken: string;
  joinUrl: string;
  title?: string;
  message?: string;
}

const LAUNCH_STEPS = [
  "Preparing auction data",
  "Connecting to IPL Game",
  "Waiting for authentication",
  "Creating league",
  "League created successfully",
];

const SOLO_LAUNCH_STEPS = [
  "Preparing auction data",
  "Connecting to IPL Game",
  "Waiting for authentication",
  "Creating league",
  "League created successfully",
];

export function MultiplayerResults({
  snapshot,
  currentUserId,
  sessionToken = "",
  isSoloMode = false,
  onResetAuction,
}: Props) {
  const [launching, setLaunching] = useState(false);
  const [launchStepIdx, setLaunchStepIdx] = useState(0);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [invitation, setInvitation] = useState<CricketInviteNotification | null>(null);

  const isHost = snapshot.hostUserId === currentUserId;

  const humanByTeam = new Map<string, string>();
  for (const p of snapshot.participants) {
    if (p.franchiseId) humanByTeam.set(p.franchiseId, p.displayName);
  }
  const myTeamId =
    snapshot.participants.find((p) => p.userId === currentUserId)?.franchiseId ?? null;

  // Hydrate persistent integration state & listen for Socket.IO invitations
  useEffect(() => {
    if (isSoloMode || !currentUserId || !sessionToken) return;

    let cancelled = false;
    const checkIntegrationState = async () => {
      try {
        const res = await fetch(
          `/api/multiplayer/room/${encodeURIComponent(snapshot.roomId)}/launch-game`,
          {
            headers: {
              "x-user-id": currentUserId,
              "x-session-token": sessionToken,
            },
          }
        );
        if (!res.ok) return false;
        const data = await res.json();
        if (!cancelled && data.ok && data.launched && data.invite) {
          setInvitation({
            roomId: snapshot.roomId,
            leagueId: data.integration?.cricketLeagueId || "",
            franchiseId: data.invite.franchiseId,
            inviteToken: data.invite.inviteToken,
            joinUrl: data.invite.joinUrl,
          });
          return true;
        }
      } catch {
        // Ignore transient network errors on initial check
      }
      return false;
    };

    void checkIntegrationState();
    const pollTimer = !isHost
      ? setInterval(() => {
          void checkIntegrationState();
        }, 4000)
      : null;

    const socket = getMultiplayerSocket();
    const onInvitation = (payload: CricketInviteNotification) => {
      if (payload?.roomId === snapshot.roomId && payload?.joinUrl) {
        setInvitation(payload);
      }
    };
    socket.on("cricket_game:invitation", onInvitation);

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
      socket.off("cricket_game:invitation", onInvitation);
    };
  }, [isSoloMode, isHost, snapshot.roomId, currentUserId, sessionToken]);

  const activeLaunchSteps = isSoloMode ? SOLO_LAUNCH_STEPS : LAUNCH_STEPS;

  const handleLaunchGame = async () => {
    if (!isSoloMode && invitation?.joinUrl && !isHost) {
      window.location.href = invitation.joinUrl;
      return;
    }

    if (isSoloMode && invitation?.joinUrl) {
      window.location.href = invitation.joinUrl;
      return;
    }

    setLaunching(true);
    setLaunchError(null);
    setLaunchStepIdx(0);

    const stepTimer = setInterval(() => {
      setLaunchStepIdx((prev) => (prev < activeLaunchSteps.length - 2 ? prev + 1 : prev));
    }, 450);

    try {
      const endpoint = isSoloMode
        ? "/api/solo/launch-game"
        : `/api/multiplayer/room/${encodeURIComponent(snapshot.roomId)}/launch-game`;
      const payload = isSoloMode
        ? {
            snapshot,
            humanFranchiseCode: myTeamId || undefined,
            displayName: snapshot.participants?.[0]?.displayName || "Solo Captain",
          }
        : {
            userId: currentUserId,
            sessionToken,
          };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      clearInterval(stepTimer);

      if (!res.ok || !data.ok) {
        setLaunchError(data.error || "Failed to create league in IPL Game.");
        setLaunching(false);
        return;
      }

      setLaunchStepIdx(activeLaunchSteps.length - 1);
      if (data.myInvite) {
        setInvitation({
          roomId: snapshot.roomId,
          leagueId: data.leagueId,
          franchiseId: data.myInvite.franchiseId,
          inviteToken: data.myInvite.inviteToken,
          joinUrl: data.myInvite.joinUrl,
        });
      }

      if (data.joinUrl) {
        window.location.href = data.joinUrl;
      } else {
        setLaunching(false);
      }
    } catch (err: any) {
      clearInterval(stepTimer);
      setLaunchError(err?.message || "Unable to reach IPL Game server.");
      setLaunching(false);
    }
  };

  const totalSpend = roundCr(
    snapshot.purchasedPlayers.reduce((sum, p) => sum + p.soldPriceCr, 0)
  );

  // Convert runtimeMap into PublicFranchiseResult[]
  const franchiseResults: PublicFranchiseResult[] = Object.values(snapshot.runtimeMap).map(
    (st) => ({
      franchise: {
        id: st.franchise.id,
        officialId: st.franchise.officialId,
        name: st.franchise.name,
        shortName: st.franchise.shortName,
        primaryColor: st.franchise.primaryColor,
        secondaryColor: st.franchise.secondaryColor,
        logoPath: st.franchise.logoPath,
        logoDarkPath: st.franchise.logoDarkPath,
        homeVenue: st.franchise.homeVenue,
        titlesCount: st.franchise.titlesCount,
      },
      squadSize: st.totalPlayers,
      overseasCount: st.overseasCount,
      purseTotalCr: st.franchise.purseTotalCr,
      purseSpentCr: st.purseSpentCr,
      purseRemainingCr: st.purseRemainingCr,
      roleCounts: { ...st.roleCounts },
      purchased: st.purchased.map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        nationality: p.country,
        isOverseas: p.isOverseas,
        soldPriceCr: p.soldPriceCr,
        photoPath: p.photoPath || "/assets/players/placeholder.svg",
        setCode: p.setCode,
      })),
      retained: st.retained.map((r) => ({
        id: r.id,
        name: r.name,
        role: r.role,
        nationality: r.nationality,
        isOverseas: r.isOverseas,
        salaryCr: r.salaryCr,
        isTraded: r.isTraded,
        photoPath: r.photoPath || "/assets/players/placeholder.svg",
      })),
    })
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#e8a838]/35 bg-[#12141a] p-6">
        <div>
          <div className="font-mono flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-[#e8a838]">
            <Trophy className="h-4 w-4" />
            <span>TATA IPL 2027 • Final Auction Results</span>
          </div>
          <h1 className="font-display mt-1.5 text-3xl font-extrabold uppercase tracking-tight text-[#f5f2eb] sm:text-4xl">
            {isSoloMode ? "SOLO AUCTION COMPLETE" : `ROOM ${snapshot.roomCode} COMPLETE`}
          </h1>
          <p className="font-mono mt-1 text-xs text-neutral-400">
            {snapshot.purchasedPlayers.length} sold • {snapshot.unsoldCount} unsold
            {(snapshot.skippedCount ?? 0) > 0 ? ` • ${snapshot.skippedCount} skipped` : ""}
            {(snapshot.notAuctionedCount ?? 0) > 0 ? ` • ${snapshot.notAuctionedCount} not auctioned` : ""} • Total spend{" "}
            <strong className="text-[#e8a838]">{formatCr(totalSpend)}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/"
            className="inline-flex items-center gap-2 border border-white/15 bg-[#0b0c10] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-neutral-200 hover:border-white/30"
          >
            <Home className="h-4 w-4" />
            Home Page
          </Link>

          {isSoloMode && onResetAuction ? (
            <button
              type="button"
              onClick={onResetAuction}
              className="inline-flex items-center gap-2 border border-[#e8a838]/45 bg-[#e8a838]/10 px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#e8a838] hover:bg-[#e8a838]/20"
            >
              <PlusCircle className="h-4 w-4" />
              New Auction
            </button>
          ) : (
            <Link
              href="/multiplayer"
              className="inline-flex items-center gap-2 border border-[#e8a838]/45 bg-[#e8a838]/10 px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#e8a838] hover:bg-[#e8a838]/20"
            >
              <PlusCircle className="h-4 w-4" />
              New Auction
            </Link>
          )}

          <button
            type="button"
            onClick={handleLaunchGame}
            disabled={launching || (!isSoloMode && !isHost && !invitation)}
            className="inline-flex items-center gap-2 bg-[#e8a838] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0b0c10] shadow-lg shadow-[#e8a838]/15 transition hover:bg-[#f2ba54] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {launching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Gamepad2 className="h-4 w-4" />
            )}
            <span>
              {isSoloMode
                ? invitation
                  ? "OPEN LEAGUE IN IPL GAME"
                  : launching
                    ? activeLaunchSteps[launchStepIdx] || "Connecting to IPL Game..."
                    : "PLAY WITH THIS AUCTION IN IPL GAME"
                : invitation
                  ? "Join Cricket Game"
                  : isHost
                    ? launching
                      ? activeLaunchSteps[launchStepIdx] || "Creating league..."
                      : "CREATE IPL GAME LEAGUE"
                    : "Waiting for Host to Launch"}
            </span>
          </button>
        </div>
      </div>

      {launching && (
        <div className="border border-[#e8a838]/40 bg-[#12141a] p-5">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#e8a838]">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Preparing IPL Cricket Strategy Season...</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {activeLaunchSteps.map((label, idx) => {
              const done = idx < launchStepIdx;
              const active = idx === launchStepIdx;
              return (
                <div
                  key={label}
                  className={`flex items-center gap-2 border px-3 py-2 text-xs ${
                    done
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                      : active
                        ? "border-[#e8a838]/60 bg-[#e8a838]/15 text-[#e8a838]"
                        : "border-white/10 bg-[#0b0c10] text-neutral-500"
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  ) : active ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  ) : (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-neutral-700" />
                  )}
                  <span className="truncate font-semibold">{label}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {launchError && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-rose-500/50 bg-rose-950/60 px-5 py-3.5 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{launchError}</span>
          </div>
          {(isHost || isSoloMode) && (
            <button
              type="button"
              onClick={handleLaunchGame}
              className="inline-flex items-center gap-1.5 border border-rose-400/40 bg-rose-500/20 px-3 py-1.5 font-bold uppercase tracking-wider text-rose-100 hover:bg-rose-500/30"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Launch
            </button>
          )}
        </div>
      )}

      {invitation && (
        <div className="flex flex-wrap items-center justify-between gap-4 border border-emerald-500/40 bg-emerald-950/35 p-5">
          <div className="space-y-1">
            <div className="text-sm font-extrabold text-emerald-300">
              {invitation.title || "🏏 The IPL Cricket Season is ready!"}
            </div>
            <p className="text-xs text-slate-200">
              {invitation.message ||
                "Your auction is complete. Your franchise squad has been imported successfully. Join your friends and continue the IPL season."}
            </p>
            {myTeamId && (
              <div className="font-mono text-[11px] text-emerald-400">
                Assigned Franchise: <strong>{myTeamId}</strong>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            {(isHost || isSoloMode) && (
              <button
                type="button"
                onClick={handleLaunchGame}
                disabled={launching}
                className="inline-flex items-center gap-1.5 border border-emerald-400/40 bg-[#0b0c10] px-3.5 py-2.5 text-xs font-bold uppercase tracking-wider text-emerald-300 hover:bg-emerald-500/15"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Resend Invites
              </button>
            )}
            <a
              href={invitation.joinUrl}
              className="inline-flex items-center gap-2 bg-emerald-500 px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-slate-950 hover:bg-emerald-400"
            >
              <Gamepad2 className="h-4 w-4" />
              JOIN CRICKET GAME
            </a>
          </div>
        </div>
      )}

      {/* ALL 10 FRANCHISE SQUAD POSTER CARDS */}
      <div className="grid gap-5 xl:grid-cols-2">
        {franchiseResults.map((res) => {
          const sn = res.franchise.shortName;
          const ownerName = humanByTeam.get(sn);
          const isMine = sn === myTeamId;

          return (
            <FranchiseSquadCard
              key={sn}
              result={res}
              auctionId={snapshot.roomId}
              isHighlighted={isMine}
              ownerBadge={ownerName ? ownerName : "AI Bot"}
            />
          );
        })}
      </div>
    </div>
  );
}
