import db from './db.js';
import { GEM_CONFIG } from '../config/rewards.js';
import { getActiveUserWithSettings } from './userService.js';

export function exportUserData(userId) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) throw new Error('User not found.');

  const settings = db.prepare('SELECT * FROM settings WHERE user_id = ?').get(userId);
  const rangeHistory = db.prepare('SELECT * FROM rating_range_history WHERE user_id = ?').all(userId);
  const dailySets = db.prepare('SELECT * FROM daily_sets WHERE user_id = ?').all(userId);
  const dailyProblems = db.prepare('SELECT * FROM daily_problems WHERE user_id = ?').all(userId);
  const dailySummary = db.prepare('SELECT * FROM daily_summary WHERE user_id = ?').all(userId);
  const streakFreezes = db.prepare('SELECT * FROM streak_freezes WHERE user_id = ?').all(userId);
  const rewardEvents = db.prepare('SELECT * FROM reward_events WHERE user_id = ?').all(userId);
  const userAchievements = db.prepare('SELECT * FROM user_achievements WHERE user_id = ?').all(userId);
  const revisitItems = db.prepare('SELECT * FROM revisit_items WHERE user_id = ?').all(userId);

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    user,
    settings,
    rangeHistory,
    dailySets,
    dailyProblems,
    dailySummary,
    streakFreezes,
    rewardEvents,
    userAchievements,
    revisitItems,
  };
}

export function importUserData(userId, payload) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.dailySets)) {
    const err = new Error('Invalid backup JSON format.');
    err.status = 400;
    throw err;
  }

  db.exec('BEGIN TRANSACTION;');
  try {
    // Clear existing user progress
    db.prepare('DELETE FROM revisit_items WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM daily_problems WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM daily_sets WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM daily_summary WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM streak_freezes WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM reward_events WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM user_achievements WHERE user_id = ?').run(userId);

    if (payload.user) {
      db.prepare(
        `UPDATE users SET xp = ?, level = ?, gems = ?, freezes = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(
        Number(payload.user.xp || 0),
        Number(payload.user.level || 1),
        Number(payload.user.gems || 0),
        Number(payload.user.freezes ?? GEM_CONFIG.startingFreezes),
        userId
      );
    }

    const setIdMap = new Map();
    const insertSet = db.prepare(
      `INSERT INTO daily_sets (user_id, date, min_rating, max_rating, target_count, rerolls_used, warning, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const s of payload.dailySets || []) {
      const res = insertSet.run(
        userId,
        s.date,
        s.min_rating,
        s.max_rating,
        s.target_count,
        s.rerolls_used || 0,
        s.warning || null,
        s.created_at || new Date().toISOString()
      );
      setIdMap.set(s.id, Number(res.lastInsertRowid));
    }

    const probIdMap = new Map();
    const insertProb = db.prepare(
      `INSERT INTO daily_problems (
        set_id, user_id, contest_id, problem_index, name, rating, tags, status,
        slot_type, weak_tag, assigned_at, solved_at, time_taken_seconds, attempts,
        rerolled, solved_with_hidden_tags, solve_tz_offset, notes, xp_earned
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const p of payload.dailyProblems || []) {
      const mappedSetId = setIdMap.get(p.set_id);
      if (!mappedSetId) continue;
      const res = insertProb.run(
        mappedSetId,
        userId,
        p.contest_id,
        p.problem_index,
        p.name,
        p.rating,
        typeof p.tags === 'string' ? p.tags : JSON.stringify(p.tags || []),
        p.status || 'pending',
        p.slot_type || 'core',
        p.weak_tag || null,
        p.assigned_at || new Date().toISOString(),
        p.solved_at || null,
        p.time_taken_seconds ?? null,
        p.attempts || 0,
        p.rerolled ? 1 : 0,
        p.solved_with_hidden_tags ? 1 : 0,
        p.solve_tz_offset || 0,
        p.notes || '',
        p.xp_earned || 0
      );
      probIdMap.set(p.id, Number(res.lastInsertRowid));
    }

    const insertSummary = db.prepare(
      `INSERT OR REPLACE INTO daily_summary (user_id, date, assigned_count, solved_count, status, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const sum of payload.dailySummary || []) {
      insertSummary.run(
        userId,
        sum.date,
        sum.assigned_count || 0,
        sum.solved_count || 0,
        sum.status || 'missed',
        sum.updated_at || new Date().toISOString()
      );
    }

    const insertFreeze = db.prepare(
      `INSERT OR IGNORE INTO streak_freezes (user_id, date, week_key, created_at)
       VALUES (?, ?, ?, ?)`
    );
    for (const f of payload.streakFreezes || []) {
      insertFreeze.run(userId, f.date, f.week_key || '', f.created_at || new Date().toISOString());
    }

    const insertReward = db.prepare(
      `INSERT OR IGNORE INTO reward_events (user_id, type, amount, reason, source_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const r of payload.rewardEvents || []) {
      insertReward.run(
        userId,
        r.type,
        r.amount,
        r.reason,
        `${r.source_key}:imp:${userId}`,
        r.created_at || new Date().toISOString()
      );
    }

    const insertAch = db.prepare(
      `INSERT OR IGNORE INTO user_achievements (user_id, achievement_id, unlocked_at)
       VALUES (?, ?, ?)`
    );
    for (const a of payload.userAchievements || []) {
      insertAch.run(userId, a.achievement_id, a.unlocked_at || new Date().toISOString());
    }

    const insertRevisit = db.prepare(
      `INSERT OR IGNORE INTO revisit_items (user_id, problem_id, reason, notes, status, added_at, done_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const ri of payload.revisitItems || []) {
      const mappedProbId = probIdMap.get(ri.problem_id);
      if (!mappedProbId) continue;
      insertRevisit.run(
        userId,
        mappedProbId,
        ri.reason || 'manual',
        ri.notes || '',
        ri.status || 'pending',
        ri.added_at || new Date().toISOString(),
        ri.done_at || null
      );
    }

    db.exec('COMMIT;');
    return getActiveUserWithSettings();
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function resetUserProgress(userId) {
  db.exec('BEGIN TRANSACTION;');
  try {
    db.prepare('DELETE FROM revisit_items WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM daily_problems WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM daily_sets WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM daily_summary WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM streak_freezes WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM reward_events WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM user_achievements WHERE user_id = ?').run(userId);
    db.prepare(
      `UPDATE users SET xp = ?, level = 1, gems = ?, freezes = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(GEM_CONFIG.startingXp, GEM_CONFIG.startingGems, GEM_CONFIG.startingFreezes, userId);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
