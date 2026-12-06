"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, Loader2, RefreshCw } from "lucide-react";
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

interface JoinResponse {
  ok: boolean;
  error?: string;
  errorCode?: string;
  credentials?: ClientSessionCredentials;
  snapshot?: PublicRoomSnapshot;
}

export function MultiplayerAutoJoin({ initialCode = "" }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawCode = (initialCode || searchParams.get("code") || "").trim().toUpperCase();

  const [status, setStatus] = useState<"joining" | "error">(
    rawCode.length >= 4 ? "joining" : "error"
  );
  const [errorTitle, setErrorTitle] = useState<string>(
    rawCode.length >= 4 ? "" : "Invalid Invitation Link"
  );
  const [errorMessage, setErrorMessage] = useState<string>(
    rawCode.length >= 4
      ? ""
      : "This invitation link is missing a valid room code. Please ask the host for a new link or enter a room code manually."
  );
  const [canRetry, setCanRetry] = useState<boolean>(false);
  const [attempt, setAttempt] = useState<number>(0);
  const inFlightRef = useRef<boolean>(false);

  const attemptJoin = useCallback(() => {
    if (!rawCode || rawCode.length < 4) {
      setStatus("error");
      setErrorTitle("Invalid Invitation Link");
      setErrorMessage(
        "This invitation link is missing a valid room code. Please ask the host for a new link or enter a room code manually."
      );
      setCanRetry(false);
      return;
    }

    if (inFlightRef.current) return;
    inFlightRef.current = true;

    setStatus("joining");
    setErrorTitle("");
    setErrorMessage("");
    setCanRetry(false);

    const socket = getMultiplayerSocket();
    const existing = loadRoomSessionByCode(rawCode);
    let settled = false;

    const cleanup = () => {
      socket.off("connect", onConnect);
      socket.off("connect_error", onConnectError);
      clearTimeout(timeoutId);
      inFlightRef.current = false;
    };

    const failWith = (title: string, message: string, retryable: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      setStatus("error");
      setErrorTitle(title);
      setErrorMessage(message);
      setCanRetry(retryable);
    };

    const timeoutId = setTimeout(() => {
      failWith(
        "Connection Timed Out",
        "Unable to reach the auction server right now. Please check your connection and try again.",
        true
      );
    }, 10000);

    const onConnectError = () => {
      failWith(
        "Server Unavailable",
        "Could not connect to the multiplayer auction server. Please try again in a moment.",
        true
      );
    };

    const emitJoin = () => {
      if (settled) return;
      socket.emit(
        "room:join",
        {
          roomCode: rawCode,
          displayName: existing?.displayName || "",
          userId: existing?.userId,
          sessionToken: existing?.sessionToken,
          autoJoin: true,
        },
        (res: JoinResponse) => {
          if (settled) return;
          settled = true;
          cleanup();

          if (!res?.ok || !res.credentials) {
            const titleByCode: Record<string, string> = {
              INVALID_CODE: "Invalid Invitation Link",
              ROOM_NOT_FOUND: "Room Not Found",
              ROOM_STARTED: "Auction Already Started",
              ROOM_FULL: "Room Is Full",
              ROOM_CLOSED: "Room Unavailable",
            };
            const title =
              (res?.errorCode && titleByCode[res.errorCode]) || "Unable to Join Room";
            setStatus("error");
            setErrorTitle(title);
            setErrorMessage(
              res?.error || "This room is unavailable. Please return to multiplayer home."
            );
            setCanRetry(!res?.errorCode);
            return;
          }

          saveRoomSession(res.credentials);
          router.replace(`/multiplayer/room/${res.credentials.roomId}`);
        }
      );
    };

    const onConnect = () => {
      emitJoin();
    };

    socket.on("connect_error", onConnectError);
    if (socket.connected) {
      emitJoin();
    } else {
      socket.on("connect", onConnect);
      if (!socket.active) {
        socket.connect();
      }
    }
  }, [rawCode, router]);

  useEffect(() => {
    attemptJoin();
  }, [attemptJoin, attempt]);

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
              <div className="text-[11px] text-neutral-400">Multiplayer Room Invite</div>
            </div>
          </Link>

          <Link
            href="/multiplayer"
            className="inline-flex items-center gap-1.5 border border-white/15 bg-[#12141a] px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-neutral-300 hover:border-white/30 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Multiplayer Home
          </Link>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center px-6 py-12">
        <div className="w-full border border-white/[0.12] bg-[#12141a]/95 p-8 text-center shadow-2xl">
          {status === "joining" ? (
            <>
              <Loader2 className="mx-auto h-10 w-10 animate-spin text-[#e8a838]" />
              <div className="mt-4 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-[#e8a838]">
                ROOM CODE • {rawCode}
              </div>
              <h1 className="font-display mt-2 text-2xl font-extrabold uppercase tracking-tight text-white">
                Joining Auction Lobby...
              </h1>
              <p className="mt-2 text-xs text-neutral-400">
                Validating your invitation and connecting you to the existing room.
              </p>
            </>
          ) : (
            <>
              <AlertTriangle className="mx-auto h-10 w-10 text-amber-400" />
              {rawCode && (
                <div className="mt-4 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-neutral-400">
                  ROOM CODE • {rawCode}
                </div>
              )}
              <h1 className="font-display mt-2 text-2xl font-extrabold uppercase tracking-tight text-white">
                {errorTitle}
              </h1>
              <p className="mt-2 text-xs leading-relaxed text-neutral-300">
                {errorMessage}
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                {canRetry && (
                  <button
                    type="button"
                    onClick={() => setAttempt((n) => n + 1)}
                    className="inline-flex items-center gap-2 border border-white/20 bg-white/5 px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-white/10"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry
                  </button>
                )}
                <Link
                  href="/multiplayer"
                  className="inline-flex items-center gap-2 bg-[#e8a838] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0b0c10] transition hover:bg-[#f2ba54]"
                >
                  Return to Multiplayer
                </Link>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
