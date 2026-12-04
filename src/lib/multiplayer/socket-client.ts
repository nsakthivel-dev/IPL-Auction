"use client";

import { io, type Socket } from "socket.io-client";
import type { ClientSessionCredentials } from "./types";

const SESSION_STORAGE_PREFIX = "ipl_2027_mp_session_";

let sharedSocket: Socket | null = null;

export function getMultiplayerSocket(): Socket {
  if (!sharedSocket) {
    sharedSocket = io({
      path: "/socket.io",
      transports: ["websocket", "polling"],
      autoConnect: true,
    });
  }
  return sharedSocket;
}

export function saveRoomSession(creds: ClientSessionCredentials) {
  try {
    window.sessionStorage.setItem(
      `${SESSION_STORAGE_PREFIX}${creds.roomId}`,
      JSON.stringify(creds)
    );
    window.localStorage.setItem(
      `${SESSION_STORAGE_PREFIX}${creds.roomId}`,
      JSON.stringify(creds)
    );
  } catch {
    // Ignore storage errors
  }
}

export function loadRoomSession(roomId: string): ClientSessionCredentials | null {
  try {
    const raw =
      window.sessionStorage.getItem(`${SESSION_STORAGE_PREFIX}${roomId}`) ||
      window.localStorage.getItem(`${SESSION_STORAGE_PREFIX}${roomId}`);
    if (!raw) return null;
    return JSON.parse(raw) as ClientSessionCredentials;
  } catch {
    return null;
  }
}

export function clearRoomSession(roomId: string) {
  try {
    window.sessionStorage.removeItem(`${SESSION_STORAGE_PREFIX}${roomId}`);
    window.localStorage.removeItem(`${SESSION_STORAGE_PREFIX}${roomId}`);
  } catch {
    // Ignore storage errors
  }
}
