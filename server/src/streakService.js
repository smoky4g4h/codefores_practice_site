import db from './db.js';
import { getPracticeDateInfo } from './dailyService.js';
import { getActiveUserWithSettings } from './userService.js';
import { GEM_CONFIG } from '../config/rewards.js';

export const FREEZE_LOOKBACK_DAYS = 2;

export function addDays(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getIsoWeekKey(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt - yearStart) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getMondayOfWeek(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() - (dayNum - 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function upsertDailySummary(userId, date) {
  const setRow = db
    .prepare('SELECT id FROM daily_sets WHERE user_id = ? AND date = ?')
    .get(userId, date);
  if (!setRow) return null;

  const problems = db
    .prepare('SELECT status FROM daily_problems WHERE set_id = ?')
    .all(setRow.id);

  const assignedCount = problems.length;
  const solvedCount = problems.filter((p) => p.status === 'solved').length;

  const freezeRow = db
    .prepare('SELECT id FROM streak_freezes WHERE user_id = ? AND date = ?')
    .get(userId, date);

  let status = 'missed';
  if (assignedCount > 0 && solvedCount >= assignedCount) {
    status = 'complete';
  } else if (freezeRow) {
    status = 'frozen';
  } else if (solvedCount > 0) {
    status = 'partial';
  }

  db.prepare(
    `INSERT INTO daily_summary (user_id, date, assigned_count, solved_count, status, updated_at)
     VALUES (?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id, date) DO UPDATE SET
       assigned_count = excluded.assigned_count,
       solved_count = excluded.solved_count,
       status = excluded.status,
       updated_at = datetime('now')`
  ).run(userId, date, assignedCount, solvedCount, status);

  return { date, assignedCount, solvedCount, status };
}

function consumeFreezeForDate(userId, date) {
  const userRow = db.prepare('SELECT freezes FROM users WHERE id = ?').get(userId);
  if (!userRow || userRow.freezes <= 0) return false;

  const existing = db
    .prepare('SELECT id FROM streak_freezes WHERE user_id = ? AND date = ?')
    .get(userId, date);
  if (existing) return false;

  const weekKey = getIsoWeekKey(date);
  db.prepare('UPDATE users SET freezes = freezes - 1 WHERE id = ? AND freezes > 0').run(userId);
  db.prepare(
    `INSERT INTO streak_freezes (user_id, date, week_key)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id, date) DO NOTHING`
  ).run(userId, date, weekKey);

  db.prepare(
    `INSERT INTO daily_summary (user_id, date, assigned_count, solved_count, status, updated_at)
     VALUES (?, ?, 0, 0, 'frozen', datetime('now'))
     ON CONFLICT(user_id, date) DO UPDATE SET
       status = CASE WHEN daily_summary.status = 'complete' THEN 'complete' ELSE 'frozen' END,
       updated_at = datetime('now')`
  ).run(userId, date);

  return true;
}

export function autoApplyFreezesIfEnabled(userId, todayDateStr, autoUseFreeze = true) {
  if (!autoUseFreeze) return [];
  const autoFrozenDates = [];

  // Check last 2 days in chronological order (e.g. 2 days ago, then yesterday)
  for (let offset = -FREEZE_LOOKBACK_DAYS; offset <= -1; offset++) {
    const d = addDays(todayDateStr, offset);
    const summary = db
      .prepare('SELECT status, assigned_count, solved_count FROM daily_summary WHERE user_id = ? AND date = ?')
      .get(userId, d);

    // Only auto-freeze truly missed days (0 solved, assigned > 0); never consume on partial days
    if (summary && summary.status === 'missed' && summary.solved_count === 0 && summary.assigned_count > 0) {
      if (consumeFreezeForDate(userId, d)) {
        autoFrozenDates.push(d);
      }
    }
  }

  return autoFrozenDates;
}

export function computeStreaksFromSummaries(
  summaries,
  todayDateStr,
  weeklyGoal = 5,
  freezesInventory = 1
) {
  const byDate = new Map();
  for (const s of summaries) {
    byDate.set(s.date, s);
  }

  const isStreakDay = (dateStr) => {
    const entry = byDate.get(dateStr);
    return entry && (entry.status === 'complete' || entry.status === 'frozen');
  };

  // Current streak: start at today if complete/frozen, otherwise yesterday
  let currentStreak = 0;
  let cursor = isStreakDay(todayDateStr) ? todayDateStr : addDays(todayDateStr, -1);
  while (isStreakDay(cursor)) {
    currentStreak++;
    cursor = addDays(cursor, -1);
  }

  // Longest streak across all recorded dates
  const streakDates = summaries
    .filter((s) => s.status === 'complete' || s.status === 'frozen')
    .map((s) => s.date)
    .sort();

  let longestStreak = 0;
  let run = 0;
  let prevDate = null;
  for (const d of streakDates) {
    if (prevDate && addDays(prevDate, 1) === d) {
      run++;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prevDate = d;
  }

  // Weekly goal: count complete days (frozen does NOT count toward weekly goal)
  const weekMonday = getMondayOfWeek(todayDateStr);
  let weeklyCompleted = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(weekMonday, i);
    const entry = byDate.get(d);
    if (entry && entry.status === 'complete') {
      weeklyCompleted++;
    }
  }

  return {
    currentStreak,
    longestStreak,
    weeklyCompleted,
    weeklyGoal,
    freezesLeft: freezesInventory,
    maxFreezes: GEM_CONFIG.maxFreezesInventory,
  };
}

export function getStreaksAndHeatmap({ tzOffsetMinutes = 0, now = new Date() } = {}) {
  const active = getActiveUserWithSettings();
  if (!active) throw new Error('No active user configured.');

  const { user, settings } = active;
  const { date: todayDateStr } = getPracticeDateInfo({
    now,
    tzOffsetMinutes,
    resetTime: settings.resetTime,
  });

  // Ensure today and last 2 days' summaries are up-to-date
  upsertDailySummary(user.id, todayDateStr);
  upsertDailySummary(user.id, addDays(todayDateStr, -1));
  upsertDailySummary(user.id, addDays(todayDateStr, -2));

  // Auto-apply streak freezes if enabled
  const autoFrozenDates = autoApplyFreezesIfEnabled(
    user.id,
    todayDateStr,
    settings.autoUseFreeze !== false
  );

  const freshUser = db.prepare('SELECT freezes FROM users WHERE id = ?').get(user.id);
  const freezesInventory = freshUser?.freezes ?? user.freezes ?? 0;

  const summaries = db
    .prepare('SELECT date, assigned_count, solved_count, status FROM daily_summary WHERE user_id = ? ORDER BY date ASC')
    .all(user.id)
    .map((r) => ({
      date: r.date,
      assignedCount: r.assigned_count,
      solvedCount: r.solved_count,
      status: r.status,
    }));

  const streaks = computeStreaksFromSummaries(
    summaries,
    todayDateStr,
    settings.weeklyGoal || 5,
    freezesInventory
  );

  // Solved problem names per date for heatmap tooltips
  const solvedRows = db
    .prepare(
      `SELECT ds.date, dp.name, dp.contest_id, dp.problem_index
       FROM daily_problems dp
       JOIN daily_sets ds ON ds.id = dp.set_id
       WHERE dp.user_id = ? AND dp.status = 'solved'
       ORDER BY ds.date ASC, dp.id ASC`
    )
    .all(user.id);

  const solvedNamesByDate = new Map();
  for (const r of solvedRows) {
    if (!solvedNamesByDate.has(r.date)) solvedNamesByDate.set(r.date, []);
    solvedNamesByDate.get(r.date).push(`${r.contest_id}${r.problem_index}: ${r.name}`);
  }

  const summaryMap = new Map(summaries.map((s) => [s.date, s]));

  // Build 365 days ending on todayDateStr
  const heatmap = [];
  for (let offset = -364; offset <= 0; offset++) {
    const d = addDays(todayDateStr, offset);
    const s = summaryMap.get(d);
    heatmap.push({
      date: d,
      status: s ? s.status : 'none',
      assignedCount: s ? s.assignedCount : 0,
      solvedCount: s ? s.solvedCount : 0,
      solvedProblemNames: solvedNamesByDate.get(d) || [],
    });
  }

  // Only the last 2 missed days can be frozen after the fact
  const missedCandidates = [];
  for (let offset = -1; offset >= -FREEZE_LOOKBACK_DAYS; offset--) {
    const d = addDays(todayDateStr, offset);
    const s = summaryMap.get(d);
    if (s && s.status === 'missed') {
      missedCandidates.push(d);
    }
  }

  return {
    todayDate: todayDateStr,
    streaks,
    heatmap,
    missedCandidates,
    autoFrozenDates,
  };
}

export function applyStreakFreeze({ date, tzOffsetMinutes = 0, now = new Date() } = {}) {
  const active = getActiveUserWithSettings();
  if (!active) throw new Error('No active user configured.');

  const { user, settings } = active;
  const { date: todayDateStr } = getPracticeDateInfo({
    now,
    tzOffsetMinutes,
    resetTime: settings.resetTime,
  });

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) {
    const err = new Error('Invalid date format.');
    err.status = 400;
    throw err;
  }

  const minAllowedDate = addDays(todayDateStr, -FREEZE_LOOKBACK_DAYS);
  if (date >= todayDateStr || date < minAllowedDate) {
    const err = new Error('Only the last 2 missed days can be frozen.');
    err.status = 400;
    throw err;
  }

  const summary = db
    .prepare('SELECT status FROM daily_summary WHERE user_id = ? AND date = ?')
    .get(user.id, date);
  if (summary && summary.status === 'frozen') {
    const err = new Error('This day is already frozen.');
    err.status = 400;
    throw err;
  }
  if (summary && summary.status === 'complete') {
    const err = new Error('This day is already complete.');
    err.status = 400;
    throw err;
  }

  const freshUser = db.prepare('SELECT freezes FROM users WHERE id = ?').get(user.id);
  if (!freshUser || freshUser.freezes <= 0) {
    const err = new Error('You have no streak freezes left. Buy one in the Shop for 50 gems.');
    err.status = 400;
    throw err;
  }

  consumeFreezeForDate(user.id, date);
  return getStreaksAndHeatmap({ tzOffsetMinutes, now });
}
