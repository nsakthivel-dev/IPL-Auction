"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, KeyRound, PlusCircle, Users, AlertTriangle } from "lucide-react";
import { getMultiplayerSocket, saveRoomSession } from "@/lib/multiplayer/socket-client";
import type { ClientSessionCredentials, PublicRoomSnapshot } from "@/lib/multiplayer/types";
import { MULTIPLAYER_MODE_BACKGROUND } from "@/lib/stadiums";

interface Props {
  initialCode?: string;
}

export function MultiplayerEntry({ initialCode = "" }: Props) {
  const router = useRouter();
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
      { displayName: clean },
      (res: { ok: boolean; error?: string; credentials?: ClientSessionCredentials; snapshot?: PublicRoomSnapshot }) => {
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
    socket.emit(
      "room:join",
      { roomCode: cleanCode, displayName: cleanName },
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
    <div className="relative min-h-screen overflow-hidden bg-[#060a14] text-slate-100">
      <div className="pointer-events-none fixed inset-0 z-0">
        <img
          src={MULTIPLAYER_MODE_BACKGROUND}
          alt="Multiplayer Auction Arena"
          className="h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#060a14]/82 via-[#060a14]/70 to-[#060a14]/94" />
      </div>

      <header className="relative z-10 border-b border-white/[0.08] bg-[#070c18]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-3">
            <img
              src="/assets/logo.png"
              alt="TATA IPL 2027"
              className="h-10 w-10 object-contain"
            />
            <div>
              <div className="text-xs font-extrabold uppercase tracking-[0.2em] text-amber-400">
                TATA IPL 2027
              </div>
              <div className="text-[11px] text-slate-400">Multiplayer Auction Rooms</div>
            </div>
          </Link>

          <Link
            href="/mode"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Auction Modes
          </Link>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1200px] px-6 py-12 sm:py-16">
        <div className="max-w-2xl">
          <p className="text-xs font-extrabold uppercase tracking-[0.22em] text-amber-400">
            PRIVATE AUCTION ROOMS
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl">
            CREATE OR JOIN A ROOM
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            Host a private room for up to 8 friends and fill remaining franchises with AI bots, or join an existing room using a code or invitation link.
          </p>
        </div>

        {error && (
          <div className="mt-6 flex items-center gap-2.5 border border-rose-500/50 bg-rose-950/60 px-4 py-3 text-xs font-semibold text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-8 grid gap-6 md:grid-cols-2">
          {/* JOIN ROOM */}
          <form
            onSubmit={handleJoinRoom}
            className="flex flex-col justify-between border border-amber-400/30 bg-[#090f1d] p-7"
          >
            <div>
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.16em] text-amber-400">
                <KeyRound className="h-4 w-4" />
                Join Existing Room
              </div>
              <h2 className="mt-3 text-xl font-black text-white">ENTER ROOM CODE</h2>
              <p className="mt-1.5 text-xs text-slate-400">
                Enter the 6-character code shared by your room host.
              </p>

              <div className="mt-6 space-y-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Room Code
                  </label>
                  <input
                    type="text"
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                    placeholder="e.g. IPL7X9"
                    maxLength={10}
                    className="mt-1.5 w-full border border-white/15 bg-[#050811] px-4 py-3 font-mono text-base font-bold tracking-[0.2em] text-amber-400 placeholder:text-slate-600 focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Your Display Name
                  </label>
                  <input
                    type="text"
                    value={joinName}
                    onChange={(e) => setJoinName(e.target.value)}
                    placeholder="Enter your name"
                    maxLength={24}
                    className="mt-1.5 w-full border border-white/15 bg-[#050811] px-4 py-3 text-sm font-semibold text-white placeholder:text-slate-600 focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={joining}
              className="mt-7 inline-flex w-full items-center justify-center gap-2 bg-amber-400 px-5 py-3.5 text-xs font-black uppercase tracking-[0.16em] text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
            >
              <span>{joining ? "Joining Room..." : "Join Room"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* CREATE ROOM */}
          <form
            onSubmit={handleCreateRoom}
            className="flex flex-col justify-between border border-white/[0.1] bg-[#090f1d] p-7"
          >
            <div>
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.16em] text-sky-400">
                <PlusCircle className="h-4 w-4" />
                Host New Room
              </div>
              <h2 className="mt-3 text-xl font-black text-white">CREATE PRIVATE ROOM</h2>
              <p className="mt-1.5 text-xs text-slate-400">
                Capacity: up to 8 human players • 10 total IPL franchises • Private invite code.
              </p>

              <div className="mt-6 space-y-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Host Display Name
                  </label>
                  <input
                    type="text"
                    value={hostName}
                    onChange={(e) => setHostName(e.target.value)}
                    placeholder="Enter your name"
                    maxLength={24}
                    className="mt-1.5 w-full border border-white/15 bg-[#050811] px-4 py-3 text-sm font-semibold text-white placeholder:text-slate-600 focus:border-sky-400 focus:outline-none"
                  />
                </div>

                <div className="border border-white/[0.08] bg-[#060a14] p-3.5 text-xs text-slate-400">
                  <div className="flex items-center gap-2 font-semibold text-slate-200">
                    <Users className="h-3.5 w-3.5 text-sky-400" />
                    <span>Room Configuration</span>
                  </div>
                  <div className="mt-1.5 space-y-1 text-[11px]">
                    <div>• Max Human Players: 8</div>
                    <div>• Remaining Franchises: Assigned to AI Bots</div>
                    <div>• Visibility: Private (Code / Invite Link)</div>
                  </div>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="mt-7 inline-flex w-full items-center justify-center gap-2 border border-sky-400/50 bg-sky-500/15 px-5 py-3.5 text-xs font-black uppercase tracking-[0.16em] text-sky-300 transition hover:bg-sky-500/25 disabled:opacity-50"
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
