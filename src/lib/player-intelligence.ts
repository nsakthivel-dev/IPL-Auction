import correctedIntel from "../../IPL_498_Player_Intelligence_Corrected.json";
import megaIntel from "../../data/mega-player-intelligence.json";

export interface PlayerIntelligenceRecord {
  playerId: string;
  playerName: string;
  role: string;
  nationality: string;
  battingStyle: string | null;
  bowlingStyle: string | null;
  ovr: number;
  ratingConfidence: "High" | "Medium" | "Low";
  primaryTrait: string;
  secondaryTrait: string;
  weakness: string;
  traitConfidence: "High" | "Medium" | "Low";
  traitEvidence: string;
  gameplayImpact: string;
  poolType?: string;
  evidenceRecord?: {
    player_id: string;
    primary_trait: string;
    secondary_trait: string;
    weakness: string;
    evidence_summary: string;
    evidence_source: string;
    evidence_type: string;
    confidence_level: string;
    last_verified_at: string;
  };
  careerStats?: {
    iplMatches: number;
    iplRuns: number;
    iplStrikeRate: number | null;
    t20iMatches: number;
    t20iRuns: number;
    t20iStrikeRate: number | null;
    dataSource: string;
  };
}

const BASE_RECORDS: Record<string, PlayerIntelligenceRecord> =
  ((correctedIntel as unknown as { records?: Record<string, PlayerIntelligenceRecord> })?.records) || {};

const MEGA_RECORDS: Record<string, PlayerIntelligenceRecord> =
  ((megaIntel as unknown as { records?: Record<string, PlayerIntelligenceRecord> })?.records) || {};

const RECORDS: Record<string, PlayerIntelligenceRecord> = {
  ...MEGA_RECORDS,
  ...BASE_RECORDS,
};

function normalizeLookupName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const RECORDS_BY_NAME: Record<string, PlayerIntelligenceRecord> = {};
for (const rec of Object.values(RECORDS)) {
  if (rec?.playerName) {
    const key = normalizeLookupName(rec.playerName);
    if (!RECORDS_BY_NAME[key]) {
      RECORDS_BY_NAME[key] = rec;
    }
  }
}

export function getPlayerIntelligence(
  playerId?: string | null,
  playerNameFallback?: string | null
): PlayerIntelligenceRecord | null {
  if (playerId && RECORDS[playerId]) {
    return RECORDS[playerId];
  }
  if (playerId) {
    const stripped = playerId.replace(/^legend-/, "");
    if (RECORDS[stripped]) return RECORDS[stripped];
    const byIdName = RECORDS_BY_NAME[normalizeLookupName(stripped)];
    if (byIdName) return byIdName;
  }
  if (playerNameFallback) {
    const byName = RECORDS_BY_NAME[normalizeLookupName(playerNameFallback)];
    if (byName) return byName;
  }
  return null;
}

export type CardRarityTier = "Legendary" | "Epic" | "Rare" | "Uncommon" | "Common";

export interface CardRarityTheme {
  tier: CardRarityTier;
  borderClass: string;
  bgClass: string;
  glowClass: string;
  badgeClass: string;
  accentHex: string;
}

const RARITY_THEMES: Record<CardRarityTier, CardRarityTheme> = {
  Legendary: {
    tier: "Legendary",
    borderClass: "border-amber-400/70",
    bgClass: "from-[#171a26] via-[#121622] to-[#0b0e16]",
    glowClass: "shadow-[0_18px_45px_-12px_rgba(232,168,56,0.28)]",
    badgeClass: "border-amber-400/50 bg-amber-400/15 text-amber-300",
    accentHex: "#e8a838",
  },
  Epic: {
    tier: "Epic",
    borderClass: "border-indigo-400/60",
    bgClass: "from-[#141827] via-[#101420] to-[#0a0d15]",
    glowClass: "shadow-[0_18px_45px_-12px_rgba(99,102,241,0.24)]",
    badgeClass: "border-indigo-400/50 bg-indigo-500/15 text-indigo-300",
    accentHex: "#818cf8",
  },
  Rare: {
    tier: "Rare",
    borderClass: "border-sky-400/55",
    bgClass: "from-[#121824] via-[#0f141e] to-[#0a0d14]",
    glowClass: "shadow-[0_18px_42px_-12px_rgba(56,189,248,0.22)]",
    badgeClass: "border-sky-400/45 bg-sky-500/15 text-sky-300",
    accentHex: "#38bdf8",
  },
  Uncommon: {
    tier: "Uncommon",
    borderClass: "border-emerald-400/45",
    bgClass: "from-[#111920] via-[#0e141a] to-[#090d12]",
    glowClass: "shadow-[0_16px_38px_-12px_rgba(16,185,129,0.18)]",
    badgeClass: "border-emerald-400/40 bg-emerald-500/15 text-emerald-300",
    accentHex: "#34d399",
  },
  Common: {
    tier: "Common",
    borderClass: "border-slate-600/60",
    bgClass: "from-[#14171f] via-[#10131a] to-[#0b0d12]",
    glowClass: "shadow-[0_14px_34px_-12px_rgba(15,23,42,0.75)]",
    badgeClass: "border-slate-500/40 bg-slate-700/30 text-slate-300",
    accentHex: "#94a3b8",
  },
};

export function getCardRarity(ovr?: number | null): CardRarityTheme {
  if (typeof ovr !== "number" || !Number.isFinite(ovr)) return RARITY_THEMES.Common;
  if (ovr >= 90) return RARITY_THEMES.Legendary;
  if (ovr >= 84) return RARITY_THEMES.Epic;
  if (ovr >= 76) return RARITY_THEMES.Rare;
  if (ovr >= 66) return RARITY_THEMES.Uncommon;
  return RARITY_THEMES.Common;
}

const PRIMARY_EXPLANATIONS: Record<string, string> = {
  "Explosive Opener": "Attacks new-ball pace inside the Powerplay to force early boundaries.",
  "Powerplay Batter": "Proactive scoring option against seam and swing in overs 1–6.",
  "Aggressive Top-Order Batter": "Applies early scoreboard pressure from No. 1–3 with fluent strokeplay.",
  "Innings Builder": "Anchors partnerships with high-percentage shots before accelerating.",
  "Middle-Order Stabilizer": "Absorbs pressure after early wickets and controls middle-overs tempo.",
  "Death-Over Finisher": "Thrives in overs 16–20, clearing boundaries under high-pressure chases.",
  "Chase Specialist": "Paces second-innings targets intelligently across changing run rates.",
  "Power Hitter": "Generates high bat speed to clear ropes against both pace and spin.",
  "Strike Rotator": "Finds gaps consistently to minimize dot balls and rotate strike.",
  "Spin-Dominant Batter": "Reads turn early and scores fluently against slow bowling.",
  "Pace-Dominant Batter": "Handles high-velocity pace cleanly with crisp back-foot and front-foot shots.",
  "360-Degree Shot-Maker": "Accesses scoring angles behind square and manipulates field settings.",
  "Left-Hand Matchup Batter": "Disrupts right-arm off-spin and leg-spin lines with left-hand angles.",
  "Counterattacking Batter": "Shifts momentum quickly with bold strokeplay when opponents are on top.",
  "Explosive Opening Keeper": "Pairs agile wicketkeeping with aggressive Powerplay boundary hitting.",
  "Powerplay Keeper-Batter": "Combines glovework reliability with brisk early-over strokeplay.",
  "Middle-Order Keeper-Batter": "Provides dependable keeping alongside adaptable middle-order batting.",
  "Death-Over Finishing Keeper": "Combines wicketkeeping with late-innings boundary striking.",
  "Safe Hands Specialist": "Dependable wicketkeeper providing lower-middle order support.",
  "Wicket-Taking Leg Spinner": "Attacks middle-order batters with flight, drift, and sharp turn.",
  "Mystery Spinner": "Deceives batters with disguised finger/wrist variations.",
  "Powerplay Swing Bowler": "Generates early lateral movement with the new ball in overs 1–6.",
  "Death-Over Yorker Specialist": "Executes accurate blockhole yorkers under pressure at the death.",
  "Middle-Over Controller": "Maintains disciplined lines and lengths to choke scoring in overs 7–15.",
  "Seam Movement Specialist": "Hits an upright seam for movement and awkward bounce.",
  "Left-Arm Angle Seamer": "Uses natural left-arm across-the-batter angles to challenge right-handers.",
  "Express Pace Bowler": "Attacks batters with high-velocity pace and steep bounce.",
  "Slower-Ball Deceiver": "Disguises pace-off cutters and back-of-the-hand variations effectively.",
  "Economical Finger Spinner": "Controls run rates with stump-to-stump accuracy and subtle pace changes.",
  "Attacking Wrist Spinner": "Flights the ball with sharp wrist-spin turn to force false strokes.",
  "New-Ball Strike Bowler": "Hunts early top-order breakthroughs with pace and movement.",
  "All-Round Match Winner": "Impacts matches across both batting and bowling phases.",
  "Power-Hitting Seam All-Rounder": "Combines heavy middle-to-death hitting with useful seam overs.",
  "Spin-Bowling All-Rounder": "Balances middle-over spin control with adaptable batting depth.",
  "Bowling-First Seam All-Rounder": "Leads with seam-bowling overs while contributing lower-order runs.",
  "Batting-First All-Rounder": "Contributes primarily with top/middle-order batting plus support overs.",
  "Finishing All-Rounder": "Provides late-innings boundary power alongside situational bowling.",
  "Economical Spin All-Rounder": "Restricts scoring through middle overs and rotates strike cleanly.",
  "Middle-Order Utility All-Rounder": "Offers flexible balance across batting and support bowling roles.",
  "Athletic Boundary Fielder": "Saves crucial runs in the outfield and adds dynamic energy.",
  "Powerplay Aggressor": "Attacks inside the first six overs to maximize Powerplay scoring.",
  "Middle-Over Enforcer": "Accelerates scoring through overs 7–15 and disrupts spin bowling.",
  "Middle-Over Anchor": "Stabilizes the innings in the middle overs while rotating strike reliably.",
  "Variations Specialist": "Uses subtle changes of pace, carrom balls, and angles to outfox batters.",
  "Swing Specialist": "Generates sharp lateral air movement to trouble top-order batters.",
  "Defensive Off Spinner": "Chokes runs with tight off-spin lines and subtle drift.",
  "Elegant Stroke Maker": "Times the ball cleanly through gaps with classical shot selection.",
  "Strike Rotation Specialist": "Keeps the scoreboard moving with low dot-ball percentage.",
  "Strong Against Spin": "Reads turn off the pitch early and scores fluently against spinners.",
  "Explosive Power Hitter": "Generates immense bat speed to clear boundaries consistently.",
  "Pull Shot Dominator": "Punishes short-pitched pace bowling with authoritative pull and hook shots.",
  "Powerplay Enforcer": "Dominates Powerplay attacks with powerful straight and leg-side hitting, then accelerates once set.",
};

const SECONDARY_EXPLANATIONS: Record<string, string> = {
  "Strong Leg-Side Hitting": "Targets mid-wicket and square leg boundaries cleanly.",
  "Cover-Drive Specialist": "Times full deliveries outside off fluently through the covers.",
  "Strong Off-Side Hitting": "Finds gaps consistently through point, cover, and extra cover.",
  "Pull-Shot Specialist": "Punishes short and back-of-a-length deliveries into the leg side.",
  "Excellent Against Spin": "Reads length early and scores comfortably against turning deliveries.",
  "Excellent Against Fast Bowling": "Handles high-pace bowling with composure and quick bat speed.",
  "Yorker Hitter": "Capable of digging out or lofting full yorker-length balls at the death.",
  "Short-Ball Attacker": "Takes on short-pitched bowling proactively with pulls and hooks.",
  "Late-Innings Acceleration": "Raises scoring tempo sharply in the final four to five overs.",
  "Consistent Strike Rotation": "Works singles and twos reliably to prevent pressure build-up.",
  "Strong Back-Foot Play": "Adjusts quickly onto the back foot against rising deliveries.",
  "Swing Bowling": "Generates lateral air movement with the new or semi-new ball.",
  "Accurate Yorker Execution": "Maintains control when aiming for the base of the stumps.",
  "Effective Slower Balls": "Varies pace subtly to disrupt batter timing in middle and death overs.",
  "Leg-Break Variation": "Adds turning leg-break options to challenge set batters.",
  "Googly Specialist": "Disguises the wrong-un effectively to beat batters expecting turn away.",
  "Excellent Catching": "Reliable under high catches and sharp chances behind or inside the ring.",
  "Athletic Ground Fielding": "Covers ground quickly to cut off boundaries and convert half-chances.",
  "Lower-Order Pinch Hitting": "Capable of quick boundary cameos in the lower order.",
  "Powerplay Containment": "Keeps scoring quiet inside the first six overs.",
  "Powerplay Pinch Hitting": "Provides aggressive boundary intent inside fielding restrictions.",
  "Left-Arm Angle Variation": "Creates awkward angles across right-handed batters.",
  "Stump-to-Stump Accuracy": "Targets the stumps relentlessly to punish any miss.",
  "Safe Glovework": "Clean, dependable wicketkeeping against both pace and spin.",
  "Four-Hitting Specialist": "Finds boundary ropes cleanly with crisp timing and placement.",
  "Powerplay Wicket Taker": "Strikes early with the new ball to remove top-order batters.",
  "Economy Control": "Maintains tight scoring rates even against set batters.",
  "Strong Against Spin": "Reads turn early and scores comfortably against slow bowling.",
  "Strong Against Pace": "Handles high-velocity fast bowling with assured footwork.",
  "Off-Side Stroke Maker": "Pierces cover and point gaps fluently against pace and spin.",
  "Defensive Technique": "Protects the wicket with solid judgment against quality bowling.",
  "Pressure Handling": "Maintains composure and executes under high-stakes match pressure.",
  "Athletic Fielder": "Saves boundaries and converts sharp chances in the ring and outfield.",
  "Middle-Over Enforcer": "Controls tempo and builds pressure through the middle phase.",
  "Powerplay Aggressor": "Scores rapidly inside Powerplay fielding restrictions.",
  "Explosive Power Hitter": "Clears boundaries effortlessly in high-tempo phases.",
  "Pressure Performer": "Counter-attacks decisively when the bowling side builds dot-ball or wicket pressure.",
  "Spin-Sweeper": "Uses authoritative sweep shots to disrupt spin bowlers and find leg-side boundaries.",
  "Middle-Over Controller": "Controls middle overs with calm defence, strike rotation, and calculated boundary selection.",
};

export function getTraitExplanation(
  traitName: string | undefined | null,
  kind: "primary" | "secondary" | "weakness"
): string {
  if (!traitName) return "Not available.";
  if (kind === "primary") {
    return PRIMARY_EXPLANATIONS[traitName] || "Verified primary tactical strength.";
  }
  if (kind === "secondary") {
    return SECONDARY_EXPLANATIONS[traitName] || "Verified supporting tactical skill.";
  }
  if (traitName === "No Clearly Established Weakness") {
    return "Insufficient verified IPL/T20I match evidence to establish a specific weakness.";
  }
  return `Elevated scoring pressure or dismissal risk when opponents target ${traitName.toLowerCase()}.`;
}

const COUNTRY_FLAGS: Record<string, string> = {
  India: "🇮🇳",
  Australia: "🇦🇺",
  England: "🏴󠁧󠁢󠁥󠁮󠁧󠁿",
  "South Africa": "🇿🇦",
  "New Zealand": "🇳🇿",
  "West Indies": "🌴",
  Pakistan: "🇵🇰",
  "Sri Lanka": "🇱🇰",
  Afghanistan: "🇦🇫",
  Bangladesh: "🇧🇩",
  Ireland: "🇮🇪",
  Zimbabwe: "🇿🇼",
  Namibia: "🇳🇦",
  Netherlands: "🇳🇱",
  Scotland: "🏴󠁧󠁢󠁳󠁣󠁴󠁿",
  USA: "🇺🇸",
  UAE: "🇦🇪",
  Nepal: "🇳🇵",
  Singapore: "🇸🇬",
};

export function getCountryFlag(country?: string | null): string {
  if (!country) return "🏏";
  return COUNTRY_FLAGS[country] || "🏏";
}
