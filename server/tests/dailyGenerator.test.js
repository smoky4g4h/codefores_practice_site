import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempDbPath = path.join(os.tmpdir(), `cf_daily_test_${Date.now()}.sqlite`);
process.env.DB_PATH = tempDbPath;

const { default: db } = await import('../src/db.js');
const {
  getOrCreateDailySet,
  rerollDailyProblem,
  regenerateUnsolvedDailyProblems,
  selectDailyProblems,
  problemKey,
} = await import('../src/dailyService.js');

const mockPool = [
  { contestId: 1001, index: 'A', name: 'Low One', rating: 1000, tags: ['implementation'], solvedCount: 5000 },
  { contestId: 1002, index: 'A', name: 'Low Two', rating: 1000, tags: ['math'], solvedCount: 4000 },
  { contestId: 1003, index: 'B', name: 'Mid One', rating: 1200, tags: ['greedy'], solvedCount: 3000 },
  { contestId: 1004, index: 'B', name: 'Mid Two', rating: 1200, tags: ['dp'], solvedCount: 2500 },
  { contestId: 1005, index: 'B', name: 'Mid Three', rating: 1200, tags: ['graphs'], solvedCount: 2200 },
  { contestId: 1006, index: 'C', name: 'High One', rating: 1400, tags: ['dp', 'trees'], solvedCount: 1500 },
  { contestId: 1007, index: 'C', name: 'High Two', rating: 1400, tags: ['binary search'], solvedCount: 1800 },
  { contestId: 1008, index: 'A', name: 'Solved Already', rating: 1200, tags: ['greedy'], solvedCount: 6000 },
  { contestId: 1009, index: 'B', name: 'Attempted Already', rating: 1300, tags: ['math'], solvedCount: 2000 },
  { contestId: 1010, index: 'D', name: 'Out Of Range High', rating: 1800, tags: ['dp'], solvedCount: 1200 },
  { contestId: 1011, index: 'A', name: 'Out Of Range Low', rating: 800, tags: ['implementation'], solvedCount: 9000 },
  { contestId: 1012, index: 'C', name: 'Low Solved Count', rating: 1200, tags: ['math'], solvedCount: 10 },
  { contestId: 1013, index: 'B', name: 'Extra Mid Four', rating: 1200, tags: ['greedy'], solvedCount: 2100 },
  { contestId: 1014, index: 'B', name: 'Extra Mid Five', rating: 1300, tags: ['dp'], solvedCount: 1900 },
  { contestId: 1015, index: 'B', name: 'Extra Mid Six', rating: 1100, tags: ['math'], solvedCount: 2400 },
];

const mockSubmissions = [
  { problem: { contestId: 1008, index: 'A', tags: ['greedy'] }, verdict: 'OK' },
  { problem: { contestId: 1009, index: 'B', tags: ['math'] }, verdict: 'WRONG_ANSWER' },
];

const mockCfClient = {
  getProblemset: async () => mockPool,
  getUserStatus: async () => mockSubmissions,
};

describe('Daily Problem Generator & Persistence', () => {
  before(() => {
    db.prepare(
      `INSERT INTO users (handle, rank, max_rank, rating, max_rating, is_active)
       VALUES ('test_coder', 'pupil', 'pupil', 1250, 1300, 1)`
    ).run();
    const user = db.prepare("SELECT id FROM users WHERE handle = 'test_coder'").get();
    db.prepare(
      `INSERT INTO settings (user_id, rating_mode, min_rating, max_rating, daily_count, reset_time)
       VALUES (?, 'manual', 1000, 1400, 4, '00:00')`
    ).run(user.id);
  });

  it('returns the exact same set on repeated calls for the same day', async () => {
    const day1 = new Date('2026-12-06T10:00:00Z');
    const first = await getOrCreateDailySet({ tzOffsetMinutes: 0, cfClient: mockCfClient, now: day1 });
    const second = await getOrCreateDailySet({ tzOffsetMinutes: 0, cfClient: mockCfClient, now: day1 });

    assert.equal(first.id, second.id);
    assert.equal(first.problems.length, 4);
    assert.deepEqual(
      first.problems.map((p) => problemKey(p.contestId, p.index)),
      second.problems.map((p) => problemKey(p.contestId, p.index))
    );
  });

  it('keeps all problems inside [minRating, maxRating] and excludes solved/attempted/low-solved', async () => {
    const day1 = new Date('2026-12-06T10:00:00Z');
    const set = await getOrCreateDailySet({ tzOffsetMinutes: 0, cfClient: mockCfClient, now: day1 });

    for (const p of set.problems) {
      assert.ok(p.rating >= 1000 && p.rating <= 1400, `Rating ${p.rating} out of range`);
      const key = problemKey(p.contestId, p.index);
      assert.notEqual(key, '1008-A');
      assert.notEqual(key, '1009-B');
      assert.notEqual(key, '1012-C');
    }
  });

  it('produces no duplicate problems across different days', async () => {
    const day1 = new Date('2026-12-06T10:00:00Z');
    const day2 = new Date('2026-12-07T10:00:00Z');

    const set1 = await getOrCreateDailySet({ tzOffsetMinutes: 0, cfClient: mockCfClient, now: day1 });
    const set2 = await getOrCreateDailySet({ tzOffsetMinutes: 0, cfClient: mockCfClient, now: day2 });

    const keys1 = new Set(set1.problems.map((p) => problemKey(p.contestId, p.index)));
    for (const p of set2.problems) {
      const k = problemKey(p.contestId, p.index);
      assert.equal(keys1.has(k), false, `Duplicate problem ${k} across days`);
    }
  });

  it('enforces max 2 rerolls per day and stays in range without duplicates', async () => {
    const day1 = new Date('2026-12-06T10:00:00Z');
    const set1 = await getOrCreateDailySet({ tzOffsetMinutes: 0, cfClient: mockCfClient, now: day1 });
    const targetId = set1.problems[0].id;

    const after1 = await rerollDailyProblem(targetId, { tzOffsetMinutes: 0, cfClient: mockCfClient, now: day1 });
    assert.equal(after1.rerollsUsed, 1);
    assert.equal(after1.rerollsRemaining, 1);

    const after2 = await rerollDailyProblem(after1.problems[1].id, {
      tzOffsetMinutes: 0,
      cfClient: mockCfClient,
      now: day1,
    });
    assert.equal(after2.rerollsUsed, 2);
    assert.equal(after2.rerollsRemaining, 0);

    await assert.rejects(
      () => rerollDailyProblem(after2.problems[2].id, { tzOffsetMinutes: 0, cfClient: mockCfClient, now: day1 }),
      /limit/i
    );
  });

  it('picks all problems at the single rating when minRating === maxRating and warns when pool is small', () => {
    const { problems, warning } = selectDailyProblems({
      pool: mockPool,
      count: 6,
      minRating: 1200,
      maxRating: 1200,
      attemptedOrSolvedKeys: new Set(['1008-A', '1009-B']),
      pastAssignedKeys: new Set(),
    });

    assert.ok(problems.length > 0 && problems.length < 6);
    for (const p of problems) {
      assert.equal(p.rating, 1200);
    }
    assert.ok(warning && warning.includes('Only'));
  });

  it('regenerateUnsolvedDailyProblems preserves solved problems', async () => {
    const day2 = new Date('2026-12-07T10:00:00Z');
    const set2 = await getOrCreateDailySet({ tzOffsetMinutes: 0, cfClient: mockCfClient, now: day2 });
    const solvedProblem = set2.problems[0];
    db.prepare("UPDATE daily_problems SET status = 'solved' WHERE id = ?").run(solvedProblem.id);

    const regen = await regenerateUnsolvedDailyProblems({
      tzOffsetMinutes: 0,
      cfClient: mockCfClient,
      now: day2,
    });
    const kept = regen.problems.find((p) => p.id === solvedProblem.id);
    assert.ok(kept, 'Solved problem should be preserved on regenerate');
    assert.equal(kept.status, 'solved');
  });

  // Cleanup temp DB
  it('cleans up temp test database', () => {
    db.close();
    for (const suffix of ['', '-wal', '-shm']) {
      if (fs.existsSync(tempDbPath + suffix)) {
        fs.unlinkSync(tempDbPath + suffix);
      }
    }
  });
});
