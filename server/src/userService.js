import db from './db.js';
import { getUserInfo, getUserRating } from './cfClient.js';
import { GEM_CONFIG, getLevelInfo } from '../config/rewards.js';

export const MIN_CF_RATING = 800;
export const MAX_CF_RATING = 3500;

export function clampRating(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return MIN_CF_RATING;
  const rounded = Math.round(num / 100) * 100;
  return Math.max(MIN_CF_RATING, Math.min(MAX_CF_RATING, rounded));
}

export function computeEffectiveRange(user, settings) {
  if (settings.ratingMode === 'auto' && typeof user?.rating === 'number') {
    const rawMin = clampRating(user.rating + (settings.offsetMin ?? 100));
    const rawMax = clampRating(user.rating + (settings.offsetMax ?? 200));
    return {
      minRating: Math.min(rawMin, rawMax),
      maxRating: Math.max(rawMin, rawMax),
      effectiveMode: 'auto',
      fellBackToManual: false,
    };
  }

  const minRating = clampRating(settings.minRating ?? 1000);
  const maxRating = clampRating(settings.maxRating ?? 1400);
  return {
    minRating: Math.min(minRating, maxRating),
    maxRating: Math.max(minRating, maxRating),
    effectiveMode: 'manual',
    fellBackToManual: settings.ratingMode === 'auto' && typeof user?.rating !== 'number',
  };
}

function formatUserRow(row) {
  if (!row) return null;
  const levelInfo = getLevelInfo(row.xp ?? 0);
  return {
    id: row.id,
    handle: row.handle,
    avatar: row.avatar,
    titlePhoto: row.title_photo,
    rank: row.rank || 'unrated',
    maxRank: row.max_rank || 'unrated',
    rating: row.rating,
    maxRating: row.max_rating,
    initialRating: row.initial_rating ?? row.rating ?? null,
    xp: row.xp ?? 0,
    level: levelInfo.level,
    levelTitle: levelInfo.title,
    levelTitleColor: levelInfo.titleColor,
    xpIntoLevel: levelInfo.xpIntoLevel,
    xpForNextLevel: levelInfo.xpForNextLevel,
    levelProgressPct: levelInfo.progressPct,
    gems: row.gems ?? 0,
    freezes: row.freezes ?? GEM_CONFIG.startingFreezes,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const DEFAULT_NOTIFICATION_PREFS = {
  enabled: false,
  reminderTime: '20:00',
  streakRiskAlert: true,
  freezeUsedAlert: true,
  contestReminder: true,
  quietStart: '23:00',
  quietEnd: '07:00',
};

function parseNotificationPrefs(raw) {
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw || {};
    return { ...DEFAULT_NOTIFICATION_PREFS, ...parsed };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

function formatSettingsRow(row) {
  if (!row) return null;
  return {
    ratingMode: row.rating_mode,
    minRating: row.min_rating,
    maxRating: row.max_rating,
    offsetMin: row.offset_min,
    offsetMax: row.offset_max,
    dailyCount: row.daily_count,
    weekdayCount: row.weekday_count,
    weekendCount: row.weekend_count,
    preferredTags: JSON.parse(row.preferred_tags || '[]'),
    avoidedTags: JSON.parse(row.avoided_tags || '[]'),
    resetTime: row.reset_time || '00:00',
    hideTags: row.hide_tags === undefined ? true : Boolean(row.hide_tags),
    weeklyGoal: row.weekly_goal ?? 5,
    autoUseFreeze: row.auto_use_freeze === undefined ? true : Boolean(row.auto_use_freeze),
    revisitSlowMinutes: row.revisit_slow_minutes ?? 60,
    notificationPrefs: parseNotificationPrefs(row.notification_prefs),
    updatedAt: row.updated_at,
  };
}

export function getActiveUserWithSettings() {
  const userRow = db.prepare('SELECT * FROM users WHERE is_active = 1 LIMIT 1').get();
  if (!userRow) return null;

  const settingsRow = db.prepare('SELECT * FROM settings WHERE user_id = ?').get(userRow.id);
  const user = formatUserRow(userRow);
  const settings = formatSettingsRow(settingsRow) || {
    ratingMode: 'manual',
    minRating: 1000,
    maxRating: 1400,
    offsetMin: 100,
    offsetMax: 200,
    dailyCount: 4,
    weekdayCount: null,
    weekendCount: null,
    preferredTags: [],
    avoidedTags: [],
    resetTime: '00:00',
    hideTags: true,
    weeklyGoal: 5,
    autoUseFreeze: true,
    revisitSlowMinutes: 60,
    notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFS },
  };

  return {
    user,
    settings,
    effectiveRange: computeEffectiveRange(user, settings),
  };
}

export function listSavedUsers() {
  const rows = db.prepare('SELECT * FROM users ORDER BY is_active DESC, updated_at DESC').all();
  return rows.map(formatUserRow);
}

export async function onboardOrSwitchUser(handle, incomingSettings = {}) {
  const cfUser = await getUserInfo(handle, { force: true });

  db.prepare('UPDATE users SET is_active = 0').run();

  const existing = db.prepare('SELECT * FROM users WHERE handle = ?').get(cfUser.handle);
  let userId;

  if (existing) {
    db.prepare(
      `UPDATE users SET
        handle = ?, avatar = ?, title_photo = ?, rank = ?, max_rank = ?,
        rating = ?, max_rating = ?, is_active = 1, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      cfUser.handle,
      cfUser.avatar || null,
      cfUser.titlePhoto || null,
      cfUser.rank || null,
      cfUser.maxRank || null,
      typeof cfUser.rating === 'number' ? cfUser.rating : null,
      typeof cfUser.maxRating === 'number' ? cfUser.maxRating : null,
      existing.id
    );
    userId = existing.id;
  } else {
    const info = db
      .prepare(
        `INSERT INTO users (handle, avatar, title_photo, rank, max_rank, rating, max_rating, initial_rating, xp, level, gems, freezes, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 1)`
      )
      .run(
        cfUser.handle,
        cfUser.avatar || null,
        cfUser.titlePhoto || null,
        cfUser.rank || null,
        cfUser.maxRank || null,
        typeof cfUser.rating === 'number' ? cfUser.rating : null,
        typeof cfUser.maxRating === 'number' ? cfUser.maxRating : null,
        typeof cfUser.rating === 'number' ? cfUser.rating : null,
        GEM_CONFIG.startingXp,
        GEM_CONFIG.startingGems,
        GEM_CONFIG.startingFreezes
      );
    userId = Number(info.lastInsertRowid);
  }

  const existingSettings = db.prepare('SELECT * FROM settings WHERE user_id = ?').get(userId);
  if (!existingSettings || Object.keys(incomingSettings).length > 0) {
    await saveUserSettings(userId, incomingSettings, existing ? 'Switched or updated handle' : 'Initial setup');
  }

  return getActiveUserWithSettings();
}

export async function saveUserSettings(userId, input = {}, reason = 'Updated settings') {
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!userRow) throw new Error('User not found');

  const currentRow = db.prepare('SELECT * FROM settings WHERE user_id = ?').get(userId);
  const current = formatSettingsRow(currentRow) || {
    ratingMode: 'manual',
    minRating: 1000,
    maxRating: 1400,
    offsetMin: 100,
    offsetMax: 200,
    dailyCount: 4,
    weekdayCount: null,
    weekendCount: null,
    preferredTags: [],
    avoidedTags: [],
    resetTime: '00:00',
    hideTags: true,
    weeklyGoal: 5,
    autoUseFreeze: true,
    revisitSlowMinutes: 60,
    notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFS },
  };

  let ratingMode = input.ratingMode === 'auto' ? 'auto' : input.ratingMode === 'manual' ? 'manual' : current.ratingMode;
  // Unrated fallback: if user has no CF rating, force manual
  if (ratingMode === 'auto' && typeof userRow.rating !== 'number') {
    ratingMode = 'manual';
  }

  let minRating = clampRating(input.minRating ?? current.minRating);
  let maxRating = clampRating(input.maxRating ?? current.maxRating);
  if (minRating > maxRating) {
    [minRating, maxRating] = [maxRating, minRating];
  }

  let offsetMin = Number.isFinite(Number(input.offsetMin)) ? Number(input.offsetMin) : current.offsetMin;
  let offsetMax = Number.isFinite(Number(input.offsetMax)) ? Number(input.offsetMax) : current.offsetMax;
  if (offsetMin > offsetMax) {
    [offsetMin, offsetMax] = [offsetMax, offsetMin];
  }

  const dailyCount = Math.max(1, Math.min(8, Number(input.dailyCount ?? current.dailyCount) || 4));
  const weekdayCount =
    input.weekdayCount === null || input.weekdayCount === ''
      ? null
      : input.weekdayCount !== undefined
      ? Math.max(1, Math.min(8, Number(input.weekdayCount)))
      : current.weekdayCount;
  const weekendCount =
    input.weekendCount === null || input.weekendCount === ''
      ? null
      : input.weekendCount !== undefined
      ? Math.max(1, Math.min(8, Number(input.weekendCount)))
      : current.weekendCount;

  const preferredTags = Array.isArray(input.preferredTags) ? input.preferredTags : current.preferredTags;
  const avoidedTags = Array.isArray(input.avoidedTags) ? input.avoidedTags : current.avoidedTags;
  const resetTime = /^\d{2}:\d{2}$/.test(input.resetTime || '') ? input.resetTime : current.resetTime;
  const hideTags = input.hideTags !== undefined ? (input.hideTags ? 1 : 0) : (current.hideTags ? 1 : 0);
  const weeklyGoal = Math.max(1, Math.min(7, Number(input.weeklyGoal ?? current.weeklyGoal ?? 5) || 5));
  const autoUseFreeze = input.autoUseFreeze !== undefined ? (input.autoUseFreeze ? 1 : 0) : (current.autoUseFreeze ? 1 : 0);
  const revisitSlowMinutes = Math.max(5, Math.min(600, Number(input.revisitSlowMinutes ?? current.revisitSlowMinutes ?? 60) || 60));
  const notificationPrefs = input.notificationPrefs
    ? parseNotificationPrefs({ ...(current.notificationPrefs || DEFAULT_NOTIFICATION_PREFS), ...input.notificationPrefs })
    : (current.notificationPrefs || { ...DEFAULT_NOTIFICATION_PREFS });

  db.prepare(
    `INSERT INTO settings (
      user_id, rating_mode, min_rating, max_rating, offset_min, offset_max,
      daily_count, weekday_count, weekend_count, preferred_tags, avoided_tags, reset_time, hide_tags, weekly_goal, auto_use_freeze, revisit_slow_minutes, notification_prefs, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET
      rating_mode = excluded.rating_mode,
      min_rating = excluded.min_rating,
      max_rating = excluded.max_rating,
      offset_min = excluded.offset_min,
      offset_max = excluded.offset_max,
      daily_count = excluded.daily_count,
      weekday_count = excluded.weekday_count,
      weekend_count = excluded.weekend_count,
      preferred_tags = excluded.preferred_tags,
      avoided_tags = excluded.avoided_tags,
      reset_time = excluded.reset_time,
      hide_tags = excluded.hide_tags,
      weekly_goal = excluded.weekly_goal,
      auto_use_freeze = excluded.auto_use_freeze,
      revisit_slow_minutes = excluded.revisit_slow_minutes,
      notification_prefs = excluded.notification_prefs,
      updated_at = datetime('now')`
  ).run(
    userId,
    ratingMode,
    minRating,
    maxRating,
    offsetMin,
    offsetMax,
    dailyCount,
    weekdayCount,
    weekendCount,
    JSON.stringify(preferredTags),
    JSON.stringify(avoidedTags),
    resetTime,
    hideTags,
    weeklyGoal,
    autoUseFreeze,
    revisitSlowMinutes,
    JSON.stringify(notificationPrefs)
  );

  const rangeChanged =
    !currentRow ||
    current.ratingMode !== ratingMode ||
    current.minRating !== minRating ||
    current.maxRating !== maxRating ||
    current.offsetMin !== offsetMin ||
    current.offsetMax !== offsetMax;

  if (rangeChanged) {
    const user = formatUserRow(userRow);
    const updatedSettings = { ratingMode, minRating, maxRating, offsetMin, offsetMax };
    const eff = computeEffectiveRange(user, updatedSettings);
    db.prepare(
      `INSERT INTO rating_range_history (user_id, mode, min_rating, max_rating, reason)
       VALUES (?, ?, ?, ?, ?)`
    ).run(userId, eff.effectiveMode, eff.minRating, eff.maxRating, reason);
  }

  return getActiveUserWithSettings();
}

export async function refreshActiveUserProfile() {
  const active = getActiveUserWithSettings();
  if (!active) return null;

  const cfUser = await getUserInfo(active.user.handle, { force: true });
  db.prepare(
    `UPDATE users SET
      handle = ?, avatar = ?, title_photo = ?, rank = ?, max_rank = ?,
      rating = ?, max_rating = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    cfUser.handle,
    cfUser.avatar || null,
    cfUser.titlePhoto || null,
    cfUser.rank || null,
    cfUser.maxRank || null,
    typeof cfUser.rating === 'number' ? cfUser.rating : null,
    typeof cfUser.maxRating === 'number' ? cfUser.maxRating : null,
    active.user.id
  );

  const ratingHistory = await getUserRating(cfUser.handle, { force: true });
  return {
    ...getActiveUserWithSettings(),
    ratingHistory,
  };
}

export function getRangeHistory(userId) {
  return db
    .prepare(
      `SELECT id, mode, min_rating as minRating, max_rating as maxRating, reason, created_at as createdAt
       FROM rating_range_history
       WHERE user_id = ?
       ORDER BY id DESC
       LIMIT 50`
    )
    .all(userId);
}
