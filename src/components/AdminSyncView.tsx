"use client";

import React, { useState } from "react";
import {
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Database,
  FileText,
  Image as ImageIcon,
  History,
} from "lucide-react";
import type { SyncState, ValidationReport } from "@/lib/types";

interface Props {
  syncState: SyncState;
  validationReport: ValidationReport | null;
  manifestCount: number;
  onSyncComplete: () => Promise<void>;
}

export function AdminSyncView({
  syncState,
  validationReport,
  manifestCount,
  onSyncComplete,
}: Props) {
  const [syncing, setSyncing] = useState(false);
  const [syncLog, setSyncLog] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleTriggerSync = async () => {
    setSyncing(true);
    setError(null);
    setSyncLog(null);
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Sync failed");
      }
      setSyncLog(data.log || "Synchronization completed.");
      await onSyncComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Sync Action */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800 bg-[#0b1324] p-6 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-amber-400" />
            <h2 className="text-xl font-bold text-white">
              Official IPL 2027 Data Synchronization
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Last Sync:{" "}
            <strong className="text-slate-200">
              {new Date(syncState.lastSyncAt).toLocaleString()}
            </strong>{" "}
            • Primary Source:{" "}
            <span className="text-amber-400">{syncState.primarySource}</span>
          </p>
        </div>

        <button
          onClick={handleTriggerSync}
          disabled={syncing}
          className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
          {syncing ? "Syncing Official IPL Data..." : "Run Official Data Sync"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-300">
          {error}
        </div>
      )}

      {syncLog && (
        <pre className="max-h-48 overflow-y-auto rounded-xl border border-emerald-500/30 bg-slate-950 p-4 text-xs text-emerald-300">
          {syncLog}
        </pre>
      )}

      {/* Dataset Counts */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Franchises", val: syncState.counts.franchises },
          { label: "Retained Players", val: syncState.counts.retainedPlayers },
          { label: "Released Players", val: syncState.counts.releasedPlayers },
          { label: "Confirmed Trades", val: syncState.counts.tradedPlayers },
          { label: "Final Auction List", val: syncState.counts.finalAuctionList },
          { label: "Verified Team Logos", val: syncState.counts.verifiedTeamLogos },
          { label: "Verified Player Photos", val: syncState.counts.verifiedPlayerPhotos },
          { label: "Asset Manifest Entries", val: manifestCount },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-slate-800 bg-[#0b1324] p-4"
          >
            <div className="text-xs text-slate-400">{item.label}</div>
            <div className="mt-1 text-2xl font-extrabold text-white">{item.val}</div>
          </div>
        ))}
      </div>

      {/* Validation Status & Source Documents */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-[#0b1324] p-5">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            Data Integrity & Validation Checks
          </h3>
          <div className="space-y-2.5">
            {Object.entries(syncState.validation).map(([k, ok]) => (
              <div
                key={k}
                className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-900/50 px-3.5 py-2.5 text-xs"
              >
                <span className="font-mono text-slate-300">{k}</span>
                <span
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-bold ${
                    ok
                      ? "bg-emerald-500/15 text-emerald-400"
                      : "bg-rose-500/15 text-rose-400"
                  }`}
                >
                  {ok ? "PASS" : "FAIL"}
                </span>
              </div>
            ))}
          </div>

          {syncState.previousSnapshot && (
            <div className="mt-4 flex items-center gap-2 text-xs text-slate-400">
              <History className="h-3.5 w-3.5 text-sky-400" />
              <span>Previous Snapshot Preserved: {syncState.previousSnapshot}</span>
            </div>
          )}

          {validationReport && validationReport.rootCausesFixed.length > 0 && (
            <div className="mt-4 border-t border-slate-800 pt-3">
              <div className="text-xs font-semibold text-slate-200">
                Automated Audit ({validationReport.totalUniquePlayers} Unique Players)
              </div>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] text-slate-400">
                {validationReport.rootCausesFixed.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#0b1324] p-5">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <FileText className="h-4 w-4 text-amber-400" />
            Official Source PDFs & Manifest
          </h3>
          <div className="space-y-2.5 text-xs">
            {Object.entries(syncState.sourceDocuments).map(([key, url]) => (
              <div
                key={key}
                className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-3"
              >
                <div className="font-bold uppercase text-amber-400">{key}</div>
                <div className="mt-1 truncate text-slate-400">{url}</div>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900/40 p-3 text-xs">
            <div className="flex items-center gap-2 font-semibold text-slate-200">
              <ImageIcon className="h-3.5 w-3.5 text-sky-400" />
              Failed Downloads Log: {syncState.failedDownloads.length}
            </div>
            {syncState.failedDownloads.length > 0 && (
              <div className="mt-2 space-y-1 text-rose-300">
                {syncState.failedDownloads.map((f, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <AlertTriangle className="h-3 w-3" />
                    <span>
                      {f.type} ({f.id}): {f.error}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
