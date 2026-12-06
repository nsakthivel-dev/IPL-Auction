"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, ArrowRight, Loader2, RefreshCw, Users } from "lucide-react";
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

interface ValidateResponse {
  ok: boolean;
  canReconnect?: boolean;
  roomId?: string;
  roomCode?: string;
  humanCount?: number;
  maxHumans?: number;
  error?: string;
  errorCode?: string;
}

interface JoinResponse {
  ok: boolean;
  error?: string;
  errorCode?: string;
  credentials?: ClientSessionCredentials;
  snapshot?: PublicRoomSnapshot;
}

const TITLE_BY_CODE: Record<string, string> = {
  INVALID_CODE: "Invalid Invitation Link",
  ROOM_NOT_FOUND: "Room Not Found",
  ROOM_STARTED: "Auction Already Started",
  ROOM_FULL: "Room Is Full",
  ROOM_CLOSED: "Room Unavailable",
};

export function MultiplayerAutoJoin({ initialCode = "" }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawCode = (initialCode || searchParams.get("code") || "").trim().toUpperCase();

  const [status, setStatus] = useState<"validating" | "name_entry" | "error">(
    rawCode.length >= 4 ? "validating" : "error"
  );
  const [roomCapacity, setRoomCapacity] = useState<{ humans: number; max: number } | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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

  const validateRoom = useCallback(() => {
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

    setStatus("validating");
    setErrorTitle("");
    setErrorMessage("");
    setFormError(null);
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

    const emitValidate = () => {
      if (settled) return;
      socket.emit(
        "room:validate",
        {
          roomCode: rawCode,
          userId: existing?.userId,
          sessionToken: existing?.sessionToken,
        },
        (res: ValidateResponse) => {
          if (settled) return;

          if (!res?.ok) {
            settled = true;
            cleanup();
            const title =
              (res?.errorCode && TITLE_BY_CODE[res.errorCode]) || "Unable to Join Room";
            setStatus("error");
            setErrorTitle(title);
            setErrorMessage(
              res?.error || "This room is unavailable. Please return to multiplayer home."
            );
            setCanRetry(!res?.errorCode);
            return;
          }

          if (res.canReconnect && existing) {
            socket.emit(
              "room:join",
              {
                roomCode: rawCode,
                displayName: existing.displayName,
                userId: existing.userId,
                sessionToken: existing.sessionToken,
              },
              (joinRes: JoinResponse) => {
                if (settled) return;
                settled = true;
                cleanup();
                if (!joinRes?.ok || !joinRes.credentials) {
                  setStatus("name_entry");
                  return;
                }
                saveRoomSession(joinRes.credentials);
                router.replace(`/multiplayer/room/${joinRes.credentials.roomId}`);
              }
            );
            return;
          }

          settled = true;
          cleanup();
          if (typeof res.humanCount === "number" && typeof res.maxHumans === "number") {
            setRoomCapacity({ humans: res.humanCount, max: res.maxHumans });
          }
          setStatus("name_entry");
        }
      );
    };

    const onConnect = () => {
      emitValidate();
    };

    socket.on("connect_error", onConnectError);
    if (socket.connected) {
      emitValidate();
    } else {
      socket.on("connect", onConnect);
      if (!socket.active) {
        socket.connect();
      }
    }
  }, [rawCode, router]);

  useEffect(() => {
    validateRoom();
  }, [validateRoom, attempt]);

  const trimmedName = displayName.trim();
  const isNameValid = trimmedName.length >= 2 && trimmedName.length <= 20;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    if (trimmedName.length === 0) {
      setFormError("Please enter your display name.");
      return;
    }
    if (trimmedName.length < 2) {
      setFormError("Display name must be at least 2 characters.");
      return;
    }
    if (trimmedName.length > 20) {
      setFormError("Display name must be 20 characters or fewer.");
      return;
    }

    setSubmitting(true);
    const socket = getMultiplayerSocket();
    const existing = loadRoomSessionByCode(rawCode);

    const sendJoin = () => {
      socket.emit(
        "room:join",
        {
          roomCode: rawCode,
          displayName: trimmedName,
          userId: existing?.userId,
          sessionToken: existing?.sessionToken,
        },
        (res: JoinResponse) => {
          setSubmitting(false);
          if (!res?.ok || !res.credentials) {
            if (
              res?.errorCode === "ROOM_NOT_FOUND" ||
              res?.errorCode === "ROOM_STARTED" ||
              res?.errorCode === "ROOM_FULL" ||
              res?.errorCode === "ROOM_CLOSED" ||
              res?.errorCode === "INVALID_CODE"
            ) {
              setStatus("error");
              setErrorTitle(TITLE_BY_CODE[res.errorCode] || "Unable to Join Room");
              setErrorMessage(res.error || "This room is no longer available.");
              setCanRetry(false);
              return;
            }
            setFormError(res?.error || "Unable to join room. Please try again.");
            return;
          }

          saveRoomSession(res.credentials);
          router.replace(`/multiplayer/room/${res.credentials.roomId}`);
        }
      );
    };

    if (socket.connected) {
      sendJoin();
    } else {
      const onError = () => {
        socket.off("connect", onJoinConnect);
        setSubmitting(false);
        setFormError("Lost connection to the server. Please try again.");
      };
      const onJoinConnect = () => {
        socket.off("connect_error", onError);
        sendJoin();
      };
      socket.once("connect", onJoinConnect);
      socket.once("connect_error", onError);
      if (!socket.active) socket.connect();
    }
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
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4">
          <Link href="/" className="flex min-w-0 items-center gap-3">
            <img src="/assets/logo.png" alt="IPL Auction Simulator" className="h-9 w-9 shrink-0 object-contain" />
            <div className="min-w-0 border-l border-white/15 pl-3">
              <div className="font-display truncate text-xs font-extrabold uppercase tracking-[0.2em] text-[#e8a838]">
                IPL Auction Simulator
              </div>
              <div className="truncate text-[11px] text-neutral-400">Multiplayer Room Invite</div>
            </div>
          </Link>

          <Link
            href="/multiplayer"
            className="inline-flex shrink-0 items-center gap-1.5 border border-white/15 bg-[#12141a] px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-neutral-300 hover:border-white/30 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Multiplayer Home
          </Link>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center px-4 py-10 sm:px-6 sm:py-12">
        <div className="w-full min-w-0 border border-white/[0.12] bg-[#12141a]/95 p-6 shadow-2xl sm:p-8">
          {status === "validating" ? (
            <div className="text-center">
              <Loader2 className="mx-auto h-10 w-10 animate-spin text-[#e8a838]" />
              <div className="mt-4 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-[#e8a838]">
                ROOM CODE • {rawCode}
              </div>
              <h1 className="font-display mt-2 text-2xl font-extrabold uppercase tracking-tight text-white">
                Checking Invitation...
              </h1>
              <p className="mt-2 text-xs text-neutral-400">
                Validating room availability before you join.
              </p>
            </div>
          ) : status === "name_entry" ? (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="border-b border-white/[0.08] pb-4">
                <div className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-[#e8a838]">
                  IPL Auction Simulator
                </div>
                <h1 className="font-display mt-1.5 break-words text-2xl font-extrabold uppercase tracking-tight text-white sm:text-3xl">
                  You&apos;re invited to join an auction!
                </h1>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border border-white/[0.08] bg-[#0b0c10] px-4 py-3">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-neutral-400">
                    Room Code
                  </div>
                  <div className="font-mono mt-0.5 text-xl font-black tracking-[0.2em] text-[#e8a838]">
                    {rawCode}
                  </div>
                </div>
                {roomCapacity && (
                  <div className="inline-flex items-center gap-1.5 border border-white/10 bg-[#12141a] px-2.5 py-1 font-mono text-xs font-semibold text-slate-300">
                    <Users className="h-3.5 w-3.5 text-[#e8a838]" />
                    <span>
                      {roomCapacity.humans}/{roomCapacity.max} Players
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="invite-display-name"
                  className="block text-[11px] font-bold uppercase tracking-wider text-neutral-300"
                >
                  Enter your name
                </label>
                <input
                  id="invite-display-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="Your display name"
                  maxLength={20}
                  autoFocus
                  className="mt-1.5 w-full border border-white/15 bg-[#0b0c10] px-4 py-3 text-sm font-semibold text-white placeholder:text-neutral-600 focus:border-[#e8a838] focus:outline-none"
                />
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-neutral-400">
                  <span>2–20 characters</span>
                  <span className="font-mono tabular-nums">{trimmedName.length}/20</span>
                </div>
              </div>

              {formError && (
                <div className="flex items-start gap-2 border border-rose-500/60 bg-rose-950/70 px-3.5 py-2.5 text-xs font-semibold text-rose-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span className="min-w-0 break-words">{formError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={!isNameValid || submitting}
                className="inline-flex w-full items-center justify-center gap-2 bg-[#e8a838] px-5 py-3.5 text-xs font-extrabold uppercase tracking-[0.18em] text-[#0b0c10] transition hover:bg-[#f2ba54] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Joining Room...</span>
                  </>
                ) : (
                  <>
                    <span>Join Room</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>
          ) : (
            <div className="text-center">
              <AlertTriangle className="mx-auto h-10 w-10 text-amber-400" />
              {rawCode && (
                <div className="mt-4 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-neutral-400">
                  ROOM CODE • {rawCode}
                </div>
              )}
              <h1 className="font-display mt-2 text-2xl font-extrabold uppercase tracking-tight text-white">
                {errorTitle}
              </h1>
              <p className="mt-2 break-words text-xs leading-relaxed text-neutral-300">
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
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
