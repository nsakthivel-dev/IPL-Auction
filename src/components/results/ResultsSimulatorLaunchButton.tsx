"use client";

import React, { useState } from "react";
import { Gamepad2, Loader2 } from "lucide-react";

interface Props {
  auctionId: string;
  humanFranchiseCode?: string;
}

export function ResultsSimulatorLaunchButton({ auctionId, humanFranchiseCode }: Props) {
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLaunch = async () => {
    if (launching) return;
    setLaunching(true);
    setError(null);
    try {
      const res = await fetch("/api/solo/launch-game", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          auctionId,
          humanFranchiseCode: humanFranchiseCode || "CHE",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.joinUrl) {
        setError(data.error || "Failed to connect to IPL Simulator.");
        setLaunching(false);
        return;
      }
      window.location.href = data.joinUrl;
    } catch (err: any) {
      setError(err?.message || "Unable to reach IPL Simulator.");
      setLaunching(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleLaunch}
        disabled={launching}
        className="inline-flex items-center gap-2 border border-emerald-400/60 bg-emerald-500 px-4 py-2 text-xs font-black uppercase tracking-wider text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
      >
        {launching ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Connecting to IPL Simulator...
          </>
        ) : (
          <>
            <Gamepad2 className="h-3.5 w-3.5" />
            Play in IPL Simulator
          </>
        )}
      </button>
      {error && <span className="text-[11px] font-semibold text-rose-400">{error}</span>}
    </div>
  );
}
