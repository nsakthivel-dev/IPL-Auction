"use client";

import React, { useEffect, useRef, useState } from "react";
import { GripHorizontal, MessageSquare, Minus, Send } from "lucide-react";
import type { RoomChatMessage } from "@/lib/multiplayer/types";

interface Props {
  messages: RoomChatMessage[];
  currentUserId: string;
  onSend: (message: string) => void;
}

export function FloatingRoomChat({ messages, currentUserId, onSend }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  const prevMsgCountRef = useRef(messages.length);
  const listRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    dragging: boolean;
    offsetX: number;
    offsetY: number;
  }>({ dragging: false, offsetX: 0, offsetY: 0 });
  const winRef = useRef<HTMLDivElement | null>(null);

  // Track unread count when minimized & auto-scroll when open
  useEffect(() => {
    if (messages.length > prevMsgCountRef.current) {
      if (!isOpen) {
        setUnreadCount((c) => c + (messages.length - prevMsgCountRef.current));
      }
    }
    prevMsgCountRef.current = messages.length;

    if (isOpen && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length, isOpen]);

  useEffect(() => {
    if (isOpen) {
      setUnreadCount(0);
      if (listRef.current) {
        listRef.current.scrollTop = listRef.current.scrollHeight;
      }
    }
  }, [isOpen]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!dragStateRef.current.dragging) return;
      const w = winRef.current?.offsetWidth ?? 340;
      const h = winRef.current?.offsetHeight ?? 380;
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    onSend(clean);
    setText("");
  };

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
      className="fixed z-50 flex w-[calc(100vw-24px)] max-w-[360px] flex-col border border-white/15 bg-[#090f1d]/95 shadow-2xl shadow-black/80 backdrop-blur-md"
    >
      {/* Draggable Header */}
      <div
        onPointerDown={handleDragStart}
        className="flex cursor-grab items-center justify-between border-b border-white/[0.08] bg-[#060a14] px-3.5 py-2.5 select-none active:cursor-grabbing"
      >
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-white">
          <GripHorizontal className="h-3.5 w-3.5 text-slate-500" />
          <MessageSquare className="h-3.5 w-3.5 text-amber-400" />
          <span>Room Chat</span>
          <span className="font-mono text-[10px] tabular-nums text-slate-500">
            ({messages.length})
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

      {/* Messages */}
      <div
        ref={listRef}
        className="flex-1 space-y-1.5 overflow-y-auto p-3"
        style={{ height: "250px" }}
      >
        {messages.length === 0 ? (
          <p className="text-xs text-slate-500">No messages yet.</p>
        ) : (
          messages.map((m) => (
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
                  <span className="text-slate-200">{m.message}</span>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-white/[0.08] p-2.5"
      >
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Message room..."
          maxLength={280}
          className="flex-1 border border-white/10 bg-[#050811] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center bg-amber-400 p-2 text-slate-950 transition hover:bg-amber-300"
          title="Send message"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
