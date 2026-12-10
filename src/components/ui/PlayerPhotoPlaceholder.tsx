"use client";

import React, { useEffect, useState } from "react";
import { User } from "lucide-react";

type PlaceholderSize = "lg" | "md" | "sm" | "xs";

interface PlayerPhotoPlaceholderProps {
  name?: string;
  playerId?: string | null;
  photoPath?: string | null;
  size?: PlaceholderSize;
  priority?: boolean;
  className?: string;
}

/**
 * Displays the genuine player photograph using stable playerId / photoPath,
 * with a clean, graceful silhouette fallback only when no verified image is available.
 */
export function PlayerPhotoPlaceholder({
  name,
  playerId,
  photoPath,
  size = "md",
  priority = false,
  className = "",
}: PlayerPhotoPlaceholderProps) {
  const resolvedSrc =
    photoPath ||
    (playerId ? `/assets/players/${playerId}.png` : null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolvedSrc]);

  if (resolvedSrc && !failed) {
    if (size === "xs") {
      return (
        <img
          src={resolvedSrc}
          alt={name || "Player"}
          loading={priority ? "eager" : "lazy"}
          onError={() => setFailed(true)}
          className={`inline-block rounded-full border border-white/15 bg-[#050811] object-cover object-top ${className}`}
        />
      );
    }

    return (
      <img
        src={resolvedSrc}
        alt={name || "Player"}
        loading={priority ? "eager" : "lazy"}
        onError={() => setFailed(true)}
        className={`bg-[#050811] object-cover object-top ${className}`}
      />
    );
  }

  if (size === "xs") {
    return (
      <span
        title={name || "Player"}
        className={`inline-flex items-center justify-center rounded-full border border-white/15 bg-[#050811] text-slate-400 ${className}`}
      >
        <User className="h-2.5 w-2.5" />
      </span>
    );
  }

  if (size === "sm") {
    return (
      <div
        title={name || "Player"}
        className={`flex items-center justify-center border border-white/10 bg-[#050811] text-slate-500 select-none ${className}`}
      >
        <User className="h-3.5 w-3.5" />
      </div>
    );
  }

  if (size === "md") {
    return (
      <div
        title={name || "Player"}
        className={`flex flex-col items-center justify-center gap-0.5 border border-white/10 bg-[#050811] text-center select-none ${className}`}
      >
        <User className="h-4 w-4 text-slate-500" />
      </div>
    );
  }

  return (
    <div
      title={name || "Player"}
      className={`flex flex-col items-center justify-center gap-1.5 bg-gradient-to-b from-[#0b1324] via-[#070b15] to-[#050811] p-2 text-center select-none ${className}`}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-white/[0.04]">
        <User className="h-6 w-6 text-slate-400" />
      </div>
      <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
        No Photo
      </span>
    </div>
  );
}
