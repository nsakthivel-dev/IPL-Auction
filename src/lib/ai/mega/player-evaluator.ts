import { normalizeRole, roundCr } from "@/lib/auction-engine";
import { classifyNationality } from "@/lib/squad-rules";
import type { AuctionPlayer, PlayerStatistics } from "@/lib/types";
import {
  MegaAuctionPersonalityEngine,
  normalizeMegaTeamCode,
  type CanonicalMegaTeamCode,
} from "./personalities";
import {
  getMegaMarketValuation,
  type MegaMarketValuation,
} from "./market-valuation";

/**
 * Mutually-exclusive primary role classification.
 * Every player belongs to exactly ONE primary category so all-rounders
 * are never double-counted as specialist batters or specialist bowlers.
 */
export type MegaPrimaryCategory =
  | "SPECIALIST_BATTER"
  | "SPECIALIST_WICKETKEEPER"
  | "SPECIALIST_FAST_BOWLER"
  | "SPECIALIST_SPINNER"
  | "BATTING_ALLROUNDER"
  | "BOWLING_ALLROUNDER"
  | "GENUINE_ALLROUNDER";

export type DetailedBowlingType =
  | "NONE"
  | "RIGHT_ARM_FAST"
  | "LEFT_ARM_FAST"
  | "RIGHT_ARM_MEDIUM"
  | "LEFT_ARM_MEDIUM"
  | "RIGHT_ARM_OFF_SPIN"
  | "RIGHT_ARM_LEG_SPIN"
  | "LEFT_ARM_ORTHODOX"
  | "LEFT_ARM_WRIST_SPIN"
  | "OTHER_SPIN"
  | "OTHER_PACE";

export type BattingPositionRole =
  | "OPENER"
  | "TOP_ORDER"
  | "MIDDLE_ORDER"
  | "FINISHER"
  | "LOWER_ORDER";

export type MegaRequirementRole =
  | "LEGEND"
  | "OPENER"
  | "MIDDLE_ORDER"
  | "FINISHER"
  | "WICKETKEEPER"
  | "BATTING_ALLROUNDER"
  | "BOWLING_ALLROUNDER"
  | "GENUINE_ALLROUNDER"
  | "FAST_BOWLER"
  | "DEATH_BOWLER"
  | "SPIN_BOWLER";

export interface BattingIntelligence {
  primaryPosition: BattingPositionRole;
  opener: boolean;
  topOrder: boolean;
  middleOrder: boolean;
  finisher: boolean;
  isLeftHand: boolean;
  paceHitter: boolean;
  spinHitter: boolean;
}

export interface BowlingIntelligence {
  canBowl: boolean;
  bowlingType: DetailedBowlingType;
  isPace: boolean;
  isSpin: boolean;
  isLeftArm: boolean;
  powerplay: boolean;
  middleOvers: boolean;
  death: boolean;
}

export interface CachedMegaPlayerProfile {
  player: AuctionPlayer;
  playerId: string;
  normalizedRole: string;
  primaryCategory: MegaPrimaryCategory;
  isSpecialistBatter: boolean;
  isSpecialistWicketkeeper: boolean;
  isSpecialistFastBowler: boolean;
  isSpecialistSpinner: boolean;
  isAllRounder: boolean;
  isOverseas: boolean;
  isLegend: boolean;
  isLeftHandBat: boolean;
  isUncapped: boolean;
  ovr: number;
  age: number;
  batting: BattingIntelligence;
  bowling: BowlingIntelligence;
  potentialIndex: number; // 0-100
  starIndex: number; // 0-100
  versatilityIndex: number; // 0-100
  consistencyIndex: number; // 0-100
  explosivenessIndex: number; // 0-100
  experienceIndex: number; // 0-100
  athleticismIndex: number; // 0-100
  requirementRoles: MegaRequirementRole[];
  baseValuationCr: number;
  marketValuation: MegaMarketValuation;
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

export function classifyBowlingType(
  bowlingArm?: string | null,
  bowlingStyle?: string | null
): DetailedBowlingType {
  const style = (bowlingStyle ?? "").trim().toLowerCase();
  const arm = (bowlingArm ?? "").trim().toLowerCase();

  if (!style || style === "none" || style === "n/a") {
    return "NONE";
  }

  const isLeft = arm.includes("left") || style.includes("left");
  const isRight = arm.includes("right") || style.includes("right") || !isLeft;

  const isSpin =
    style.includes("spin") ||
    style.includes("break") ||
    style.includes("orthodox") ||
    style.includes("chinaman") ||
    style.includes("googly") ||
    style.includes("wrist") ||
    style.includes("unorthodox");

  if (isSpin) {
    if (isLeft) {
      if (style.includes("wrist") || style.includes("chinaman") || style.includes("unorthodox")) {
        return "LEFT_ARM_WRIST_SPIN";
      }
      if (style.includes("orthodox") || style.includes("slow") || style.includes("spin") || style.includes("break")) {
        return "LEFT_ARM_ORTHODOX";
      }
      return "OTHER_SPIN";
    }
    if (isRight) {
      if (style.includes("leg") || style.includes("googly") || style.includes("wrist")) {
        return "RIGHT_ARM_LEG_SPIN";
      }
      if (style.includes("off") || style.includes("break") || style.includes("spin")) {
        return "RIGHT_ARM_OFF_SPIN";
      }
    }
    return "OTHER_SPIN";
  }

  const isPace =
    style.includes("fast") ||
    style.includes("medium") ||
    style.includes("seam") ||
    style.includes("swing") ||
    style.includes("pace");

  if (isPace) {
    const isGenuineFast = style.includes("fast");
    if (isLeft) {
      return isGenuineFast ? "LEFT_ARM_FAST" : "LEFT_ARM_MEDIUM";
    }
    return isGenuineFast ? "RIGHT_ARM_FAST" : "RIGHT_ARM_MEDIUM";
  }

  return "NONE";
}

export function classifyPrimaryCategory(
  player: AuctionPlayer,
  bowlingType: DetailedBowlingType
): MegaPrimaryCategory {
  const spec = (player.specialism ?? "").toLowerCase();
  const role = (player.role ?? "").toLowerCase();
  const sec = (player.secondaryRole ?? "").toLowerCase();

  if (spec.includes("wicket") || spec.includes("wk") || role.includes("wicket") || role.includes("wk")) {
    return "SPECIALIST_WICKETKEEPER";
  }

  if (spec.includes("batting all")) {
    return "BATTING_ALLROUNDER";
  }
  if (spec.includes("bowling all")) {
    return "BOWLING_ALLROUNDER";
  }
  if (spec.includes("all-rounder") || spec.includes("allrounder") || role.includes("all")) {
    const secIsBat =
      sec.includes("batter") || sec.includes("opener") || sec.includes("finisher") || sec.includes("hitter");
    const secIsBowl =
      sec.includes("bowler") || sec.includes("spin") || sec.includes("fast") || sec.includes("medium") || sec.includes("orthodox");
    if (secIsBat && !secIsBowl) return "BATTING_ALLROUNDER";
    if (secIsBowl && !secIsBat) return "BOWLING_ALLROUNDER";
    return "GENUINE_ALLROUNDER";
  }

  const isSpinBowlerType =
    bowlingType === "RIGHT_ARM_OFF_SPIN" ||
    bowlingType === "RIGHT_ARM_LEG_SPIN" ||
    bowlingType === "LEFT_ARM_ORTHODOX" ||
    bowlingType === "LEFT_ARM_WRIST_SPIN" ||
    bowlingType === "OTHER_SPIN";

  if (spec.includes("spin")) return "SPECIALIST_SPINNER";
  if (spec.includes("fast")) return "SPECIALIST_FAST_BOWLER";
  if (spec.includes("bowler") || role.includes("bowl")) {
    return isSpinBowlerType ? "SPECIALIST_SPINNER" : "SPECIALIST_FAST_BOWLER";
  }

  return "SPECIALIST_BATTER";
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

  analyzePlayer(player: AuctionPlayer, stats?: PlayerStatistics): CachedMegaPlayerProfile {
    const existing = this.profileCache.get(player.id);
    if (existing) return existing;

    const normalizedRole = normalizeRole(player.role);
    const ovr = clamp(player.ovr ?? 74, 55, 99);
    const age = clamp(player.age ?? 26, 17, 45);
    const nat = classifyNationality(player.country);
    const isOverseas = nat.verified ? nat.isOverseas : Boolean(player.isOverseas);
    const isLegend = Boolean(player.isLegend || player.poolType === "LEGEND_POOL");
    const isLeftHandBat = (player.battingHand ?? "").toLowerCase().includes("left");
    const isUncapped = (player.cappedStatus ?? "").toLowerCase() === "uncapped";

    const bowlingType = classifyBowlingType(player.bowlingArm, player.bowlingStyle);
    const primaryCategory = classifyPrimaryCategory(player, bowlingType);

    const traitsText = [
      player.primaryTrait ?? "",
      player.secondaryTrait ?? "",
      player.specialism ?? "",
      player.secondaryRole ?? "",
      player.bowlingStyle ?? "",
    ]
      .join(" ")
      .toLowerCase();

    const isPace =
      bowlingType === "RIGHT_ARM_FAST" ||
      bowlingType === "LEFT_ARM_FAST" ||
      bowlingType === "RIGHT_ARM_MEDIUM" ||
      bowlingType === "LEFT_ARM_MEDIUM" ||
      bowlingType === "OTHER_PACE";
    const isSpin =
      bowlingType === "RIGHT_ARM_OFF_SPIN" ||
      bowlingType === "RIGHT_ARM_LEG_SPIN" ||
      bowlingType === "LEFT_ARM_ORTHODOX" ||
      bowlingType === "LEFT_ARM_WRIST_SPIN" ||
      bowlingType === "OTHER_SPIN";

    const isSpecialistBatter = primaryCategory === "SPECIALIST_BATTER";
    const isSpecialistWicketkeeper = primaryCategory === "SPECIALIST_WICKETKEEPER";
    const isSpecialistFastBowler = primaryCategory === "SPECIALIST_FAST_BOWLER";
    const isSpecialistSpinner = primaryCategory === "SPECIALIST_SPINNER";
    const isAllRounder =
      primaryCategory === "BATTING_ALLROUNDER" ||
      primaryCategory === "BOWLING_ALLROUNDER" ||
      primaryCategory === "GENUINE_ALLROUNDER";

    const canBowl =
      bowlingType !== "NONE" || isSpecialistFastBowler || isSpecialistSpinner || isAllRounder;

    const isDeathBowler =
      canBowl &&
      isPace &&
      (traitsText.includes("death") ||
        traitsText.includes("yorker") ||
        traitsText.includes("slower") ||
        (isSpecialistFastBowler && ovr >= 84));

    const isPowerplayBowler =
      canBowl &&
      (isPace
        ? traitsText.includes("powerplay") ||
          traitsText.includes("swing") ||
          traitsText.includes("new ball") ||
          traitsText.includes("express") ||
          isSpecialistFastBowler
        : traitsText.includes("powerplay"));

    const bowling: BowlingIntelligence = {
      canBowl,
      bowlingType,
      isPace,
      isSpin,
      isLeftArm: (player.bowlingArm ?? "").toLowerCase().includes("left"),
      powerplay: isPowerplayBowler,
      middleOvers: canBowl && (isSpin || isAllRounder || isSpecialistFastBowler),
      death: isDeathBowler,
    };

    const isOpener =
      !isSpecialistFastBowler &&
      !isSpecialistSpinner &&
      (traitsText.includes("open") || traitsText.includes("powerplay"));
    const isFinisher =
      !isSpecialistFastBowler &&
      !isSpecialistSpinner &&
      (traitsText.includes("finish") ||
        traitsText.includes("death") ||
        traitsText.includes("lower-order hitter") ||
        traitsText.includes("power hitter"));
    const isTopOrder =
      !isSpecialistFastBowler &&
      !isSpecialistSpinner &&
      (isOpener || traitsText.includes("top-order") || traitsText.includes("top order"));
    const isMiddleOrder =
      !isSpecialistFastBowler &&
      !isSpecialistSpinner &&
      (traitsText.includes("middle") ||
        traitsText.includes("anchor") ||
        (!isOpener && !isFinisher));

    const primaryPosition: BattingPositionRole = isSpecialistFastBowler || isSpecialistSpinner
      ? "LOWER_ORDER"
      : isOpener
        ? "OPENER"
        : isFinisher
          ? "FINISHER"
          : isTopOrder
            ? "TOP_ORDER"
            : "MIDDLE_ORDER";

    const batting: BattingIntelligence = {
      primaryPosition,
      opener: isOpener,
      topOrder: isTopOrder,
      middleOrder: isMiddleOrder,
      finisher: isFinisher,
      isLeftHand: isLeftHandBat,
      paceHitter: traitsText.includes("pace") || traitsText.includes("express") || traitsText.includes("pull"),
      spinHitter: traitsText.includes("spin") || traitsText.includes("sweep"),
    };

    // Mutually-clean requirementRoles:
    // All-rounders do NOT get specialist batter/bowler tags that would fool squad counts.
    // Only specialists fill specialist slots; death bowlers also get DEATH_BOWLER tag.
    const requirementRoles: MegaRequirementRole[] = [];
    if (isLegend) requirementRoles.push("LEGEND");

    switch (primaryCategory) {
      case "SPECIALIST_WICKETKEEPER":
        requirementRoles.push("WICKETKEEPER");
        if (isOpener) requirementRoles.push("OPENER");
        else if (isFinisher) requirementRoles.push("FINISHER");
        break;
      case "SPECIALIST_BATTER":
        if (isOpener) requirementRoles.push("OPENER");
        if (isFinisher) requirementRoles.push("FINISHER");
        if (!isOpener && !isFinisher) requirementRoles.push("MIDDLE_ORDER");
        else if (traitsText.includes("middle") || traitsText.includes("anchor")) {
          requirementRoles.push("MIDDLE_ORDER");
        }
        break;
      case "BATTING_ALLROUNDER":
        requirementRoles.push("BATTING_ALLROUNDER");
        break;
      case "BOWLING_ALLROUNDER":
        requirementRoles.push("BOWLING_ALLROUNDER");
        break;
      case "GENUINE_ALLROUNDER":
        requirementRoles.push("BATTING_ALLROUNDER", "BOWLING_ALLROUNDER");
        break;
      case "SPECIALIST_FAST_BOWLER":
        requirementRoles.push("FAST_BOWLER");
        if (isDeathBowler) requirementRoles.push("DEATH_BOWLER");
        break;
      case "SPECIALIST_SPINNER":
        requirementRoles.push("SPIN_BOWLER");
        break;
    }

    const iplCaps = player.caps?.ipl ?? 0;
    const starIndex = clamp(
      (ovr - 62) * 2.5 + (isLegend ? 16 : 0) + (stats ? Math.min(12, iplCaps / 12) : 0),
      20,
      100
    );

    const potentialIndex = clamp(
      (age <= 22 ? 92 : age <= 25 ? 78 : age <= 28 ? 58 : 34) +
        (isUncapped ? 10 : 0) +
        (ovr - 72) * 0.7,
      20,
      100
    );

    const experienceIndex = clamp(
      (age >= 30 ? 86 : age >= 26 ? 68 : 40) + (isLegend ? 15 : 0) + (isUncapped ? -10 : 4),
      20,
      100
    );

    const versatilityIndex = clamp(
      42 +
        (primaryCategory === "GENUINE_ALLROUNDER" ? 34 : isAllRounder ? 26 : 0) +
        (player.secondaryRole && player.secondaryRole !== "None" ? 12 : 0) +
        (isLeftHandBat ? 4 : 0) +
        (bowling.death && bowling.powerplay ? 6 : 0),
      25,
      100
    );

    const consistencyIndex = clamp(
      ovr * 0.72 +
        (traitsText.includes("consistent") ||
        traitsText.includes("anchor") ||
        traitsText.includes("accurate") ||
        traitsText.includes("economical")
          ? 18
          : 4) -
        (player.weakness ? 4 : 0),
      25,
      100
    );

    const explosivenessIndex = clamp(
      ovr * 0.7 +
        (traitsText.includes("explosive") ||
        traitsText.includes("power") ||
        traitsText.includes("express") ||
        traitsText.includes("finisher") ||
        traitsText.includes("aggressive") ||
        traitsText.includes("wicket-taker")
          ? 24
          : 4),
      25,
      100
    );

    const athleticismIndex = clamp(
      60 + (age <= 27 ? 16 : age <= 31 ? 8 : -6) + (traitsText.includes("field") || traitsText.includes("athlet") ? 18 : 0),
      30,
      100
    );

    const marketValuation = getMegaMarketValuation(player, ovr, stats);
    const baseValuationCr = marketValuation.midCr;

    const profile: CachedMegaPlayerProfile = {
      player,
      playerId: player.id,
      normalizedRole,
      primaryCategory,
      isSpecialistBatter,
      isSpecialistWicketkeeper,
      isSpecialistFastBowler,
      isSpecialistSpinner,
      isAllRounder,
      isOverseas,
      isLegend,
      isLeftHandBat,
      isUncapped,
      ovr,
      age,
      batting,
      bowling,
      potentialIndex,
      starIndex,
      versatilityIndex,
      consistencyIndex,
      explosivenessIndex,
      experienceIndex,
      athleticismIndex,
      requirementRoles,
      baseValuationCr,
      marketValuation,
    };

    this.profileCache.set(player.id, profile);
    return profile;
  }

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
      else if (r === "GENUINE_ALLROUNDER") {
        emp = (personality.roleEmphasis.battingAllRounder + personality.roleEmphasis.bowlingAllRounder) / 2;
      } else if (r === "FAST_BOWLER") emp = personality.roleEmphasis.fastBowler;
      else if (r === "DEATH_BOWLER") emp = personality.roleEmphasis.deathBowler;
      else if (r === "SPIN_BOWLER") emp = personality.roleEmphasis.spinBowler;
      else if (r === "LEGEND") emp = 1.05 + (personality.ratings.starPreference - 5) * 0.02;

      if (emp > bestRoleMultiplier) bestRoleMultiplier = emp;
      roleScores[r] = clamp(profile.ovr * emp, 35, 100);
    }

    const baseSuitability = (profile.ovr - 55) * 1.9;
    const youthDelta = ((profile.potentialIndex - 50) / 50) * mods.youthWeight;
    const starDelta = ((profile.starIndex - 50) / 50) * mods.starWeight;
    const versatilityDelta = ((profile.versatilityIndex - 50) / 50) * mods.versatilityWeight;
    const consistencyDelta = ((profile.consistencyIndex - 50) / 50) * mods.consistencyWeight;
    const aggressionDelta =
      ((profile.explosivenessIndex - 50) / 50) * (personality.ratings.aggression - 5) * 1.6;
    const experienceDelta =
      personality.personalityCode === "EXPERIENCED_ARCHITECT"
        ? ((profile.experienceIndex - 50) / 50) * 7.5
        : 0;
    const domesticDelta =
      !profile.isOverseas && personality.ratings.domesticPreference >= 8
        ? (personality.ratings.domesticPreference - 6) * 2.2
        : 0;
    const athleticDelta =
      personality.personalityCode === "BALANCED_STRATEGIST"
        ? ((profile.athleticismIndex - 50) / 50) * 4.5
        : 0;

    const suitabilityScore = clamp(
      Math.round(
        baseSuitability * bestRoleMultiplier +
          youthDelta +
          starDelta +
          versatilityDelta +
          consistencyDelta +
          aggressionDelta +
          experienceDelta +
          domesticDelta +
          athleticDelta
      ),
      20,
      99
    );

    const suitabilityRatio = 0.84 + (suitabilityScore / 100) * 0.28;
    const estimatedFairValueCr = roundCr(
      Math.max(
        player.reservePriceCr ?? 0.3,
        Math.min(
          profile.marketValuation.maxCr,
          profile.baseValuationCr * suitabilityRatio * mods.aggressionFactor
        )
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
