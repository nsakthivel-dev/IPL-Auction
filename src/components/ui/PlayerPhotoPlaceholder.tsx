"use client";

import React from "react";
import { User } from "lucide-react";

type PlaceholderSize = "lg" | "md" | "sm" | "xs";

interface PlayerPhotoPlaceholderProps {
  name?: string;
  size?: PlaceholderSize;
  className?: string;
}

/**
 * Renders a "Coming Soon" placeholder in place of player face photographs
 * while preserving the underlying photo assets in public/assets/players.
 */
export function PlayerPhotoPlaceholder({
  name,
  size = "md",
  className = "",
}: PlayerPhotoPlaceholderProps) {
  if (size === "xs") {
    return (
      <span
        title={name ? `${name} — Photo Coming Soon` : "Photo Coming Soon"}
        className={`inline-flex items-center justify-center rounded-full border border-amber-400/30 bg-[#050811] text-amber-400/80 ${className}`}
      >
        <User className="h-2.5 w-2.5" />
      </span>
    );
  }

  if (size === "sm") {
    return (
      <div
        title={name ? `${name} — Coming Soon` : "Coming Soon"}
        aria-label={name ? `${name} photo coming soon` : "Photo coming soon"}
        className={`flex flex-col items-center justify-center border border-white/10 bg-[#050811] text-center select-none ${className}`}
      >
        <span className="text-[6px] font-black uppercase leading-[1.05] tracking-tight text-amber-400/85">
          Coming
          <br />
          Soon
        </span>
      </div>
    );
  }

  if (size === "md") {
    return (
      <div
        title={name ? `${name} — Coming Soon` : "Coming Soon"}
        aria-label={name ? `${name} photo coming soon` : "Photo coming soon"}
        className={`flex flex-col items-center justify-center gap-0.5 border border-white/10 bg-[#050811] text-center select-none ${className}`}
      >
        <User className="h-3.5 w-3.5 text-slate-600" />
        <span className="text-[7px] font-extrabold uppercase leading-none tracking-wider text-amber-400/85">
          Coming Soon
        </span>
      </div>
    );
  }

  // size === "lg"
  return (
    <div
      title={name ? `${name} — Coming Soon` : "Coming Soon"}
      aria-label={name ? `${name} photo coming soon` : "Photo coming soon"}
      className={`flex flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#0b1324] via-[#070b15] to-[#050811] p-3 text-center select-none ${className}`}
    >
      <div className="flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-white/[0.03]">
        <User className="h-7 w-7 text-slate-500" />
      </div>
      <span className="rounded border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.18em] text-amber-300">
        Coming Soon
      </span>
    </div>
  );
}
