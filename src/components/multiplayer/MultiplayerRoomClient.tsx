"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Gavel, Layers, Users, WifiOff } from "lucide-react";
import { formatCr } from "@/lib/auction-engine";
import {
  clearRoomSession,
  getMultiplayerSocket,
  loadRoomSession,
} from "@/lib/multiplayer/socket-client";
import type { ClientSessionCredentials, PublicRoomSnapshot } from "@/lib/multiplayer/types";
import type {
  AuctionPlayer,
  PlayerStatistics,
  ReleasedPlayer,
  RetainedPlayer,
  TradedPlayer,
} from "@/lib/types";
import { LiveSquadsView } from "../LiveSquadsView";
import { MegaAuctionSetsView } from "../MegaAuctionSetsView";
import { PlayerAnalyticsModal, type InspectablePlayer } from "../PlayerAnalyticsModal";
import { PlayerPoolView } from "../PlayerPoolView";
import { MultiplayerLobby } from "./MultiplayerLobby";
import { MultiplayerAuctionFloor } from "./MultiplayerAuctionFloor";
import { MultiplayerResults } from "./MultiplayerResults";

type RoomFloorTab = "floor" | "squads" | "sets";

interface Props {
  roomId: string;
  initialAuctionType?: "normal" | "mega";
  playerStatistics: Record<string, PlayerStatistics>;
  finalAuctionList: AuctionPlayer[];
  retainedPlayers: RetainedPlayer[];
  releasedPlayers: ReleasedPlayer[];
  tradedPlayers: TradedPlayer[];
}

export function MultiplayerRoomClient({
  roomId,
  initialAuctionType = "normal",
  playerStatistics,
  finalAuctionList,
  retainedPlayers,
  releasedPlayers,
  tradedPlayers,
}: Props) {
  const router = useRouter();
  const [creds, setCreds] = useState<ClientSessionCredentials | null>(null);
  const [snapshot, setSnapshot] = useState<PublicRoomSnapshot | null>(null);
  const [connected, setConnected] = useState(true);
  const [isStartingAuction, setIsStartingAuction] = useState(false);
  const [activeTab, setActiveTab] = useState<RoomFloorTab>("floor");
  const [error, setError] = useState<string | null>(null);
  const [inspectedPlayer, setInspectedPlayer] = useState<InspectablePlayer | null>(null);

  useEffect(() => {
    const saved = loadRoomSession(roomId);
    if (!saved) {
      setError("No active room session found. Please join with your room code.");
      return;
    }
    setCreds(saved);

    const socket = getMultiplayerSocket();

    const doReconnect = () => {
      socket.emit(
        "room:reconnect",
        {
          roomId: saved.roomId,
          userId: saved.userId,
          sessionToken: saved.sessionToken,
        },
        (res: { ok: boolean; error?: string; snapshot?: PublicRoomSnapshot }) => {
          if (!res?.ok || !res.snapshot) {
            setError(res?.error || "Unable to reconnect to room.");
            return;
          }
          setError(null);
          setSnapshot(res.snapshot);
        }
      );
    };

    const onConnect = () => {
      setConnected(true);
      doReconnect();
    };

    const onDisconnect = () => {
      setConnected(false);
    };

    const onState = (nextSnap: PublicRoomSnapshot) => {
      if (nextSnap.roomId !== roomId) return;
      // Check if current user was kicked in WAITING state
      if (!nextSnap.participants.some((p) => p.userId === saved.userId)) {
        clearRoomSession(roomId);
        router.replace("/multiplayer");
        return;
      }
      setSnapshot(nextSnap);
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("room:state", onState);

    if (socket.connected) {
      doReconnect();
    }

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("room:state", onState);
    };
  }, [roomId, router]);

  const emitAction = (event: string, payload?: unknown) => {
    const socket = getMultiplayerSocket();
    if (event === "room:start") {
      setIsStartingAuction(true);
    }
    const cb = (res: { ok?: boolean; error?: string }) => {
      if (event === "room:start") {
        setIsStartingAuction(false);
      }
      if (res && res.ok === false && res.error) {
        setError(res.error);
      } else {
        setError(null);
      }
    };
    if (payload !== undefined) {
      socket.emit(event, payload, cb);
    } else {
      socket.emit(event, cb);
    }
  };

  if (error && !snapshot) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#060a14] px-6 text-center text-slate-200">
        <AlertTriangle className="h-10 w-10 text-amber-400" />
        <h1 className="mt-4 text-xl font-black text-white">Room Session Unavailable</h1>
        <p className="mt-2 max-w-md text-xs text-slate-400">{error}</p>
        <Link
          href="/multiplayer"
          className="mt-6 bg-amber-400 px-5 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-300"
        >
          Return to Multiplayer
        </Link>
      </div>
    );
  }

  if (!snapshot || !creds) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#060a14] text-sm text-slate-400">
        Connecting to TATA IPL 2027 Multiplayer Room...
      </div>
    );
  }

  const me = snapshot.participants.find((p) => p.userId === creds.userId);
  const myState = me?.franchiseId ? snapshot.runtimeMap[me.franchiseId] : null;
  const isFloorPhase =
    snapshot.status === "STARTING" ||
    snapshot.status === "LIVE" ||
    snapshot.status === "PAUSED";
  const showTicker = isFloorPhase || snapshot.status === "COMPLETED";

  const auctionPlayerById = new Map(finalAuctionList.map((p) => [p.id, p]));
  const activeLoopPlayers = (snapshot.activeAuctionPlayerIds ?? [])
    .map((id) => auctionPlayerById.get(id))
    .filter((p): p is AuctionPlayer => Boolean(p));
  const unsoldPoolPlayers = (snapshot.unsoldIds ?? [])
    .map((id) => auctionPlayerById.get(id))
    .filter((p): p is AuctionPlayer => Boolean(p));
  const ownerByTeam: Record<string, string> = {};
  for (const p of snapshot.participants) {
    if (p.franchiseId) ownerByTeam[p.franchiseId] = p.displayName;
  }

  return (
    <div
      className={`bg-broadcast-grid text-[#f5f2eb] ${
        isFloorPhase && activeTab === "floor"
          ? "min-h-screen xl:flex xl:h-[100dvh] xl:flex-col xl:overflow-hidden"
          : "min-h-screen"
      }`}
    >
      <header className="sticky top-0 z-40 shrink-0 border-b border-white/[0.1] bg-[#0b0c10]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4 px-4 py-2 sm:px-6">
          <Link href="/" className="flex items-center gap-3">
            <img
              src="/assets/logo.png"
              alt="TATA IPL 2027"
              className="h-9 w-9 object-contain"
            />
            <div className="border-l border-white/15 pl-3">
              <div className="font-display text-sm font-extrabold uppercase tracking-[0.16em] text-[#e8a838]">
                TATA IPL 2027 // WAR ROOM
              </div>
              <div className="font-mono text-[11px] text-neutral-400">
                ROOM {snapshot.roomCode} • {snapshot.participants.length}/8 HUMANS • {snapshot.bots.length} BOTS
              </div>
            </div>
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            {isFloorPhase && (
              <nav className="flex items-center border border-white/10 bg-[#0b0c10] p-0.5 text-xs">
                {[
                  { id: "floor" as const, label: "Auction Floor", icon: Gavel },
                  { id: "squads" as const, label: "Squads", icon: Users },
                  { id: "sets" as const, label: "Sets", icon: Layers },
                ].map((t) => {
                  const Icon = t.icon;
                  const active = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-bold uppercase tracking-wider transition ${
                        active
                          ? "bg-[#e8a838] text-[#0b0c10]"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </nav>
            )}

            {!connected && (
              <span className="inline-flex items-center gap-1.5 border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-300">
                <WifiOff className="h-3.5 w-3.5" />
                Reconnecting...
              </span>
            )}

            {myState && (
              <div className="flex items-center gap-2.5 border border-white/15 bg-[#12141a] px-3 py-1.5 text-xs">
                {myState.franchise.logoPath && (
                  <img
                    src={myState.franchise.logoPath}
                    alt={myState.franchise.shortName}
                    className="h-5 w-5 object-contain"
                  />
                )}
                <div className="flex items-center gap-2">
                  <span className="font-display text-sm font-extrabold text-[#f5f2eb]">
                    {myState.franchise.shortName}
                  </span>
                  <span className="font-mono font-bold tabular-nums text-[#e8a838]">
                    {formatCr(myState.purseRemainingCr)}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Horizontal Live Sold Players Ticker (reserved height on floor to prevent layout shift) */}
      {showTicker && (
        <div className="h-8 shrink-0 border-b border-white/[0.08] bg-[#04070f]">
          <div className="mx-auto flex h-full max-w-[1600px] items-center overflow-hidden px-4 sm:px-6">
            <div className="flex h-full shrink-0 items-center gap-2 border-r border-white/[0.08] pr-3.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-300">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  snapshot.purchasedPlayers.length > 0
                    ? "bg-emerald-400 animate-pulse"
                    : "bg-slate-600"
                }`}
              />
              <span>Live Sold</span>
            </div>

            {snapshot.purchasedPlayers.length === 0 ? (
              <div className="truncate pl-4 text-xs text-slate-500">
                {snapshot.status === "STARTING"
                  ? "Auction ready — confirmed player sales will stream here once bidding begins."
                  : "Auction live — confirmed player sales will stream here."}
              </div>
            ) : (
              <div className="auction-ticker-wrap relative flex h-full flex-1 items-center overflow-hidden">
                <div
                  className="auction-ticker-track flex items-center whitespace-nowrap"
                  style={{
                    animationDuration: `${Math.max(45, Math.min(30, snapshot.purchasedPlayers.length) * 6)}s`,
                  }}
                >
                  {[0, 1].map((dup) => (
                    <div key={dup} className="flex items-center">
                      {snapshot.purchasedPlayers.slice(0, 30).map((p) => {
                        const logo = snapshot.runtimeMap[p.soldToTeam]?.franchise.logoPath;
                        return (
                          <React.Fragment key={`${dup}-${p.id}`}>
                            <button
                              onClick={() => setInspectedPlayer({ kind: "auction", data: p })}
                              className="inline-flex items-center gap-2 px-4 text-xs transition hover:text-amber-300"
                            >
                              <span className="font-bold text-emerald-400">SOLD:</span>
                              <span className="font-semibold text-white">{p.name}</span>
                              <span className="text-[11px] text-slate-400">({p.role})</span>
                              <span className="text-slate-600">→</span>
                              {logo && (
                                <img
                                  src={logo}
                                  alt={p.soldToTeam}
                                  className="h-4 w-4 object-contain"
                                />
                              )}
                              <span className="font-bold text-slate-200">{p.soldToTeam}</span>
                              <span className="font-extrabold tabular-nums text-amber-400">
                                {formatCr(p.soldPriceCr)}
                              </span>
                            </button>
                            <span className="text-white/15">|</span>
                          </React.Fragment>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <main
        className={`mx-auto w-full max-w-[1600px] px-4 sm:px-6 ${
          isFloorPhase && activeTab === "floor"
            ? "py-3 xl:flex xl:min-h-0 xl:flex-1 xl:flex-col xl:py-2.5"
            : "py-4"
        }`}
      >
        {error && (
          <div className="mb-4 flex items-center justify-between border border-rose-500/50 bg-rose-950/60 px-4 py-2.5 text-xs font-semibold text-rose-200">
            <span>{error}</span>
            <button onClick={() => setError(null)} className="ml-4 text-rose-300 hover:text-white">
              Dismiss
            </button>
          </div>
        )}

        {snapshot.status === "WAITING" && (
          <MultiplayerLobby
            snapshot={snapshot}
            currentUserId={creds.userId}
            onSelectFranchise={(franchiseId) => emitAction("room:select_franchise", { franchiseId })}
            onSetReady={(ready) => emitAction("room:set_ready", { ready })}
            onAddBot={(franchiseId) => emitAction("room:add_bot", { franchiseId })}
            onRemoveBot={(franchiseId) => emitAction("room:remove_bot", { franchiseId })}
            onAutoFillBots={() => emitAction("room:autofill_bots")}
            onKickParticipant={(targetUserId) => emitAction("room:kick", { targetUserId })}
            onStartAuction={() => emitAction("room:enter_floor")}
            onLeaveRoom={() => {
              const socket = getMultiplayerSocket();
              socket.emit("room:leave", () => {
                clearRoomSession(roomId);
                router.push("/multiplayer");
              });
            }}
            players={activeLoopPlayers}
            allPlayers={finalAuctionList}
            onInspectPlayer={setInspectedPlayer}
            onSendChat={(message, mentions) => emitAction("room:chat", { message, mentions })}
          />
        )}

        {isFloorPhase && activeTab === "floor" && (
          <MultiplayerAuctionFloor
            snapshot={snapshot}
            currentUserId={creds.userId}
            players={activeLoopPlayers}
            allPlayers={finalAuctionList}
            isStartingAuction={isStartingAuction}
            onStartAuction={() => emitAction("room:start")}
            onBid={(requestId) => emitAction("room:bid", { requestId })}
            onWithdraw={() => emitAction("room:withdraw")}
            onSkipPlayer={() => emitAction("room:skip_player")}
            onPause={() => emitAction("room:pause")}
            onResume={() => emitAction("room:resume")}
            onEndAuction={() => emitAction("room:end_auction")}
            onVoteEndAuction={(pollId, vote) => emitAction("room:end_poll_vote", { pollId, vote })}
            onRequestSkipSet={() => emitAction("room:skip_poll_request")}
            onVoteSkipSet={(pollId, vote) => emitAction("room:skip_poll_vote", { pollId, vote })}
            onSendChat={(message, mentions) => emitAction("room:chat", { message, mentions })}
            onInspectPlayer={setInspectedPlayer}
          />
        )}

        {isFloorPhase && activeTab === "squads" && (
          <LiveSquadsView
            runtimeMap={snapshot.runtimeMap}
            auctionId={snapshot.roomId}
            initialTeamId={me?.franchiseId ?? null}
            ownerByTeam={ownerByTeam}
          />
        )}

        {isFloorPhase && activeTab === "sets" && (
          (snapshot.auctionType ?? initialAuctionType) === "mega" ? (
            <MegaAuctionSetsView
              auctionList={finalAuctionList}
              purchasedPlayers={snapshot.purchasedPlayers}
              unsoldPool={unsoldPoolPlayers}
              skippedIds={snapshot.skippedIds ?? []}
              currentAuctionPlayerId={snapshot.currentPlayer?.id ?? null}
              activeSetNo={snapshot.activeSetNo ?? snapshot.currentPlayer?.setNo ?? null}
              nextSetNo={snapshot.nextSetNo ?? null}
              completedSetNos={snapshot.completedSetNos}
              skippedSetNos={snapshot.skippedSetNos ?? []}
              onInspectPlayer={setInspectedPlayer}
              onReturnToFloor={() => setActiveTab("floor")}
            />
          ) : (
            <PlayerPoolView
              auctionList={finalAuctionList}
              retainedPlayers={retainedPlayers}
              releasedPlayers={releasedPlayers}
              tradedPlayers={tradedPlayers}
              purchasedPlayers={snapshot.purchasedPlayers}
              unsoldPool={unsoldPoolPlayers}
              skippedIds={snapshot.skippedIds ?? []}
              notAuctionedIds={snapshot.notAuctionedIds ?? []}
              currentAuctionPlayerId={snapshot.currentPlayer?.id ?? null}
              activeSetNo={snapshot.currentPlayer?.setNo ?? null}
              onInspectPlayer={setInspectedPlayer}
            />
          )
        )}

        {snapshot.status === "COMPLETED" && (
          <MultiplayerResults
            snapshot={snapshot}
            currentUserId={creds.userId}
            sessionToken={creds.sessionToken}
          />
        )}
      </main>

      <PlayerAnalyticsModal
        player={inspectedPlayer}
        stats={inspectedPlayer ? playerStatistics[inspectedPlayer.data.id] : undefined}
        onClose={() => setInspectedPlayer(null)}
      />
    </div>
  );
}
