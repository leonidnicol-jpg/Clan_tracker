import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS clans (
  tag            TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  badge_url      TEXT,
  level          INTEGER,
  member_count   INTEGER,
  added_at       TEXT NOT NULL,
  last_polled_at TEXT,
  next_poll_at   TEXT NOT NULL,
  last_error     TEXT,
  info_json      TEXT -- description, war record, leagues, etc. from the API
);

-- Current roster. Rows are upserted on every poll; members who leave are removed.
CREATE TABLE IF NOT EXISTS clan_members (
  clan_tag           TEXT NOT NULL REFERENCES clans(tag) ON DELETE CASCADE,
  player_tag         TEXT NOT NULL,
  name               TEXT NOT NULL,
  th                 INTEGER,
  role               TEXT,
  exp_level          INTEGER,
  trophies           INTEGER,
  builder_trophies   INTEGER,
  league_name        TEXT,
  league_icon        TEXT,
  donations          INTEGER,
  donations_received INTEGER,
  clan_rank          INTEGER,
  joined_at          TEXT, -- NULL = was already in the clan when tracking started
  PRIMARY KEY (clan_tag, player_tag)
);

-- Join / leave log, built by comparing the roster between polls.
CREATE TABLE IF NOT EXISTS member_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  clan_tag   TEXT NOT NULL REFERENCES clans(tag) ON DELETE CASCADE,
  player_tag TEXT NOT NULL,
  name       TEXT NOT NULL,
  th         INTEGER,
  event      TEXT NOT NULL CHECK (event IN ('join', 'leave')),
  at         TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS member_events_clan ON member_events (clan_tag, at);

-- One row per war the clan fought (regular or a single CWL round).
CREATE TABLE IF NOT EXISTS wars (
  id                     INTEGER PRIMARY KEY AUTOINCREMENT,
  clan_tag               TEXT NOT NULL REFERENCES clans(tag) ON DELETE CASCADE,
  type                   TEXT NOT NULL CHECK (type IN ('regular', 'cwl')),
  state                  TEXT NOT NULL,
  opponent_tag           TEXT NOT NULL,
  opponent_name          TEXT,
  opponent_badge         TEXT,
  preparation_start_time TEXT NOT NULL,
  start_time             TEXT,
  end_time               TEXT NOT NULL,
  team_size              INTEGER,
  attacks_per_member     INTEGER NOT NULL,
  cwl_season             TEXT,
  war_tag                TEXT,
  clan_stars             INTEGER,
  opponent_stars         INTEGER,
  clan_destruction       REAL,
  opponent_destruction   REAL,
  clan_attacks           INTEGER,
  opponent_attacks       INTEGER,
  updated_at             TEXT NOT NULL,
  UNIQUE (clan_tag, opponent_tag, preparation_start_time)
);
CREATE INDEX IF NOT EXISTS wars_clan_end ON wars (clan_tag, type, end_time);

CREATE TABLE IF NOT EXISTS war_members (
  war_id            INTEGER NOT NULL REFERENCES wars(id) ON DELETE CASCADE,
  player_tag        TEXT NOT NULL,
  name              TEXT NOT NULL,
  th                INTEGER,
  map_position      INTEGER,
  attacks_used      INTEGER NOT NULL,
  stars             INTEGER NOT NULL,
  destruction_total REAL NOT NULL,
  three_stars       INTEGER NOT NULL,
  PRIMARY KEY (war_id, player_tag)
);

-- Every individual attack in a war. side = 'attack': one of our members attacked.
-- side = 'defense': the opponent attacked one of our members.
CREATE TABLE IF NOT EXISTS war_attacks (
  war_id        INTEGER NOT NULL REFERENCES wars(id) ON DELETE CASCADE,
  side          TEXT NOT NULL CHECK (side IN ('attack', 'defense')),
  attack_order  INTEGER,
  attacker_tag  TEXT NOT NULL,
  attacker_name TEXT,
  attacker_th   INTEGER,
  attacker_pos  INTEGER,
  defender_tag  TEXT NOT NULL,
  defender_name TEXT,
  defender_th   INTEGER,
  defender_pos  INTEGER,
  stars         INTEGER NOT NULL,
  destruction   REAL NOT NULL,
  duration      INTEGER
);
CREATE INDEX IF NOT EXISTS war_attacks_war ON war_attacks (war_id, side);

-- CWL seasons. An ended season's end_time is the boundary where "monthly" resets.
CREATE TABLE IF NOT EXISTS cwl_seasons (
  clan_tag TEXT NOT NULL REFERENCES clans(tag) ON DELETE CASCADE,
  season   TEXT NOT NULL,
  state    TEXT NOT NULL,
  end_time TEXT,
  PRIMARY KEY (clan_tag, season)
);

-- Which CWL war tags involve this clan (so each tag is only checked once).
CREATE TABLE IF NOT EXISTS cwl_war_tags (
  clan_tag TEXT NOT NULL REFERENCES clans(tag) ON DELETE CASCADE,
  war_tag  TEXT NOT NULL,
  ours     INTEGER NOT NULL,
  PRIMARY KEY (clan_tag, war_tag)
);

CREATE TABLE IF NOT EXISTS raids (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  clan_tag            TEXT NOT NULL REFERENCES clans(tag) ON DELETE CASCADE,
  state               TEXT NOT NULL,
  start_time          TEXT NOT NULL,
  end_time            TEXT NOT NULL,
  total_loot          INTEGER,
  raids_completed     INTEGER,
  total_attacks       INTEGER,
  districts_destroyed INTEGER,
  offensive_reward    INTEGER,
  defensive_reward    INTEGER,
  -- 1 when we saw the raid while it was ongoing, so members who never
  -- attacked are known and counted as missing all their attacks.
  roster_tracked      INTEGER NOT NULL DEFAULT 0,
  -- 1 when the raid wasn't watched live and the members who skipped it were
  -- filled in from the clan roster of that weekend (see estimateSkippers).
  roster_estimated    INTEGER NOT NULL DEFAULT 0,
  updated_at          TEXT NOT NULL,
  UNIQUE (clan_tag, start_time)
);
CREATE INDEX IF NOT EXISTS raids_clan_end ON raids (clan_tag, end_time);

CREATE TABLE IF NOT EXISTS raid_members (
  raid_id            INTEGER NOT NULL REFERENCES raids(id) ON DELETE CASCADE,
  player_tag         TEXT NOT NULL,
  name               TEXT NOT NULL,
  attacks            INTEGER NOT NULL,
  attack_limit       INTEGER NOT NULL,
  bonus_attack_limit INTEGER NOT NULL,
  loot               INTEGER NOT NULL,
  PRIMARY KEY (raid_id, player_tag)
);
`;

// Columns added after the first release. Databases created earlier (like the live
// one on Railway) get them added in place; existing data is kept.
const ADDED_COLUMNS: [table: string, column: string, type: string][] = [
  ["clans", "info_json", "TEXT"],
  ["clan_members", "exp_level", "INTEGER"],
  ["clan_members", "trophies", "INTEGER"],
  ["clan_members", "builder_trophies", "INTEGER"],
  ["clan_members", "league_name", "TEXT"],
  ["clan_members", "league_icon", "TEXT"],
  ["clan_members", "donations", "INTEGER"],
  ["clan_members", "donations_received", "INTEGER"],
  ["clan_members", "clan_rank", "INTEGER"],
  ["clan_members", "joined_at", "TEXT"],
  ["wars", "opponent_badge", "TEXT"],
  ["wars", "start_time", "TEXT"],
  ["wars", "clan_attacks", "INTEGER"],
  ["wars", "opponent_attacks", "INTEGER"],
  ["raids", "total_attacks", "INTEGER"],
  ["raids", "districts_destroyed", "INTEGER"],
  ["raids", "offensive_reward", "INTEGER"],
  ["raids", "defensive_reward", "INTEGER"],
  ["raids", "roster_estimated", "INTEGER NOT NULL DEFAULT 0"],
];

function migrate(db: DatabaseSync) {
  const columns = new Map<string, Set<string>>();
  for (const [table, column, type] of ADDED_COLUMNS) {
    if (!columns.has(table)) {
      const info = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
      columns.set(table, new Set(info.map((c) => c.name)));
    }
    const have = columns.get(table)!;
    if (!have.has(column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
      have.add(column);
    }
  }
}

function open(): DatabaseSync {
  const file = path.resolve(/*turbopackIgnore: true*/ process.env.DATABASE_PATH ?? "data/clan-tracker.db");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

const g = globalThis as unknown as { __clanTrackerDb?: DatabaseSync };

export function db(): DatabaseSync {
  g.__clanTrackerDb ??= open();
  return g.__clanTrackerDb;
}

export function tx<T>(fn: () => T): T {
  const d = db();
  d.exec("BEGIN");
  try {
    const result = fn();
    d.exec("COMMIT");
    return result;
  } catch (err) {
    d.exec("ROLLBACK");
    throw err;
  }
}
