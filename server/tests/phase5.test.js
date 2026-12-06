import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempDbPath = path.join(os.tmpdir(), `cf_daily_p5_test_${Date.now()}.sqlite`);
const tempBackupDir = path.join(os.tmpdir(), `cf_daily_p5_backups_${Date.now()}`);
process.env.DB_PATH = tempDbPath;

const { default: db } = await import('../src/db.js');
const { getWeeklySummary } = await import('../src/summaryService.js');
const { exportUserData, importUserData, resetUserProgress } = await import('../src/dataService.js');
const { runDatabaseBackup } = await import('../src/backupService.js');

describe('Phase 5: Weekly Summary, Backup/Restore & DB Backups', () => {
  let userId;

  before(() => {
    db.prepare(
      `INSERT INTO users (handle, rank, max_rank, rating, max_rating, xp, level, gems, freezes, is_active)
       VALUES ('p5_tester', 'expert', 'expert', 1650, 1700, 350, 3, 40, 2, 1)`
    ).run();
    userId = db.prepare("SELECT id FROM users WHERE handle = 'p5_tester'").get().id;
    db.prepare(
      `INSERT INTO settings (user_id, rating_mode, min_rating, max_rating, daily_count)
       VALUES (?, 'manual', 1400, 1700, 4)`
    ).run(userId);

    const setCur = Number(
      db
        .prepare(
          `INSERT INTO daily_sets (user_id, date, min_rating, max_rating, target_count)
           VALUES (?, '2026-12-06', 1400, 1700, 2)`
        )
        .run(userId).lastInsertRowid
    );
    const setPrev = Number(
      db
        .prepare(
          `INSERT INTO daily_sets (user_id, date, min_rating, max_rating, target_count)
           VALUES (?, '2026-11-28', 1400, 1700, 1)`
        )
        .run(userId).lastInsertRowid
    );

    db.prepare(
      `INSERT INTO daily_problems (set_id, user_id, contest_id, problem_index, name, rating, tags, status, time_taken_seconds, xp_earned)
       VALUES (?, ?, 5001, 'A', 'Solved DP', 1600, '["dp"]', 'solved', 600, 160),
              (?, ?, 5002, 'B', 'Missed Graph', 1700, '["graphs"]', 'attempted', null, 0),
              (?, ?, 4999, 'A', 'Prev Week', 1400, '["math"]', 'solved', 900, 140)`
    ).run(setCur, userId, setCur, userId, setPrev, userId);

    db.prepare(
      `INSERT INTO reward_events (user_id, type, amount, reason, source_key, created_at)
       VALUES (?, 'xp', 160, 'Solved 5001A', 'xp:p5:1', '2026-12-06 10:00:00'),
              (?, 'gem', 10, 'Day complete', 'gem:p5:1', '2026-12-06 10:00:00')`
    ).run(userId, userId);
  });

  it('computes weekly summary with deltas, hardest problem, and weakest tags', () => {
    const summary = getWeeklySummary(userId, '2026-12-06');
    assert.equal(summary.current.problemsSolved, 1);
    assert.equal(summary.current.problemsAssigned, 2);
    assert.equal(summary.current.completionRate, 50);
    assert.equal(summary.current.xpEarned, 160);
    assert.equal(summary.current.gemsEarned, 10);
    assert.equal(summary.current.hardestProblem.problemCode, '5001A');
    assert.equal(summary.current.weakestTags[0].tag, 'graphs');
    assert.equal(summary.deltas.problemsSolved, 0);
    assert.ok(summary.recommendation.length > 0);
  });

  it('exports JSON, resets progress, and restores from JSON backup', () => {
    const backup = exportUserData(userId);
    assert.equal(backup.dailySets.length, 2);
    assert.equal(backup.dailyProblems.length, 3);

    resetUserProgress(userId);
    const afterReset = exportUserData(userId);
    assert.equal(afterReset.dailySets.length, 0);
    assert.equal(afterReset.user.xp, 0);
    assert.equal(afterReset.user.gems, 0);
    assert.equal(afterReset.user.freezes, 1);

    importUserData(userId, backup);
    const restored = exportUserData(userId);
    assert.equal(restored.dailySets.length, 2);
    assert.equal(restored.dailyProblems.length, 3);
    assert.equal(restored.user.xp, 350);
    assert.equal(restored.user.gems, 40);
  });

  it('creates daily SQLite backup and prunes old backups beyond keepCount', () => {
    for (let day = 1; day <= 9; day++) {
      const dt = new Date(`2026-12-0${day}T12:00:00Z`);
      runDatabaseBackup({
        dbPath: tempDbPath,
        backupDir: tempBackupDir,
        keepCount: 7,
        now: dt,
      });
    }
    const files = fs.readdirSync(tempBackupDir).filter((f) => f.endsWith('.sqlite'));
    assert.equal(files.length, 7);
    assert.equal(files.includes('cf_daily_2026-12-01.sqlite'), false);
    assert.equal(files.includes('cf_daily_2026-12-09.sqlite'), true);
  });

  it('cleans up temp test database and backups', () => {
    db.close();
    for (const suffix of ['', '-wal', '-shm']) {
      if (fs.existsSync(tempDbPath + suffix)) {
        fs.unlinkSync(tempDbPath + suffix);
      }
    }
    fs.rmSync(tempBackupDir, { recursive: true, force: true });
  });
});
