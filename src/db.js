// SQLite via Node's built-in driver (Node >= 22.13). No external dependencies.
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'vouch.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  pass_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  name TEXT NOT NULL,
  elitmus_id TEXT NOT NULL,
  gender TEXT,               -- M | F | NB
  interested_in TEXT,        -- comma list of M,F,NB
  birth_year INTEGER,
  city TEXT,
  batch INTEGER,
  company TEXT,
  bio TEXT,
  photo TEXT,                -- small data URL, optional
  hue INTEGER DEFAULT 200,
  answers TEXT DEFAULT '{}', -- onboarding questionnaire JSON
  onboarded INTEGER DEFAULT 0,
  work_verified INTEGER DEFAULT 0,
  paused INTEGER DEFAULT 0,
  is_admin INTEGER DEFAULT 0,
  demo_story INTEGER DEFAULT 0, -- seeded story accounts are kept out of the matching pool
  consent_at TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS intros (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  a_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  b_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'rounds',  -- rounds | reveal | open | closed
  score INTEGER DEFAULT 0,
  content_seed INTEGER DEFAULT 0,
  alias_a TEXT, alias_b TEXT,
  revealed_at TEXT,
  plan_deadline TEXT,       -- reveal + 7 days to plan a meet, else fades out
  closed_reason TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS intro_answers (
  intro_id INTEGER NOT NULL REFERENCES intros(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  round INTEGER NOT NULL,
  answer TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (intro_id, user_id, round)
);
CREATE TABLE IF NOT EXISTS reveal_choices (
  intro_id INTEGER NOT NULL REFERENCES intros(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  choice TEXT NOT NULL,     -- yes | no (never shown to the other person)
  PRIMARY KEY (intro_id, user_id)
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  intro_id INTEGER NOT NULL REFERENCES intros(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS venues (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  city TEXT NOT NULL, name TEXT NOT NULL, area TEXT, kind TEXT,
  offer TEXT, checkin_code TEXT NOT NULL, cpa INTEGER DEFAULT 75
);
CREATE TABLE IF NOT EXISTS meets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  intro_id INTEGER NOT NULL REFERENCES intros(id) ON DELETE CASCADE,
  proposer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  venue_id INTEGER NOT NULL REFERENCES venues(id),
  starts_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'proposed', -- proposed | pledging | confirmed | declined | lapsed | settled
  pledge INTEGER DEFAULT 149,
  experience_id INTEGER REFERENCES experiences(id),
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS meet_parts (
  meet_id INTEGER NOT NULL REFERENCES meets(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  paid INTEGER DEFAULT 0,
  checked_in INTEGER DEFAULT 0,
  signal TEXT,              -- again | not
  outcome TEXT,             -- refunded | forfeited | compensated
  PRIMARY KEY (meet_id, user_id)
);
-- Date experiences for two, sold by partner venues. Vouch takes a commission.
CREATE TABLE IF NOT EXISTS experiences (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  venue_id INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  title TEXT NOT NULL, blurb TEXT, price INTEGER NOT NULL, minutes INTEGER DEFAULT 90
);
-- Money movements. 'platform' rows are company revenue.
CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  kind TEXT NOT NULL,   -- pledge_hold | pledge_refund | pledge_comp | noshow_fee | venue_cpa | experience
  amount INTEGER NOT NULL,
  platform INTEGER NOT NULL DEFAULT 0,
  ref TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_id INTEGER, reported_id INTEGER, intro_id INTEGER,
  reason TEXT, created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS blocks (
  blocker_id INTEGER NOT NULL, blocked_id INTEGER NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id)
);
`);

const one = (sql, ...p) => db.prepare(sql).get(...p);
const all = (sql, ...p) => db.prepare(sql).all(...p);
const run = (sql, ...p) => db.prepare(sql).run(...p);
const tx = (fn) => {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
};

function wipe() {
  const tables = all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").map((t) => t.name);
  db.exec('PRAGMA foreign_keys = OFF');
  tx(() => { for (const t of tables) run(`DELETE FROM ${t}`); try { run('DELETE FROM sqlite_sequence'); } catch {} });
  db.exec('PRAGMA foreign_keys = ON');
}

module.exports = { db, one, all, run, tx, wipe, DB_PATH };
