import type { Franchise } from "./types";

export interface TeamIdentityConfig {
  internalId: string;
  legacyCode: string;
  code: string;
  name: string;
  slug: string;
  logoPath: string;
}

export const TEAM_IDENTITIES: TeamIdentityConfig[] = [
  {
    internalId: "CSK",
    legacyCode: "CSK",
    code: "CHE",
    name: "Chennai Thunder",
    slug: "chennai-thunder",
    logoPath: "/assets/new logo/CT.png",
  },
  {
    internalId: "MI",
    legacyCode: "MI",
    code: "MUM",
    name: "Mumbai Phoenix",
    slug: "mumbai-phoenix",
    logoPath: "/assets/new logo/MP.png",
  },
  {
    internalId: "RCB",
    legacyCode: "RCB",
    code: "BLR",
    name: "Bengaluru Vipers",
    slug: "bengaluru-vipers",
    logoPath: "/assets/new logo/BV.png",
  },
  {
    internalId: "KKR",
    legacyCode: "KKR",
    code: "KOL",
    name: "Kolkata Eclipse",
    slug: "kolkata-eclipse",
    logoPath: "/assets/new logo/KE.png",
  },
  {
    internalId: "SRH",
    legacyCode: "SRH",
    code: "HYD",
    name: "Hyderabad Falcons",
    slug: "hyderabad-falcons",
    logoPath: "/assets/new logo/FH.png",
  },
  {
    internalId: "RR",
    legacyCode: "RR",
    code: "RAJ",
    name: "Rajasthan Dunes",
    slug: "rajasthan-dunes",
    logoPath: "/assets/new logo/RD.png",
  },
  {
    internalId: "DC",
    legacyCode: "DC",
    code: "DEL",
    name: "Delhi Dynamos",
    slug: "delhi-dynamos",
    logoPath: "/assets/new logo/DD.png",
  },
  {
    internalId: "PBKS",
    legacyCode: "PBKS",
    code: "PUN",
    name: "Punjab Panthers",
    slug: "punjab-panthers",
    logoPath: "/assets/new logo/PP.png",
  },
  {
    internalId: "GT",
    legacyCode: "GT",
    code: "GUJ",
    name: "Gujarat Guardians",
    slug: "gujarat-guardians",
    logoPath: "/assets/new logo/GG.png",
  },
  {
    internalId: "LSG",
    legacyCode: "LSG",
    code: "LKO",
    name: "Lucknow Leopards",
    slug: "lucknow-leopards",
    logoPath: "/assets/new logo/LL.png",
  },
];

export const LEGACY_CODE_TO_NEW_CODE: Record<string, string> = Object.fromEntries(
  TEAM_IDENTITIES.map((t) => [t.legacyCode, t.code])
);

export const NEW_CODE_TO_LEGACY_CODE: Record<string, string> = Object.fromEntries(
  TEAM_IDENTITIES.map((t) => [t.code, t.legacyCode])
);

export const TEAM_BY_CODE: Record<string, TeamIdentityConfig> = Object.fromEntries(
  TEAM_IDENTITIES.map((t) => [t.code, t])
);

/**
 * Normalizes any legacy or current franchise short code (e.g. "CSK" -> "CHE")
 * while leaving valid new codes unchanged.
 */
export function normalizeTeamCode(code: string): string {
  const upper = code.trim().toUpperCase();
  return LEGACY_CODE_TO_NEW_CODE[upper] ?? upper;
}

/**
 * Applies the current rebranded team name, shortName, slug, and logoPath
 * onto a Franchise object (including hydrated legacy snapshots).
 */
export function applyTeamBranding(franchise: Franchise): Franchise {
  const code = normalizeTeamCode(franchise.shortName || franchise.id);
  const config = TEAM_BY_CODE[code];
  if (!config) return franchise;
  return {
    ...franchise,
    id: config.internalId,
    name: config.name,
    shortName: config.code,
    slug: config.slug,
    logoPath: config.logoPath,
    logoDarkPath: config.logoPath,
    owner: null,
  };
}
