"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  GripHorizontal,
  MessageSquare,
  Minus,
  Send,
  Smile,
} from "lucide-react";
import type { ChatPlayerMention, RoomChatMessage } from "@/lib/multiplayer/types";
import type { AuctionPlayer } from "@/lib/types";
import type { InspectablePlayer } from "../PlayerAnalyticsModal";
import { ChatEmojiPicker } from "./ChatEmojiPicker";
import { ChatMessageContent } from "./ChatMessageContent";

interface Props {
  messages: RoomChatMessage[];
  totalChatCount?: number;
  currentUserId: string;
  players?: AuctionPlayer[];
  allPlayers?: AuctionPlayer[];
  onSend: (message: string, mentions?: ChatPlayerMention[]) => void;
  onInspectPlayer?: (p: InspectablePlayer) => void;
}

interface MentionMatch {
  start: number;
  end: number;
  query: string;
}

function findActiveMention(text: string, cursor: number): MentionMatch | null {
  const before = text.slice(0, cursor);
  // Match `@query` only at start of line/text or preceded by whitespace (avoids emails like a@b.com)
  const m = before.match(/(?:^|\s)@([^\n@]{0,32})$/);
  if (!m) return null;
  const atOffset = before.lastIndexOf("@");
  if (atOffset < 0) return null;
  return { start: atOffset, end: cursor, query: m[1] };
}

export function FloatingRoomChat({
  messages,
  totalChatCount,
  currentUserId,
  players = [],
  allPlayers,
  onSend,
  onInspectPlayer,
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState("");
  const [pendingMentions, setPendingMentions] = useState<ChatPlayerMention[]>([]);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [mentionMatch, setMentionMatch] = useState<MentionMatch | null>(null);
  const [mentionIdx, setMentionIdx] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [newWhileScrolledUp, setNewWhileScrolledUp] = useState(0);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const winRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef<boolean>(true);
  const lastSeenIdRef = useRef<string | null>(
    messages.length > 0 ? messages[messages.length - 1].id : null
  );
  const dragStateRef = useRef<{
    dragging: boolean;
    offsetX: number;
    offsetY: number;
  }>({ dragging: false, offsetX: 0, offsetY: 0 });

  // Deduplicate by message id while preserving server order
  const uniqueMessages = useMemo(() => {
    const seen = new Set<string>();
    const out: RoomChatMessage[] = [];
    for (const m of messages) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      out.push(m);
    }
    return out;
  }, [messages]);

  const playerById = useMemo(() => {
    const map = new Map<string, AuctionPlayer>();
    for (const p of allPlayers ?? players) map.set(p.id, p);
    return map;
  }, [allPlayers, players]);

  const mentionSuggestions = useMemo(() => {
    if (!mentionMatch || players.length === 0) return [];
    const q = mentionMatch.query.trim().toLowerCase();
    const matches = q
      ? players.filter((p) => p.name.toLowerCase().includes(q))
      : players;
    return matches.slice(0, 7);
  }, [mentionMatch, players]);

  const scrollToBottom = () => {
    const el = listRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      if (listRef.current) {
        listRef.current.scrollTop = listRef.current.scrollHeight;
        isNearBottomRef.current = true;
        setNewWhileScrolledUp(0);
      }
    });
  };

  // Detect new messages reliably by ID (works beyond 120, 500, 2000+ messages)
  useEffect(() => {
    if (uniqueMessages.length === 0) {
      lastSeenIdRef.current = null;
      return;
    }

    const lastId = uniqueMessages[uniqueMessages.length - 1].id;
    if (lastId === lastSeenIdRef.current) return;

    let addedCount = 0;
    if (lastSeenIdRef.current === null) {
      addedCount = uniqueMessages.length;
    } else {
      const idx = uniqueMessages.findIndex((m) => m.id === lastSeenIdRef.current);
      addedCount = idx >= 0 ? uniqueMessages.length - 1 - idx : 1;
    }
    lastSeenIdRef.current = lastId;

    const latestMsg = uniqueMessages[uniqueMessages.length - 1];
    const sentByMe = latestMsg.type === "CHAT" && latestMsg.userId === currentUserId;

    if (!isOpen) {
      if (addedCount > 0) setUnreadCount((c) => c + addedCount);
      return;
    }

    if (isNearBottomRef.current || sentByMe) {
      scrollToBottom();
    } else if (addedCount > 0) {
      setNewWhileScrolledUp((c) => c + addedCount);
    }
  }, [uniqueMessages, isOpen, currentUserId]);

  useEffect(() => {
    if (isOpen) {
      setUnreadCount(0);
      scrollToBottom();
    } else {
      setShowEmojiPicker(false);
      setMentionMatch(null);
    }
  }, [isOpen]);

  const handleListScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distFromBottom <= 48;
    isNearBottomRef.current = near;
    if (near && newWhileScrolledUp > 0) {
      setNewWhileScrolledUp(0);
    }
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!dragStateRef.current.dragging) return;
      const w = winRef.current?.offsetWidth ?? 360;
      const h = winRef.current?.offsetHeight ?? 400;
      const maxX = Math.max(8, window.innerWidth - w - 8);
      const maxY = Math.max(8, window.innerHeight - h - 8);
      const nextX = Math.min(maxX, Math.max(8, e.clientX - dragStateRef.current.offsetX));
      const nextY = Math.min(maxY, Math.max(8, e.clientY - dragStateRef.current.offsetY));
      setPos({ x: nextX, y: nextY });
    };

    const onPointerUp = () => {
      dragStateRef.current.dragging = false;
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, []);

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const rect = winRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragStateRef.current = {
      dragging: true,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
    };
  };

  const updateTextAndMention = (nextVal: string, cursorPos: number) => {
    setText(nextVal);
    const found = findActiveMention(nextVal, cursorPos);
    setMentionMatch(found);
    setMentionIdx(0);
  };

  const handleInsertEmoji = (emoji: string) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const nextVal = text.slice(0, start) + emoji + text.slice(end);
    const nextCursor = start + emoji.length;
    setText(nextVal);
    setShowEmojiPicker(false);
    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleSelectMention = (player: AuctionPlayer) => {
    if (!mentionMatch) return;
    const tag = `@${player.name} `;
    const nextVal =
      text.slice(0, mentionMatch.start) + tag + text.slice(mentionMatch.end);
    const nextCursor = mentionMatch.start + tag.length;

    setPendingMentions((prev) =>
      prev.some((m) => m.playerId === player.id)
        ? prev
        : [
            ...prev,
            {
              playerId: player.id,
              playerName: player.name,
              role: player.role,
              photoPath: player.photoPath,
            },
          ]
    );
    setText(nextVal);
    setMentionMatch(null);
    setMentionIdx(0);
    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const sendCurrentMessage = () => {
    const clean = text.trim();
    if (!clean) return;
    const activeMentions = pendingMentions.filter((m) =>
      clean.includes(`@${m.playerName}`)
    );
    onSend(clean, activeMentions.length > 0 ? activeMentions : undefined);
    setText("");
    setPendingMentions([]);
    setMentionMatch(null);
    setShowEmojiPicker(false);
    isNearBottomRef.current = true;
    scrollToBottom();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendCurrentMessage();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionSuggestions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setMentionIdx((i) => (i + 1) % mentionSuggestions.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setMentionIdx(
          (i) => (i - 1 + mentionSuggestions.length) % mentionSuggestions.length
        );
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        handleSelectMention(mentionSuggestions[mentionIdx] ?? mentionSuggestions[0]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setMentionMatch(null);
        return;
      }
    }

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendCurrentMessage();
    }
  };

  const displayedCount = Math.max(uniqueMessages.length, totalChatCount ?? 0);

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2.5 border border-amber-400/50 bg-[#090f1d]/95 px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white shadow-2xl shadow-black/60 backdrop-blur-md transition hover:border-amber-400 hover:bg-[#0d162a]"
      >
        <MessageSquare className="h-4 w-4 text-amber-400" />
        <span>Room Chat</span>
        {unreadCount > 0 && (
          <span className="bg-amber-400 px-1.5 py-0.5 text-[10px] font-black tabular-nums text-slate-950">
            {unreadCount}
          </span>
        )}
      </button>
    );
  }

  return (
    <div
      ref={winRef}
      style={
        pos
          ? { left: `${pos.x}px`, top: `${pos.y}px` }
          : { right: "20px", bottom: "20px" }
      }
      className="fixed z-50 flex h-[390px] w-[calc(100vw-24px)] max-w-[360px] flex-col border border-white/15 bg-[#090f1d]/95 shadow-2xl shadow-black/80 backdrop-blur-md"
    >
      {/* Draggable Header */}
      <div
        onPointerDown={handleDragStart}
        className="flex shrink-0 cursor-grab items-center justify-between border-b border-white/[0.08] bg-[#060a14] px-3.5 py-2.5 select-none active:cursor-grabbing"
      >
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-white">
          <GripHorizontal className="h-3.5 w-3.5 text-slate-500" />
          <MessageSquare className="h-3.5 w-3.5 text-amber-400" />
          <span>Room Chat</span>
          <span className="font-mono text-[10px] tabular-nums text-slate-400">
            ({displayedCount})
          </span>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen(false)}
          title="Minimize chat"
          className="p-1 text-slate-400 transition hover:text-white"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Messages Container */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={listRef}
          onScroll={handleListScroll}
          className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3"
        >
          {uniqueMessages.length === 0 ? (
            <p className="text-xs text-slate-500">No messages yet.</p>
          ) : (
            uniqueMessages.map((m) => (
              <div key={m.id} className="text-xs">
                {m.type === "SYSTEM" ? (
                  <div className="border-l-2 border-amber-400/50 bg-[#060a14] px-2.5 py-1 text-[11px] text-slate-300">
                    {m.message}
                  </div>
                ) : (
                  <div className="bg-[#060a14]/70 px-2.5 py-1.5 leading-relaxed">
                    <span
                      className={`font-bold ${
                        m.userId === currentUserId ? "text-amber-400" : "text-sky-300"
                      }`}
                    >
                      {m.displayName}:
                    </span>{" "}
                    <ChatMessageContent
                      message={m.message}
                      mentions={m.mentions}
                      playerById={playerById}
                      onInspectPlayer={onInspectPlayer}
                    />
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {newWhileScrolledUp > 0 && (
          <button
            type="button"
            onClick={scrollToBottom}
            className="absolute bottom-2 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 border border-amber-400 bg-[#0b1222]/95 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-300 shadow-lg hover:bg-amber-400 hover:text-slate-950"
          >
            <ArrowDown className="h-3 w-3" />
            <span>NEW MESSAGES ({newWhileScrolledUp})</span>
          </button>
        )}
      </div>

      {/* Input Area + Popovers */}
      <div className="relative shrink-0 border-t border-white/[0.08] p-2.5">
        {mentionSuggestions.length > 0 && (
          <div
            role="listbox"
            aria-label="Player mentions"
            className="absolute bottom-full left-2.5 right-2.5 z-20 mb-1.5 max-h-[210px] divide-y divide-white/[0.06] overflow-y-auto border border-white/15 bg-[#0b1222] shadow-2xl"
          >
            {mentionSuggestions.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelectMention(p);
                }}
                className={`flex w-full items-center gap-2.5 px-2.5 py-1.5 text-left text-xs transition ${
                  idx === mentionIdx
                    ? "bg-amber-400/20 text-white"
                    : "text-slate-200 hover:bg-white/[0.06]"
                }`}
              >
                <img
                  src={p.photoPath || "/assets/players/placeholder.svg"}
                  onError={(e) => {
                    e.currentTarget.src = "/assets/players/placeholder.svg";
                  }}
                  alt={p.name}
                  className="h-7 w-7 shrink-0 border border-white/10 bg-[#050811] object-cover object-top"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold text-white">{p.name}</div>
                  <div className="truncate text-[10px] text-slate-400">
                    {p.role} • {p.country}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        {showEmojiPicker && (
          <div className="absolute bottom-full left-2.5 z-20 mb-1.5">
            <ChatEmojiPicker
              onSelect={handleInsertEmoji}
              onClose={() => setShowEmojiPicker(false)}
            />
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex items-end gap-1.5">
          <button
            type="button"
            onClick={() => {
              setShowEmojiPicker((s) => !s);
              setMentionMatch(null);
            }}
            title="Insert emoji"
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center border transition ${
              showEmojiPicker
                ? "border-amber-400 bg-amber-400/20 text-amber-300"
                : "border-white/10 bg-[#050811] text-slate-400 hover:text-amber-300"
            }`}
          >
            <Smile className="h-4 w-4" />
          </button>

          <textarea
            ref={inputRef}
            rows={1}
            value={text}
            onChange={(e) =>
              updateTextAndMention(
                e.target.value,
                e.target.selectionStart ?? e.target.value.length
              )
            }
            onClick={(e) => {
              const target = e.currentTarget;
              updateTextAndMention(
                target.value,
                target.selectionStart ?? target.value.length
              );
            }}
            onKeyDown={handleKeyDown}
            placeholder="Message room... (@ to tag player)"
            maxLength={500}
            className="max-h-20 min-h-[32px] flex-1 resize-none border border-white/10 bg-[#050811] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
          />

          <button
            type="submit"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center bg-amber-400 text-slate-950 transition hover:bg-amber-300"
            title="Send message"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}
