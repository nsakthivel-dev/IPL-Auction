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

export interface FranchiseTacticalProfile {
  teamId: string;
  name: string;
  personality: BiddingPersonalityTrait[];
  spendingApproach: string;
  entryStyle: "early" | "patient" | "opportunistic";
  delayRangeMs: [number, number];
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

export const FRANCHISE_TACTICAL_PROFILES: Record<string, FranchiseTacticalProfile> = {
  CSK: {
    teamId: "CSK",
    name: "Chennai Super Kings",
    personality: ["role-focused", "calculated", "aggressive"],
    spendingApproach: "Selective Aggressive",
    entryStyle: "patient",
    delayRangeMs: [2400, 5200],
    subRoleWeights: {
      opener: 0.75,
      middleOrder: 0.9,
      finisher: 0.95,
      wicketkeeper: 0.85,
      fastBowler: 1.4,
      deathBowler: 1.45,
      spinBowler: 1.3,
      bowlingAllRounder: 1.35,
      battingAllRounder: 0.95,
    },
    indianPreference: 1.35,
    overseasPreference: 0.95,
    maxSinglePlayerPurseShare: 0.55,
    aggressionMultiplier: 1.2,
    tacticalSummary:
      "Prioritize Indian fast bowlers, death-over specialists, spin depth, and bowling all-rounders while avoiding top-order batter wars.",
  },
  MI: {
    teamId: "MI",
    name: "Mumbai Indians",
    personality: ["calculated", "role-focused", "scarcity-driven"],
    spendingApproach: "Domestic-First Strategic",
    entryStyle: "early",
    delayRangeMs: [2200, 4800],
    subRoleWeights: {
      opener: 0.8,
      middleOrder: 1.2,
      finisher: 1.05,
      wicketkeeper: 1.15,
      fastBowler: 1.4,
      deathBowler: 1.35,
      spinBowler: 1.3,
      bowlingAllRounder: 1.25,
      battingAllRounder: 0.95,
    },
    indianPreference: 1.35,
    overseasPreference: 0.85,
    maxSinglePlayerPurseShare: 0.5,
    aggressionMultiplier: 1.12,
    tacticalSummary:
      "Target Indian fast-bowling depth, domestic spin, middle-order batters, and backup wicketkeepers while staying selective on overseas picks.",
  },
  RCB: {
    teamId: "RCB",
    name: "Royal Challengers Bengaluru",
    personality: ["conservative", "calculated", "budget-conscious"],
    spendingApproach: "Calculated & Conservative",
    entryStyle: "opportunistic",
    delayRangeMs: [3200, 6200],
    subRoleWeights: {
      opener: 0.75,
      middleOrder: 1.25,
      finisher: 1.15,
      wicketkeeper: 0.9,
      fastBowler: 1.3,
      deathBowler: 1.35,
      spinBowler: 1.2,
      bowlingAllRounder: 1.15,
      battingAllRounder: 1.15,
    },
    indianPreference: 1.3,
    overseasPreference: 0.75,
    maxSinglePlayerPurseShare: 0.42,
    aggressionMultiplier: 0.85,
    tacticalSummary:
      "Preserve limited purse and single overseas slot; target affordable Indian pace backups, death bowlers, and multi-utility middle-order options.",
  },
  KKR: {
    teamId: "KKR",
    name: "Kolkata Knight Riders",
    personality: ["aggressive", "role-focused", "calculated"],
    spendingApproach: "Balanced Purse Deployment",
    entryStyle: "early",
    delayRangeMs: [2000, 4600],
    subRoleWeights: {
      opener: 1.1,
      middleOrder: 1.25,
      finisher: 1.15,
      wicketkeeper: 1.25,
      fastBowler: 1.35,
      deathBowler: 1.35,
      spinBowler: 1.25,
      bowlingAllRounder: 1.15,
      battingAllRounder: 1.05,
    },
    indianPreference: 1.35,
    overseasPreference: 0.85,
    maxSinglePlayerPurseShare: 0.48,
    aggressionMultiplier: 1.18,
    tacticalSummary:
      "Deploy large purse for quality Indian batting depth, Indian pacers, death-over options, and wicketkeeping backup rather than overseas stars.",
  },
  SRH: {
    teamId: "SRH",
    name: "Sunrisers Hyderabad",
    personality: ["aggressive", "opportunistic", "scarcity-driven"],
    spendingApproach: "Attacking Balance",
    entryStyle: "early",
    delayRangeMs: [2100, 5000],
    subRoleWeights: {
      opener: 1.35,
      middleOrder: 1.2,
      finisher: 1.1,
      wicketkeeper: 0.85,
      fastBowler: 1.3,
      deathBowler: 1.2,
      spinBowler: 1.15,
      bowlingAllRounder: 1.25,
      battingAllRounder: 1.1,
    },
    indianPreference: 1.2,
    overseasPreference: 1.15,
    maxSinglePlayerPurseShare: 0.52,
    aggressionMultiplier: 1.22,
    tacticalSummary:
      "Pursue attacking top-order batting alternatives and Indian batting/bowling depth while avoiding overspend on covered roles.",
  },
  DC: {
    teamId: "DC",
    name: "Delhi Capitals",
    personality: ["calculated", "role-focused", "budget-conscious"],
    spendingApproach: "Multi-Role Depth",
    entryStyle: "patient",
    delayRangeMs: [2600, 5600],
    subRoleWeights: {
      opener: 1.25,
      middleOrder: 1.15,
      finisher: 1.25,
      wicketkeeper: 1.15,
      fastBowler: 1.3,
      deathBowler: 1.2,
      spinBowler: 1.15,
      bowlingAllRounder: 1.1,
      battingAllRounder: 1.1,
    },
    indianPreference: 1.25,
    overseasPreference: 1.05,
    maxSinglePlayerPurseShare: 0.45,
    aggressionMultiplier: 1.08,
    tacticalSummary:
      "Build depth across Indian top-order, finishers, fast bowling, and spin backups without concentrating purse on a single marquee buy.",
  },
  PBKS: {
    teamId: "PBKS",
    name: "Punjab Kings",
    personality: ["opportunistic", "budget-conscious", "calculated"],
    spendingApproach: "Value-for-Money",
    entryStyle: "opportunistic",
    delayRangeMs: [2800, 6000],
    subRoleWeights: {
      opener: 0.85,
      middleOrder: 1.3,
      finisher: 1.15,
      wicketkeeper: 1.2,
      fastBowler: 1.25,
      deathBowler: 1.15,
      spinBowler: 1.2,
      bowlingAllRounder: 1.25,
      battingAllRounder: 1.25,
    },
    indianPreference: 1.25,
    overseasPreference: 0.85,
    maxSinglePlayerPurseShare: 0.42,
    aggressionMultiplier: 0.95,
    tacticalSummary:
      "Identify undervalued multi-role utility players, Indian middle-order batters, and pace backups while protecting funds for remaining slots.",
  },
  RR: {
    teamId: "RR",
    name: "Rajasthan Royals",
    personality: ["calculated", "role-focused", "opportunistic"],
    spendingApproach: "Core-Protective",
    entryStyle: "patient",
    delayRangeMs: [2600, 5400],
    subRoleWeights: {
      opener: 0.65,
      middleOrder: 1.35,
      finisher: 1.4,
      wicketkeeper: 1.2,
      fastBowler: 1.25,
      deathBowler: 1.2,
      spinBowler: 1.0,
      bowlingAllRounder: 1.15,
      battingAllRounder: 1.15,
    },
    indianPreference: 1.25,
    overseasPreference: 1.05,
    maxSinglePlayerPurseShare: 0.46,
    aggressionMultiplier: 1.02,
    tacticalSummary:
      "Skip opening-batter wars; focus on Indian middle-order finishers, pace backups, wicketkeeping depth, and targeted overseas specialists.",
  },
  GT: {
    teamId: "GT",
    name: "Gujarat Titans",
    personality: ["conservative", "budget-conscious", "opportunistic"],
    spendingApproach: "Ultra-Conservative",
    entryStyle: "opportunistic",
    delayRangeMs: [3400, 6500],
    subRoleWeights: {
      opener: 0.8,
      middleOrder: 1.25,
      finisher: 1.15,
      wicketkeeper: 1.0,
      fastBowler: 1.2,
      deathBowler: 1.1,
      spinBowler: 1.1,
      bowlingAllRounder: 1.3,
      battingAllRounder: 1.3,
    },
    indianPreference: 1.35,
    overseasPreference: 0.75,
    maxSinglePlayerPurseShare: 0.4,
    aggressionMultiplier: 0.78,
    tacticalSummary:
      "Protect ₹8.75 Cr purse for 3 open slots; target affordable Indian batting/bowling backups and multi-role utility players.",
  },
  LSG: {
    teamId: "LSG",
    name: "Lucknow Super Giants",
    personality: ["aggressive", "calculated", "scarcity-driven"],
    spendingApproach: "Strategic Purse Leader",
    entryStyle: "early",
    delayRangeMs: [2000, 4800],
    subRoleWeights: {
      opener: 0.9,
      middleOrder: 1.3,
      finisher: 1.25,
      wicketkeeper: 1.15,
      fastBowler: 1.4,
      deathBowler: 1.35,
      spinBowler: 1.25,
      bowlingAllRounder: 1.15,
      battingAllRounder: 1.1,
    },
    indianPreference: 1.35,
    overseasPreference: 0.95,
    maxSinglePlayerPurseShare: 0.48,
    aggressionMultiplier: 1.2,
    tacticalSummary:
      "Leverage league-high ₹47.45 Cr purse for premium Indian fast bowlers, middle-order batters, finishers, and spin backups across rounds.",
  },
};
