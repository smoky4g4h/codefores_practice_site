import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempDbPath = path.join(os.tmpdir(), `cf_daily_p35_test_${Date.now()}.sqlite`);
process.env.DB_PATH = tempDbPath;

const { default: db } = await import('../src/db.js');
const { getLevelInfo } = await import('../config/rewards.js');
const {
  calculateProblemXp,
  buyStreakFreeze,
  getRewardsSummary,
  getAchievementsForUser,
} = await import('../src/rewardService.js');
const { syncUserSubmissions } = await import('../src/syncService.js');
const { getStreaksAndHeatmap } = await import('../src/streakService.js');

describe('Phase 3.5: XP, Levels, Gems, Achievements & Shop', () => {
  let userId;

  before(() => {
    db.prepare(
      `INSERT INTO users (handle, rank, max_rank, rating, max_rating, initial_rating, xp, level, gems, freezes, is_active)
       VALUES ('reward_tester', 'pupil', 'pupil', 1200, 1200, 1200, 0, 1, 0, 1, 1)`
    ).run();
    userId = db.prepare("SELECT id FROM users WHERE handle = 'reward_tester'").get().id;
    db.prepare(
      `INSERT INTO settings (user_id, rating_mode, min_rating, max_rating, daily_count, reset_time, hide_tags, auto_use_freeze)
       VALUES (?, 'manual', 1200, 1400, 2, '00:00', 1, 1)`
    ).run(userId);
  });

  it('calculates problem XP with hidden tags, first-try, and capped streak bonuses', () => {
    // Base = 1200/10 = 120; hidden (+10%) + firstTry (+15%) + streak 20 days (capped at +30%) => +55%
    const xp = calculateProblemXp({
      rating: 1200,
      tagsHidden: true,
      firstTry: true,
      currentStreak: 20,
    });
    assert.equal(xp, Math.round(120 * 1.55));
  });

  it('awards XP, gems, level ups, and achievements on sync without double-rewarding', async () => {
    const now = new Date('2026-12-06T12:00:00Z');
    const assignedAt = '2026-12-06 11:50:00';
    const setId = Number(
      db
        .prepare(
          `INSERT INTO daily_sets (user_id, date, min_rating, max_rating, target_count)
           VALUES (?, '2026-12-06', 1200, 1400, 2)`
        )
        .run(userId).lastInsertRowid
    );

    db.prepare(
      `INSERT INTO daily_problems (set_id, user_id, contest_id, problem_index, name, rating, tags, status, assigned_at)
       VALUES (?, ?, 3001, 'A', 'Fast Solve', 1200, '["dp"]', 'pending', ?),
              (?, ?, 3002, 'B', 'Stretch Solve', 1400, '["graphs"]', 'pending', ?)`
    ).run(setId, userId, assignedAt, setId, userId, assignedAt);

    const assignedSec = Math.floor(Date.parse('2026-12-06T11:50:00Z') / 1000);
    const mockCf = {
      getProblemset: async () => [],
      getUserStatus: async () => [
        { problem: { contestId: 3001, index: 'A' }, verdict: 'OK', creationTimeSeconds: assignedSec + 300 },
        { problem: { contestId: 3002, index: 'B' }, verdict: 'OK', creationTimeSeconds: assignedSec + 500 },
      ],
    };

    const res1 = await syncUserSubmissions({ tzOffsetMinutes: 0, cfClient: mockCf, now, tagsHidden: true });
    assert.ok(res1.rewardResult.xpGained > 0);
    assert.ok(res1.rewardResult.gemsGained > 0);
    assert.ok(res1.rewardResult.unlockedAchievements.some((a) => a.id === 'first_blood'));
    assert.ok(res1.rewardResult.unlockedAchievements.some((a) => a.id === 'full_house'));
    assert.ok(res1.rewardResult.unlockedAchievements.some((a) => a.id === 'speed_demon'));
    assert.ok(res1.rewardResult.unlockedAchievements.some((a) => a.id === 'clean_sweep'));
    assert.ok(res1.rewardResult.unlockedAchievements.some((a) => a.id === 'stretch_goal'));

    const xpAfterFirst = res1.rewardResult.rewardsSummary.xp;
    const gemsAfterFirst = res1.rewardResult.rewardsSummary.gems;

    // Second sync must NOT double-award XP, gems, or achievements
    const res2 = await syncUserSubmissions({ tzOffsetMinutes: 0, cfClient: mockCf, now, tagsHidden: true });
    assert.equal(res2.rewardResult.xpGained, 0);
    assert.equal(res2.rewardResult.gemsGained, 0);
    assert.equal(res2.rewardResult.unlockedAchievements.length, 0);
    assert.equal(res2.rewardResult.rewardsSummary.xp, xpAfterFirst);
    assert.equal(res2.rewardResult.rewardsSummary.gems, gemsAfterFirst);

    const achList = getAchievementsForUser(userId, 1);
    assert.ok(achList.unlockedCount >= 5);
  });

  it('enforces gem balance and max 3 inventory cap in the Streak Freeze shop', () => {
    // Give user 120 gems and 1 freeze
    db.prepare('UPDATE users SET gems = 120, freezes = 1 WHERE id = ?').run(userId);

    const afterBuy1 = buyStreakFreeze(userId);
    assert.equal(afterBuy1.gems, 70);
    assert.equal(afterBuy1.freezes, 2);

    const afterBuy2 = buyStreakFreeze(userId);
    assert.equal(afterBuy2.gems, 20);
    assert.equal(afterBuy2.freezes, 3);

    // At cap (3/3) -> must reject
    assert.throws(() => buyStreakFreeze(userId), /full/i);

    // Lower freezes to 1, only 20 gems -> must reject for insufficient gems
    db.prepare('UPDATE users SET freezes = 1 WHERE id = ?').run(userId);
    assert.throws(() => buyStreakFreeze(userId), /not enough gems/i);
  });

  it('auto-uses streak freeze on missed day but not on partial day', () => {
    const now = new Date('2026-12-06T12:00:00Z');
    db.prepare('UPDATE users SET freezes = 2 WHERE id = ?').run(userId);

    // Dec 5 = partial (1/2), Dec 4 = missed (0/2)
    db.prepare(
      `INSERT INTO daily_summary (user_id, date, assigned_count, solved_count, status)
       VALUES (?, '2026-12-05', 2, 1, 'partial'),
              (?, '2026-12-04', 2, 0, 'missed')`
    ).run(userId, userId);

    const streakData = getStreaksAndHeatmap({ tzOffsetMinutes: 0, now });
    // Only Dec 4 (missed) should consume 1 freeze; Dec 5 (partial) should NOT
    assert.deepEqual(streakData.autoFrozenDates, ['2026-12-04']);
    assert.equal(streakData.streaks.freezesLeft, 1);
  });

  it('computes level curve monotonically', () => {
    const l1 = getLevelInfo(0);
    assert.equal(l1.level, 1);
    const l2 = getLevelInfo(100);
    assert.equal(l2.level, 2);
    const rewards = getRewardsSummary(userId);
    assert.ok(rewards.level >= 1);
  });

  it('cleans up temp test database', () => {
    db.close();
    for (const suffix of ['', '-wal', '-shm']) {
      if (fs.existsSync(tempDbPath + suffix)) {
        fs.unlinkSync(tempDbPath + suffix);
      }
    }
  });
});
