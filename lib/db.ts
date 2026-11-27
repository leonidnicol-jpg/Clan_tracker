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
  last_error     TEXT
);

-- Current roster, replaced on every poll.
CREATE TABLE IF NOT EXISTS clan_members (
  clan_tag   TEXT NOT NULL REFERENCES clans(tag) ON DELETE CASCADE,
  player_tag TEXT NOT NULL,
  name       TEXT NOT NULL,
  th         INTEGER,
  role       TEXT,
  PRIMARY KEY (clan_tag, player_tag)
);

-- One row per war the clan fought (regular or a single CWL round).
CREATE TABLE IF NOT EXISTS wars (
  id                     INTEGER PRIMARY KEY AUTOINCREMENT,
  clan_tag               TEXT NOT NULL REFERENCES clans(tag) ON DELETE CASCADE,
  type                   TEXT NOT NULL CHECK (type IN ('regular', 'cwl')),
  state                  TEXT NOT NULL,
  opponent_tag           TEXT NOT NULL,
  opponent_name          TEXT,
  preparation_start_time TEXT NOT NULL,
  end_time               TEXT NOT NULL,
  team_size              INTEGER,
  attacks_per_member     INTEGER NOT NULL,
  cwl_season             TEXT,
  war_tag                TEXT,
  clan_stars             INTEGER,
  opponent_stars         INTEGER,
  clan_destruction       REAL,
  opponent_destruction   REAL,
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
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  clan_tag        TEXT NOT NULL REFERENCES clans(tag) ON DELETE CASCADE,
  state           TEXT NOT NULL,
  start_time      TEXT NOT NULL,
  end_time        TEXT NOT NULL,
  total_loot      INTEGER,
  raids_completed INTEGER,
  -- 1 when we saw the raid while it was ongoing, so members who never
  -- attacked are known and counted as missing all their attacks.
  roster_tracked  INTEGER NOT NULL DEFAULT 0,
  updated_at      TEXT NOT NULL,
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

function open(): DatabaseSync {
  const file = path.resolve(/*turbopackIgnore: true*/ process.env.DATABASE_PATH ?? "data/clan-tracker.db");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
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
