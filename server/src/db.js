import { DatabaseSync } from 'node:sqlite';
import { migrateLegacyDatabase, pickUsableDbPath } from './paths.js';

// Pick a writable location (repo-root-anchored), then pull in any database a
// pre-fix launch left behind in a stray location.
const dbPath = pickUsableDbPath();
migrateLegacyDatabase(dbPath);

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    handle TEXT NOT NULL UNIQUE COLLATE NOCASE,
    avatar TEXT,
    title_photo TEXT,
    rank TEXT,
    max_rank TEXT,
    rating INTEGER,
    max_rating INTEGER,
    initial_rating INTEGER,
    xp INTEGER NOT NULL DEFAULT 0,
    level INTEGER NOT NULL DEFAULT 1,
    gems INTEGER NOT NULL DEFAULT 0,
    freezes INTEGER NOT NULL DEFAULT 1,
    is_active INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    rating_mode TEXT NOT NULL DEFAULT 'manual' CHECK (rating_mode IN ('manual', 'auto')),
    min_rating INTEGER NOT NULL DEFAULT 1000,
    max_rating INTEGER NOT NULL DEFAULT 1400,
    offset_min INTEGER NOT NULL DEFAULT 100,
    offset_max INTEGER NOT NULL DEFAULT 200,
    daily_count INTEGER NOT NULL DEFAULT 4,
    weekday_count INTEGER,
    weekend_count INTEGER,
    preferred_tags TEXT NOT NULL DEFAULT '[]',
    avoided_tags TEXT NOT NULL DEFAULT '[]',
    reset_time TEXT NOT NULL DEFAULT '00:00',
    hide_tags INTEGER NOT NULL DEFAULT 1,
    weekly_goal INTEGER NOT NULL DEFAULT 5,
    auto_use_freeze INTEGER NOT NULL DEFAULT 1,
    revisit_slow_minutes INTEGER NOT NULL DEFAULT 60,
    notification_prefs TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS daily_sets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    min_rating INTEGER NOT NULL,
    max_rating INTEGER NOT NULL,
    target_count INTEGER NOT NULL,
    rerolls_used INTEGER NOT NULL DEFAULT 0,
    warning TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, date)
  );

  CREATE TABLE IF NOT EXISTS daily_problems (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    set_id INTEGER NOT NULL REFERENCES daily_sets(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    contest_id INTEGER NOT NULL,
    problem_index TEXT NOT NULL,
    name TEXT NOT NULL,
    rating INTEGER NOT NULL,
    tags TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'attempted', 'solved')),
    slot_type TEXT NOT NULL DEFAULT 'core',
    weak_tag TEXT,
    assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
    solved_at TEXT,
    time_taken_seconds INTEGER,
    attempts INTEGER NOT NULL DEFAULT 0,
    rerolled INTEGER NOT NULL DEFAULT 0,
    solved_with_hidden_tags INTEGER NOT NULL DEFAULT 0,
    solve_tz_offset INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    xp_earned INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS daily_summary (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    assigned_count INTEGER NOT NULL DEFAULT 0,
    solved_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'missed' CHECK (status IN ('complete', 'partial', 'missed', 'frozen')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, date)
  );

  CREATE TABLE IF NOT EXISTS streak_freezes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    week_key TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, date)
  );

  CREATE TABLE IF NOT EXISTS rating_range_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mode TEXT NOT NULL,
    min_rating INTEGER NOT NULL,
    max_rating INTEGER NOT NULL,
    reason TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS api_cache (
    cache_key TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS reward_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('xp', 'gem')),
    amount INTEGER NOT NULL,
    reason TEXT NOT NULL,
    source_key TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS user_achievements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    achievement_id TEXT NOT NULL,
    unlocked_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, achievement_id)
  );

  CREATE TABLE IF NOT EXISTS revisit_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    problem_id INTEGER NOT NULL UNIQUE REFERENCES daily_problems(id) ON DELETE CASCADE,
    reason TEXT NOT NULL CHECK (reason IN ('unsolved', 'slow', 'many_attempts', 'manual')),
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done')),
    added_at TEXT NOT NULL DEFAULT (datetime('now')),
    done_at TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_daily_sets_user_date ON daily_sets(user_id, date);
  CREATE INDEX IF NOT EXISTS idx_daily_problems_user_status_rating ON daily_problems(user_id, status, rating);
  CREATE INDEX IF NOT EXISTS idx_revisit_user_status ON revisit_items(user_id, status);
`);

// Safe migrations for existing databases
const userCols = db.prepare('PRAGMA table_info(users)').all();
if (!userCols.some((c) => c.name === 'initial_rating')) {
  db.exec('ALTER TABLE users ADD COLUMN initial_rating INTEGER;');
}
if (!userCols.some((c) => c.name === 'xp')) {
  db.exec('ALTER TABLE users ADD COLUMN xp INTEGER NOT NULL DEFAULT 0;');
}
if (!userCols.some((c) => c.name === 'level')) {
  db.exec('ALTER TABLE users ADD COLUMN level INTEGER NOT NULL DEFAULT 1;');
}
if (!userCols.some((c) => c.name === 'gems')) {
  db.exec('ALTER TABLE users ADD COLUMN gems INTEGER NOT NULL DEFAULT 0;');
}
if (!userCols.some((c) => c.name === 'freezes')) {
  db.exec('ALTER TABLE users ADD COLUMN freezes INTEGER NOT NULL DEFAULT 1;');
}

const settingsCols = db.prepare('PRAGMA table_info(settings)').all();
if (!settingsCols.some((c) => c.name === 'hide_tags')) {
  db.exec('ALTER TABLE settings ADD COLUMN hide_tags INTEGER NOT NULL DEFAULT 1;');
}
if (!settingsCols.some((c) => c.name === 'weekly_goal')) {
  db.exec('ALTER TABLE settings ADD COLUMN weekly_goal INTEGER NOT NULL DEFAULT 5;');
}
if (!settingsCols.some((c) => c.name === 'auto_use_freeze')) {
  db.exec('ALTER TABLE settings ADD COLUMN auto_use_freeze INTEGER NOT NULL DEFAULT 1;');
}
if (!settingsCols.some((c) => c.name === 'revisit_slow_minutes')) {
  db.exec('ALTER TABLE settings ADD COLUMN revisit_slow_minutes INTEGER NOT NULL DEFAULT 60;');
}
if (!settingsCols.some((c) => c.name === 'notification_prefs')) {
  db.exec("ALTER TABLE settings ADD COLUMN notification_prefs TEXT NOT NULL DEFAULT '{}';");
}

const dailyProbCols = db.prepare('PRAGMA table_info(daily_problems)').all();
if (!dailyProbCols.some((c) => c.name === 'time_taken_seconds')) {
  db.exec('ALTER TABLE daily_problems ADD COLUMN time_taken_seconds INTEGER;');
}
if (!dailyProbCols.some((c) => c.name === 'solved_with_hidden_tags')) {
  db.exec('ALTER TABLE daily_problems ADD COLUMN solved_with_hidden_tags INTEGER NOT NULL DEFAULT 0;');
}
if (!dailyProbCols.some((c) => c.name === 'solve_tz_offset')) {
  db.exec('ALTER TABLE daily_problems ADD COLUMN solve_tz_offset INTEGER NOT NULL DEFAULT 0;');
}
if (!dailyProbCols.some((c) => c.name === 'notes')) {
  db.exec("ALTER TABLE daily_problems ADD COLUMN notes TEXT NOT NULL DEFAULT '';");
}
if (!dailyProbCols.some((c) => c.name === 'xp_earned')) {
  db.exec('ALTER TABLE daily_problems ADD COLUMN xp_earned INTEGER NOT NULL DEFAULT 0;');
}

export default db;
