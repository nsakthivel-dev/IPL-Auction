import { normalizeRole, roundCr } from "@/lib/auction-engine";
import type { AuctionPlayer, PlayerStatistics } from "@/lib/types";
import {
  MegaAuctionPersonalityEngine,
  normalizeMegaTeamCode,
  type CanonicalMegaTeamCode,
} from "./personalities";

export type MegaRequirementRole =
  | "LEGEND"
  | "OPENER"
  | "MIDDLE_ORDER"
  | "FINISHER"
  | "WICKETKEEPER"
  | "BATTING_ALLROUNDER"
  | "BOWLING_ALLROUNDER"
  | "FAST_BOWLER"
  | "DEATH_BOWLER"
  | "SPIN_BOWLER";

export interface CachedMegaPlayerProfile {
  player: AuctionPlayer;
  playerId: string;
  normalizedRole: string;
  isOverseas: boolean;
  isLegend: boolean;
  isLeftHandBat: boolean;
  ovr: number;
  age: number;
  potentialIndex: number; // 0-100
  starIndex: number; // 0-100
  versatilityIndex: number; // 0-100
  consistencyIndex: number; // 0-100
  explosivenessIndex: number; // 0-100
  experienceIndex: number; // 0-100
  requirementRoles: MegaRequirementRole[];
  baseValuationCr: number;
}

export interface MegaPlayerSuitability {
  teamCode: CanonicalMegaTeamCode;
  playerId: string;
  suitabilityScore: number; // 0-100
  estimatedFairValueCr: number;
  roleScores: Partial<Record<MegaRequirementRole, number>>;
  reasonTags: string[];
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function isSpinStyle(style?: string): boolean {
  const s = (style ?? "").toLowerCase();
  return (
    s.includes("spin") ||
    s.includes("orthodox") ||
    s.includes("chinaman") ||
    s.includes("off-break") ||
    s.includes("leg-break") ||
    s.includes("googly")
  );
}

function isPaceStyle(style?: string): boolean {
  const s = (style ?? "").toLowerCase();
  return (
    s.includes("fast") ||
    s.includes("medium") ||
    s.includes("seam") ||
    s.includes("swing") ||
    s.includes("pace")
  );
}

export class MegaAuctionPlayerEvaluator {
  private profileCache = new Map<string, CachedMegaPlayerProfile>();
  private suitabilityCache = new Map<string, MegaPlayerSuitability>();

  clear(): void {
    this.profileCache.clear();
    this.suitabilityCache.clear();
  }

  getProfile(playerId: string): CachedMegaPlayerProfile | undefined {
    return this.profileCache.get(playerId);
  }

  getAllProfiles(): CachedMegaPlayerProfile[] {
    return Array.from(this.profileCache.values());
  }

  getSuitability(teamId: string, playerId: string): MegaPlayerSuitability | undefined {
    const code = normalizeMegaTeamCode(teamId);
    return this.suitabilityCache.get(`${code}::${playerId}`);
  }

  /**
   * Analyzes and caches a single player's cricketing profile from existing player records.
   */
  analyzePlayer(player: AuctionPlayer, stats?: PlayerStatistics): CachedMegaPlayerProfile {
    const existing = this.profileCache.get(player.id);
    if (existing) return existing;

    const normalizedRole = normalizeRole(player.role);
    const ovr = clamp(player.ovr ?? 74, 55, 99);
    const age = clamp(player.age ?? 26, 17, 45);
    const isOverseas = Boolean(
      player.isOverseas || (player.country ?? "").toLowerCase() !== "india"
    );
    const isLegend = Boolean(player.isLegend || player.poolType === "LEGEND_POOL");
    const isLeftHandBat = (player.battingHand ?? "").toLowerCase().includes("left");

    const traitsText = [
      player.primaryTrait ?? "",
      player.secondaryTrait ?? "",
      player.specialism ?? "",
      player.role ?? "",
      player.bowlingStyle ?? "",
      player.secondaryRole ?? "",
    ]
      .join(" ")
      .toLowerCase();

    const batRating = ovr;
    const bowlRating = ovr;
    const fieldRating = Math.round(ovr * 0.9);

    const requirementRoles: MegaRequirementRole[] = [];
    if (isLegend) requirementRoles.push("LEGEND");

    if (normalizedRole === "Wicketkeeper") {
      requirementRoles.push("WICKETKEEPER");
      if (traitsText.includes("finish") || traitsText.includes("power")) {
        requirementRoles.push("FINISHER");
      } else if (traitsText.includes("open")) {
        requirementRoles.push("OPENER");
      } else {
        requirementRoles.push("MIDDLE_ORDER");
      }
    } else if (normalizedRole === "Batter") {
      if (traitsText.includes("open") || traitsText.includes("powerplay")) {
        requirementRoles.push("OPENER");
      }
      if (traitsText.includes("finish") || traitsText.includes("death") || traitsText.includes("power hitter")) {
        requirementRoles.push("FINISHER");
      }
      if (!requirementRoles.includes("OPENER") && !requirementRoles.includes("FINISHER")) {
        requirementRoles.push("MIDDLE_ORDER");
      } else if (traitsText.includes("anchor") || traitsText.includes("middle")) {
        requirementRoles.push("MIDDLE_ORDER");
      }
    } else if (normalizedRole === "All-Rounder") {
      const isBowlingAR =
        traitsText.includes("bowling all") ||
        (traitsText.includes("bowler") && !traitsText.includes("batting all"));
      if (isBowlingAR) {
        requirementRoles.push("BOWLING_ALLROUNDER");
        if (isSpinStyle(player.bowlingStyle ?? undefined)) {
          requirementRoles.push("SPIN_BOWLER");
        } else {
          requirementRoles.push("FAST_BOWLER");
          if (traitsText.includes("death") || traitsText.includes("yorker")) {
            requirementRoles.push("DEATH_BOWLER");
          }
        }
      } else {
        requirementRoles.push("BATTING_ALLROUNDER");
        if (traitsText.includes("finish") || traitsText.includes("power")) {
          requirementRoles.push("FINISHER");
        } else {
          requirementRoles.push("MIDDLE_ORDER");
        }
        if (isSpinStyle(player.bowlingStyle ?? undefined)) requirementRoles.push("SPIN_BOWLER");
        else if (isPaceStyle(player.bowlingStyle ?? undefined)) requirementRoles.push("FAST_BOWLER");
      }
    } else if (normalizedRole === "Bowler") {
      if (isSpinStyle(player.bowlingStyle ?? undefined) || traitsText.includes("spin")) {
        requirementRoles.push("SPIN_BOWLER");
      } else {
        requirementRoles.push("FAST_BOWLER");
        if (traitsText.includes("death") || traitsText.includes("yorker") || traitsText.includes("slower") || ovr >= 83) {
          requirementRoles.push("DEATH_BOWLER");
        }
      }
    }

    const iplCaps = player.caps?.ipl ?? 0;
    const starIndex = clamp(
      (ovr - 62) * 2.5 + (isLegend ? 16 : 0) + (stats ? Math.min(12, iplCaps / 12) : 0),
      20,
      100
    );

    const potentialIndex = clamp(
      (age <= 23 ? 88 : age <= 26 ? 72 : age <= 30 ? 52 : 34) + (ovr - 72) * 0.8,
      20,
      100
    );

    const experienceIndex = clamp(
      (age >= 30 ? 85 : age >= 26 ? 68 : 44) + (isLegend ? 15 : 0),
      20,
      100
    );

    const isAllRounder = normalizedRole === "All-Rounder";
    const versatilityIndex = clamp(
      45 +
        (isAllRounder ? 28 : 0) +
        (player.secondaryRole ? 12 : 0) +
        (requirementRoles.length >= 2 ? 10 : 0) +
        (fieldRating >= 80 ? 5 : 0),
      25,
      100
    );

    const consistencyIndex = clamp(
      ovr * 0.72 +
        (traitsText.includes("consistent") || traitsText.includes("anchor") || traitsText.includes("accurate")
          ? 18
          : 4) -
        (player.weakness ? 4 : 0),
      25,
      100
    );

    const explosivenessIndex = clamp(
      Math.max(batRating, bowlRating) * 0.7 +
        (traitsText.includes("explosive") ||
        traitsText.includes("power") ||
        traitsText.includes("express") ||
        traitsText.includes("finisher") ||
        traitsText.includes("aggressive")
          ? 24
          : 5),
      25,
      100
    );

    // Realistic Mega Auction base valuation in Cr (₹130 Cr across ~21 players -> avg ~6.1 Cr, stars 10-20 Cr, legends 9-22 Cr)
    const rawTierVal =
      ovr >= 90
        ? 14.5 + (ovr - 90) * 1.1
        : ovr >= 84
          ? 8.5 + (ovr - 84) * 1.0
          : ovr >= 78
            ? 4.0 + (ovr - 78) * 0.75
            : ovr >= 72
              ? 1.5 + (ovr - 72) * 0.4
              : 0.6 + Math.max(0, ovr - 65) * 0.12;

    const rolePremium =
      isAllRounder || requirementRoles.includes("DEATH_BOWLER") || normalizedRole === "Wicketkeeper"
        ? 1.14
        : 1.0;
    const legendPremium = isLegend ? 1.25 : 1.0;
    const baseValuationCr = roundCr(
      Math.max(player.reservePriceCr ?? 0.3, rawTierVal * rolePremium * legendPremium)
    );

    const profile: CachedMegaPlayerProfile = {
      player,
      playerId: player.id,
      normalizedRole,
      isOverseas,
      isLegend,
      isLeftHandBat,
      ovr,
      age,
      potentialIndex,
      starIndex,
      versatilityIndex,
      consistencyIndex,
      explosivenessIndex,
      experienceIndex,
      requirementRoles,
      baseValuationCr,
    };

    this.profileCache.set(player.id, profile);
    return profile;
  }

  /**
   * Computes and caches personality-specific suitability for a `(team, player)` pair.
   */
  evaluateForFranchise(
    teamId: string,
    player: AuctionPlayer,
    stats?: PlayerStatistics
  ): MegaPlayerSuitability {
    const teamCode = normalizeMegaTeamCode(teamId);
    const cacheKey = `${teamCode}::${player.id}`;
    const cached = this.suitabilityCache.get(cacheKey);
    if (cached) return cached;

    const profile = this.analyzePlayer(player, stats);
    const personality = MegaAuctionPersonalityEngine.getPersonality(teamCode);
    const mods = MegaAuctionPersonalityEngine.getValuationModifiers(teamCode);

    const roleScores: Partial<Record<MegaRequirementRole, number>> = {};
    let bestRoleMultiplier = 1.0;
    for (const r of profile.requirementRoles) {
      let emp = 1.0;
      if (r === "OPENER") emp = personality.roleEmphasis.opener;
      else if (r === "MIDDLE_ORDER") emp = personality.roleEmphasis.middleOrder;
      else if (r === "FINISHER") emp = personality.roleEmphasis.finisher;
      else if (r === "WICKETKEEPER") emp = personality.roleEmphasis.wicketkeeper;
      else if (r === "BATTING_ALLROUNDER") emp = personality.roleEmphasis.battingAllRounder;
      else if (r === "BOWLING_ALLROUNDER") emp = personality.roleEmphasis.bowlingAllRounder;
      else if (r === "FAST_BOWLER") emp = personality.roleEmphasis.fastBowler;
      else if (r === "DEATH_BOWLER") emp = personality.roleEmphasis.deathBowler;
      else if (r === "SPIN_BOWLER") emp = personality.roleEmphasis.spinBowler;
      else if (r === "LEGEND") emp = 1.05 + (personality.ratings.starPreference - 5) * 0.02;

      if (emp > bestRoleMultiplier) bestRoleMultiplier = emp;
      roleScores[r] = clamp(profile.ovr * emp, 35, 100);
    }

    const baseSuitability = (profile.ovr - 55) * 1.9; // ~38-83
    const youthDelta = ((profile.potentialIndex - 50) / 50) * mods.youthWeight;
    const starDelta = ((profile.starIndex - 50) / 50) * mods.starWeight;
    const versatilityDelta = ((profile.versatilityIndex - 50) / 50) * mods.versatilityWeight;
    const consistencyDelta = ((profile.consistencyIndex - 50) / 50) * mods.consistencyWeight;
    const aggressionDelta =
      ((profile.explosivenessIndex - 50) / 50) * (personality.ratings.aggression - 5) * 1.6;
    const experienceDelta =
      personality.personalityCode === "EXPERIENCED_ARCHITECT"
        ? ((profile.experienceIndex - 50) / 50) * 6.5
        : 0;

    const suitabilityScore = clamp(
      Math.round(
        baseSuitability * bestRoleMultiplier +
          youthDelta +
          starDelta +
          versatilityDelta +
          consistencyDelta +
          aggressionDelta +
          experienceDelta
      ),
      20,
      99
    );

    const suitabilityRatio = 0.78 + (suitabilityScore / 100) * 0.48;
    const estimatedFairValueCr = roundCr(
      Math.max(
        player.reservePriceCr ?? 0.3,
        profile.baseValuationCr * suitabilityRatio * mods.aggressionFactor
      )
    );

    const reasonTags: string[] = [];
    if (profile.isLegend) reasonTags.push("Legend Marquee");
    if (suitabilityScore >= 82) reasonTags.push(`High ${personality.personalityCode} fit`);
    if (profile.versatilityIndex >= 75) reasonTags.push("Multi-role versatility");
    if (profile.potentialIndex >= 78 && personality.ratings.youthPreference >= 7) {
      reasonTags.push("High-upside youth target");
    }
    if (profile.consistencyIndex >= 78 && personality.ratings.consistencyPreference >= 8) {
      reasonTags.push("Consistent performer");
    }

    const suitability: MegaPlayerSuitability = {
      teamCode,
      playerId: player.id,
      suitabilityScore,
      estimatedFairValueCr,
      roleScores,
      reasonTags,
    };

    this.suitabilityCache.set(cacheKey, suitability);
    return suitability;
  }
}
