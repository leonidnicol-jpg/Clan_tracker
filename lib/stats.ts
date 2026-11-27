import { db } from "./db";
import { fmtDate, seasonLabel } from "./format";

// ---------------------------------------------------------------------------
// Clans
// ---------------------------------------------------------------------------

export interface ClanInfo {
  description: string;
  type: string | null;
  location: string | null;
  chatLanguage: string | null;
  clanPoints: number | null;
  capitalPoints: number | null;
  requiredTrophies: number | null;
  requiredTownhall: number | null;
  warFrequency: string | null;
  warWinStreak: number | null;
  warWins: number | null;
  warTies: number | null;
  warLosses: number | null;
  isWarLogPublic: boolean | null;
  warLeague: string | null;
  capitalLeague: string | null;
  capitalHallLevel: number | null;
  labels: { name: string; icon: string | null }[];
}

export interface ClanRow {
  tag: string;
  name: string;
  badge_url: string | null;
  level: number | null;
  member_count: number | null;
  added_at: string;
  last_polled_at: string | null;
  last_error: string | null;
  info_json: string | null;
}

export const listClans = () =>
  db().prepare(`SELECT * FROM clans ORDER BY name COLLATE NOCASE`).all() as unknown as ClanRow[];

export const getClanRow = (tag: string) =>
  db().prepare(`SELECT * FROM clans WHERE tag = ?`).get(tag) as unknown as ClanRow | undefined;

export function clanInfo(row: ClanRow): ClanInfo | null {
  if (!row.info_json) return null;
  try {
    return JSON.parse(row.info_json) as ClanInfo;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Periods: "monthly" runs from the end of one CWL to the end of the next.
// A period (after, until] includes the CWL that closes it.
// ---------------------------------------------------------------------------

export interface Period {
  key: string; // "current" or the CWL season that ended it, e.g. "2026-11"
  after: string | null; // exclusive start
  until: string | null; // inclusive end (null = still running)
  label: string;
}

export function getPeriods(clanTag: string): Period[] {
  const ends = db()
    .prepare(
      `SELECT season, end_time FROM cwl_seasons
       WHERE clan_tag = ? AND state = 'ended' AND end_time IS NOT NULL ORDER BY end_time`,
    )
    .all(clanTag) as { season: string; end_time: string }[];

  const periods: Period[] = [];
  let prev: string | null = null;
  for (const e of ends) {
    periods.push({
      key: e.season,
      after: prev,
      until: e.end_time,
      label: `${seasonLabel(e.season)} CWL period (${prev ? fmtDate(prev) : "start of tracking"} – ${fmtDate(e.end_time)})`,
    });
    prev = e.end_time;
  }
  periods.push({
    key: "current",
    after: prev,
    until: null,
    label: prev ? `Current (since CWL ended ${fmtDate(prev)})` : "Current (no CWL finished yet)",
  });
  return periods.reverse(); // newest first
}

const range = (p: Period | null) => ({
  after: p?.after ?? "0000",
  until: p?.until ?? "9999",
});

// ---------------------------------------------------------------------------
// Leaderboards. Only finished wars / raid weekends are counted.
// ---------------------------------------------------------------------------

export type WarScope = "regular" | "cwl" | "all";
const scopeTypes = (scope: WarScope) => (scope === "all" ? ["regular", "cwl"] : [scope]);
const placeholders = (n: number) => Array.from({ length: n }, () => "?").join(",");

export interface WarStatRow {
  player_tag: string;
  name: string;
  th: number | null;
  role: string | null;
  in_clan: number;
  wars: number;
  attacks: number;
  missed: number;
  stars: number;
  avg_stars: number | null;
  three_stars: number;
  three_star_rate: number | null;
  hit_rate: number | null;
  same_th_attacks: number;
  avg_destruction: number | null;
  defenses: number;
  def_avg_stars: number | null;
}

export function warStats(clanTag: string, scope: WarScope, period: Period | null) {
  const { after, until } = range(period);
  const types = scopeTypes(scope);
  const d = db();
  const raw = d
    .prepare(
      `SELECT wm.player_tag,
              wm.name,                                   -- from their most recent war (the one MAX picks)
              MAX(w.end_time)                            AS last_seen,
              COALESCE(cm.th, wm.th)                     AS th,
              cm.role                                    AS role,
              cm.player_tag IS NOT NULL                  AS in_clan,
              COUNT(*)                                   AS wars,
              SUM(wm.attacks_used)                       AS attacks,
              SUM(MAX(w.attacks_per_member - wm.attacks_used, 0)) AS missed,
              SUM(wm.stars)                              AS stars,
              SUM(wm.three_stars)                        AS three_stars,
              SUM(wm.destruction_total)                  AS destruction_total,
              SUM(COALESCE(h.n, 0))                      AS same_th_attacks,
              SUM(COALESCE(h.triples, 0))                AS same_th_triples,
              SUM(COALESCE(df.n, 0))                     AS defenses,
              SUM(COALESCE(df.stars, 0))                 AS def_stars
       FROM war_members wm
       JOIN wars w ON w.id = wm.war_id
       LEFT JOIN clan_members cm ON cm.clan_tag = w.clan_tag AND cm.player_tag = wm.player_tag
       LEFT JOIN (SELECT war_id, attacker_tag, COUNT(*) AS n, SUM(stars = 3) AS triples
                  FROM war_attacks WHERE side = 'attack' AND attacker_th = defender_th
                  GROUP BY war_id, attacker_tag) h
              ON h.war_id = wm.war_id AND h.attacker_tag = wm.player_tag
       LEFT JOIN (SELECT war_id, defender_tag, COUNT(*) AS n, SUM(stars) AS stars
                  FROM war_attacks WHERE side = 'defense'
                  GROUP BY war_id, defender_tag) df
              ON df.war_id = wm.war_id AND df.defender_tag = wm.player_tag
       WHERE w.clan_tag = ? AND w.state = 'warEnded' AND w.type IN (${placeholders(types.length)})
         AND w.end_time > ? AND w.end_time <= ?
       GROUP BY wm.player_tag`,
    )
    .all(clanTag, ...types, after, until) as unknown as (Omit<WarStatRow, "avg_stars" | "three_star_rate" | "hit_rate" | "avg_destruction" | "def_avg_stars"> & {
    destruction_total: number;
    same_th_triples: number;
    def_stars: number;
  })[];

  const warCount = (
    d
      .prepare(
        `SELECT COUNT(*) AS n FROM wars WHERE clan_tag = ? AND state = 'warEnded'
           AND type IN (${placeholders(types.length)}) AND end_time > ? AND end_time <= ?`,
      )
      .get(clanTag, ...types, after, until) as { n: number }
  ).n;

  const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
  return {
    warCount,
    rows: raw.map<WarStatRow>((r) => ({
      player_tag: r.player_tag,
      name: r.name,
      th: r.th,
      role: r.role,
      in_clan: r.in_clan,
      wars: r.wars,
      attacks: r.attacks,
      missed: r.missed,
      stars: r.stars,
      avg_stars: ratio(r.stars, r.attacks),
      three_stars: r.three_stars,
      three_star_rate: ratio(r.three_stars * 100, r.attacks),
      hit_rate: ratio(r.same_th_triples * 100, r.same_th_attacks),
      same_th_attacks: r.same_th_attacks,
      avg_destruction: ratio(r.destruction_total, r.attacks),
      defenses: r.defenses,
      def_avg_stars: ratio(r.def_stars, r.defenses),
    })),
  };
}

export interface RaidStatRow {
  player_tag: string;
  name: string;
  role: string | null;
  in_clan: number;
  weekends: number;
  attacks: number;
  missed: number;
  bonus_unlocked: number;
  loot: number;
  avg_loot: number | null;
  avg_loot_weekend: number | null;
}

export function raidStats(clanTag: string, period: Period | null) {
  const { after, until } = range(period);
  const d = db();
  const rows = d
    .prepare(
      `SELECT rm.player_tag,
              rm.name,
              MAX(r.end_time)                  AS last_seen,
              cm.role                          AS role,
              cm.player_tag IS NOT NULL        AS in_clan,
              COUNT(*)                         AS weekends,
              SUM(rm.attacks)                  AS attacks,
              -- 5 base attacks, plus the 6th only if they unlocked it.
              SUM(MAX(rm.attack_limit + rm.bonus_attack_limit - rm.attacks, 0)) AS missed,
              SUM(rm.bonus_attack_limit > 0)   AS bonus_unlocked,
              SUM(rm.loot)                     AS loot
       FROM raid_members rm
       JOIN raids r ON r.id = rm.raid_id
       LEFT JOIN clan_members cm ON cm.clan_tag = r.clan_tag AND cm.player_tag = rm.player_tag
       WHERE r.clan_tag = ? AND r.state = 'ended' AND r.end_time > ? AND r.end_time <= ?
       GROUP BY rm.player_tag`,
    )
    .all(clanTag, after, until) as unknown as Omit<RaidStatRow, "avg_loot" | "avg_loot_weekend">[];

  const counts = d
    .prepare(
      `SELECT COUNT(*) AS n,
              SUM(roster_tracked = 0 AND roster_estimated = 1) AS estimated,
              SUM(NOT EXISTS (SELECT 1 FROM raid_members rm WHERE rm.raid_id = raids.id)) AS no_members
       FROM raids
       WHERE clan_tag = ? AND state = 'ended' AND end_time > ? AND end_time <= ?`,
    )
    .get(clanTag, after, until) as { n: number; estimated: number | null; no_members: number | null };

  return {
    raidCount: counts.n,
    /** Weekends from before tracking: skippers were filled in from the roster. */
    estimatedCount: counts.estimated ?? 0,
    /** Weekends the API returned without any member list. */
    noMemberCount: counts.no_members ?? 0,
    rows: rows.map<RaidStatRow>((r) => ({
      ...r,
      avg_loot: r.attacks ? r.loot / r.attacks : null,
      avg_loot_weekend: r.weekends ? r.loot / r.weekends : null,
    })),
  };
}

// ---------------------------------------------------------------------------
// War log + war detail
// ---------------------------------------------------------------------------

export interface WarRow {
  id: number;
  type: "regular" | "cwl";
  state: "preparation" | "inWar" | "warEnded";
  opponent_tag: string;
  opponent_name: string | null;
  opponent_badge: string | null;
  preparation_start_time: string;
  start_time: string | null;
  end_time: string;
  team_size: number | null;
  attacks_per_member: number;
  cwl_season: string | null;
  clan_stars: number | null;
  opponent_stars: number | null;
  clan_destruction: number | null;
  opponent_destruction: number | null;
  clan_attacks: number | null;
  opponent_attacks: number | null;
}

export type WarResult = "win" | "loss" | "draw" | "live" | "prep";

export function warResult(w: Pick<WarRow, "state" | "clan_stars" | "opponent_stars" | "clan_destruction" | "opponent_destruction">): WarResult {
  if (w.state === "preparation") return "prep";
  if (w.state === "inWar") return "live";
  const cs = w.clan_stars ?? 0;
  const os = w.opponent_stars ?? 0;
  if (cs !== os) return cs > os ? "win" : "loss";
  const cd = w.clan_destruction ?? 0;
  const od = w.opponent_destruction ?? 0;
  if (Math.abs(cd - od) < 0.001) return "draw";
  return cd > od ? "win" : "loss";
}

/** Finished and in-progress wars, newest first. Preparation days only while still upcoming. */
export function warLog(clanTag: string, scope: WarScope): WarRow[] {
  const types = scopeTypes(scope);
  return db()
    .prepare(
      `SELECT * FROM wars
       WHERE clan_tag = ? AND type IN (${placeholders(types.length)})
         AND (state IN ('inWar', 'warEnded') OR (state = 'preparation' AND end_time > ?))
       ORDER BY end_time DESC`,
    )
    .all(clanTag, ...types, new Date().toISOString()) as unknown as WarRow[];
}

export function warRecord(wars: WarRow[]) {
  const finished = wars.filter((w) => w.state === "warEnded");
  const results = finished.map(warResult);
  const wins = results.filter((r) => r === "win").length;
  const losses = results.filter((r) => r === "loss").length;
  const draws = results.filter((r) => r === "draw").length;
  const destr = finished.map((w) => w.clan_destruction ?? 0);
  return {
    played: finished.length,
    wins,
    losses,
    draws,
    winRate: finished.length ? (wins / finished.length) * 100 : null,
    avgDestruction: destr.length ? destr.reduce((a, b) => a + b, 0) / destr.length : null,
  };
}

export const getWar = (clanTag: string, id: number) =>
  db().prepare(`SELECT * FROM wars WHERE clan_tag = ? AND id = ?`).get(clanTag, id) as unknown as WarRow | undefined;

export interface LineupRow {
  player_tag: string;
  name: string;
  th: number | null;
  map_position: number | null;
  attacks_used: number;
  stars: number;
  destruction_total: number;
  three_stars: number;
  in_clan: number;
}

export function warLineup(warId: number): LineupRow[] {
  return db()
    .prepare(
      `SELECT wm.*, cm.player_tag IS NOT NULL AS in_clan
       FROM war_members wm
       JOIN wars w ON w.id = wm.war_id
       LEFT JOIN clan_members cm ON cm.clan_tag = w.clan_tag AND cm.player_tag = wm.player_tag
       WHERE wm.war_id = ?
       ORDER BY COALESCE(wm.map_position, 999), wm.name`,
    )
    .all(warId) as unknown as LineupRow[];
}

export interface AttackRow {
  war_id: number;
  side: "attack" | "defense";
  attack_order: number | null;
  attacker_tag: string;
  attacker_name: string | null;
  attacker_th: number | null;
  attacker_pos: number | null;
  defender_tag: string;
  defender_name: string | null;
  defender_th: number | null;
  defender_pos: number | null;
  stars: number;
  destruction: number;
  duration: number | null;
}

export const warAttacks = (warId: number) =>
  db()
    .prepare(`SELECT * FROM war_attacks WHERE war_id = ? ORDER BY COALESCE(attack_order, 9999)`)
    .all(warId) as unknown as AttackRow[];

// ---------------------------------------------------------------------------
// Raid weekends
// ---------------------------------------------------------------------------

export interface RaidRow {
  id: number;
  state: "ongoing" | "ended";
  start_time: string;
  end_time: string;
  total_loot: number | null;
  raids_completed: number | null;
  total_attacks: number | null;
  districts_destroyed: number | null;
  roster_tracked: number;
  roster_estimated: number;
  participants: number;
  attacks_used: number;
  missed: number;
}

export function raidLog(clanTag: string): RaidRow[] {
  return db()
    .prepare(
      `SELECT r.*,
              COALESCE(SUM(rm.attacks > 0), 0) AS participants,
              COALESCE(SUM(rm.attacks), 0)     AS attacks_used,
              COALESCE(SUM(MAX(rm.attack_limit + rm.bonus_attack_limit - rm.attacks, 0)), 0) AS missed
       FROM raids r
       LEFT JOIN raid_members rm ON rm.raid_id = r.id
       WHERE r.clan_tag = ?
       GROUP BY r.id
       ORDER BY r.start_time DESC`,
    )
    .all(clanTag) as unknown as RaidRow[];
}

export interface RaidMemberRow {
  raid_id: number;
  player_tag: string;
  name: string;
  attacks: number;
  attack_limit: number;
  bonus_attack_limit: number;
  loot: number;
  in_clan: number;
}

export function raidMembersByRaid(clanTag: string): Map<number, RaidMemberRow[]> {
  const rows = db()
    .prepare(
      `SELECT rm.*, cm.player_tag IS NOT NULL AS in_clan
       FROM raid_members rm
       JOIN raids r ON r.id = rm.raid_id
       LEFT JOIN clan_members cm ON cm.clan_tag = r.clan_tag AND cm.player_tag = rm.player_tag
       WHERE r.clan_tag = ?
       ORDER BY rm.loot DESC, rm.attacks DESC, rm.name`,
    )
    .all(clanTag) as unknown as RaidMemberRow[];
  const map = new Map<number, RaidMemberRow[]>();
  for (const r of rows) {
    const list = map.get(r.raid_id) ?? [];
    list.push(r);
    map.set(r.raid_id, list);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Members + join/leave log
// ---------------------------------------------------------------------------

export interface MemberRow {
  player_tag: string;
  name: string;
  th: number | null;
  role: string | null;
  exp_level: number | null;
  trophies: number | null;
  builder_trophies: number | null;
  league_name: string | null;
  league_icon: string | null;
  donations: number | null;
  donations_received: number | null;
  clan_rank: number | null;
  joined_at: string | null;
}

export const members = (clanTag: string) =>
  db()
    .prepare(`SELECT * FROM clan_members WHERE clan_tag = ? ORDER BY COALESCE(clan_rank, 999), name`)
    .all(clanTag) as unknown as MemberRow[];

export interface MemberEvent {
  id: number;
  player_tag: string;
  name: string;
  th: number | null;
  event: "join" | "leave";
  at: string;
}

export const memberEvents = (clanTag: string, limit = 40) =>
  db()
    .prepare(`SELECT * FROM member_events WHERE clan_tag = ? ORDER BY at DESC, id DESC LIMIT ?`)
    .all(clanTag, limit) as unknown as MemberEvent[];

// ---------------------------------------------------------------------------
// Live: the war / raid weekend in progress, and who still has attacks left
// ---------------------------------------------------------------------------

export interface LiveWar extends WarRow {
  remaining: { player_tag: string; name: string; th: number | null; map_position: number | null; left: number }[];
}

export interface LiveRaid {
  id: number;
  end_time: string;
  total_loot: number;
  attacks_used: number;
  remaining: { player_tag: string; name: string; attacks: number; limit: number }[];
}

export function liveActivity(clanTag: string): { war?: LiveWar; raid?: LiveRaid } {
  const d = db();
  const now = new Date().toISOString();
  const war = d
    .prepare(
      `SELECT * FROM wars WHERE clan_tag = ? AND state IN ('preparation', 'inWar') AND end_time > ?
       ORDER BY end_time LIMIT 1`,
    )
    .get(clanTag, now) as unknown as WarRow | undefined;

  let liveWar: LiveWar | undefined;
  if (war) {
    const remaining =
      war.state === "inWar"
        ? (d
            .prepare(
              `SELECT player_tag, name, th, map_position, ? - attacks_used AS left
               FROM war_members WHERE war_id = ? AND attacks_used < ?
               ORDER BY COALESCE(map_position, 999)`,
            )
            .all(war.attacks_per_member, war.id, war.attacks_per_member) as unknown as LiveWar["remaining"])
        : [];
    liveWar = { ...war, remaining };
  }

  const raid = d
    .prepare(
      `SELECT r.id, r.end_time, r.total_loot, COALESCE(SUM(rm.attacks), 0) AS attacks_used
       FROM raids r LEFT JOIN raid_members rm ON rm.raid_id = r.id
       WHERE r.clan_tag = ? AND r.state = 'ongoing' AND r.end_time > ?
       GROUP BY r.id ORDER BY r.start_time DESC LIMIT 1`,
    )
    .get(clanTag, now) as unknown as Omit<LiveRaid, "remaining"> | undefined;

  let liveRaid: LiveRaid | undefined;
  if (raid?.id) {
    const remaining = d
      .prepare(
        `SELECT player_tag, name, attacks, attack_limit + bonus_attack_limit AS "limit"
         FROM raid_members WHERE raid_id = ? AND attacks < attack_limit + bonus_attack_limit
         ORDER BY attacks, name`,
      )
      .all(raid.id) as unknown as LiveRaid["remaining"];
    liveRaid = { ...raid, remaining };
  }
  return { war: liveWar, raid: liveRaid };
}

// ---------------------------------------------------------------------------
// Player profile
// ---------------------------------------------------------------------------

export function playerIdentity(clanTag: string, playerTag: string) {
  const d = db();
  const member = d
    .prepare(`SELECT * FROM clan_members WHERE clan_tag = ? AND player_tag = ?`)
    .get(clanTag, playerTag) as unknown as MemberRow | undefined;
  if (member) return { name: member.name, th: member.th, member };

  const last = d
    .prepare(
      `SELECT name, th FROM (
         SELECT wm.name, wm.th, w.end_time AS t FROM war_members wm JOIN wars w ON w.id = wm.war_id
           WHERE w.clan_tag = ? AND wm.player_tag = ?
         UNION ALL
         SELECT rm.name, NULL AS th, r.end_time AS t FROM raid_members rm JOIN raids r ON r.id = rm.raid_id
           WHERE r.clan_tag = ? AND rm.player_tag = ?
         UNION ALL
         SELECT name, th, at AS t FROM member_events WHERE clan_tag = ? AND player_tag = ?
       ) ORDER BY t DESC LIMIT 1`,
    )
    .get(clanTag, playerTag, clanTag, playerTag, clanTag, playerTag) as { name: string; th: number | null } | undefined;
  return last ? { name: last.name, th: last.th, member: undefined } : undefined;
}

export interface PlayerWar {
  war: WarRow;
  th: number | null;
  map_position: number | null;
  attacks_used: number;
  stars: number;
  destruction_total: number;
  attacks: AttackRow[];
  defenses: AttackRow[];
}

export function playerWars(clanTag: string, playerTag: string): PlayerWar[] {
  const d = db();
  const rows = d
    .prepare(
      `SELECT w.*, wm.th AS m_th, wm.map_position AS m_pos, wm.attacks_used AS m_used, wm.stars AS m_stars,
              wm.destruction_total AS m_destr
       FROM war_members wm JOIN wars w ON w.id = wm.war_id
       WHERE w.clan_tag = ? AND wm.player_tag = ? AND w.state IN ('inWar', 'warEnded')
       ORDER BY w.end_time DESC`,
    )
    .all(clanTag, playerTag) as unknown as (WarRow & {
    m_th: number | null;
    m_pos: number | null;
    m_used: number;
    m_stars: number;
    m_destr: number;
  })[];
  if (!rows.length) return [];

  const attacks = d
    .prepare(
      `SELECT a.* FROM war_attacks a JOIN wars w ON w.id = a.war_id
       WHERE w.clan_tag = ? AND ((a.side = 'attack' AND a.attacker_tag = ?) OR (a.side = 'defense' AND a.defender_tag = ?))
       ORDER BY COALESCE(a.attack_order, 9999)`,
    )
    .all(clanTag, playerTag, playerTag) as unknown as AttackRow[];

  return rows.map((r) => {
    const { m_th, m_pos, m_used, m_stars, m_destr, ...war } = r;
    const mine = attacks.filter((a) => a.war_id === war.id);
    return {
      war,
      th: m_th,
      map_position: m_pos,
      attacks_used: m_used,
      stars: m_stars,
      destruction_total: m_destr,
      attacks: mine.filter((a) => a.side === "attack"),
      defenses: mine.filter((a) => a.side === "defense"),
    };
  });
}

export interface PlayerRaid {
  id: number;
  state: "ongoing" | "ended";
  start_time: string;
  end_time: string;
  attacks: number;
  attack_limit: number;
  bonus_attack_limit: number;
  loot: number;
}

export const playerRaids = (clanTag: string, playerTag: string) =>
  db()
    .prepare(
      `SELECT r.id, r.state, r.start_time, r.end_time, rm.attacks, rm.attack_limit, rm.bonus_attack_limit, rm.loot
       FROM raid_members rm JOIN raids r ON r.id = rm.raid_id
       WHERE r.clan_tag = ? AND rm.player_tag = ?
       ORDER BY r.start_time DESC`,
    )
    .all(clanTag, playerTag) as unknown as PlayerRaid[];
