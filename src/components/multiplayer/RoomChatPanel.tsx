"use client";

import React, { useState } from "react";
import { MessageSquare, Send } from "lucide-react";
import type { RoomChatMessage } from "@/lib/multiplayer/types";

interface Props {
  messages: RoomChatMessage[];
  currentUserId: string;
  onSend: (message: string) => void;
}

export function RoomChatPanel({ messages, currentUserId, onSend }: Props) {
  const [text, setText] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    onSend(clean);
    setText("");
  };

  return (
    <div className="flex h-full flex-col border border-white/[0.08] bg-[#090f1d]">
      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-white">
          <MessageSquare className="h-3.5 w-3.5 text-amber-400" />
          <span>Room Chat</span>
        </div>
        <span className="text-[11px] tabular-nums text-slate-400">
          {messages.length}
        </span>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3" style={{ maxHeight: "300px", minHeight: "180px" }}>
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
