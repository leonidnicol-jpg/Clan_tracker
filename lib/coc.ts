// Minimal client for the official Clash of Clans API.
// Docs: https://developer.clashofclans.com

const BASE = process.env.COC_API_BASE ?? "https://api.clashofclans.com/v1";

export class CocApiError extends Error {
  constructor(
    public status: number,
    public reason: string,
    message: string,
  ) {
    super(message);
  }
}

async function get<T>(path: string): Promise<T> {
  const token = process.env.COC_API_TOKEN;
  if (!token) throw new CocApiError(0, "noToken", "COC_API_TOKEN is not set in .env.local");

  const res = await fetch(BASE + path, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    cache: "no-store",
  });
  if (res.ok) return (await res.json()) as T;

  let reason = "unknown";
  let message = `Clash of Clans API returned ${res.status}`;
  try {
    const body = (await res.json()) as { reason?: string; message?: string };
    reason = body.reason ?? reason;
    if (body.message) message = body.message;
  } catch {}
  if (res.status === 403 && reason === "accessDenied.invalidIp") {
    message = "API key is not allowed from this IP. Create a key for this server's public IP.";
  }
  throw new CocApiError(res.status, reason, message);
}

const enc = (tag: string) => encodeURIComponent(tag);

// ---- Types (only the fields we use) ----

export interface ApiIconUrls {
  tiny?: string;
  small?: string;
  medium?: string;
  large?: string;
}

export interface ApiLeague {
  name: string;
  iconUrls?: ApiIconUrls;
}

export interface ApiClanMember {
  tag: string;
  name: string;
  role?: string; // "leader" | "coLeader" | "admin" (elder) | "member"
  expLevel?: number;
  townHallLevel?: number;
  trophies?: number;
  builderBaseTrophies?: number;
  league?: ApiLeague;
  clanRank?: number;
  donations?: number;
  donationsReceived?: number;
}

export interface ApiClan {
  tag: string;
  name: string;
  type?: string;
  description?: string;
  location?: { name: string; countryCode?: string };
  chatLanguage?: { name: string };
  clanLevel: number;
  clanPoints?: number;
  clanCapitalPoints?: number;
  members: number;
  badgeUrls?: ApiIconUrls;
  requiredTrophies?: number;
  requiredTownhallLevel?: number;
  warFrequency?: string;
  warWinStreak?: number;
  warWins?: number;
  warTies?: number;
  warLosses?: number;
  isWarLogPublic?: boolean;
  warLeague?: { name: string };
  capitalLeague?: { name: string };
  clanCapital?: { capitalHallLevel?: number };
  labels?: { name: string; iconUrls?: ApiIconUrls }[];
  memberList?: ApiClanMember[];
}

export interface ApiAttack {
  attackerTag: string;
  defenderTag: string;
  stars: number;
  destructionPercentage: number;
  order?: number;
  duration?: number;
}

export interface ApiWarMember {
  tag: string;
  name: string;
  townhallLevel?: number;
  mapPosition?: number;
  attacks?: ApiAttack[];
  opponentAttacks?: number;
}

export interface ApiWarClan {
  tag: string;
  name: string;
  clanLevel?: number;
  badgeUrls?: ApiIconUrls;
  attacks?: number;
  stars: number;
  destructionPercentage: number;
  members?: ApiWarMember[];
}

export interface ApiWar {
  state: "notInWar" | "preparation" | "inWar" | "warEnded";
  teamSize?: number;
  attacksPerMember?: number;
  preparationStartTime?: string;
  startTime?: string;
  endTime?: string;
  clan: ApiWarClan;
  opponent: ApiWarClan;
}

export interface ApiLeagueGroup {
  state: "preparation" | "inWar" | "ended" | "notInWar";
  season: string;
  rounds: { warTags: string[] }[];
}

export interface ApiRaidSeason {
  state: "ongoing" | "ended";
  startTime: string;
  endTime: string;
  capitalTotalLoot?: number;
  raidsCompleted?: number;
  totalAttacks?: number;
  enemyDistrictsDestroyed?: number;
  offensiveReward?: number;
  defensiveReward?: number;
  members?: {
    tag: string;
    name: string;
    attacks: number;
    attackLimit: number;
    bonusAttackLimit: number;
    capitalResourcesLooted: number;
  }[];
}

// ---- Endpoints ----

export const getClan = (tag: string) => get<ApiClan>(`/clans/${enc(tag)}`);

export const getCurrentWar = (tag: string) => get<ApiWar>(`/clans/${enc(tag)}/currentwar`);

export const getLeagueGroup = (tag: string) =>
  get<ApiLeagueGroup>(`/clans/${enc(tag)}/currentwar/leaguegroup`);

export const getCwlWar = (warTag: string) =>
  get<ApiWar>(`/clanwarleagues/wars/${enc(warTag)}`);

export const getRaidSeasons = (tag: string, limit: number) =>
  get<{ items: ApiRaidSeason[] }>(`/clans/${enc(tag)}/capitalraidseasons?limit=${limit}`);

/** API times look like "20261127T120000.000Z"; convert to ISO so strings sort correctly. */
export function apiTime(t: string | undefined): string | null {
  if (!t) return null;
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})\.(\d{3})Z$/.exec(t);
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.${m[7]}Z` : null;
}
