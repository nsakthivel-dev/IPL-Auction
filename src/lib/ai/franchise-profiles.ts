export type BiddingPersonalityTrait =
  | "aggressive"
  | "conservative"
  | "calculated"
  | "opportunistic"
  | "role-focused"
  | "scarcity-driven"
  | "budget-conscious";

export type SubRole =
  | "opener"
  | "middleOrder"
  | "finisher"
  | "wicketkeeper"
  | "fastBowler"
  | "deathBowler"
  | "spinBowler"
  | "bowlingAllRounder"
  | "battingAllRounder";

export type DisruptorTier = "primary" | "secondary" | "occasional" | "rare";

export interface PersonalityParameters {
  aggression: number; // 1-10
  riskTolerance: number; // 1-10
  pricePressureTendency: number; // 1-10
  patience: number; // 1-10
  targetCommitment: number; // 1-10
  unexpectedBidding: number; // 1-10
}

export interface HungerProfileWeights {
  indianFastBowler: number;
  overseasFastBowler: number;
  deathBowler: number;
  specialistSpinner: number;
  indianTopOrder: number;
  overseasTopOrder: number;
  indianMiddleOrder: number;
  overseasFinisher: number;
  affordableFinisher: number;
  paceAllRounder: number;
  spinAllRounder: number;
  wicketkeeper: number;
}

export interface FranchiseTacticalProfile {
  teamId: string;
  name: string;
  archetype: string;
  personality: BiddingPersonalityTrait[];
  spendingApproach: string;
  entryStyle: "early" | "patient" | "opportunistic";
  delayRangeMs: [number, number];
  disruptorTier: DisruptorTier;
  params: PersonalityParameters;
  hungerWeights: HungerProfileWeights;
  /** Initial tactical preference multipliers (1.0 = neutral, >1.0 = priority, <1.0 = lower) */
  subRoleWeights: Record<SubRole, number>;
  /** Preference multiplier for Indian vs Overseas players */
  indianPreference: number;
  overseasPreference: number;
  /** Max fraction of remaining purse to spend on a single player (0.0 - 1.0) */
  maxSinglePlayerPurseShare: number;
  /** Willingness to engage in bidding wars (0.5 - 1.35) */
  aggressionMultiplier: number;
  tacticalSummary: string;
}

export type RivalryCategory =
  | "indianFastBowler"
  | "overseasFastBowler"
  | "specialistSpinner"
  | "overseasFinisher"
  | "indianTopOrder"
  | "overseasAttackingOpener"
  | "indianPaceAllRounder";

export const RIVALRY_GROUPS: Record<RivalryCategory, string[]> = {
  indianFastBowler: ["CSK", "DC", "LSG", "MI", "PBKS", "RR"],
  overseasFastBowler: ["CSK", "DC", "KKR", "MI"],
  specialistSpinner: ["DC", "RR", "RCB", "SRH"],
  overseasFinisher: ["RR", "KKR", "MI"],
  indianTopOrder: ["DC", "KKR", "LSG"],
  overseasAttackingOpener: ["SRH"],
  indianPaceAllRounder: ["MI", "CSK", "PBKS", "LSG"],
};

export const FRANCHISE_TACTICAL_PROFILES: Record<string, FranchiseTacticalProfile> = {
  CSK: {
    teamId: "CSK",
    name: "Chennai Super Kings",
    archetype: "The Calculated Bowling Hunter",
    personality: ["role-focused", "calculated"],
    spendingApproach: "Patient Bowling-First",
    entryStyle: "patient",
    delayRangeMs: [2800, 5600],
    disruptorTier: "occasional",
    params: {
      aggression: 6,
      riskTolerance: 5,
      pricePressureTendency: 3,
      patience: 9,
      targetCommitment: 9,
      unexpectedBidding: 3,
    },
    hungerWeights: {
      indianFastBowler: 1.5,
      overseasFastBowler: 1.35,
      deathBowler: 1.5,
      specialistSpinner: 0.45,
      indianTopOrder: 0.45,
      overseasTopOrder: 0.4,
      indianMiddleOrder: 1.0,
      overseasFinisher: 1.05,
      affordableFinisher: 1.1,
      paceAllRounder: 1.2,
      spinAllRounder: 0.85,
      wicketkeeper: 0.0,
    },
    subRoleWeights: {
      opener: 0.65,
      middleOrder: 0.95,
      finisher: 1.05,
      wicketkeeper: 0.0,
      fastBowler: 1.45,
      deathBowler: 1.5,
      spinBowler: 0.5,
      bowlingAllRounder: 1.25,
      battingAllRounder: 0.95,
    },
    indianPreference: 1.35,
    overseasPreference: 1.0,
    maxSinglePlayerPurseShare: 0.52,
    aggressionMultiplier: 1.08,
    tacticalSummary:
      "Patient bowling hunter targeting Indian frontline pacers, overseas death bowlers, and pace backups while avoiding wicketkeepers and excess top-order batters.",
  },

  DC: {
    teamId: "DC",
    name: "Delhi Capitals",
    archetype: "The Fearless Competitor",
    personality: ["aggressive", "opportunistic", "scarcity-driven"],
    spendingApproach: "High-Pressure Aggressive",
    entryStyle: "early",
    delayRangeMs: [1800, 4200],
    disruptorTier: "primary",
    params: {
      aggression: 9,
      riskTolerance: 8,
      pricePressureTendency: 10,
      patience: 4,
      targetCommitment: 8,
      unexpectedBidding: 8,
    },
    hungerWeights: {
      indianFastBowler: 1.35,
      overseasFastBowler: 1.5,
      deathBowler: 1.35,
      specialistSpinner: 1.35,
      indianTopOrder: 1.35,
      overseasTopOrder: 0.95,
      indianMiddleOrder: 0.75,
      overseasFinisher: 0.9,
      affordableFinisher: 0.85,
      paceAllRounder: 1.15,
      spinAllRounder: 1.15,
      wicketkeeper: 0.0,
    },
    subRoleWeights: {
      opener: 1.3,
      middleOrder: 0.8,
      finisher: 0.95,
      wicketkeeper: 0.0,
      fastBowler: 1.45,
      deathBowler: 1.35,
      spinBowler: 1.35,
      bowlingAllRounder: 1.15,
      battingAllRounder: 1.1,
    },
    indianPreference: 1.2,
    overseasPreference: 1.25,
    maxSinglePlayerPurseShare: 0.46,
    aggressionMultiplier: 1.26,
    tacticalSummary:
      "Fearless competitor that enters early, challenges rivals for overseas/Indian pacers, wrist-spinners, and Indian top-order batters while protecting its 9 open slots.",
  },

  GT: {
    teamId: "GT",
    name: "Gujarat Titans",
    archetype: "The Patient Bargain Hunter",
    personality: ["conservative", "budget-conscious", "opportunistic"],
    spendingApproach: "Strict Value Discipline",
    entryStyle: "opportunistic",
    delayRangeMs: [3400, 6400],
    disruptorTier: "rare",
    params: {
      aggression: 3,
      riskTolerance: 2,
      pricePressureTendency: 1,
      patience: 10,
      targetCommitment: 7,
      unexpectedBidding: 4,
    },
    hungerWeights: {
      indianFastBowler: 1.1,
      overseasFastBowler: 0.5,
      deathBowler: 0.95,
      specialistSpinner: 0.75,
      indianTopOrder: 0.85,
      overseasTopOrder: 0.45,
      indianMiddleOrder: 1.2,
      overseasFinisher: 0.6,
      affordableFinisher: 1.35,
      paceAllRounder: 1.25,
      spinAllRounder: 1.2,
      wicketkeeper: 0.45,
    },
    subRoleWeights: {
      opener: 0.8,
      middleOrder: 1.2,
      finisher: 1.3,
      wicketkeeper: 0.5,
      fastBowler: 1.1,
      deathBowler: 0.95,
      spinBowler: 0.8,
      bowlingAllRounder: 1.3,
      battingAllRounder: 1.3,
    },
    indianPreference: 1.35,
    overseasPreference: 0.65,
    maxSinglePlayerPurseShare: 0.38,
    aggressionMultiplier: 0.72,
    tacticalSummary:
      "Patient bargain hunter avoiding marquee wars; waits for affordable finishers, versatile domestic depth, and pace backups within strict valuation limits.",
  },

  KKR: {
    teamId: "KKR",
    name: "Kolkata Knight Riders",
    archetype: "The Competitive Disruptor",
    personality: ["aggressive", "opportunistic", "scarcity-driven"],
    spendingApproach: "Bold Disruptive",
    entryStyle: "early",
    delayRangeMs: [1800, 4400],
    disruptorTier: "primary",
    params: {
      aggression: 9,
      riskTolerance: 8,
      pricePressureTendency: 10,
      patience: 4,
      targetCommitment: 8,
      unexpectedBidding: 9,
    },
    hungerWeights: {
      indianFastBowler: 1.2,
      overseasFastBowler: 1.5,
      deathBowler: 1.4,
      specialistSpinner: 0.5,
      indianTopOrder: 1.35,
      overseasTopOrder: 1.2,
      indianMiddleOrder: 1.1,
      overseasFinisher: 1.25,
      affordableFinisher: 0.75,
      paceAllRounder: 1.2,
      spinAllRounder: 1.0,
      wicketkeeper: 0.7,
    },
    subRoleWeights: {
      opener: 1.3,
      middleOrder: 1.1,
      finisher: 0.85,
      wicketkeeper: 0.7,
      fastBowler: 1.45,
      deathBowler: 1.4,
      spinBowler: 0.55,
      bowlingAllRounder: 1.2,
      battingAllRounder: 1.1,
    },
    indianPreference: 1.2,
    overseasPreference: 1.25,
    maxSinglePlayerPurseShare: 0.48,
    aggressionMultiplier: 1.28,
    tacticalSummary:
      "Primary disruptive bidder targeting overseas frontline pacers, Indian top-order batters, and overseas specialists while competing aggressively on rival targets.",
  },

  LSG: {
    teamId: "LSG",
    name: "Lucknow Super Giants",
    archetype: "The Powerful Budget Competitor",
    personality: ["aggressive", "calculated", "scarcity-driven"],
    spendingApproach: "Financially Assertive",
    entryStyle: "early",
    delayRangeMs: [2000, 4600],
    disruptorTier: "secondary",
    params: {
      aggression: 10,
      riskTolerance: 8,
      pricePressureTendency: 8,
      patience: 5,
      targetCommitment: 9,
      unexpectedBidding: 7,
    },
    hungerWeights: {
      indianFastBowler: 1.5,
      overseasFastBowler: 1.1,
      deathBowler: 1.35,
      specialistSpinner: 1.1,
      indianTopOrder: 1.15,
      overseasTopOrder: 0.65,
      indianMiddleOrder: 1.35,
      overseasFinisher: 0.9,
      affordableFinisher: 1.15,
      paceAllRounder: 1.25,
      spinAllRounder: 1.1,
      wicketkeeper: 0.7,
    },
    subRoleWeights: {
      opener: 0.85,
      middleOrder: 1.35,
      finisher: 1.2,
      wicketkeeper: 0.75,
      fastBowler: 1.45,
      deathBowler: 1.35,
      spinBowler: 1.15,
      bowlingAllRounder: 1.25,
      battingAllRounder: 1.05,
    },
    indianPreference: 1.4,
    overseasPreference: 0.85,
    maxSinglePlayerPurseShare: 0.48,
    aggressionMultiplier: 1.25,
    tacticalSummary:
      "Financially assertive competitor targeting Indian frontline pacers, Indian middle-order batters, and pace backups while preserving funds for remaining slots.",
  },

  MI: {
    teamId: "MI",
    name: "Mumbai Indians",
    archetype: "The Calculated Predator",
    personality: ["calculated", "role-focused", "scarcity-driven"],
    spendingApproach: "Strategic Bowling Predator",
    entryStyle: "patient",
    delayRangeMs: [2400, 4800],
    disruptorTier: "secondary",
    params: {
      aggression: 8,
      riskTolerance: 7,
      pricePressureTendency: 8,
      patience: 7,
      targetCommitment: 9,
      unexpectedBidding: 6,
    },
    hungerWeights: {
      indianFastBowler: 1.5,
      overseasFastBowler: 1.5,
      deathBowler: 1.45,
      specialistSpinner: 1.05,
      indianTopOrder: 0.55,
      overseasTopOrder: 0.5,
      indianMiddleOrder: 0.95,
      overseasFinisher: 1.2,
      affordableFinisher: 1.0,
      paceAllRounder: 1.35,
      spinAllRounder: 1.05,
      wicketkeeper: 0.0,
    },
    subRoleWeights: {
      opener: 0.55,
      middleOrder: 0.95,
      finisher: 1.1,
      wicketkeeper: 0.0,
      fastBowler: 1.5,
      deathBowler: 1.45,
      spinBowler: 1.1,
      bowlingAllRounder: 1.35,
      battingAllRounder: 0.9,
    },
    indianPreference: 1.3,
    overseasPreference: 1.15,
    maxSinglePlayerPurseShare: 0.5,
    aggressionMultiplier: 1.18,
    tacticalSummary:
      "Calculated predator concentrated on overseas pace specialists, Indian pace depth, and pace all-rounders while applying calculated pressure on rival bowling targets.",
  },

  PBKS: {
    teamId: "PBKS",
    name: "Punjab Kings",
    archetype: "The Focused Challenger",
    personality: ["role-focused", "calculated", "budget-conscious"],
    spendingApproach: "Requirement-Driven",
    entryStyle: "patient",
    delayRangeMs: [2600, 5200],
    disruptorTier: "occasional",
    params: {
      aggression: 6,
      riskTolerance: 5,
      pricePressureTendency: 5,
      patience: 7,
      targetCommitment: 9,
      unexpectedBidding: 4,
    },
    hungerWeights: {
      indianFastBowler: 1.5,
      overseasFastBowler: 0.95,
      deathBowler: 1.2,
      specialistSpinner: 1.35,
      indianTopOrder: 0.9,
      overseasTopOrder: 0.7,
      indianMiddleOrder: 1.05,
      overseasFinisher: 0.8,
      affordableFinisher: 1.0,
      paceAllRounder: 1.15,
      spinAllRounder: 1.1,
      wicketkeeper: 0.45,
    },
    subRoleWeights: {
      opener: 0.85,
      middleOrder: 1.05,
      finisher: 0.95,
      wicketkeeper: 0.45,
      fastBowler: 1.45,
      deathBowler: 1.2,
      spinBowler: 1.35,
      bowlingAllRounder: 1.15,
      battingAllRounder: 0.85,
    },
    indianPreference: 1.35,
    overseasPreference: 0.85,
    maxSinglePlayerPurseShare: 0.44,
    aggressionMultiplier: 1.0,
    tacticalSummary:
      "Focused challenger prioritizing Indian frontline pacers, a second specialist spinner, and pace backups without sacrificing spinner budget.",
  },

  RR: {
    teamId: "RR",
    name: "Rajasthan Royals",
    archetype: "The Tactical Opportunist",
    personality: ["calculated", "role-focused", "opportunistic"],
    spendingApproach: "Tactical Middle & Finishers",
    entryStyle: "patient",
    delayRangeMs: [2500, 5200],
    disruptorTier: "occasional",
    params: {
      aggression: 6,
      riskTolerance: 6,
      pricePressureTendency: 5,
      patience: 8,
      targetCommitment: 9,
      unexpectedBidding: 7,
    },
    hungerWeights: {
      indianFastBowler: 1.3,
      overseasFastBowler: 1.0,
      deathBowler: 1.2,
      specialistSpinner: 1.1,
      indianTopOrder: 0.45,
      overseasTopOrder: 0.45,
      indianMiddleOrder: 1.15,
      overseasFinisher: 1.5,
      affordableFinisher: 1.25,
      paceAllRounder: 1.1,
      spinAllRounder: 1.05,
      wicketkeeper: 0.0,
    },
    subRoleWeights: {
      opener: 0.45,
      middleOrder: 1.2,
      finisher: 1.5,
      wicketkeeper: 0.0,
      fastBowler: 1.3,
      deathBowler: 1.2,
      spinBowler: 1.1,
      bowlingAllRounder: 1.1,
      battingAllRounder: 1.15,
    },
    indianPreference: 1.2,
    overseasPreference: 1.2,
    maxSinglePlayerPurseShare: 0.48,
    aggressionMultiplier: 1.05,
    tacticalSummary:
      "Tactical opportunist targeting overseas middle-order finishers and Indian pace backups while skipping opening-batter and wicketkeeper wars.",
  },

  RCB: {
    teamId: "RCB",
    name: "Royal Challengers Bengaluru",
    archetype: "The Silent Budget Sniper",
    personality: ["conservative", "calculated", "budget-conscious"],
    spendingApproach: "Late-Entry Selective",
    entryStyle: "opportunistic",
    delayRangeMs: [3400, 6400],
    disruptorTier: "rare",
    params: {
      aggression: 3,
      riskTolerance: 3,
      pricePressureTendency: 2,
      patience: 10,
      targetCommitment: 8,
      unexpectedBidding: 5,
    },
    hungerWeights: {
      indianFastBowler: 1.1,
      overseasFastBowler: 0.5,
      deathBowler: 1.05,
      specialistSpinner: 1.5,
      indianTopOrder: 0.85,
      overseasTopOrder: 0.45,
      indianMiddleOrder: 1.1,
      overseasFinisher: 0.5,
      affordableFinisher: 1.1,
      paceAllRounder: 1.05,
      spinAllRounder: 1.35,
      wicketkeeper: 0.0,
    },
    subRoleWeights: {
      opener: 0.7,
      middleOrder: 1.1,
      finisher: 1.05,
      wicketkeeper: 0.0,
      fastBowler: 1.1,
      deathBowler: 1.05,
      spinBowler: 1.5,
      bowlingAllRounder: 1.2,
      battingAllRounder: 1.1,
    },
    indianPreference: 1.4,
    overseasPreference: 0.55,
    maxSinglePlayerPurseShare: 0.42,
    aggressionMultiplier: 0.82,
    tacticalSummary:
      "Silent budget sniper waiting late to strike on Indian specialist spinners and affordable domestic depth within its ₹14.15 Cr purse.",
  },

  SRH: {
    teamId: "SRH",
    name: "Sunrisers Hyderabad",
    archetype: "The High-Risk Attacker",
    personality: ["aggressive", "opportunistic", "scarcity-driven"],
    spendingApproach: "Explosive Attacking",
    entryStyle: "early",
    delayRangeMs: [1800, 4400],
    disruptorTier: "secondary",
    params: {
      aggression: 9,
      riskTolerance: 9,
      pricePressureTendency: 8,
      patience: 4,
      targetCommitment: 8,
      unexpectedBidding: 9,
    },
    hungerWeights: {
      indianFastBowler: 0.55,
      overseasFastBowler: 0.55,
      deathBowler: 0.7,
      specialistSpinner: 1.5,
      indianTopOrder: 1.15,
      overseasTopOrder: 1.5,
      indianMiddleOrder: 1.15,
      overseasFinisher: 1.35,
      affordableFinisher: 1.15,
      paceAllRounder: 0.85,
      spinAllRounder: 1.35,
      wicketkeeper: 0.0,
    },
    subRoleWeights: {
      opener: 1.5,
      middleOrder: 1.2,
      finisher: 1.3,
      wicketkeeper: 0.0,
      fastBowler: 0.55,
      deathBowler: 0.7,
      spinBowler: 1.5,
      bowlingAllRounder: 1.15,
      battingAllRounder: 1.25,
    },
    indianPreference: 1.15,
    overseasPreference: 1.3,
    maxSinglePlayerPurseShare: 0.5,
    aggressionMultiplier: 1.26,
    tacticalSummary:
      "High-risk attacker pursuing explosive overseas openers, power hitters, and specialist spinners while avoiding unnecessary frontline pacers and wicketkeepers.",
  },
};
