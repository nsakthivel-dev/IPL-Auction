export type MegaPersonalityCode =
  | "EXPERIENCED_ARCHITECT"
  | "ELITE_POWER_BUILDER"
  | "AGGRESSIVE_POWERHOUSE"
  | "TACTICAL_INNOVATOR"
  | "EXPLOSIVE_ATTACKER"
  | "FUTURE_BUILDER"
  | "BALANCED_STRATEGIST"
  | "FEARLESS_INVESTOR"
  | "EFFICIENCY_SPECIALIST"
  | "VERSATILE_PLANNER";

export type CanonicalMegaTeamCode =
  | "CHE"
  | "MUM"
  | "BLR"
  | "KOL"
  | "HYD"
  | "RAJ"
  | "DEL"
  | "PUN"
  | "GUJ"
  | "LKO";

export interface MegaPersonalityRatings {
  aggression: number; // 1-10
  youthPreference: number; // 1-10
  starPreference: number; // 1-10
  riskTolerance: number; // 1-10
  budgetDiscipline: number; // 1-10
  versatilityPreference: number; // 1-10
  consistencyPreference: number; // 1-10
  domesticPreference: number; // 1-10
  waitingTendency: number; // 1-10 (higher = more patient, waits for later sets/value)
}

export type BackupSelectionPreference =
  | "CONSERVATIVE_DEPTH"
  | "ELITE_STAR_HUNT"
  | "VALUE_REPLACEMENT"
  | "VERSATILE_SWAP";

export interface MegaFranchisePersonality {
  teamCode: CanonicalMegaTeamCode;
  iplAlias: string;
  personalityCode: MegaPersonalityCode;
  title: string;
  ratings: MegaPersonalityRatings;
  backupPreference: BackupSelectionPreference;
  philosophy: string[];
  roleEmphasis: {
    opener: number;
    middleOrder: number;
    finisher: number;
    wicketkeeper: number;
    battingAllRounder: number;
    bowlingAllRounder: number;
    fastBowler: number;
    deathBowler: number;
    spinBowler: number;
  };
}

const TEAM_ALIAS_MAP: Record<string, CanonicalMegaTeamCode> = {
  CHE: "CHE",
  CSK: "CHE",
  MUM: "MUM",
  MI: "MUM",
  BLR: "BLR",
  RCB: "BLR",
  KOL: "KOL",
  KKR: "KOL",
  HYD: "HYD",
  SRH: "HYD",
  RAJ: "RAJ",
  RR: "RAJ",
  DEL: "DEL",
  DC: "DEL",
  PUN: "PUN",
  PBKS: "PUN",
  GUJ: "GUJ",
  GT: "GUJ",
  LKO: "LKO",
  LSG: "LKO",
};

export const MEGA_FRANCHISE_PERSONALITIES: Record<
  CanonicalMegaTeamCode,
  MegaFranchisePersonality
> = {
  CHE: {
    teamCode: "CHE",
    iplAlias: "CSK",
    personalityCode: "EXPERIENCED_ARCHITECT",
    title: "CSK – The Experienced Architect",
    ratings: {
      aggression: 5,
      youthPreference: 4,
      starPreference: 6,
      riskTolerance: 3,
      budgetDiscipline: 9,
      versatilityPreference: 8,
      consistencyPreference: 9,
      domesticPreference: 7,
      waitingTendency: 9,
    },
    backupPreference: "CONSERVATIVE_DEPTH",
    philosophy: [
      "Experienced and dependable players",
      "Consistent performers under pressure",
      "Technically reliable batters and specialist bowlers",
    ],
    roleEmphasis: {
      opener: 1.05,
      middleOrder: 1.12,
      finisher: 1.12,
      wicketkeeper: 1.1,
      battingAllRounder: 1.15,
      bowlingAllRounder: 1.12,
      fastBowler: 1.02,
      deathBowler: 1.08,
      spinBowler: 1.15,
    },
  },
  MUM: {
    teamCode: "MUM",
    iplAlias: "MI",
    personalityCode: "ELITE_POWER_BUILDER",
    title: "MI – The Elite Power Builder",
    ratings: {
      aggression: 9,
      youthPreference: 6,
      starPreference: 10,
      riskTolerance: 8,
      budgetDiscipline: 5,
      versatilityPreference: 7,
      consistencyPreference: 7,
      domesticPreference: 7,
      waitingTendency: 4,
    },
    backupPreference: "ELITE_STAR_HUNT",
    philosophy: [
      "Premium match-winners",
      "Elite fast bowlers and death-over specialists",
      "Explosive batters and quality all-rounders",
    ],
    roleEmphasis: {
      opener: 1.1,
      middleOrder: 1.08,
      finisher: 1.16,
      wicketkeeper: 1.05,
      battingAllRounder: 1.14,
      bowlingAllRounder: 1.12,
      fastBowler: 1.18,
      deathBowler: 1.22,
      spinBowler: 0.98,
    },
  },
  BLR: {
    teamCode: "BLR",
    iplAlias: "RCB",
    personalityCode: "AGGRESSIVE_POWERHOUSE",
    title: "RCB – The Aggressive Powerhouse",
    ratings: {
      aggression: 9,
      youthPreference: 5,
      starPreference: 9,
      riskTolerance: 8,
      budgetDiscipline: 5,
      versatilityPreference: 6,
      consistencyPreference: 6,
      domesticPreference: 6,
      waitingTendency: 4,
    },
    backupPreference: "ELITE_STAR_HUNT",
    philosophy: [
      "Explosive top-order batters and power hitters",
      "Middle-order finishers",
      "Quality death-over bowlers",
    ],
    roleEmphasis: {
      opener: 1.2,
      middleOrder: 1.14,
      finisher: 1.18,
      wicketkeeper: 1.06,
      battingAllRounder: 1.08,
      bowlingAllRounder: 1.02,
      fastBowler: 1.1,
      deathBowler: 1.16,
      spinBowler: 0.96,
    },
  },
  KOL: {
    teamCode: "KOL",
    iplAlias: "KKR",
    personalityCode: "TACTICAL_INNOVATOR",
    title: "KKR – The Tactical Innovator",
    ratings: {
      aggression: 7,
      youthPreference: 6,
      starPreference: 7,
      riskTolerance: 6,
      budgetDiscipline: 7,
      versatilityPreference: 10,
      consistencyPreference: 7,
      domesticPreference: 6,
      waitingTendency: 6,
    },
    backupPreference: "VERSATILE_SWAP",
    philosophy: [
      "Multi-skilled all-rounders and versatile players",
      "Spin specialists and tactical bowling variations",
      "Flexible batting options",
    ],
    roleEmphasis: {
      opener: 1.08,
      middleOrder: 1.05,
      finisher: 1.14,
      wicketkeeper: 1.04,
      battingAllRounder: 1.2,
      bowlingAllRounder: 1.2,
      fastBowler: 1.04,
      deathBowler: 1.08,
      spinBowler: 1.2,
    },
  },
  HYD: {
    teamCode: "HYD",
    iplAlias: "SRH",
    personalityCode: "EXPLOSIVE_ATTACKER",
    title: "SRH – The Explosive Attacker",
    ratings: {
      aggression: 10,
      youthPreference: 6,
      starPreference: 8,
      riskTolerance: 9,
      budgetDiscipline: 4,
      versatilityPreference: 6,
      consistencyPreference: 6,
      domesticPreference: 5,
      waitingTendency: 3,
    },
    backupPreference: "ELITE_STAR_HUNT",
    philosophy: [
      "Powerplay attackers and explosive T20 batters",
      "Express fast bowlers",
      "Attacking wicket-taking options",
    ],
    roleEmphasis: {
      opener: 1.22,
      middleOrder: 1.14,
      finisher: 1.16,
      wicketkeeper: 1.04,
      battingAllRounder: 1.08,
      bowlingAllRounder: 1.05,
      fastBowler: 1.18,
      deathBowler: 1.14,
      spinBowler: 0.98,
    },
  },
  RAJ: {
    teamCode: "RAJ",
    iplAlias: "RR",
    personalityCode: "FUTURE_BUILDER",
    title: "RR – The Future Builder",
    ratings: {
      aggression: 6,
      youthPreference: 10,
      starPreference: 5,
      riskTolerance: 7,
      budgetDiscipline: 7,
      versatilityPreference: 8,
      consistencyPreference: 7,
      domesticPreference: 9,
      waitingTendency: 7,
    },
    backupPreference: "VALUE_REPLACEMENT",
    philosophy: [
      "Young emerging players and high-potential talent",
      "Developing fast bowlers and promising spinners",
      "Athletic and versatile squad value",
    ],
    roleEmphasis: {
      opener: 1.1,
      middleOrder: 1.08,
      finisher: 1.06,
      wicketkeeper: 1.06,
      battingAllRounder: 1.12,
      bowlingAllRounder: 1.1,
      fastBowler: 1.12,
      deathBowler: 1.06,
      spinBowler: 1.12,
    },
  },
  DEL: {
    teamCode: "DEL",
    iplAlias: "DC",
    personalityCode: "BALANCED_STRATEGIST",
    title: "DC – The Balanced Strategist",
    ratings: {
      aggression: 6,
      youthPreference: 7,
      starPreference: 6,
      riskTolerance: 5,
      budgetDiscipline: 8,
      versatilityPreference: 8,
      consistencyPreference: 8,
      domesticPreference: 9,
      waitingTendency: 7,
    },
    backupPreference: "CONSERVATIVE_DEPTH",
    philosophy: [
      "Balanced squad composition across all departments",
      "Reliable top-order and adaptable middle-order",
      "Balanced pace and spin combinations",
    ],
    roleEmphasis: {
      opener: 1.08,
      middleOrder: 1.1,
      finisher: 1.1,
      wicketkeeper: 1.08,
      battingAllRounder: 1.1,
      bowlingAllRounder: 1.1,
      fastBowler: 1.08,
      deathBowler: 1.1,
      spinBowler: 1.08,
    },
  },
  PUN: {
    teamCode: "PUN",
    iplAlias: "PBKS",
    personalityCode: "FEARLESS_INVESTOR",
    title: "PBKS – The Fearless Investor",
    ratings: {
      aggression: 9,
      youthPreference: 7,
      starPreference: 8,
      riskTolerance: 9,
      budgetDiscipline: 4,
      versatilityPreference: 6,
      consistencyPreference: 5,
      domesticPreference: 6,
      waitingTendency: 3,
    },
    backupPreference: "ELITE_STAR_HUNT",
    philosophy: [
      "High-upside match-impact specialists",
      "Powerful batters and aggressive all-rounders",
      "Wicket-taking bowlers",
    ],
    roleEmphasis: {
      opener: 1.14,
      middleOrder: 1.1,
      finisher: 1.18,
      wicketkeeper: 1.05,
      battingAllRounder: 1.16,
      bowlingAllRounder: 1.1,
      fastBowler: 1.12,
      deathBowler: 1.12,
      spinBowler: 1.0,
    },
  },
  GUJ: {
    teamCode: "GUJ",
    iplAlias: "GT",
    personalityCode: "EFFICIENCY_SPECIALIST",
    title: "GT – The Efficiency Specialist",
    ratings: {
      aggression: 5,
      youthPreference: 5,
      starPreference: 6,
      riskTolerance: 3,
      budgetDiscipline: 10,
      versatilityPreference: 8,
      consistencyPreference: 10,
      domesticPreference: 7,
      waitingTendency: 8,
    },
    backupPreference: "VALUE_REPLACEMENT",
    philosophy: [
      "Consistent performers and value-for-money picks",
      "Economical and accurate bowlers",
      "Dependable finishers and disciplined batting",
    ],
    roleEmphasis: {
      opener: 1.08,
      middleOrder: 1.1,
      finisher: 1.14,
      wicketkeeper: 1.06,
      battingAllRounder: 1.12,
      bowlingAllRounder: 1.14,
      fastBowler: 1.1,
      deathBowler: 1.12,
      spinBowler: 1.1,
    },
  },
  LKO: {
    teamCode: "LKO",
    iplAlias: "LSG",
    personalityCode: "VERSATILE_PLANNER",
    title: "LSG – The Versatile Planner",
    ratings: {
      aggression: 6,
      youthPreference: 6,
      starPreference: 6,
      riskTolerance: 5,
      budgetDiscipline: 8,
      versatilityPreference: 10,
      consistencyPreference: 8,
      domesticPreference: 6,
      waitingTendency: 6,
    },
    backupPreference: "VERSATILE_SWAP",
    philosophy: [
      "Multi-dimensional players covering multiple roles",
      "Flexible batting combinations and multiple bowling options",
      "Alternative Playing XI combinations",
    ],
    roleEmphasis: {
      opener: 1.06,
      middleOrder: 1.1,
      finisher: 1.12,
      wicketkeeper: 1.08,
      battingAllRounder: 1.2,
      bowlingAllRounder: 1.2,
      fastBowler: 1.08,
      deathBowler: 1.08,
      spinBowler: 1.1,
    },
  },
};

export function normalizeMegaTeamCode(teamId: string): CanonicalMegaTeamCode {
  const upper = String(teamId ?? "").trim().toUpperCase();
  return TEAM_ALIAS_MAP[upper] ?? "DEL";
}

export class MegaAuctionPersonalityEngine {
  static getPersonality(teamId: string): MegaFranchisePersonality {
    const code = normalizeMegaTeamCode(teamId);
    return MEGA_FRANCHISE_PERSONALITIES[code];
  }

  static getAllPersonalities(): MegaFranchisePersonality[] {
    return Object.values(MEGA_FRANCHISE_PERSONALITIES);
  }

  /**
   * Computes soft strategic multipliers (never hard bans) for a franchise personality.
   */
  static getValuationModifiers(teamId: string): {
    aggressionFactor: number;
    youthWeight: number;
    starWeight: number;
    riskMultiplier: number;
    disciplineFactor: number;
    versatilityWeight: number;
    consistencyWeight: number;
  } {
    const { ratings } = this.getPersonality(teamId);
    return {
      aggressionFactor: 0.88 + (ratings.aggression - 5) * 0.03,
      youthWeight: (ratings.youthPreference - 5) * 2.2,
      starWeight: (ratings.starPreference - 5) * 2.4,
      riskMultiplier: 0.92 + (ratings.riskTolerance - 5) * 0.025,
      disciplineFactor: 0.9 + (ratings.budgetDiscipline - 5) * 0.025,
      versatilityWeight: (ratings.versatilityPreference - 5) * 2.1,
      consistencyWeight: (ratings.consistencyPreference - 5) * 2.1,
    };
  }
}
