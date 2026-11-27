import { db, tx } from "./db";
import {
  ApiWar,
  ApiWarClan,
  CocApiError,
  apiTime,
  getClan,
  getCurrentWar,
  getCwlWar,
  getLeagueGroup,
  getRaidSeasons,
  type ApiClan,
} from "./coc";

const POLL_INTERVAL_MS = 10 * 60 * 1000; // normal check-in per clan
const END_GRACE_MS = 20 * 1000; // poll this long after a war ends to grab final results
const STALE_WAR_MS = 60 * 60 * 1000; // a war still "inWar" this long after its end is closed as-is

const nowIso = () => new Date().toISOString();

// ---------------------------------------------------------------------------
// Clan + roster
// ---------------------------------------------------------------------------

export function saveClan(clan: ApiClan, isNew: boolean) {
  const d = db();
  tx(() => {
    if (isNew) {
      d.prepare(
        `INSERT INTO clans (tag, name, badge_url, level, member_count, added_at, next_poll_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(clan.tag, clan.name, clan.badgeUrls?.medium ?? null, clan.clanLevel, clan.members, nowIso(), nowIso());
    } else {
      d.prepare(
        `UPDATE clans SET name = ?, badge_url = ?, level = ?, member_count = ? WHERE tag = ?`,
      ).run(clan.name, clan.badgeUrls?.medium ?? null, clan.clanLevel, clan.members, clan.tag);
    }
    d.prepare(`DELETE FROM clan_members WHERE clan_tag = ?`).run(clan.tag);
    const ins = d.prepare(
      `INSERT INTO clan_members (clan_tag, player_tag, name, th, role) VALUES (?, ?, ?, ?, ?)`,
    );
    for (const m of clan.memberList ?? []) {
      ins.run(clan.tag, m.tag, m.name, m.townHallLevel ?? null, m.role ?? null);
    }
  });
}

// ---------------------------------------------------------------------------
// Wars (regular + CWL rounds share the same tables)
// ---------------------------------------------------------------------------

/** Returns the war oriented so `us` is the tracked clan, or null if the clan isn't in it. */
function orient(war: ApiWar, clanTag: string): { us: ApiWarClan; them: ApiWarClan } | null {
  if (war.clan?.tag === clanTag) return { us: war.clan, them: war.opponent };
  if (war.opponent?.tag === clanTag) return { us: war.opponent, them: war.clan };
  return null;
}

function saveWar(
  clanTag: string,
  war: ApiWar,
  type: "regular" | "cwl",
  extra: { season?: string; warTag?: string } = {},
): string | null {
  const sides = orient(war, clanTag);
  const prep = apiTime(war.preparationStartTime);
  const end = apiTime(war.endTime);
  if (!sides || !prep || !end) return null;
  if (war.state !== "inWar" && war.state !== "warEnded") return null; // nothing to record yet

  const d = db();
  const existing = d
    .prepare(`SELECT id, type, state FROM wars WHERE clan_tag = ? AND opponent_tag = ? AND preparation_start_time = ?`)
    .get(clanTag, sides.them.tag, prep) as { id: number; type: string; state: string } | undefined;

  // The same CWL round can show up via /currentwar too; CWL data wins.
  if (existing && existing.type === "cwl" && type === "regular") return end;
  // Final results are already stored.
  if (existing && existing.state === "warEnded") return end;

  const attacksPerMember = type === "cwl" ? 1 : (war.attacksPerMember ?? 2);

  tx(() => {
    let warId: number;
    if (existing) {
      warId = existing.id;
      d.prepare(
        `UPDATE wars SET type = ?, state = ?, opponent_name = ?, end_time = ?, team_size = ?,
           attacks_per_member = ?, cwl_season = ?, war_tag = ?, clan_stars = ?, opponent_stars = ?,
           clan_destruction = ?, opponent_destruction = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        type, war.state, sides.them.name, end, war.teamSize ?? null, attacksPerMember,
        extra.season ?? null, extra.warTag ?? null, sides.us.stars, sides.them.stars,
        sides.us.destructionPercentage, sides.them.destructionPercentage, nowIso(), warId,
      );
      d.prepare(`DELETE FROM war_members WHERE war_id = ?`).run(warId);
    } else {
      const r = d
        .prepare(
          `INSERT INTO wars (clan_tag, type, state, opponent_tag, opponent_name, preparation_start_time,
             end_time, team_size, attacks_per_member, cwl_season, war_tag, clan_stars, opponent_stars,
             clan_destruction, opponent_destruction, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          clanTag, type, war.state, sides.them.tag, sides.them.name, prep, end, war.teamSize ?? null,
          attacksPerMember, extra.season ?? null, extra.warTag ?? null, sides.us.stars, sides.them.stars,
          sides.us.destructionPercentage, sides.them.destructionPercentage, nowIso(),
        );
      warId = Number(r.lastInsertRowid);
    }

    const ins = d.prepare(
      `INSERT INTO war_members (war_id, player_tag, name, th, map_position, attacks_used, stars,
         destruction_total, three_stars)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const m of sides.us.members ?? []) {
      const attacks = m.attacks ?? [];
      ins.run(
        warId, m.tag, m.name, m.townhallLevel ?? null, m.mapPosition ?? null, attacks.length,
        attacks.reduce((s, a) => s + a.stars, 0),
        attacks.reduce((s, a) => s + a.destructionPercentage, 0),
        attacks.filter((a) => a.stars === 3).length,
      );
    }
  });
  return war.state === "inWar" ? end : null;
}

/** Fetches the CWL group and every round's war involving this clan. Returns { active, nextEnd }. */
async function pollCwl(clanTag: string): Promise<{ active: boolean; nextEnd: string | null }> {
  let group;
  try {
    group = await getLeagueGroup(clanTag);
  } catch (err) {
    if (err instanceof CocApiError && err.status === 404) return { active: false, nextEnd: null };
    throw err;
  }
  if (!group.season || group.state === "notInWar") return { active: false, nextEnd: null };

  const d = db();
  d.prepare(
    `INSERT INTO cwl_seasons (clan_tag, season, state) VALUES (?, ?, ?)
     ON CONFLICT (clan_tag, season) DO UPDATE SET state = excluded.state
     WHERE cwl_seasons.state <> 'ended'`,
  ).run(clanTag, group.season, group.state);

  const tagStatus = d.prepare(`SELECT ours FROM cwl_war_tags WHERE clan_tag = ? AND war_tag = ?`);
  const markTag = d.prepare(
    `INSERT OR IGNORE INTO cwl_war_tags (clan_tag, war_tag, ours) VALUES (?, ?, ?)`,
  );
  const ourWarEnded = d.prepare(
    `SELECT state FROM wars WHERE clan_tag = ? AND war_tag = ?`,
  );

  let nextEnd: string | null = null;
  let ourEndedRounds = 0;
  for (const round of group.rounds ?? []) {
    for (const warTag of round.warTags ?? []) {
      if (!warTag || warTag === "#0") continue;
      const known = tagStatus.get(clanTag, warTag) as { ours: number } | undefined;
      if (known && known.ours === 0) continue;
      if (known) {
        const w = ourWarEnded.get(clanTag, warTag) as { state: string } | undefined;
        if (w?.state === "warEnded") {
          ourEndedRounds++;
          break; // our war for this round is final
        }
      }
      const war = await getCwlWar(warTag);
      const isOurs = orient(war, clanTag) !== null;
      markTag.run(clanTag, warTag, isOurs ? 1 : 0);
      if (!isOurs) continue;
      const end = saveWar(clanTag, war, "cwl", { season: group.season, warTag });
      if (war.state === "warEnded") ourEndedRounds++;
      if (end && (!nextEnd || end < nextEnd)) nextEnd = end;
      break; // only one war per round involves us
    }
  }

  const rounds = group.rounds?.length ?? 0;
  const ended = group.state === "ended" || (rounds > 0 && ourEndedRounds >= rounds);
  if (ended) {
    const row = d
      .prepare(`SELECT MAX(end_time) AS e FROM wars WHERE clan_tag = ? AND type = 'cwl' AND cwl_season = ?`)
      .get(clanTag, group.season) as { e: string | null };
    if (row.e) {
      d.prepare(`UPDATE cwl_seasons SET state = 'ended', end_time = ? WHERE clan_tag = ? AND season = ?`).run(
        row.e, clanTag, group.season,
      );
    }
  }
  return { active: !ended, nextEnd };
}

async function pollCurrentWar(clanTag: string, cwlActive: boolean): Promise<{ nextEnd: string | null; note?: string }> {
  let war: ApiWar;
  try {
    war = await getCurrentWar(clanTag);
  } catch (err) {
    if (err instanceof CocApiError && err.status === 403 && err.reason !== "accessDenied.invalidIp") {
      return { nextEnd: null, note: "War log is private, so regular wars can't be tracked." };
    }
    throw err;
  }
  // During CWL, /currentwar may mirror the league war; that's recorded via the league endpoints.
  if (cwlActive && war.attacksPerMember === 1) return { nextEnd: null };
  return { nextEnd: saveWar(clanTag, war, "regular") };
}

/** Wars we never saw end (e.g. server was down) are closed with the last data we had. */
function closeStaleWars(clanTag: string) {
  const cutoff = new Date(Date.now() - STALE_WAR_MS).toISOString();
  db().prepare(`UPDATE wars SET state = 'warEnded' WHERE clan_tag = ? AND state = 'inWar' AND end_time < ?`).run(
    clanTag, cutoff,
  );
}

// ---------------------------------------------------------------------------
// Clan Capital raid weekends
// ---------------------------------------------------------------------------

async function pollRaids(clanTag: string, firstPoll: boolean) {
  const { items } = await getRaidSeasons(clanTag, firstPoll ? 10 : 2);
  const d = db();
  const roster = d
    .prepare(`SELECT player_tag, name FROM clan_members WHERE clan_tag = ?`)
    .all(clanTag) as { player_tag: string; name: string }[];

  for (const season of items ?? []) {
    const start = apiTime(season.startTime);
    const end = apiTime(season.endTime);
    if (!start || !end) continue;

    const existing = d
      .prepare(`SELECT id, state FROM raids WHERE clan_tag = ? AND start_time = ?`)
      .get(clanTag, start) as { id: number; state: string } | undefined;
    if (existing?.state === "ended") continue; // already final

    tx(() => {
      let raidId: number;
      if (existing) {
        raidId = existing.id;
        d.prepare(
          `UPDATE raids SET state = ?, end_time = ?, total_loot = ?, raids_completed = ?, updated_at = ?,
             roster_tracked = roster_tracked OR ? WHERE id = ?`,
        ).run(season.state, end, season.capitalTotalLoot ?? 0, season.raidsCompleted ?? 0, nowIso(),
          season.state === "ongoing" ? 1 : 0, raidId);
      } else {
        const r = d
          .prepare(
            `INSERT INTO raids (clan_tag, state, start_time, end_time, total_loot, raids_completed, roster_tracked, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(clanTag, season.state, start, end, season.capitalTotalLoot ?? 0, season.raidsCompleted ?? 0,
            season.state === "ongoing" ? 1 : 0, nowIso());
        raidId = Number(r.lastInsertRowid);
      }

      const upsert = d.prepare(
        `INSERT INTO raid_members (raid_id, player_tag, name, attacks, attack_limit, bonus_attack_limit, loot)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (raid_id, player_tag) DO UPDATE SET name = excluded.name, attacks = excluded.attacks,
           attack_limit = excluded.attack_limit, bonus_attack_limit = excluded.bonus_attack_limit,
           loot = excluded.loot`,
      );
      const participants = new Set<string>();
      for (const m of season.members ?? []) {
        participants.add(m.tag);
        upsert.run(raidId, m.tag, m.name, m.attacks, m.attackLimit, m.bonusAttackLimit, m.capitalResourcesLooted);
      }

      if (season.state === "ongoing") {
        // Members who haven't attacked yet aren't in the API response. Track them with
        // 0 attacks and the base limit of 5, so they count as missed if they never raid.
        // The 6th (bonus) attack only counts if the API says they unlocked it.
        const rosterTags = new Set(roster.map((r) => r.player_tag));
        const addIdle = d.prepare(
          `INSERT OR IGNORE INTO raid_members (raid_id, player_tag, name, attacks, attack_limit, bonus_attack_limit, loot)
           VALUES (?, ?, ?, 0, 5, 0, 0)`,
        );
        for (const r of roster) if (!participants.has(r.player_tag)) addIdle.run(raidId, r.player_tag, r.name);
        // Someone who left the clan without attacking shouldn't be charged with missed attacks.
        const idle = d
          .prepare(`SELECT player_tag FROM raid_members WHERE raid_id = ? AND attacks = 0`)
          .all(raidId) as { player_tag: string }[];
        const del = d.prepare(`DELETE FROM raid_members WHERE raid_id = ? AND player_tag = ?`);
        for (const i of idle) {
          if (!rosterTags.has(i.player_tag) && !participants.has(i.player_tag)) del.run(raidId, i.player_tag);
        }
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

export async function pollClan(clanTag: string, opts: { clan?: ApiClan } = {}) {
  const d = db();
  const row = d.prepare(`SELECT last_polled_at FROM clans WHERE tag = ?`).get(clanTag) as
    | { last_polled_at: string | null }
    | undefined;
  if (!row) return;
  const firstPoll = row.last_polled_at === null;

  const notes: string[] = [];
  let nextEnd: string | null = null;
  const consider = (end: string | null) => {
    if (end && (!nextEnd || end < nextEnd)) nextEnd = end;
  };

  try {
    const clan = opts.clan ?? (await getClan(clanTag));
    saveClan(clan, false);

    const cwl = await pollCwl(clanTag);
    consider(cwl.nextEnd);

    const current = await pollCurrentWar(clanTag, cwl.active);
    consider(current.nextEnd);
    if (current.note) notes.push(current.note);

    await pollRaids(clanTag, firstPoll);
    closeStaleWars(clanTag);
  } catch (err) {
    notes.push(err instanceof Error ? err.message : String(err));
  }

  // Default: check again in 10 min. If a war ends sooner, check right after it ends.
  let next = Date.now() + POLL_INTERVAL_MS;
  if (nextEnd) {
    const endMs = Date.parse(nextEnd) + END_GRACE_MS;
    if (endMs > Date.now() && endMs < next) next = endMs;
  }
  d.prepare(`UPDATE clans SET last_polled_at = ?, next_poll_at = ?, last_error = ? WHERE tag = ?`).run(
    nowIso(), new Date(next).toISOString(), notes.length ? notes.join(" ") : null, clanTag,
  );
}

const g = globalThis as unknown as { __clanTrackerPoller?: NodeJS.Timeout; __clanTrackerBusy?: boolean };

/** Starts the background loop that polls every tracked clan when it's due. */
export function startPoller() {
  if (g.__clanTrackerPoller) return;
  const tick = async () => {
    if (g.__clanTrackerBusy) return;
    g.__clanTrackerBusy = true;
    try {
      const due = db()
        .prepare(`SELECT tag FROM clans WHERE next_poll_at <= ? ORDER BY next_poll_at`)
        .all(nowIso()) as { tag: string }[];
      for (const { tag } of due) await pollClan(tag);
    } catch (err) {
      console.error("[clan-tracker] poll loop error", err);
    } finally {
      g.__clanTrackerBusy = false;
    }
  };
  g.__clanTrackerPoller = setInterval(tick, 15_000);
  void tick();
  console.log("[clan-tracker] poller started");
}
