import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempDbPath = path.join(os.tmpdir(), `cf_daily_p3_test_${Date.now()}.sqlite`);
process.env.DB_PATH = tempDbPath;

const { default: db } = await import('../src/db.js');
const { getPracticeDateInfo } = await import('../src/dailyService.js');
const { computeStreaksFromSummaries, applyStreakFreeze } = await import('../src/streakService.js');
const { syncUserSubmissions } = await import('../src/syncService.js');

describe('Phase 3: Sync Engine, Streaks & Timezone', () => {
  let userId;

  before(() => {
    db.prepare(
      `INSERT INTO users (handle, rank, max_rank, rating, max_rating, is_active)
       VALUES ('sync_tester', 'specialist', 'specialist', 1450, 1450, 1)`
    ).run();
    userId = db.prepare("SELECT id FROM users WHERE handle = 'sync_tester'").get().id;
    db.prepare(
      `INSERT INTO settings (user_id, rating_mode, min_rating, max_rating, daily_count, reset_time, weekly_goal)
       VALUES (?, 'manual', 1200, 1600, 2, '00:00', 5)`
    ).run(userId);
  });

  it('computes streaks with consecutive days, gaps, and today-in-progress without breaking streak', () => {
    const summaries = [
      { date: '2026-12-01', status: 'complete' },
      { date: '2026-12-02', status: 'complete' },
      // gap on Dec 3
      { date: '2026-12-04', status: 'complete' },
      { date: '2026-12-05', status: 'complete' },
      { date: '2026-12-06', status: 'partial' }, // today in progress
    ];
    const res = computeStreaksFromSummaries(summaries, '2026-12-06', 5, 0);
    assert.equal(res.currentStreak, 2);
    assert.equal(res.longestStreak, 2);
    assert.equal(res.weeklyCompleted, 4); // Mon Nov 30 - Sun Dec 6 has Dec 1,2,4,5

    const completedToday = computeStreaksFromSummaries(
      [...summaries.slice(0, 4), { date: '2026-12-06', status: 'complete' }],
      '2026-12-06',
      5,
      0
    );
    assert.equal(completedToday.currentStreak, 3);
    assert.equal(completedToday.longestStreak, 3);
  });

  it('handles timezone and day-reset boundary correctly', () => {
    // UTC 2026-12-06T21:00:00Z = IST (UTC+5:30, tzOffset = -330) 2026-12-07 02:30 AM
    const utcNow = new Date('2026-12-06T21:00:00Z');
    const infoMidnight = getPracticeDateInfo({ now: utcNow, tzOffsetMinutes: -330, resetTime: '00:00' });
    assert.equal(infoMidnight.date, '2026-12-07');

    // With resetTime 04:00 AM, 02:30 AM local still belongs to 2026-12-06
    const info4am = getPracticeDateInfo({ now: utcNow, tzOffsetMinutes: -330, resetTime: '04:00' });
    assert.equal(info4am.date, '2026-12-06');
  });

  it('syncs only submissions after assigned_at, checks yesterday, and never downgrades Solved', async () => {
    const now = new Date('2026-12-06T12:00:00Z');
    const assignedToday = '2026-12-06 10:00:00';
    const assignedYesterday = '2026-12-05 10:00:00';

    const setTodayId = Number(
      db
        .prepare(
          `INSERT INTO daily_sets (user_id, date, min_rating, max_rating, target_count)
           VALUES (?, '2026-12-06', 1200, 1600, 2)`
        )
        .run(userId).lastInsertRowid
    );
    const setYesterdayId = Number(
      db
        .prepare(
          `INSERT INTO daily_sets (user_id, date, min_rating, max_rating, target_count)
           VALUES (?, '2026-12-05', 1200, 1600, 1)`
        )
        .run(userId).lastInsertRowid
    );

    // Today problem 1: has an OK before assigned_at (ignored) and WA + OK after assigned_at
    db.prepare(
      `INSERT INTO daily_problems (set_id, user_id, contest_id, problem_index, name, rating, tags, status, assigned_at)
       VALUES (?, ?, 2001, 'A', 'Today P1', 1200, '["math"]', 'pending', ?)`
    ).run(setTodayId, userId, assignedToday);

    // Today problem 2: only WA after assigned_at -> Attempted
    db.prepare(
      `INSERT INTO daily_problems (set_id, user_id, contest_id, problem_index, name, rating, tags, status, assigned_at)
       VALUES (?, ?, 2002, 'B', 'Today P2', 1400, '["dp"]', 'pending', ?)`
    ).run(setTodayId, userId, assignedToday);

    // Yesterday problem: solved late (2026-12-06T01:00:00Z) -> counts toward yesterday!
    db.prepare(
      `INSERT INTO daily_problems (set_id, user_id, contest_id, problem_index, name, rating, tags, status, assigned_at)
       VALUES (?, ?, 2000, 'C', 'Yesterday Late', 1500, '["graphs"]', 'pending', ?)`
    ).run(setYesterdayId, userId, assignedYesterday);

    const assignedTodaySec = Math.floor(Date.parse('2026-12-06T10:00:00Z') / 1000);
    const submissions = [
      // Before assigned_at -> must be ignored
      { problem: { contestId: 2001, index: 'A' }, verdict: 'OK', creationTimeSeconds: assignedTodaySec - 3600 },
      // After assigned_at: 1 WA + 1 OK (600s later)
      { problem: { contestId: 2001, index: 'A' }, verdict: 'WRONG_ANSWER', creationTimeSeconds: assignedTodaySec + 300 },
      { problem: { contestId: 2001, index: 'A' }, verdict: 'OK', creationTimeSeconds: assignedTodaySec + 600 },
      // Problem 2: 2 WAs after assigned_at
      { problem: { contestId: 2002, index: 'B' }, verdict: 'WRONG_ANSWER', creationTimeSeconds: assignedTodaySec + 100 },
      { problem: { contestId: 2002, index: 'B' }, verdict: 'TIME_LIMIT_EXCEEDED', creationTimeSeconds: assignedTodaySec + 200 },
      // Yesterday's problem solved after midnight
      { problem: { contestId: 2000, index: 'C' }, verdict: 'OK', creationTimeSeconds: Math.floor(Date.parse('2026-12-06T01:00:00Z') / 1000) },
    ];

    const mockCf = {
      getProblemset: async () => [],
      getUserStatus: async () => submissions,
    };

    const res = await syncUserSubmissions({ tzOffsetMinutes: 0, cfClient: mockCf, now });
    assert.equal(res.newlySolved.length, 1);
    assert.equal(res.newlySolved[0].contestId, 2001);
    assert.equal(res.newlySolved[0].timeTakenSeconds, 600);

    const p1 = res.dailySet.problems.find((p) => p.contestId === 2001);
    const p2 = res.dailySet.problems.find((p) => p.contestId === 2002);
    assert.equal(p1.status, 'solved');
    assert.equal(p1.attempts, 2);
    assert.equal(p1.timeTakenSeconds, 600);
    assert.equal(p2.status, 'attempted');
    assert.equal(p2.attempts, 2);

    // Yesterday's summary should now be complete -> currentStreak = 1
    assert.equal(res.streakData.streaks.currentStreak, 1);

    // Never downgrade Solved even if a later sync returns empty submissions
    const res2 = await syncUserSubmissions({
      tzOffsetMinutes: 0,
      cfClient: { getProblemset: async () => [], getUserStatus: async () => [] },
      now,
    });
    const p1After = res2.dailySet.problems.find((p) => p.contestId === 2001);
    assert.equal(p1After.status, 'solved');
  });

  it('applies streak freeze on a missed day within last 2 days and consumes inventory', () => {
    const now = new Date('2026-12-06T12:00:00Z');
    db.prepare(
      `INSERT INTO daily_summary (user_id, date, assigned_count, solved_count, status)
       VALUES (?, '2026-12-04', 2, 0, 'missed'), (?, '2026-12-03', 2, 0, 'missed')`
    ).run(userId, userId);

    // User starts with 1 freeze in inventory
    const afterFreeze = applyStreakFreeze({ date: '2026-12-04', tzOffsetMinutes: 0, now });
    assert.equal(afterFreeze.streaks.freezesLeft, 0);
    // Dec 5 (complete) + Dec 4 (frozen) -> streak 2
    assert.equal(afterFreeze.streaks.currentStreak, 2);

    // Cannot freeze > 2 days ago
    assert.throws(
      () => applyStreakFreeze({ date: '2026-12-03', tzOffsetMinutes: 0, now }),
      /last 2 missed days/i
    );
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
