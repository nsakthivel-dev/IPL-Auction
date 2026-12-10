"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, ArrowRight } from "lucide-react";
import {
  getMultiplayerSocket,
  loadRoomSessionByCode,
  saveRoomSession,
} from "@/lib/multiplayer/socket-client";
import type { ClientSessionCredentials, PublicRoomSnapshot } from "@/lib/multiplayer/types";
import { MULTIPLAYER_MODE_BACKGROUND } from "@/lib/stadiums";

interface Props {
  initialCode?: string;
}

export function MultiplayerEntry({ initialCode = "" }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [auctionType, setAuctionType] = useState<"normal" | "mega">(
    searchParams.get("auctionType") === "mega" ? "mega" : "normal"
  );
  const [hostName, setHostName] = useState("");
  const [joinName, setJoinName] = useState("");
  const [roomCode, setRoomCode] = useState(initialCode.toUpperCase());
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const clean = hostName.trim();
    if (clean.length < 2) {
      setError("Please enter a display name (at least 2 characters).");
      return;
    }
    setCreating(true);
    const socket = getMultiplayerSocket();
    socket.emit(
      "room:create",
      { displayName: clean, auctionType },
      (res: {
        ok: boolean;
        error?: string;
        credentials?: ClientSessionCredentials;
        snapshot?: PublicRoomSnapshot;
      }) => {
        setCreating(false);
        if (!res?.ok || !res.credentials) {
          setError(res?.error || "Failed to create room.");
          return;
        }
        saveRoomSession(res.credentials);
        router.push(`/multiplayer/room/${res.credentials.roomId}`);
      }
    );
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanName = joinName.trim();
    const cleanCode = roomCode.trim().toUpperCase();
    if (cleanCode.length < 4) {
      setError("Please enter a valid room code.");
      return;
    }
    if (cleanName.length < 2) {
      setError("Please enter a display name (at least 2 characters).");
      return;
    }
    setJoining(true);
    const socket = getMultiplayerSocket();
    const existing = loadRoomSessionByCode(cleanCode);
    socket.emit(
      "room:join",
      {
        roomCode: cleanCode,
        displayName: cleanName,
        userId: existing?.userId,
        sessionToken: existing?.sessionToken,
      },
      (res: { ok: boolean; error?: string; credentials?: ClientSessionCredentials }) => {
        setJoining(false);
        if (!res?.ok || !res.credentials) {
          setError(res?.error || "Unable to join room.");
          return;
        }
        saveRoomSession(res.credentials);
        router.push(`/multiplayer/room/${res.credentials.roomId}`);
      }
    );
  };

  return (
    <div className="relative flex min-h-screen flex-col bg-[#0b0c10] text-[#f5f2eb]">
      <div className="pointer-events-none fixed inset-0 z-0">
        <img
          src={MULTIPLAYER_MODE_BACKGROUND}
          alt="Multiplayer Auction Arena"
          className="h-full w-full object-cover object-center opacity-35"
        />
        <div className="bg-broadcast-grid absolute inset-0 opacity-75" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0b0c10]/85 via-[#0b0c10]/75 to-[#0b0c10]" />
      </div>

      <header className="relative z-10 border-b border-white/[0.1] bg-[#0b0c10]/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-3">
            <img src="/assets/logo.png" alt="TATA IPL 2027" className="h-9 w-9 object-contain" />
            <div className="border-l border-white/15 pl-3">
              <div className="font-display text-xs font-extrabold uppercase tracking-[0.2em] text-[#e8a838]">
                TATA IPL 2027
              </div>
              <div className="text-[11px] text-neutral-400">Multiplayer Room Desk</div>
            </div>
          </Link>

          <Link
            href="/mode"
            className="inline-flex items-center gap-1.5 border border-white/15 bg-[#12141a] px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-neutral-300 hover:border-white/30 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Modes
          </Link>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-[1200px] flex-1 flex-col justify-center px-6 py-12">
        <div className="border-l-2 border-[#e8a838] pl-4">
          <div className="font-mono text-[11px] font-bold uppercase tracking-[0.22em] text-[#e8a838]">
            PRIVATE LOBBY ACCESS
          </div>
          <h1 className="font-display mt-1 text-4xl font-extrabold uppercase tracking-tight text-[#f5f2eb] sm:text-5xl">
            CREATE OR JOIN ROOM
          </h1>
          <p className="mt-2 text-sm text-neutral-300">
            Host a private room for up to 8 human players + AI franchises, or join with a 6-character code.
          </p>
        </div>

        {error && (
          <div className="mt-6 flex items-center gap-2.5 border border-rose-500/60 bg-rose-950/70 px-4 py-3 text-xs font-semibold text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-8 grid border border-white/[0.12] bg-[#12141a]/95 md:grid-cols-2 md:divide-x md:divide-white/[0.1]">
          {/* JOIN ROOM */}
          <form onSubmit={handleJoinRoom} className="flex flex-col justify-between p-8">
            <div>
              <div className="border-b border-white/[0.08] pb-3 font-mono text-xs font-bold uppercase tracking-[0.18em] text-[#e8a838]">
                01 // JOIN EXISTING ROOM
              </div>
              <h2 className="font-display mt-4 text-2xl font-extrabold uppercase text-[#f5f2eb]">
                ENTER ROOM CODE
              </h2>

              <div className="mt-5 space-y-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                    Room Code
                  </label>
                  <input
                    type="text"
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                    placeholder="IPL7X9"
                    maxLength={10}
                    className="font-mono mt-1.5 w-full border border-white/15 bg-[#0b0c10] px-4 py-3 text-lg font-bold tracking-[0.24em] text-[#e8a838] placeholder:text-neutral-600 focus:border-[#e8a838] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                    Your Display Name
                  </label>
                  <input
                    type="text"
                    value={joinName}
                    onChange={(e) => setJoinName(e.target.value)}
                    placeholder="Enter your name"
                    maxLength={24}
                    className="mt-1.5 w-full border border-white/15 bg-[#0b0c10] px-4 py-3 text-sm font-semibold text-white placeholder:text-neutral-600 focus:border-[#e8a838] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={joining}
              className="mt-7 inline-flex w-full items-center justify-center gap-2 bg-[#e8a838] px-5 py-3.5 text-xs font-extrabold uppercase tracking-[0.18em] text-[#0b0c10] transition hover:bg-[#f2ba54] disabled:opacity-50"
            >
              <span>{joining ? "Joining Room..." : "Join Room"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* CREATE ROOM */}
          <form
            onSubmit={handleCreateRoom}
            className="flex flex-col justify-between border-t border-white/[0.1] p-8 md:border-t-0"
          >
            <div>
              <div className="border-b border-white/[0.08] pb-3 font-mono text-xs font-bold uppercase tracking-[0.18em] text-cyan-400">
                02 // HOST NEW ROOM
              </div>
              <h2 className="font-display mt-4 text-2xl font-extrabold uppercase text-[#f5f2eb]">
                CREATE PRIVATE ROOM
              </h2>
              <div className="mt-3 inline-flex border border-white/15 bg-[#0b0c10] p-0.5">
                <button
                  type="button"
                  onClick={() => setAuctionType("normal")}
                  className={`px-3 py-1 font-mono text-[10px] font-bold uppercase ${
                    auctionType === "normal"
                      ? "bg-[#e8a838] text-[#0b0c10]"
                      : "text-neutral-400 hover:text-white"
                  }`}
                >
                  Normal Auction
                </button>
                <button
                  type="button"
                  onClick={() => setAuctionType("mega")}
                  className={`px-3 py-1 font-mono text-[10px] font-bold uppercase ${
                    auctionType === "mega"
                      ? "bg-emerald-400 text-[#0b0c10]"
                      : "text-neutral-400 hover:text-white"
                  }`}
                >
                  Mega Auction (₹130 Cr)
                </button>
              </div>

              <div className="mt-5 space-y-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                    Host Display Name
                  </label>
                  <input
                    type="text"
                    value={hostName}
                    onChange={(e) => setHostName(e.target.value)}
                    placeholder="Enter your name"
                    maxLength={24}
                    className="mt-1.5 w-full border border-white/15 bg-[#0b0c10] px-4 py-3 text-sm font-semibold text-white placeholder:text-neutral-600 focus:border-cyan-400 focus:outline-none"
                  />
                </div>

                <div className="border border-white/[0.08] bg-[#0b0c10] p-4 font-mono text-[11px] text-neutral-400">
                  <div className="font-bold uppercase tracking-wider text-neutral-200">
                    Room Parameters
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    <div>• Max Humans: 8</div>
                    <div>• Total Teams: 10</div>
                    <div>• AI Bot Fill: Auto/Manual</div>
                    <div>• Access: Invite Code</div>
                  </div>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="mt-7 inline-flex w-full items-center justify-center gap-2 border border-cyan-400/60 bg-cyan-500/15 px-5 py-3.5 text-xs font-extrabold uppercase tracking-[0.18em] text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50"
            >
              <span>{creating ? "Creating Room..." : "Create Room"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
