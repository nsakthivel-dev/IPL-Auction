"use client";

import React from "react";
import type { ChatPlayerMention } from "@/lib/multiplayer/types";
import type { AuctionPlayer } from "@/lib/types";
import type { InspectablePlayer } from "../PlayerAnalyticsModal";

interface Props {
  message: string;
  mentions?: ChatPlayerMention[];
  playerById: Map<string, AuctionPlayer>;
  onInspectPlayer?: (p: InspectablePlayer) => void;
}

export function ChatMessageContent({
  message,
  mentions,
  playerById,
  onInspectPlayer,
}: Props) {
  if (!mentions || mentions.length === 0) {
    return <span className="whitespace-pre-wrap break-words text-slate-200">{message}</span>;
  }

  // Build ordered tokens matching `@PlayerName` for valid mentions
  const validMentions = mentions.filter((m) => Boolean(m.playerName));
  if (validMentions.length === 0) {
    return <span className="whitespace-pre-wrap break-words text-slate-200">{message}</span>;
  }

  // Sort longest names first so partial prefixes don't shadow longer names
  const sorted = [...validMentions].sort(
    (a, b) => b.playerName.length - a.playerName.length
  );
  const escaped = sorted.map((m) =>
    `@${m.playerName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`
  );
  const regex = new RegExp(`(${escaped.join("|")})`, "g");
  const byToken = new Map<string, ChatPlayerMention>();
  for (const m of sorted) {
    byToken.set(`@${m.playerName}`, m);
  }

  const parts = message.split(regex);
  return (
    <span className="whitespace-pre-wrap break-words text-slate-200">
      {parts.map((part, idx) => {
        const mention = byToken.get(part);
        if (!mention) {
          return <React.Fragment key={idx}>{part}</React.Fragment>;
        }
        const resolvedPlayer = playerById.get(mention.playerId);
        return (
          <button
            key={idx}
            type="button"
            onClick={() => {
              if (resolvedPlayer && onInspectPlayer) {
                onInspectPlayer({ kind: "auction", data: resolvedPlayer });
              }
            }}
            disabled={!resolvedPlayer || !onInspectPlayer}
            title={
              resolvedPlayer
                ? `View ${resolvedPlayer.name} (${resolvedPlayer.role}) analytics`
                : mention.playerName
            }
            className="mx-0.5 inline-flex items-center gap-1 border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 text-[11px] font-bold text-amber-300 transition hover:border-amber-300 hover:bg-amber-400/25 disabled:cursor-default disabled:opacity-80"
          >
            {mention.photoPath && (
              <img
                src={mention.photoPath}
                onError={(e) => {
                  e.currentTarget.src = "/assets/players/placeholder.svg";
                }}
                alt=""
                className="h-3.5 w-3.5 rounded-full object-cover object-top"
              />
            )}
            <span>{part}</span>
          </button>
        );
      })}
    </span>
  );
}
