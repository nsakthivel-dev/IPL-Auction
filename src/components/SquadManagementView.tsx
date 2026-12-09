"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Users, Globe, ShieldAlert, Sparkles, Check } from "lucide-react";
import { formatCr } from "@/lib/auction-engine";
import { analyzeSquad, unifySquad } from "@/lib/squad-analytics";
import { analyzeFranchiseSquad } from "@/lib/ai/squad-analyzer";
import { buildFranchisePursePlan } from "@/lib/ai/purse-manager";
import type { FranchiseRuntimeState, PlayerStatistics } from "@/lib/types";
import { PlayerPhotoPlaceholder } from "./ui/PlayerPhotoPlaceholder";

interface Props {
  runtimeMap: Record<string, FranchiseRuntimeState>;
  statsMap?: Record<string, PlayerStatistics>;
  initialTeamId: string;
}

export function SquadManagementView({ runtimeMap, statsMap, initialTeamId }: Props) {
  const [selectedTeam, setSelectedTeam] = useState(initialTeamId);
  const state = runtimeMap[selectedTeam] || Object.values(runtimeMap)[0];

  const squad = useMemo(
    () => (state ? unifySquad(state.retained, state.purchased) : []),
    [state]
  );
  const report = useMemo(() => (state ? analyzeSquad(state) : null), [state]);
  const tactical = useMemo(
    () => (state ? analyzeFranchiseSquad(state, statsMap) : null),
    [state, statsMap]
  );
  const pursePlan = useMemo(
    () => (state && tactical ? buildFranchisePursePlan(state, tactical) : null),
    [state, tactical]
  );

  const [xiIds, setXiIds] = useState<string[]>([]);

  useEffect(() => {
    if (report) {
      setXiIds(report.suggestedXI.map((p) => p.id));
    }
  }, [selectedTeam, report?.suggestedXI.length]);

  if (!state || !report) return null;

  const toggleXiPlayer = (id: string) => {
    setXiIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= 11) return prev;
      const candidate = squad.find((p) => p.id === id);
      const currentOs = prev.filter((x) => squad.find((p) => p.id === x)?.isOverseas).length;
      if (candidate?.isOverseas && currentOs >= 4) return prev;
      return [...prev, id];
    });
  };

  const xiPlayers = squad.filter((p) => xiIds.includes(p.id));
  const xiOverseas = xiPlayers.filter((p) => p.isOverseas).length;

  return (
    <div className="space-y-6">
      {/* Franchise Selector Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-[#0b1324] p-4">
        <div className="flex items-center gap-3">
          {state.franchise.logoPath && (
            <img
              src={state.franchise.logoPath}
              alt={state.franchise.shortName}
              className="h-11 w-11 object-contain"
            />
          )}
          <div>
            <h2 className="text-lg font-bold text-white">
              {state.franchise.name} — Squad & Playing XI
            </h2>
            <p className="text-xs text-slate-400">
              Combined Retained ({state.retained.length}) + Auction Purchases (
              {state.purchased.length})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {Object.keys(runtimeMap).map((id) => (
            <button
              key={id}
              onClick={() => setSelectedTeam(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                selectedTeam === id
                  ? "bg-amber-500 text-slate-950"
                  : "border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {id}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
        {[
          { label: "Total Squad", val: `${report.totalPlayers}/25` },
          { label: "Batters", val: report.roleCounts.Batter },
          { label: "Bowlers", val: report.roleCounts.Bowler },
          { label: "All-Rounders", val: report.roleCounts["All-Rounder"] },
          { label: "Wicketkeepers", val: report.roleCounts.Wicketkeeper },
          { label: "Overseas", val: `${report.overseasCount}/8` },
          { label: "Total Spent", val: formatCr(report.totalSpentCr) },
          { label: "Purse Left", val: formatCr(report.remainingPurseCr) },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-slate-800 bg-[#0b1324] p-3"
          >
            <div className="text-[11px] text-slate-400">{item.label}</div>
            <div className="mt-1 text-base font-bold text-white">{item.val}</div>
          </div>
        ))}
      </div>

      {/* Tactical Intelligence Dashboard */}
      {tactical && pursePlan && (
        <div className="grid gap-4 rounded-2xl border border-slate-800 bg-[#0b1324] p-4 sm:p-5 md:grid-cols-3">
          <div className="min-w-0 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
              {state.franchise.shortName} Tactical Intelligence
            </div>
            <div className="text-xs text-slate-300">
              <span className="text-slate-400">Primary Focus:</span>{" "}
              <strong className="text-white">{tactical.primaryFocus}</strong>
            </div>
            <div className="text-xs text-slate-300">
              <span className="text-slate-400">Secondary Focus:</span>{" "}
              <strong className="text-white">{tactical.secondaryFocus}</strong>
            </div>
            <div className="text-xs text-slate-300">
              <span className="text-slate-400">Spending Approach:</span>{" "}
              <span className="rounded bg-sky-500/15 px-2 py-0.5 font-semibold text-sky-300">
                {tactical.spendingApproach}
              </span>
            </div>
            <p className="pt-1 break-words text-[11px] text-slate-400">{tactical.dynamicStrategyNote}</p>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Squad Strength Breakdown
            </div>
            {[
              { label: "Batting Strength", val: tactical.strengths.batting },
              { label: "Bowling Strength", val: tactical.strengths.bowling },
              { label: "Indian Core Strength", val: tactical.strengths.indian },
              { label: "Overseas Core Strength", val: tactical.strengths.overseas },
            ].map((s) => (
              <div key={s.label} className="text-xs">
                <div className="mb-0.5 flex justify-between">
                  <span className="text-slate-400">{s.label}</span>
                  <span className="font-bold text-white">{s.val}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div className="h-full rounded-full bg-amber-500" style={{ width: `${s.val}%` }} />
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Strategic Purse Allocation
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5">
                <div className="text-[10px] text-slate-400">Priority Budget</div>
                <div className="font-bold text-amber-400">{formatCr(pursePlan.priorityBudgetCr)}</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5">
                <div className="text-[10px] text-slate-400">Backup Budget</div>
                <div className="font-bold text-sky-300">{formatCr(pursePlan.backupBudgetCr)}</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5">
                <div className="text-[10px] text-slate-400">Final-Round Reserve</div>
                <div className="font-bold text-emerald-300">{formatCr(pursePlan.finalRoundBudgetCr)}</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5">
                <div className="text-[10px] text-slate-400">Max Single Bid</div>
                <div className="font-bold text-white">{formatCr(pursePlan.maxAffordableBidCr)}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Analytics + Playing XI */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Squad Strength Analytics */}
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#0b1324] p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Squad Strength Analytics</h3>
            <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-400">
              Overall: {report.scores.overallRating}/100
            </span>
          </div>

          <div className="space-y-3">
            {[
              { label: "Batting Depth", score: report.scores.battingDepth, color: "bg-sky-500" },
              { label: "Bowling Attack", score: report.scores.bowlingAttack, color: "bg-emerald-500" },
              { label: "All-Round Balance", score: report.scores.allRoundBalance, color: "bg-purple-500" },
              { label: "Overseas Efficiency", score: report.scores.overseasEfficiency, color: "bg-amber-500" },
            ].map((bar) => (
              <div key={bar.label}>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-slate-300">{bar.label}</span>
                  <span className="font-bold text-white">{bar.score}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full rounded-full ${bar.color}`}
                    style={{ width: `${bar.score}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {report.warnings.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
              {report.warnings.map((w) => (
                <div key={w} className="flex items-start gap-2 text-xs text-amber-200">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Playing XI Summary */}
          <div className="border-t border-slate-800 pt-4">
            <div className="mb-2 flex items-center justify-between">
              <h4 className="flex items-center gap-1.5 text-sm font-bold text-white">
                <Sparkles className="h-4 w-4 text-amber-400" />
                Playing XI ({xiPlayers.length}/11)
              </h4>
              <button
                onClick={() => setXiIds(report.suggestedXI.map((p) => p.id))}
                className="text-xs font-semibold text-sky-400 hover:text-sky-300"
              >
                Auto-Pick Best XI
              </button>
            </div>
            <p className="mb-3 text-[11px] text-slate-400">
              Overseas in XI: {xiOverseas}/4 (Max 4 allowed). Click players on the right to
              customize.
            </p>
            <div className="space-y-1.5">
              {xiPlayers.map((p, idx) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-1.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-4 text-slate-500">{idx + 1}.</span>
                    <span className="font-semibold text-white">{p.name}</span>
                    {p.isOverseas && <Globe className="h-3 w-3 text-indigo-400" />}
                  </div>
                  <span className="text-[11px] text-slate-400">{p.role}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Full Squad Roster */}
        <div className="rounded-2xl border border-slate-800 bg-[#0b1324] p-5 lg:col-span-7">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-white">
            <Users className="h-4 w-4 text-sky-400" />
            Full Roster ({squad.length} Players) — Click to Toggle in Playing XI
          </h3>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {squad.map((p) => {
              const inXI = xiIds.includes(p.id);
              return (
                <button
                  key={p.id}
                  onClick={() => toggleXiPlayer(p.id)}
                  className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition ${
                    inXI
                      ? "border-emerald-500/50 bg-emerald-500/10"
                      : "border-slate-800 bg-slate-900/50 hover:border-slate-700"
                  }`}
                >
                  <PlayerPhotoPlaceholder
                    name={p.name}
                    playerId={p.id}
                    photoPath={p.photoPath}
                    size="md"
                    className="h-11 w-11 shrink-0 rounded-lg"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-bold text-white">
                        {p.name}
                      </span>
                      {inXI && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                      <span>{p.role}</span>
                      <span>•</span>
                      <span>{formatCr(p.priceCr)}</span>
                      {p.isOverseas && <Globe className="h-3 w-3 text-indigo-400" />}
                    </div>
                    <span className="mt-0.5 inline-block text-[10px] uppercase tracking-wider text-slate-500">
                      {p.acquisitionType}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
