import { db } from "./db";

export interface ClanRow {
  tag: string;
  name: string;
  badge_url: string | null;
  level: number | null;
  member_count: number | null;
  added_at: string;
  last_polled_at: string | null;
  last_error: string | null;
}

export const listClans = () =>
  db().prepare(`SELECT * FROM clans ORDER BY name COLLATE NOCASE`).all() as unknown as ClanRow[];

export const getClanRow = (tag: string) =>
  db().prepare(`SELECT * FROM clans WHERE tag = ?`).get(tag) as unknown as ClanRow | undefined;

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

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const seasonName = (season: string) => {
  const [y, m] = season.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
};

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
      label: `${seasonName(e.season)} CWL period (${prev ? fmtDate(prev) : "start of tracking"} – ${fmtDate(e.end_time)})`,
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

// ---------------------------------------------------------------------------
// Aggregates. Only finished wars / raid weekends are counted.
// ---------------------------------------------------------------------------

export type WarScope = "regular" | "cwl" | "all";

export interface WarStatRow {
  player_tag: string;
  name: string;
  th: number | null;
  in_clan: number;
  wars: number;
  attacks: number;
  missed: number;
  stars: number;
  avg_stars: number;
  three_stars: number;
  avg_destruction: number;
}

export interface RaidStatRow {
  player_tag: string;
  name: string;
  in_clan: number;
  weekends: number;
  attacks: number;
  missed: number;
  bonus_unlocked: number;
  loot: number;
  avg_loot: number;
}

const range = (p: Period | null) => ({
  after: p?.after ?? "0000",
  until: p?.until ?? "9999",
});

export function warStats(clanTag: string, scope: WarScope, period: Period | null) {
  const { after, until } = range(period);
  const types = scope === "all" ? ["regular", "cwl"] : [scope];
  const d = db();
  const rows = d
    .prepare(
      `SELECT wm.player_tag,
              wm.name,                                   -- name from their most recent war (MAX below)
              MAX(w.end_time)                            AS last_seen,
              COALESCE(cm.th, wm.th)                     AS th,
              cm.player_tag IS NOT NULL                  AS in_clan,
              COUNT(*)                                   AS wars,
              SUM(wm.attacks_used)                       AS attacks,
              SUM(MAX(w.attacks_per_member - wm.attacks_used, 0)) AS missed,
              SUM(wm.stars)                              AS stars,
              SUM(wm.three_stars)                        AS three_stars,
              SUM(wm.destruction_total)                  AS destruction_total
       FROM war_members wm
       JOIN wars w ON w.id = wm.war_id
       LEFT JOIN clan_members cm ON cm.clan_tag = w.clan_tag AND cm.player_tag = wm.player_tag
       WHERE w.clan_tag = ? AND w.state = 'warEnded' AND w.type IN (${types.map(() => "?").join(",")})
         AND w.end_time > ? AND w.end_time <= ?
       GROUP BY wm.player_tag`,
    )
    .all(clanTag, ...types, after, until) as unknown as (WarStatRow & { destruction_total: number })[];

  const warCount = (
    d
      .prepare(
        `SELECT COUNT(*) AS n FROM wars WHERE clan_tag = ? AND state = 'warEnded'
           AND type IN (${types.map(() => "?").join(",")}) AND end_time > ? AND end_time <= ?`,
      )
      .get(clanTag, ...types, after, until) as { n: number }
  ).n;

  return {
    warCount,
    rows: rows.map<WarStatRow>((r) => ({
      player_tag: r.player_tag,
      name: r.name,
      th: r.th,
      in_clan: r.in_clan,
      wars: r.wars,
      attacks: r.attacks,
      missed: r.missed,
      stars: r.stars,
      avg_stars: r.attacks ? r.stars / r.attacks : 0,
      three_stars: r.three_stars,
      avg_destruction: r.attacks ? r.destruction_total / r.attacks : 0,
    })),
  };
}

export function raidStats(clanTag: string, period: Period | null) {
  const { after, until } = range(period);
  const d = db();
  const rows = d
    .prepare(
      `SELECT rm.player_tag,
              rm.name,
              MAX(r.end_time)                  AS last_seen,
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
    .all(clanTag, after, until) as unknown as RaidStatRow[];

  const counts = d
    .prepare(
      `SELECT COUNT(*) AS n, SUM(roster_tracked = 0) AS untracked FROM raids
       WHERE clan_tag = ? AND state = 'ended' AND end_time > ? AND end_time <= ?`,
    )
    .get(clanTag, after, until) as { n: number; untracked: number | null };

  return {
    raidCount: counts.n,
    untrackedRosterCount: counts.untracked ?? 0,
    rows: rows.map((r) => ({ ...r, avg_loot: r.attacks ? r.loot / r.attacks : 0 })),
  };
}

/** Wars / raids still in progress, shown as a heads-up above the table. */
export function liveActivity(clanTag: string) {
  const d = db();
  const war = d
    .prepare(
      `SELECT type, opponent_name, end_time, clan_stars, opponent_stars FROM wars
       WHERE clan_tag = ? AND state = 'inWar' ORDER BY end_time LIMIT 1`,
    )
    .get(clanTag) as
    | { type: string; opponent_name: string; end_time: string; clan_stars: number; opponent_stars: number }
    | undefined;
  const raid = d
    .prepare(`SELECT end_time, total_loot FROM raids WHERE clan_tag = ? AND state = 'ongoing' LIMIT 1`)
    .get(clanTag) as { end_time: string; total_loot: number } | undefined;
  return { war, raid };
}
