"use client";

import { io, type Socket } from "socket.io-client";
import type { ClientSessionCredentials } from "./types";

const SESSION_STORAGE_PREFIX = "ipl_2027_mp_session_";
const CODE_STORAGE_PREFIX = "ipl_2027_mp_code_";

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
    const serialized = JSON.stringify(creds);
    const normCode = creds.roomCode.trim().toUpperCase();
    window.sessionStorage.setItem(
      `${SESSION_STORAGE_PREFIX}${creds.roomId}`,
      serialized
    );
    window.localStorage.setItem(
      `${SESSION_STORAGE_PREFIX}${creds.roomId}`,
      serialized
    );
    if (normCode) {
      window.sessionStorage.setItem(`${CODE_STORAGE_PREFIX}${normCode}`, serialized);
      window.localStorage.setItem(`${CODE_STORAGE_PREFIX}${normCode}`, serialized);
    }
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

export function loadRoomSessionByCode(roomCode: string): ClientSessionCredentials | null {
  try {
    const normCode = roomCode.trim().toUpperCase();
    if (!normCode) return null;
    const raw =
      window.sessionStorage.getItem(`${CODE_STORAGE_PREFIX}${normCode}`) ||
      window.localStorage.getItem(`${CODE_STORAGE_PREFIX}${normCode}`);
    if (!raw) return null;
    return JSON.parse(raw) as ClientSessionCredentials;
  } catch {
    return null;
  }
}

export function clearRoomSession(roomId: string) {
  try {
    const existing = loadRoomSession(roomId);
    window.sessionStorage.removeItem(`${SESSION_STORAGE_PREFIX}${roomId}`);
    window.localStorage.removeItem(`${SESSION_STORAGE_PREFIX}${roomId}`);
    if (existing?.roomCode) {
      const normCode = existing.roomCode.trim().toUpperCase();
      window.sessionStorage.removeItem(`${CODE_STORAGE_PREFIX}${normCode}`);
      window.localStorage.removeItem(`${CODE_STORAGE_PREFIX}${normCode}`);
    }
  } catch {
    // Ignore storage errors
  }
}
