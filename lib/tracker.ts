import { db, tx } from "./db";
import {
  ApiWar,
  ApiWarClan,
  ApiWarMember,
  CocApiError,
  apiTime,
  getClan,
  getCurrentWar,
  getCwlWar,
  getLeagueGroup,
  getRaidSeasons,
  type ApiClan,
} from "./coc";
import type { ClanInfo } from "./stats";

const POLL_INTERVAL_MS = 10 * 60 * 1000; // normal check-in per clan
const END_GRACE_MS = 20 * 1000; // poll this long after a war ends to grab final results
const STALE_WAR_MS = 60 * 60 * 1000; // a war still "inWar" this long after its end is closed as-is

const nowIso = () => new Date().toISOString();

// ---------------------------------------------------------------------------
// Clan + roster
// ---------------------------------------------------------------------------

function toClanInfo(c: ApiClan): ClanInfo {
  return {
    description: c.description ?? "",
    type: c.type ?? null,
    location: c.location?.name ?? null,
    chatLanguage: c.chatLanguage?.name ?? null,
    clanPoints: c.clanPoints ?? null,
    capitalPoints: c.clanCapitalPoints ?? null,
    requiredTrophies: c.requiredTrophies ?? null,
    requiredTownhall: c.requiredTownhallLevel ?? null,
    warFrequency: c.warFrequency ?? null,
    warWinStreak: c.warWinStreak ?? null,
    warWins: c.warWins ?? null,
    warTies: c.warTies ?? null,
    warLosses: c.warLosses ?? null,
    isWarLogPublic: c.isWarLogPublic ?? null,
    warLeague: c.warLeague?.name ?? null,
    capitalLeague: c.capitalLeague?.name ?? null,
    capitalHallLevel: c.clanCapital?.capitalHallLevel ?? null,
    labels: (c.labels ?? []).map((l) => ({ name: l.name, icon: l.iconUrls?.small ?? null })),
  };
}

export function saveClan(clan: ApiClan, isNew: boolean) {
  const d = db();
  const info = JSON.stringify(toClanInfo(clan));
  tx(() => {
    if (isNew) {
      d.prepare(
        `INSERT INTO clans (tag, name, badge_url, level, member_count, added_at, next_poll_at, info_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(clan.tag, clan.name, clan.badgeUrls?.medium ?? null, clan.clanLevel, clan.members, nowIso(), nowIso(), info);
    } else {
      d.prepare(
        `UPDATE clans SET name = ?, badge_url = ?, level = ?, member_count = ?, info_json = ? WHERE tag = ?`,
      ).run(clan.name, clan.badgeUrls?.medium ?? null, clan.clanLevel, clan.members, info, clan.tag);
    }

    const list = clan.memberList;
    const prev = d
      .prepare(`SELECT player_tag, name, th FROM clan_members WHERE clan_tag = ?`)
      .all(clan.tag) as { player_tag: string; name: string; th: number | null }[];
    // Never treat a missing/empty roster in a response as "everyone left".
    if (!list || (list.length === 0 && prev.length > 0)) return;

    // First time we see this clan's roster: everyone is "already a member", no join events.
    const baseline = prev.length === 0;
    const now = nowIso();
    const prevTags = new Set(prev.map((p) => p.player_tag));
    const currentTags = new Set(list.map((m) => m.tag));

    const upsert = d.prepare(
      `INSERT INTO clan_members (clan_tag, player_tag, name, th, role, exp_level, trophies, builder_trophies,
         league_name, league_icon, donations, donations_received, clan_rank, joined_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (clan_tag, player_tag) DO UPDATE SET name = excluded.name, th = excluded.th,
         role = excluded.role, exp_level = excluded.exp_level, trophies = excluded.trophies,
         builder_trophies = excluded.builder_trophies, league_name = excluded.league_name,
         league_icon = excluded.league_icon, donations = excluded.donations,
         donations_received = excluded.donations_received, clan_rank = excluded.clan_rank`,
    );
    const logEvent = d.prepare(
      `INSERT INTO member_events (clan_tag, player_tag, name, th, event, at) VALUES (?, ?, ?, ?, ?, ?)`,
    );

    for (const m of list) {
      const joined = !baseline && !prevTags.has(m.tag);
      upsert.run(
        clan.tag, m.tag, m.name, m.townHallLevel ?? null, m.role ?? null, m.expLevel ?? null, m.trophies ?? null,
        m.builderBaseTrophies ?? null, m.league?.name ?? null, m.league?.iconUrls?.small ?? null,
        m.donations ?? null, m.donationsReceived ?? null, m.clanRank ?? null, joined ? now : null,
      );
      if (joined) logEvent.run(clan.tag, m.tag, m.name, m.townHallLevel ?? null, "join", now);
    }

    const remove = d.prepare(`DELETE FROM clan_members WHERE clan_tag = ? AND player_tag = ?`);
    for (const p of prev) {
      if (currentTags.has(p.player_tag)) continue;
      remove.run(clan.tag, p.player_tag);
      logEvent.run(clan.tag, p.player_tag, p.name, p.th, "leave", now);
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
  if (war.state !== "preparation" && war.state !== "inWar" && war.state !== "warEnded") return null;

  const d = db();
  const existing = d
    .prepare(`SELECT id, type, state FROM wars WHERE clan_tag = ? AND opponent_tag = ? AND preparation_start_time = ?`)
    .get(clanTag, sides.them.tag, prep) as { id: number; type: string; state: string } | undefined;

  // The same CWL round can show up via /currentwar too; CWL data wins.
  if (existing && existing.type === "cwl" && type === "regular") return end;
  // Final results are already stored.
  if (existing && existing.state === "warEnded") return end;

  const { us, them } = sides;
  const attacksPerMember = type === "cwl" ? 1 : (war.attacksPerMember ?? 2);
  const start = apiTime(war.startTime);
  const theirBadge = them.badgeUrls?.medium ?? them.badgeUrls?.small ?? null;

  tx(() => {
    let warId: number;
    if (existing) {
      warId = existing.id;
      d.prepare(
        `UPDATE wars SET type = ?, state = ?, opponent_name = ?, opponent_badge = ?, start_time = ?, end_time = ?,
           team_size = ?, attacks_per_member = ?, cwl_season = ?, war_tag = ?, clan_stars = ?, opponent_stars = ?,
           clan_destruction = ?, opponent_destruction = ?, clan_attacks = ?, opponent_attacks = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        type, war.state, them.name, theirBadge, start, end, war.teamSize ?? null, attacksPerMember,
        extra.season ?? null, extra.warTag ?? null, us.stars, them.stars, us.destructionPercentage,
        them.destructionPercentage, us.attacks ?? null, them.attacks ?? null, nowIso(), warId,
      );
      d.prepare(`DELETE FROM war_members WHERE war_id = ?`).run(warId);
      d.prepare(`DELETE FROM war_attacks WHERE war_id = ?`).run(warId);
    } else {
      const r = d
        .prepare(
          `INSERT INTO wars (clan_tag, type, state, opponent_tag, opponent_name, opponent_badge, preparation_start_time,
             start_time, end_time, team_size, attacks_per_member, cwl_season, war_tag, clan_stars, opponent_stars,
             clan_destruction, opponent_destruction, clan_attacks, opponent_attacks, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          clanTag, type, war.state, them.tag, them.name, theirBadge, prep, start, end, war.teamSize ?? null,
          attacksPerMember, extra.season ?? null, extra.warTag ?? null, us.stars, them.stars,
          us.destructionPercentage, them.destructionPercentage, us.attacks ?? null, them.attacks ?? null, nowIso(),
        );
      warId = Number(r.lastInsertRowid);
    }

    const insMember = d.prepare(
      `INSERT INTO war_members (war_id, player_tag, name, th, map_position, attacks_used, stars,
         destruction_total, three_stars)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const m of us.members ?? []) {
      const attacks = m.attacks ?? [];
      insMember.run(
        warId, m.tag, m.name, m.townhallLevel ?? null, m.mapPosition ?? null, attacks.length,
        attacks.reduce((s, a) => s + a.stars, 0),
        attacks.reduce((s, a) => s + a.destructionPercentage, 0),
        attacks.filter((a) => a.stars === 3).length,
      );
    }

    // Individual attacks, both directions, for hit rates, defenses and the war detail page.
    const insAttack = d.prepare(
      `INSERT INTO war_attacks (war_id, side, attack_order, attacker_tag, attacker_name, attacker_th, attacker_pos,
         defender_tag, defender_name, defender_th, defender_pos, stars, destruction, duration)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const byTag = (members: ApiWarMember[] | undefined) => new Map((members ?? []).map((m) => [m.tag, m]));
    const ours = byTag(us.members);
    const theirs = byTag(them.members);
    const record = (side: "attack" | "defense", attackers: ApiWarMember[] | undefined, defenders: Map<string, ApiWarMember>) => {
      for (const m of attackers ?? []) {
        for (const a of m.attacks ?? []) {
          const def = defenders.get(a.defenderTag);
          insAttack.run(
            warId, side, a.order ?? null, m.tag, m.name, m.townhallLevel ?? null, m.mapPosition ?? null,
            a.defenderTag, def?.name ?? null, def?.townhallLevel ?? null, def?.mapPosition ?? null,
            a.stars, a.destructionPercentage, a.duration ?? null,
          );
        }
      }
    };
    record("attack", us.members, theirs);
    record("defense", them.members, ours);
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
  const markTag = d.prepare(`INSERT OR IGNORE INTO cwl_war_tags (clan_tag, war_tag, ours) VALUES (?, ?, ?)`);
  const ourWarState = d.prepare(`SELECT state FROM wars WHERE clan_tag = ? AND war_tag = ?`);

  let nextEnd: string | null = null;
  let ourEndedRounds = 0;
  for (const round of group.rounds ?? []) {
    for (const warTag of round.warTags ?? []) {
      if (!warTag || warTag === "#0") continue;
      const known = tagStatus.get(clanTag, warTag) as { ours: number } | undefined;
      if (known && known.ours === 0) continue;
      if (known) {
        const w = ourWarState.get(clanTag, warTag) as { state: string } | undefined;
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
  // Clans can't fight regular wars during CWL, and /currentwar can mirror the
  // league war then. League wars are recorded through the CWL endpoints instead.
  if (cwlActive) return { nextEnd: null };
  let war: ApiWar;
  try {
    war = await getCurrentWar(clanTag);
  } catch (err) {
    if (err instanceof CocApiError && err.status === 403 && err.reason !== "accessDenied.invalidIp") {
      return { nextEnd: null, note: "War log is private, so regular wars can't be tracked." };
    }
    throw err;
  }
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

type RosterEvent = { player_tag: string; name: string; event: "join" | "leave"; at: string };

/**
 * Returns a function that tells who was in the clan at a given moment, rebuilt from the
 * current roster and the join/leave log. Members who were already in the clan when tracking
 * started are assumed to have been there before it too (the API doesn't say when anyone joined).
 */
function rosterHistory(clanTag: string) {
  const d = db();
  const current = d
    .prepare(`SELECT player_tag, name FROM clan_members WHERE clan_tag = ?`)
    .all(clanTag) as { player_tag: string; name: string }[];
  const events = d
    .prepare(`SELECT player_tag, name, event, at FROM member_events WHERE clan_tag = ? ORDER BY at, id`)
    .all(clanTag) as RosterEvent[];

  const first = new Map<string, RosterEvent>();
  for (const e of events) if (!first.has(e.player_tag)) first.set(e.player_tag, e);
  const atTrackingStart = new Map<string, string>();
  for (const m of current) if (!first.has(m.player_tag)) atTrackingStart.set(m.player_tag, m.name);
  for (const [tag, e] of first) if (e.event === "leave") atTrackingStart.set(tag, e.name); // left later

  return (iso: string) => {
    const roster = new Map(atTrackingStart);
    for (const e of events) {
      if (e.at > iso) break;
      if (e.event === "join") roster.set(e.player_tag, e.name);
      else roster.delete(e.player_tag);
    }
    return roster;
  };
}

/**
 * Weekends we didn't watch live only list the members who raided. Everyone else who was in the
 * clan for the whole weekend is added with 0 attacks, so skipping counts as missing all 5.
 * Weekends the API returned without any member list are left alone: there's nothing to compare.
 */
function estimateSkippers(clanTag: string) {
  const d = db();
  const raids = d
    .prepare(
      `SELECT r.id, r.start_time, r.end_time FROM raids r
       WHERE r.clan_tag = ? AND r.state = 'ended' AND r.roster_tracked = 0 AND r.roster_estimated = 0
         AND EXISTS (SELECT 1 FROM raid_members rm WHERE rm.raid_id = r.id)`,
    )
    .all(clanTag) as { id: number; start_time: string; end_time: string }[];
  if (!raids.length) return;
  const hasRoster = (d.prepare(`SELECT COUNT(*) AS n FROM clan_members WHERE clan_tag = ?`).get(clanTag) as { n: number }).n;
  if (!hasRoster) return; // roster not loaded yet; try again next poll

  const rosterAt = rosterHistory(clanTag);
  const add = d.prepare(
    `INSERT OR IGNORE INTO raid_members (raid_id, player_tag, name, attacks, attack_limit, bonus_attack_limit, loot)
     VALUES (?, ?, ?, 0, 5, 0, 0)`,
  );
  const mark = d.prepare(`UPDATE raids SET roster_estimated = 1 WHERE id = ?`);
  tx(() => {
    for (const r of raids) {
      const atEnd = rosterAt(r.end_time);
      for (const [tag, name] of rosterAt(r.start_time)) if (atEnd.has(tag)) add.run(r.id, tag, name);
      mark.run(r.id);
    }
  });
}

async function pollRaids(clanTag: string, firstPoll: boolean) {
  const { items } = await getRaidSeasons(clanTag, firstPoll ? 10 : 2);
  const d = db();
  const roster = d
    .prepare(`SELECT player_tag, name, joined_at FROM clan_members WHERE clan_tag = ?`)
    .all(clanTag) as { player_tag: string; name: string; joined_at: string | null }[];

  for (const season of items ?? []) {
    const start = apiTime(season.startTime);
    const end = apiTime(season.endTime);
    if (!start || !end) continue;

    const totals = [
      season.totalAttacks ?? null,
      season.enemyDistrictsDestroyed ?? null,
      season.offensiveReward ?? null,
      season.defensiveReward ?? null,
    ];

    const existing = d
      .prepare(`SELECT id, state FROM raids WHERE clan_tag = ? AND start_time = ?`)
      .get(clanTag, start) as { id: number; state: string } | undefined;
    if (existing?.state === "ended") {
      // Already final. Only fill in weekend totals that older versions didn't store.
      d.prepare(
        `UPDATE raids SET total_attacks = COALESCE(total_attacks, ?), districts_destroyed = COALESCE(districts_destroyed, ?),
           offensive_reward = COALESCE(offensive_reward, ?), defensive_reward = COALESCE(defensive_reward, ?)
         WHERE id = ?`,
      ).run(...totals, existing.id);
      continue;
    }

    tx(() => {
      let raidId: number;
      if (existing) {
        raidId = existing.id;
        d.prepare(
          `UPDATE raids SET state = ?, end_time = ?, total_loot = ?, raids_completed = ?, total_attacks = ?,
             districts_destroyed = ?, offensive_reward = ?, defensive_reward = ?, updated_at = ?,
             roster_tracked = roster_tracked OR ? WHERE id = ?`,
        ).run(season.state, end, season.capitalTotalLoot ?? 0, season.raidsCompleted ?? 0, ...totals, nowIso(),
          season.state === "ongoing" ? 1 : 0, raidId);
      } else {
        const r = d
          .prepare(
            `INSERT INTO raids (clan_tag, state, start_time, end_time, total_loot, raids_completed, total_attacks,
               districts_destroyed, offensive_reward, defensive_reward, roster_tracked, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(clanTag, season.state, start, end, season.capitalTotalLoot ?? 0, season.raidsCompleted ?? 0, ...totals,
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
        // Members who joined after the weekend started aren't expected to raid: they may
        // already have used their attacks in their previous clan.
        const expected = roster.filter((r) => !r.joined_at || r.joined_at <= start);
        const expectedTags = new Set(expected.map((r) => r.player_tag));
        const addIdle = d.prepare(
          `INSERT OR IGNORE INTO raid_members (raid_id, player_tag, name, attacks, attack_limit, bonus_attack_limit, loot)
           VALUES (?, ?, ?, 0, 5, 0, 0)`,
        );
        for (const r of expected) if (!participants.has(r.player_tag)) addIdle.run(raidId, r.player_tag, r.name);
        // Someone who left the clan (or joined mid-weekend) without attacking isn't charged.
        const idle = d
          .prepare(`SELECT player_tag FROM raid_members WHERE raid_id = ? AND attacks = 0`)
          .all(raidId) as { player_tag: string }[];
        const del = d.prepare(`DELETE FROM raid_members WHERE raid_id = ? AND player_tag = ?`);
        for (const i of idle) {
          if (!expectedTags.has(i.player_tag) && !participants.has(i.player_tag)) del.run(raidId, i.player_tag);
        }
      }
    });
  }

  estimateSkippers(clanTag);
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
