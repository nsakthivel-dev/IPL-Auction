import { normalizeRole, roundCr } from "@/lib/auction-engine";
import { MIN_BASE_PRICE_CR } from "@/lib/squad-rules";
import type { AuctionPlayer, PlayerStatistics } from "@/lib/types";

export interface MegaMarketValuation {
  playerId: string;
  tierLabel:
    | "Elite Legend"
    | "Premium Star"
    | "Established Starter"
    | "Quality Specialist"
    | "Supporting Squad"
    | "Emerging Prospect";
  minCr: number;
  midCr: number;
  maxCr: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Computes an economically realistic IPL Mega Auction market valuation range
 * from actual player quality (OVR, role scarcity, traits, age, capped status,
 * career experience, and Legend status without blanket extreme multipliers).
 */
export function getMegaMarketValuation(
  player: AuctionPlayer,
  ovrOverride?: number,
  stats?: PlayerStatistics
): MegaMarketValuation {
  const ovr = clamp(ovrOverride ?? player.ovr ?? 73, 55, 99);
  const age = clamp(player.age ?? 26, 17, 45);
  const role = normalizeRole(player.role);
  const isLegend = Boolean(player.isLegend || player.poolType === "LEGEND_POOL");
  const baseCr = Math.max(MIN_BASE_PRICE_CR, player.reservePriceCr ?? MIN_BASE_PRICE_CR);

  const traitsText = [
    player.primaryTrait ?? "",
    player.secondaryTrait ?? "",
    player.specialism ?? "",
    player.bowlingStyle ?? "",
  ]
    .join(" ")
    .toLowerCase();

  // Scarcity & multi-skill adjustment (small, realistic 0.94 - 1.12)
  let roleFactor = 1.0;
  if (role === "All-Rounder") roleFactor = 1.09;
  else if (role === "Wicketkeeper") roleFactor = 1.05;
  else if (
    role === "Bowler" &&
    (traitsText.includes("death") || traitsText.includes("yorker") || ovr >= 84)
  ) {
    roleFactor = 1.07;
  }

  // Age/prime curve: peak T20 years (23-32) hold slightly higher market value
  const ageFactor =
    age <= 22 ? 0.98 : age <= 31 ? 1.04 : age <= 35 ? 0.97 : 0.9;

  // Legend recognition (moderate scarcity premium, never 2x-3x)
  const legendFactor = isLegend ? 1.12 : 1.0;

  // Experience & IPL pedigree bonus
  const iplCaps = player.caps?.ipl ?? 0;
  const statsBonus =
    iplCaps >= 80 || (stats?.caps?.ipl ?? 0) >= 80
      ? 1.05
      : player.cappedStatus === "Uncapped"
        ? 0.92
        : 1.0;

  let tierLabel: MegaMarketValuation["tierLabel"];
  let rawMin: number;
  let rawMid: number;
  let rawMax: number;

  if (isLegend && ovr >= 90) {
    tierLabel = "Elite Legend";
    rawMin = 11.0;
    rawMid = 16.0;
    rawMax = 22.5;
  } else if (ovr >= 86) {
    tierLabel = isLegend ? "Elite Legend" : "Premium Star";
    rawMin = 8.5 + (ovr - 86) * 0.7;
    rawMid = 12.5 + (ovr - 86) * 0.9;
    rawMax = 17.5 + (ovr - 86) * 1.1;
  } else if (ovr >= 80) {
    tierLabel = "Established Starter";
    rawMin = 4.5 + (ovr - 80) * 0.6;
    rawMid = 7.2 + (ovr - 80) * 0.8;
    rawMax = 11.0 + (ovr - 80) * 1.0;
  } else if (ovr >= 75) {
    tierLabel = "Quality Specialist";
    rawMin = 2.0 + (ovr - 75) * 0.4;
    rawMid = 3.8 + (ovr - 75) * 0.6;
    rawMax = 6.8 + (ovr - 75) * 0.75;
  } else if (ovr >= 70) {
    tierLabel = "Supporting Squad";
    rawMin = 0.6 + (ovr - 70) * 0.22;
    rawMid = 1.6 + (ovr - 70) * 0.38;
    rawMax = 3.4 + (ovr - 70) * 0.55;
  } else {
    tierLabel = "Emerging Prospect";
    rawMin = 0.3;
    rawMid = 0.75 + Math.max(0, ovr - 64) * 0.12;
    rawMax = 1.8 + Math.max(0, ovr - 64) * 0.22;
  }

  const combined = roleFactor * ageFactor * legendFactor * statsBonus;
  const minCr = roundCr(Math.max(baseCr, rawMin * combined));
  const midCr = roundCr(Math.max(minCr + 0.3, rawMid * combined));
  const maxCr = roundCr(Math.max(midCr + 0.5, rawMax * combined));

  return {
    playerId: player.id,
    tierLabel,
    minCr,
    midCr,
    maxCr,
  };
}
