import db from './db.js';
import { GEM_CONFIG, XP_CONFIG, getLevelInfo } from '../config/rewards.js';
import { ACHIEVEMENTS } from '../config/achievements.js';
import { addDays } from './streakService.js';

export function calculateProblemXp({
  rating,
  tagsHidden = false,
  firstTry = false,
  currentStreak = 0,
}) {
  const base = XP_CONFIG.baseXpFromRating(rating);
  const tagsMult = tagsHidden ? XP_CONFIG.tagsHiddenBonusPct : 0;
  const firstTryMult = firstTry ? XP_CONFIG.firstTryBonusPct : 0;
  const streakMult = Math.min(
    XP_CONFIG.streakBonusCapPct,
    Math.max(0, currentStreak) * XP_CONFIG.streakBonusPerDayPct
  );
  return Math.round(base * (1 + tagsMult + firstTryMult + streakMult));
}

export function grantReward({ userId, type, amount, reason, sourceKey }) {
  if (!amount) return false;
  const info = db
    .prepare(
      `INSERT OR IGNORE INTO reward_events (user_id, type, amount, reason, source_key)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(userId, type, amount, reason, sourceKey);

  if (info.changes === 0) return false;

  if (type === 'xp') {
    db.prepare('UPDATE users SET xp = MAX(0, xp + ?) WHERE id = ?').run(amount, userId);
  } else if (type === 'gem') {
    db.prepare('UPDATE users SET gems = MAX(0, gems + ?) WHERE id = ?').run(amount, userId);
  }
  return true;
}

function syncLevelAndGrantLevelUpGems(userId, previousLevel) {
  const row = db.prepare('SELECT xp, level FROM users WHERE id = ?').get(userId);
  if (!row) return { newLevel: 1, gemsFromLevelUp: 0 };

  const levelInfo = getLevelInfo(row.xp);
  const newLevel = levelInfo.level;
  let gemsFromLevelUp = 0;

  if (newLevel > previousLevel) {
    db.prepare('UPDATE users SET level = ? WHERE id = ?').run(newLevel, userId);
    for (let lvl = previousLevel + 1; lvl <= newLevel; lvl++) {
      const granted = grantReward({
        userId,
        type: 'gem',
        amount: GEM_CONFIG.levelUpGems,
        reason: `Reached Level ${lvl}`,
        sourceKey: `gem:level_up:${userId}:${lvl}`,
      });
      if (granted) gemsFromLevelUp += GEM_CONFIG.levelUpGems;
    }
  }
  return { newLevel, gemsFromLevelUp };
}

export function buildAchievementContext(userId, bestStreak = 0) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  const levelInfo = getLevelInfo(user?.xp ?? 0);

  const solvedRows = db
    .prepare(
      `SELECT dp.*, ds.max_rating as set_max_rating, ds.date as set_date
       FROM daily_problems dp
       JOIN daily_sets ds ON ds.id = dp.set_id
       WHERE dp.user_id = ? AND dp.status = 'solved'`
    )
    .all(userId);

  const distinctTags = new Set();
  let solvedAtTopOfRange = false;
  let solvedWithHiddenTags = 0;
  let hasSpeedSolve = false;
  let hasEarlyBirdSolve = false;
  let hasNightOwlSolve = false;

  for (const r of solvedRows) {
    for (const t of JSON.parse(r.tags || '[]')) {
      distinctTags.add(t);
    }
    if (r.rating >= r.set_max_rating) solvedAtTopOfRange = true;
    if (r.solved_with_hidden_tags) solvedWithHiddenTags++;
    if (r.time_taken_seconds !== null && r.time_taken_seconds <= 15 * 60) {
      hasSpeedSolve = true;
    }
    if (r.solved_at) {
      const ms = Date.parse(r.solved_at);
      if (Number.isFinite(ms)) {
        const localDt = new Date(ms - (r.solve_tz_offset || 0) * 60_000);
        const hr = localDt.getUTCHours();
        if (hr < 7) hasEarlyBirdSolve = true;
        if (hr >= 23) hasNightOwlSolve = true;
      }
    }
  }

  const summaries = db
    .prepare('SELECT date, status FROM daily_summary WHERE user_id = ? ORDER BY date ASC')
    .all(userId);

  const completedDays = summaries.filter((s) => s.status === 'complete').length;

  // Clean sweep: any complete day where all problems had <= 1 attempt
  const cleanSweepRow = db
    .prepare(
      `SELECT ds.id FROM daily_sets ds
       JOIN daily_summary sum ON sum.user_id = ds.user_id AND sum.date = ds.date
       WHERE ds.user_id = ? AND sum.status = 'complete'
         AND NOT EXISTS (
           SELECT 1 FROM daily_problems dp WHERE dp.set_id = ds.id AND dp.attempts > 1
         )
       LIMIT 1`
    )
    .get(userId);

  // Comeback: complete day after 3+ consecutive missed days
  let hasComebackDay = false;
  let missedRun = 0;
  let prevDate = null;
  for (const s of summaries) {
    if (prevDate && addDays(prevDate, 1) !== s.date) {
      missedRun = 0;
    }
    if (s.status === 'missed') {
      missedRun++;
    } else if (s.status === 'complete') {
      if (missedRun >= 3) {
        hasComebackDay = true;
        break;
      }
      missedRun = 0;
    } else {
      missedRun = 0;
    }
    prevDate = s.date;
  }

  const freezesUsedTotal =
    db.prepare('SELECT COUNT(*) as cnt FROM streak_freezes WHERE user_id = ?').get(userId)?.cnt || 0;

  const revisitsDone =
    db.prepare("SELECT COUNT(*) as cnt FROM revisit_items WHERE user_id = ? AND status = 'done'").get(userId)?.cnt || 0;

  const initialRating = user?.initial_rating ?? user?.rating ?? 0;
  const currentRating = user?.rating ?? initialRating;

  return {
    totalSolved: solvedRows.length,
    completedDays,
    bestStreak,
    level: levelInfo.level,
    solvedAtTopOfRange,
    solvedWithHiddenTags,
    hasCleanSweepDay: Boolean(cleanSweepRow),
    hasComebackDay,
    distinctTagsSolved: distinctTags.size,
    hasSpeedSolve,
    hasEarlyBirdSolve,
    hasNightOwlSolve,
    ratingGain: currentRating - initialRating,
    freezesUsedTotal,
    revisitsDone,
  };
}

export function getRewardsSummary(userId) {
  const user = db.prepare('SELECT xp, level, gems, freezes FROM users WHERE id = ?').get(userId);
  if (!user) return null;

  const levelInfo = getLevelInfo(user.xp);
  const recentEvents = db
    .prepare(
      `SELECT id, type, amount, reason, created_at
       FROM reward_events
       WHERE user_id = ?
       ORDER BY id DESC
       LIMIT 15`
    )
    .all(userId);

  return {
    ...levelInfo,
    gems: user.gems,
    freezes: user.freezes,
    maxFreezes: GEM_CONFIG.maxFreezesInventory,
    freezePrice: GEM_CONFIG.freezePriceGems,
    recentEvents,
  };
}

export function getAchievementsForUser(userId, bestStreak = 0) {
  const unlockedRows = db
    .prepare('SELECT achievement_id, unlocked_at FROM user_achievements WHERE user_id = ?')
    .all(userId);
  const unlockedMap = new Map(unlockedRows.map((r) => [r.achievement_id, r.unlocked_at]));
  const ctx = buildAchievementContext(userId, bestStreak);

  const list = ACHIEVEMENTS.map((ach) => {
    const unlockedAt = unlockedMap.get(ach.id) || null;
    const unlocked = Boolean(unlockedAt);
    const isHiddenSecret = Boolean(ach.secret && !unlocked);

    return {
      id: ach.id,
      name: isHiddenSecret ? '???' : ach.name,
      description: isHiddenSecret ? 'Secret achievement — keep practicing to unlock!' : ach.description,
      icon: isHiddenSecret ? 'Lock' : ach.icon,
      xpReward: ach.xpReward,
      gemReward: ach.gemReward,
      secret: Boolean(ach.secret),
      unlocked,
      unlockedAt,
      target: ach.target || null,
      progress: ach.target && ach.getProgress ? ach.getProgress(ctx) : unlocked ? 1 : 0,
    };
  });

  return {
    achievements: list,
    unlockedCount: unlockedRows.length,
    totalCount: ACHIEVEMENTS.length,
  };
}

export function processSyncRewards({
  userId,
  newlySolved = [],
  dayCompletedNow = false,
  todayDateStr,
  streakData,
  tagsHidden = true,
}) {
  const userBefore = db.prepare('SELECT xp, level, gems FROM users WHERE id = ?').get(userId);
  const previousLevel = getLevelInfo(userBefore?.xp ?? 0).level;
  const currentStreak = streakData?.streaks?.currentStreak || 0;
  const bestStreak = Math.max(currentStreak, streakData?.streaks?.longestStreak || 0);

  let xpGained = 0;
  let gemsGained = 0;

  // 1. Problem solve XP
  for (const p of newlySolved) {
    const firstTry = (p.attempts || 1) <= 1;
    const xp = calculateProblemXp({
      rating: p.rating,
      tagsHidden,
      firstTry,
      currentStreak,
    });
    const granted = grantReward({
      userId,
      type: 'xp',
      amount: xp,
      reason: `Solved ${p.contestId}${p.index} (${p.rating})`,
      sourceKey: `xp:problem:${userId}:${p.contestId}-${p.index}`,
    });
    if (granted) {
      xpGained += xp;
      db.prepare('UPDATE daily_problems SET xp_earned = ? WHERE id = ?').run(xp, p.id);
    }
  }

  // 2. Full day complete bonus (+50 XP, +10 Gems)
  if (dayCompletedNow) {
    if (
      grantReward({
        userId,
        type: 'xp',
        amount: XP_CONFIG.fullDayFlatXp,
        reason: `Completed daily set (${todayDateStr})`,
        sourceKey: `xp:day_complete:${userId}:${todayDateStr}`,
      })
    ) {
      xpGained += XP_CONFIG.fullDayFlatXp;
    }

    if (
      grantReward({
        userId,
        type: 'gem',
        amount: GEM_CONFIG.fullDayCompleteGems,
        reason: `Completed daily set (${todayDateStr})`,
        sourceKey: `gem:day_complete:${userId}:${todayDateStr}`,
      })
    ) {
      gemsGained += GEM_CONFIG.fullDayCompleteGems;
    }
  }

  // 3. 7-day streak milestones (+20 Gems each)
  for (
    let m = GEM_CONFIG.streakMilestoneDays;
    m <= currentStreak;
    m += GEM_CONFIG.streakMilestoneDays
  ) {
    if (
      grantReward({
        userId,
        type: 'gem',
        amount: GEM_CONFIG.streakMilestoneGems,
        reason: `${m}-day streak milestone`,
        sourceKey: `gem:streak:${userId}:${m}`,
      })
    ) {
      gemsGained += GEM_CONFIG.streakMilestoneGems;
    }
  }

  // 4. Level up check (+25 Gems per level)
  let { newLevel, gemsFromLevelUp } = syncLevelAndGrantLevelUpGems(userId, previousLevel);
  gemsGained += gemsFromLevelUp;

  // 5. Evaluate achievements (loop once if achievement XP triggers a level-up milestone)
  const unlockedAchievements = [];
  for (let pass = 0; pass < 3; pass++) {
    const ctx = buildAchievementContext(userId, bestStreak);
    const alreadyUnlocked = new Set(
      db
        .prepare('SELECT achievement_id FROM user_achievements WHERE user_id = ?')
        .all(userId)
        .map((r) => r.achievement_id)
    );

    let unlockedThisPass = 0;
    for (const ach of ACHIEVEMENTS) {
      if (alreadyUnlocked.has(ach.id)) continue;
      if (!ach.check(ctx)) continue;

      const info = db
        .prepare('INSERT OR IGNORE INTO user_achievements (user_id, achievement_id) VALUES (?, ?)')
        .run(userId, ach.id);

      if (info.changes > 0) {
        unlockedThisPass++;
        if (
          grantReward({
            userId,
            type: 'xp',
            amount: ach.xpReward,
            reason: `Achievement: ${ach.name}`,
            sourceKey: `xp:ach:${userId}:${ach.id}`,
          })
        ) {
          xpGained += ach.xpReward;
        }
        if (
          grantReward({
            userId,
            type: 'gem',
            amount: ach.gemReward,
            reason: `Achievement: ${ach.name}`,
            sourceKey: `gem:ach:${userId}:${ach.id}`,
          })
        ) {
          gemsGained += ach.gemReward;
        }
        unlockedAchievements.push({
          id: ach.id,
          name: ach.name,
          description: ach.description,
          icon: ach.icon,
          xpReward: ach.xpReward,
          gemReward: ach.gemReward,
        });
      }
    }

    const postAch = syncLevelAndGrantLevelUpGems(userId, newLevel);
    const leveledUpInPass = postAch.newLevel > newLevel;
    newLevel = postAch.newLevel;
    gemsGained += postAch.gemsFromLevelUp;

    if (unlockedThisPass === 0 && !leveledUpInPass) break;
  }

  return {
    xpGained,
    gemsGained,
    leveledUpTo: newLevel > previousLevel ? newLevel : null,
    unlockedAchievements,
    rewardsSummary: getRewardsSummary(userId),
  };
}

export function buyStreakFreeze(userId) {
  const user = db.prepare('SELECT gems, freezes FROM users WHERE id = ?').get(userId);
  if (!user) throw new Error('User not found.');

  if (user.freezes >= GEM_CONFIG.maxFreezesInventory) {
    const err = new Error(
      `Freeze inventory is full (max ${GEM_CONFIG.maxFreezesInventory}).`
    );
    err.status = 400;
    throw err;
  }

  if (user.gems < GEM_CONFIG.freezePriceGems) {
    const err = new Error(
      `Not enough gems. Need ${GEM_CONFIG.freezePriceGems} gems (you have ${user.gems}).`
    );
    err.status = 400;
    throw err;
  }

  db.prepare('UPDATE users SET gems = gems - ?, freezes = freezes + 1 WHERE id = ?').run(
    GEM_CONFIG.freezePriceGems,
    userId
  );

  db.prepare(
    `INSERT INTO reward_events (user_id, type, amount, reason, source_key)
     VALUES (?, 'gem', ?, 'Purchased Streak Freeze', ?)`
  ).run(userId, -GEM_CONFIG.freezePriceGems, `gem:buy_freeze:${userId}:${Date.now()}:${Math.random()}`);

  return getRewardsSummary(userId);
}

export function awardRevisitDoneXp(userId, problemId, label = 'Revisit problem') {
  const userBefore = db.prepare('SELECT xp FROM users WHERE id = ?').get(userId);
  const previousLevel = getLevelInfo(userBefore?.xp ?? 0).level;

  let xpGained = 0;
  let gemsGained = 0;

  const granted = grantReward({
    userId,
    type: 'xp',
    amount: XP_CONFIG.revisitDoneFlatXp,
    reason: `Revisited: ${label}`,
    sourceKey: `xp:revisit_done:${userId}:${problemId}`,
  });

  if (granted) {
    xpGained += XP_CONFIG.revisitDoneFlatXp;
  }

  let { newLevel, gemsFromLevelUp } = syncLevelAndGrantLevelUpGems(userId, previousLevel);
  gemsGained += gemsFromLevelUp;

  const ctx = buildAchievementContext(userId, 0);
  const alreadyUnlocked = new Set(
    db
      .prepare('SELECT achievement_id FROM user_achievements WHERE user_id = ?')
      .all(userId)
      .map((r) => r.achievement_id)
  );

  const unlockedAchievements = [];
  for (const ach of ACHIEVEMENTS) {
    if (alreadyUnlocked.has(ach.id)) continue;
    if (!ach.check(ctx)) continue;

    const info = db
      .prepare('INSERT OR IGNORE INTO user_achievements (user_id, achievement_id) VALUES (?, ?)')
      .run(userId, ach.id);

    if (info.changes > 0) {
      if (
        grantReward({
          userId,
          type: 'xp',
          amount: ach.xpReward,
          reason: `Achievement: ${ach.name}`,
          sourceKey: `xp:ach:${userId}:${ach.id}`,
        })
      ) {
        xpGained += ach.xpReward;
      }
      if (
        grantReward({
          userId,
          type: 'gem',
          amount: ach.gemReward,
          reason: `Achievement: ${ach.name}`,
          sourceKey: `gem:ach:${userId}:${ach.id}`,
        })
      ) {
        gemsGained += ach.gemReward;
      }
      unlockedAchievements.push({
        id: ach.id,
        name: ach.name,
        description: ach.description,
        icon: ach.icon,
        xpReward: ach.xpReward,
        gemReward: ach.gemReward,
      });
    }
  }

  const postAch = syncLevelAndGrantLevelUpGems(userId, newLevel);
  newLevel = postAch.newLevel;
  gemsGained += postAch.gemsFromLevelUp;

  return {
    xpGained,
    gemsGained,
    leveledUpTo: newLevel > previousLevel ? newLevel : null,
    unlockedAchievements,
    rewardsSummary: getRewardsSummary(userId),
  };
}
