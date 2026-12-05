"use client";

import React, { useEffect, useRef, useState } from "react";

interface EmojiCategory {
  id: string;
  label: string;
  icon: string;
  emojis: string[];
}

const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: "smileys",
    label: "Smileys & Emotions",
    icon: "😀",
    emojis: [
      "😀", "😃", "😄", "😁", "😆", "😅", "🤣", "😂",
      "🙂", "😉", "😊", "😇", "🥰", "😍", "🤩", "😘",
      "😋", "😛", "😜", "🤪", "🤨", "🧐", "🤓", "😎",
      "🥳", "😏", "😒", "😞", "😔", "😟", "😕", "😮",
      "😲", "😳", "🥺", "😢", "😭", "😤", "😠", "😡",
      "🤯", "😱", "😨", "😰", "🤔", "🤫", "🤭", "🫡",
    ],
  },
  {
    id: "people",
    label: "People & Gestures",
    icon: "👍",
    emojis: [
      "👍", "👎", "👏", "🙌", "👐", "🤝", "🙏", "✌️",
      "🤞", "🤟", "🤘", "👌", "🤌", "🤏", "👈", "👉",
      "👆", "👇", "☝️", "✋", "🤚", "🖐️", "🖖", "👋",
      "🤙", "💪", "🦾", "👀", "🧠", "🫀", "👑", "🧢",
    ],
  },
  {
    id: "animals",
    label: "Animals & Nature",
    icon: "🦁",
    emojis: [
      "🦁", "🐯", "🐆", "🦅", "🦈", "🐊", "🐘", "🦏",
      "🐂", "🐎", "🐕", "🐈", "🦊", "🐻", "🐼", "🐨",
      "🐸", "🐵", "🦄", "🐝", "🦋", "🐍", "🦖", "🔥",
      "⚡", "🌟", "🌈", "☀️", "🌙", "❄️", "🌊", "🌪️",
    ],
  },
  {
    id: "food",
    label: "Food & Drink",
    icon: "🍕",
    emojis: [
      "🍕", "🍔", "🍟", "🌭", "🍿", "🧂", "🥨", "🥐",
      "🍩", "🍪", "🎂", "🍰", "🍫", "🍬", "🍭", "🍦",
      "☕", "🍵", "🥤", "🧃", "🍺", "🍻", "🥂", "🍾",
      "🍎", "🥭", "🍌", "🍉", "🍇", "🍓", "🌶️", "🥑",
    ],
  },
  {
    id: "activities",
    label: "Activities & Sports",
    icon: "🏏",
    emojis: [
      "🏏", "🏆", "🥇", "🥈", "🥉", "🏅", "🎖️", "🎯",
      "⚽", "🏀", "🏈", "⚾", "🎾", "🏐", "🏉", "🎱",
      "🏓", "🏸", "🥊", "🥋", "⛳", "🎮", "🎲", "♟️",
      "🎭", "🎨", "🎬", "🎤", "🎧", "🎵", "🎶", "🥁",
    ],
  },
  {
    id: "travel",
    label: "Travel & Places",
    icon: "🏟️",
    emojis: [
      "🏟️", "✈️", "🚀", "🚁", "🚂", "🚗", "🏎️", "🏍️",
      "🚲", "⛵", "🚤", "🛳️", "🏖️", "🏝️", "🏔️", "🌋",
      "🏛️", "🏰", "🗽", "🗼", "🌆", "🌃", "🌉", "🎆",
      "🎇", "🇮🇳", "🇦🇺", "🏴󠁧󠁢󠁥󠁮󠁧󠁿", "🇿🇦", "🇳🇿", "🇱🇰", "🌍",
    ],
  },
  {
    id: "objects",
    label: "Objects",
    icon: "💰",
    emojis: [
      "💰", "💵", "💸", "💳", "💎", "⚖️", "🔨", "📢",
      "📣", "🔔", "🔕", "📱", "💻", "🖥️", "⌨️", "📷",
      "📹", "📺", "📻", "⏱️", "⏰", "⏳", "🔋", "💡",
      "🔑", "🔒", "🔓", "📌", "📍", "📝", "📊", "📈",
    ],
  },
  {
    id: "symbols",
    label: "Symbols",
    icon: "❤️",
    emojis: [
      "❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "🤍",
      "💔", "❤️‍🔥", "💯", "💥", "💢", "💫", "💦", "💨",
      "✅", "❌", "⚠️", "🚫", "❓", "❗", "‼️", "⁉️",
      "⬆️", "⬇️", "➡️", "⬅️", "🔄", "🆕", "🔝", "🏁",
    ],
  },
];

interface Props {
  onSelect: (emoji: string) => void;
  onClose: () => void;
}

export function ChatEmojiPicker({ onSelect, onClose }: Props) {
  const [activeCat, setActiveCat] = useState<string>(EMOJI_CATEGORIES[0].id);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const current = EMOJI_CATEGORIES.find((c) => c.id === activeCat) ?? EMOJI_CATEGORIES[0];

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-label="Emoji picker"
      className="w-[272px] border border-white/15 bg-[#0b1222] shadow-2xl shadow-black/80"
    >
      {/* Google-style Category Tabs */}
      <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#060a14] px-1.5 py-1">
        {EMOJI_CATEGORIES.map((cat) => {
          const active = cat.id === current.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCat(cat.id)}
              title={cat.label}
              className={`flex h-7 w-7 items-center justify-center text-sm transition ${
                active
                  ? "border-b-2 border-amber-400 bg-white/[0.08]"
                  : "opacity-70 hover:bg-white/[0.04] hover:opacity-100"
              }`}
            >
              {cat.icon}
            </button>
          );
        })}
      </div>

      {/* Category Label */}
      <div className="border-b border-white/[0.05] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
        {current.label}
      </div>

      {/* Emoji Grid */}
      <div className="grid max-h-[168px] grid-cols-8 gap-0.5 overflow-y-auto p-1.5">
        {current.emojis.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => onSelect(emoji)}
            className="flex h-7 w-7 items-center justify-center text-base transition hover:bg-white/10"
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
