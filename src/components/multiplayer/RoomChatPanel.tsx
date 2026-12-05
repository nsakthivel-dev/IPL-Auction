"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, MessageSquare, Send, Smile } from "lucide-react";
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
  onSend: (message: string, mentions?: ChatPlayerMention[]) => void;
  onInspectPlayer?: (p: InspectablePlayer) => void;
}

export function RoomChatPanel({
  messages,
  totalChatCount,
  currentUserId,
  players = [],
  onSend,
  onInspectPlayer,
}: Props) {
  const [text, setText] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [newWhileScrolledUp, setNewWhileScrolledUp] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const isNearBottomRef = useRef<boolean>(true);
  const lastSeenIdRef = useRef<string | null>(
    messages.length > 0 ? messages[messages.length - 1].id : null
  );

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
    for (const p of players) map.set(p.id, p);
    return map;
  }, [players]);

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

  useEffect(() => {
    if (uniqueMessages.length === 0) return;
    const lastId = uniqueMessages[uniqueMessages.length - 1].id;
    if (lastId === lastSeenIdRef.current) return;

    const idx = lastSeenIdRef.current
      ? uniqueMessages.findIndex((m) => m.id === lastSeenIdRef.current)
      : -1;
    const addedCount = idx >= 0 ? uniqueMessages.length - 1 - idx : 1;
    lastSeenIdRef.current = lastId;

    const latest = uniqueMessages[uniqueMessages.length - 1];
    if (isNearBottomRef.current || (latest.type === "CHAT" && latest.userId === currentUserId)) {
      scrollToBottom();
    } else {
      setNewWhileScrolledUp((c) => c + addedCount);
    }
  }, [uniqueMessages, currentUserId]);

  const handleListScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight <= 48;
    isNearBottomRef.current = near;
    if (near && newWhileScrolledUp > 0) setNewWhileScrolledUp(0);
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

  const sendCurrentMessage = () => {
    const clean = text.trim();
    if (!clean) return;
    onSend(clean);
    setText("");
    setShowEmojiPicker(false);
    isNearBottomRef.current = true;
    scrollToBottom();
  };

  const displayedCount = Math.max(uniqueMessages.length, totalChatCount ?? 0);

  return (
    <div className="flex h-full flex-col border border-white/[0.08] bg-[#090f1d]">
      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-white">
          <MessageSquare className="h-3.5 w-3.5 text-amber-400" />
          <span>Room Chat</span>
        </div>
        <span className="text-[11px] tabular-nums text-slate-400">
          {displayedCount}
        </span>
      </div>

      <div className="relative flex flex-1 flex-col" style={{ maxHeight: "300px", minHeight: "180px" }}>
        <div
          ref={listRef}
          onScroll={handleListScroll}
          className="flex-1 space-y-2 overflow-y-auto p-3"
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
                  <div className="bg-[#060a14]/70 px-2.5 py-1.5">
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

      <div className="relative border-t border-white/[0.08] p-2.5">
        {showEmojiPicker && (
          <div className="absolute bottom-full left-2.5 z-20 mb-1.5">
            <ChatEmojiPicker
              onSelect={handleInsertEmoji}
              onClose={() => setShowEmojiPicker(false)}
            />
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendCurrentMessage();
          }}
          className="flex items-end gap-1.5"
        >
          <button
            type="button"
            onClick={() => setShowEmojiPicker((s) => !s)}
            title="Insert emoji"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-white/10 bg-[#050811] text-slate-400 hover:text-amber-300"
          >
            <Smile className="h-4 w-4" />
          </button>
          <textarea
            ref={inputRef}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendCurrentMessage();
              }
            }}
            placeholder="Message room..."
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
