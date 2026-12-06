"use client";

import React, { useState } from "react";
import {
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Link as LinkIcon,
  LogOut,
  Play,
  ShieldCheck,
  UserMinus,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { formatCr } from "@/lib/auction-engine";
import { FRANCHISE_STADIUMS, MULTIPLAYER_MODE_BACKGROUND } from "@/lib/stadiums";
import type {
  ChatPlayerMention,
  ParticipantSlotState,
  PublicRoomSnapshot,
} from "@/lib/multiplayer/types";
import type { AuctionPlayer } from "@/lib/types";
import type { InspectablePlayer } from "../PlayerAnalyticsModal";
import { FloatingRoomChat } from "./FloatingRoomChat";

interface Props {
  snapshot: PublicRoomSnapshot;
  currentUserId: string;
  players?: AuctionPlayer[];
  allPlayers?: AuctionPlayer[];
  onSelectFranchise: (franchiseId: string | null) => void;
  onSetReady: (ready: boolean) => void;
  onAddBot: (franchiseId: string) => void;
  onRemoveBot: (franchiseId: string) => void;
  onAutoFillBots: () => void;
  onKickParticipant: (targetUserId: string) => void;
  onStartAuction: () => void;
  onLeaveRoom: () => void;
  onInspectPlayer?: (p: InspectablePlayer) => void;
  onSendChat: (message: string, mentions?: ChatPlayerMention[]) => void;
}

export function MultiplayerLobby({
  snapshot,
  currentUserId,
  players = [],
  allPlayers,
  onSelectFranchise,
  onSetReady,
  onAddBot,
  onRemoveBot,
  onAutoFillBots,
  onKickParticipant,
  onStartAuction,
  onLeaveRoom,
  onInspectPlayer,
  onSendChat,
}: Props) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [inspectedTeamId, setInspectedTeamId] = useState<string | null>(null);

  const me = snapshot.participants.find((p) => p.userId === currentUserId);
  const isHost = snapshot.hostUserId === currentUserId;

  const inviteUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/multiplayer/join?code=${snapshot.roomCode}`
      : `/multiplayer/join?code=${snapshot.roomCode}`;

  const copyCode = () => {
    navigator.clipboard?.writeText(snapshot.roomCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const copyLink = () => {
    navigator.clipboard?.writeText(inviteUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  // Map franchise -> owner
  const humanOwnerByTeam = new Map<string, (typeof snapshot.participants)[number]>();
  for (const p of snapshot.participants) {
    if (p.franchiseId) humanOwnerByTeam.set(p.franchiseId, p);
  }
  const botSet = new Set(snapshot.bots.map((b) => b.franchiseId));

  // Build unified 10-team participant slots: Humans first, then AI Bots, then Empty
  type LobbySlot =
    | { kind: "human"; idx: number; participant: (typeof snapshot.participants)[number]; slotState: ParticipantSlotState }
    | { kind: "bot"; idx: number; franchiseId: string }
    | { kind: "empty"; idx: number };

  const slots: LobbySlot[] = [];
  for (let i = 0; i < snapshot.participants.length; i++) {
    const p = snapshot.participants[i];
    let slotState: ParticipantSlotState = "WAITING";
    if (!p.isConnected) slotState = "DISCONNECTED";
    else if (p.isHost) slotState = "HOST";
    else if (p.isReady) slotState = "READY";
    slots.push({ kind: "human", idx: slots.length, participant: p, slotState });
  }
  for (const b of snapshot.bots) {
    if (slots.length >= 10) break;
    slots.push({ kind: "bot", idx: slots.length, franchiseId: b.franchiseId });
  }
  while (slots.length < 10) {
    slots.push({ kind: "empty", idx: slots.length });
  }

  const inspectedRuntime = inspectedTeamId
    ? snapshot.runtimeMap[inspectedTeamId]
    : null;

  const activeTeamId = me?.franchiseId || null;
  const activeStadium = activeTeamId ? FRANCHISE_STADIUMS[activeTeamId] : null;

  return (
    <>
      {/* Crossfading Full-Screen Stadium Background while choosing team */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <img
          src={MULTIPLAYER_MODE_BACKGROUND}
          alt="Multiplayer Auction Arena"
          className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700 ${
            activeStadium ? "opacity-0" : "opacity-100"
          }`}
        />
        {Object.entries(FRANCHISE_STADIUMS).map(([teamCode, st]) => (
          <img
            key={teamCode}
            src={st.imagePath}
            alt={st.venueName}
            className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700 ${
              activeTeamId === teamCode ? "opacity-100" : "opacity-0"
            }`}
          />
        ))}
        <div className="absolute inset-0 bg-gradient-to-b from-[#060a14]/82 via-[#060a14]/72 to-[#060a14]/94" />
      </div>

      <div className="relative z-10 space-y-5">
      {/* ROOM HEADER & INVITE BAR */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-white/[0.08] bg-[#090f1d]/85 px-4 py-3 backdrop-blur-md sm:px-5 sm:py-4">
        <div className="flex min-w-0 flex-wrap items-center gap-3 sm:gap-4">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-amber-400">
              Private Auction Lobby
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 sm:gap-3">
              <span className="font-mono text-2xl font-black tracking-[0.16em] text-white">
                {snapshot.roomCode}
              </span>
              <span className="border border-white/10 bg-[#060a14] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-300">
                {snapshot.participants.length}/{snapshot.maxHumans} Humans • {snapshot.bots.length} Bots
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={copyCode}
              className="inline-flex items-center gap-1.5 border border-white/15 bg-[#060a14] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400/50"
            >
              {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-amber-400" />}
              <span>{copiedCode ? "Code Copied" : "Copy Code"}</span>
            </button>

            <button
              onClick={copyLink}
              className="inline-flex items-center gap-1.5 border border-white/15 bg-[#060a14] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400/50"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <LinkIcon className="h-3.5 w-3.5 text-sky-400" />}
              <span>{copiedLink ? "Link Copied" : "Invite Friend"}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {me && (
            <button
              onClick={() => onSetReady(!me.isReady)}
              disabled={!me.franchiseId}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-black uppercase tracking-wider transition disabled:cursor-not-allowed disabled:opacity-40 ${
                me.isReady
                  ? "border border-emerald-500/50 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30"
                  : "bg-amber-400 text-slate-950 hover:bg-amber-300"
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              {me.isReady ? "Ready Confirmed" : "Confirm Ready"}
            </button>
          )}

          {isHost && (
            <button
              onClick={onStartAuction}
              disabled={!snapshot.canStart}
              title={snapshot.startBlockedReason || "Enter Auction Floor"}
              className="inline-flex items-center gap-2 bg-emerald-400 px-5 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
            >
              <Play className="h-4 w-4" />
              Enter Auction Floor
            </button>
          )}

          <button
            onClick={onLeaveRoom}
            className="inline-flex items-center gap-1.5 border border-white/15 bg-[#060a14] px-3.5 py-2.5 text-xs font-semibold text-slate-300 hover:border-rose-500/40 hover:text-rose-300"
          >
            <LogOut className="h-3.5 w-3.5" />
            Leave
          </button>
        </div>
      </div>

      {isHost && !snapshot.canStart && snapshot.startBlockedReason && (
        <div className="border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-200">
          Host Status: {snapshot.startBlockedReason}
        </div>
      )}

      {/* MAIN LOBBY GRID: 8 HUMAN SLOTS + CHAT | 10 FRANCHISE SELECTION & BOTS */}
      <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
        {/* LEFT COLUMN: 8 HUMAN SLOTS + ROOM CHAT */}
        <div className="min-w-0 space-y-5 lg:col-span-4">
          <div className="border border-white/[0.08] bg-[#090f1d] p-4">
            <div className="mb-3 flex items-center justify-between border-b border-white/[0.08] pb-2">
              <h2 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-white">
                <Users className="h-3.5 w-3.5 text-amber-400" />
                <span>
                  Auction Slots ({snapshot.participants.length} Humans • {snapshot.bots.length} Bots)
                </span>
              </h2>
            </div>

            <div className="space-y-2">
              {slots.map((slot) => {
                if (slot.kind === "human") {
                  const { participant, slotState } = slot;
                  return (
                    <div
                      key={`human-${participant.userId}`}
                      className={`flex items-center justify-between border px-3 py-2 text-xs ${
                        participant.userId === currentUserId
                          ? "border-amber-400/50 bg-amber-500/10"
                          : "border-white/[0.08] bg-[#060a14]"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="text-base">{participant.avatar}</span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-bold text-white">
                              {participant.displayName}
                            </span>
                            {participant.isHost && (
                              <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {participant.franchiseId
                              ? `Team: ${participant.franchiseId}`
                              : "Selecting franchise..."}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {participant.isConnected ? (
                          <Wifi className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <WifiOff className="h-3 w-3 text-rose-400" />
                        )}
                        <span
                          className={`px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider ${
                            slotState === "DISCONNECTED"
                              ? "bg-rose-500/20 text-rose-300"
                              : participant.isReady
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-slate-800 text-slate-300"
                          }`}
                        >
                          {slotState === "DISCONNECTED"
                            ? "DISCONNECTED"
                            : participant.isReady
                            ? "READY"
                            : slotState}
                        </span>
                        {isHost && participant.userId !== currentUserId && (
                          <button
                            onClick={() => onKickParticipant(participant.userId)}
                            title="Remove participant"
                            className="p-1 text-slate-500 hover:text-rose-400"
                          >
                            <UserMinus className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                }

                if (slot.kind === "bot") {
                  const botTeam = snapshot.runtimeMap[slot.franchiseId];
                  return (
                    <div
                      key={`bot-${slot.franchiseId}`}
                      className="flex items-center justify-between border border-sky-500/25 bg-sky-500/[0.06] px-3 py-2 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {botTeam?.franchise.logoPath ? (
                          <img
                            src={botTeam.franchise.logoPath}
                            alt={slot.franchiseId}
                            className="h-5 w-5 shrink-0 object-contain"
                          />
                        ) : (
                          <Bot className="h-4 w-4 shrink-0 text-sky-400" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate font-bold text-slate-200">
                            AI Bot
                          </div>
                          <div className="text-[10px] text-sky-300">
                            Team: {slot.franchiseId}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="border border-sky-500/30 bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-sky-300">
                          BOT
                        </span>
                        {isHost && (
                          <button
                            onClick={() => onRemoveBot(slot.franchiseId)}
                            title={`Remove ${slot.franchiseId} bot`}
                            className="p-1 text-slate-500 hover:text-rose-400"
                          >
                            <UserMinus className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={`empty-${slot.idx}`}
                    className="flex items-center justify-between border border-dashed border-white/[0.06] bg-[#050811]/60 px-3 py-2 text-[11px] text-slate-500"
                  >
                    <span>Slot #{slot.idx + 1}</span>
                    <span className="text-[9px] font-bold uppercase tracking-wider">
                      EMPTY
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: 10 FRANCHISE SELECTION & BOT MANAGEMENT */}
        <div className="space-y-4 lg:col-span-8">
          <div className="border border-white/[0.08] bg-[#090f1d]/85 p-5 backdrop-blur-md">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
              <div>
                <h2 className="text-sm font-black uppercase tracking-wider text-white">
                  Select Your IPL Franchise ({humanOwnerByTeam.size + botSet.size}/10 Assigned)
                </h2>
                <p className="text-xs text-slate-400">
                  Each franchise can be controlled by one human player or one AI bot.
                </p>
              </div>

              {isHost && (
                <button
                  onClick={onAutoFillBots}
                  className="inline-flex items-center gap-1.5 border border-sky-400/40 bg-sky-500/15 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-sky-300 hover:bg-sky-500/25"
                >
                  <Bot className="h-3.5 w-3.5" />
                  Auto-Fill Remaining with Bots
                </button>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {Object.values(snapshot.runtimeMap).map((st) => {
                const sn = st.franchise.shortName;
                const humanOwner = humanOwnerByTeam.get(sn);
                const isBot = botSet.has(sn);
                const isMine = me?.franchiseId === sn;
                const isClaimedByOther = Boolean(humanOwner && humanOwner.userId !== currentUserId);
                const tradedCount = st.retained.filter((r) => r.isTraded).length;

                return (
                  <div
                    key={sn}
                    className={`flex flex-col justify-between border p-3.5 transition ${
                      isMine
                        ? "border-amber-400 bg-amber-500/10"
                        : isClaimedByOther || isBot
                        ? "border-white/[0.06] bg-[#060a14]/70"
                        : "border-white/[0.1] bg-[#060a14] hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        {st.franchise.logoPath && (
                          <img
                            src={st.franchise.logoPath}
                            alt={sn}
                            className="h-10 w-10 object-contain"
                          />
                        )}
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-black text-white">{sn}</span>
                            {tradedCount > 0 && (
                              <span className="bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-bold text-sky-300">
                                {tradedCount} Traded
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {st.franchise.name}
                          </div>
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="text-sm font-black tabular-nums text-amber-400">
                          {formatCr(st.purseRemainingCr)}
                        </div>
                        <div className="text-[10px] tabular-nums text-slate-400">
                          {st.totalPlayers}/25 • {st.overseasSlots} OS open
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          setInspectedTeamId(inspectedTeamId === sn ? null : sn)
                        }
                        className="font-semibold text-slate-400 hover:text-white"
                      >
                        {inspectedTeamId === sn ? "Hide Squad" : `Retained (${st.retained.length})`}
                      </button>

                      <div className="flex items-center gap-1.5">
                        {isMine ? (
                          <span className="inline-flex items-center gap-1 bg-amber-400 px-2.5 py-1 text-[10px] font-black uppercase text-slate-950">
                            <ShieldCheck className="h-3 w-3" />
                            Your Team
                          </span>
                        ) : isClaimedByOther ? (
                          <span className="border border-white/10 bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-slate-400">
                            Claimed: {humanOwner?.displayName}
                          </span>
                        ) : isBot ? (
                          <>
                            <span className="border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-[10px] font-bold text-sky-300">
                              AI Bot
                            </span>
                            <button
                              onClick={() => onSelectFranchise(sn)}
                              className="bg-white/10 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white hover:bg-amber-400 hover:text-slate-950"
                            >
                              Select
                            </button>
                            {isHost && (
                              <button
                                onClick={() => onRemoveBot(sn)}
                                className="border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[10px] font-bold text-rose-300 hover:bg-rose-500/20"
                              >
                                Remove
                              </button>
                            )}
                          </>
                        ) : (
                          <>
                            <button
                              onClick={() => onSelectFranchise(sn)}
                              className="bg-white/10 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white hover:bg-amber-400 hover:text-slate-950"
                            >
                              Select
                            </button>
                            {isHost && (
                              <button
                                onClick={() => onAddBot(sn)}
                                className="border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-[10px] font-bold text-sky-300 hover:bg-sky-500/20"
                              >
                                + Bot
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {inspectedRuntime && (
              <div className="mt-4 border border-white/[0.08] bg-[#060a14] p-4">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-extrabold uppercase tracking-wider text-amber-400">
                    {inspectedRuntime.franchise.name} — Retained Squad ({inspectedRuntime.retained.length})
                  </span>
                  <span className="text-slate-400">
                    Bat: {inspectedRuntime.roleCounts.Batter} • Bowl: {inspectedRuntime.roleCounts.Bowler} • AR: {inspectedRuntime.roleCounts["All-Rounder"]} • WK: {inspectedRuntime.roleCounts.Wicketkeeper}
                  </span>
                </div>
                <div className="grid gap-1.5 sm:grid-cols-3">
                  {inspectedRuntime.retained.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between border border-white/[0.05] bg-[#090f1d] px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="truncate font-semibold text-white">
                        {r.name} {r.isTraded ? "(T)" : ""}
                      </span>
                      <span className="shrink-0 font-bold tabular-nums text-amber-400">
                        {formatCr(r.salaryCr)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <FloatingRoomChat
        messages={snapshot.chat}
        totalChatCount={snapshot.totalChatCount}
        currentUserId={currentUserId}
        players={players}
        allPlayers={allPlayers}
        onSend={onSendChat}
        onInspectPlayer={onInspectPlayer}
      />
      </div>
    </>
  );
}
