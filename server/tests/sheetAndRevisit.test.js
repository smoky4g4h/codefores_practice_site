import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempDbPath = path.join(os.tmpdir(), `cf_daily_p4_test_${Date.now()}.sqlite`);
process.env.DB_PATH = tempDbPath;

const { default: db } = await import('../src/db.js');
const {
  querySheet,
  updateProblemNotes,
  generateSheetCsv,
  sanitizeNotes,
} = await import('../src/sheetService.js');
const {
  evaluateAutoRevisits,
  getRevisitList,
  addManualRevisit,
  updateRevisitItem,
} = await import('../src/revisitService.js');

describe('Phase 4: Sheet View, Revisit List & CSV Export', () => {
  let userId;
  let problemIds = [];

  before(() => {
    db.prepare(
      `INSERT INTO users (handle, rank, max_rank, rating, max_rating, xp, level, gems, freezes, is_active)
       VALUES ('sheet_tester', 'expert', 'expert', 1650, 1700, 0, 1, 0, 1, 1)`
    ).run();
    userId = db.prepare("SELECT id FROM users WHERE handle = 'sheet_tester'").get().id;

    const set1 = Number(
      db
        .prepare(
          `INSERT INTO daily_sets (user_id, date, min_rating, max_rating, target_count)
           VALUES (?, '2026-12-04', 1200, 1600, 3)`
        )
        .run(userId).lastInsertRowid
    );
    const set2 = Number(
      db
        .prepare(
          `INSERT INTO daily_sets (user_id, date, min_rating, max_rating, target_count)
           VALUES (?, '2026-12-06', 1200, 1600, 2)`
        )
        .run(userId).lastInsertRowid
    );

    const insert = db.prepare(
      `INSERT INTO daily_problems (set_id, user_id, contest_id, problem_index, name, rating, tags, status, attempts, time_taken_seconds, solved_with_hidden_tags, xp_earned, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    // 1. Old attempted unsolved -> auto-revisit 'unsolved'
    problemIds.push(
      Number(
        insert.run(set1, userId, 4001, 'A', 'Alpha, "Quoted" Problem', 1200, '["dp","math"]', 'attempted', 2, null, 0, 0, '').lastInsertRowid
      )
    );
    // 2. Solved slow (90 min > 60 min) -> auto-revisit 'slow'
    problemIds.push(
      Number(
        insert.run(set1, userId, 4002, 'B', 'Beta Slow', 1400, '["dp","graphs"]', 'solved', 1, 5400, 1, 154, 'Watch out for overflow\nLine 2').lastInsertRowid
      )
    );
    // 3. Solved with 4 attempts -> auto-revisit 'many_attempts'
    problemIds.push(
      Number(
        insert.run(set1, userId, 4003, 'C', 'Gamma Hard', 1600, '["trees"]', 'solved', 4, 1200, 1, 176, 'Unicode: café 🚀').lastInsertRowid
      )
    );
    // 4. Today clean solve
    problemIds.push(
      Number(
        insert.run(set2, userId, 4004, 'A', 'Delta Fast', 1300, '["math","greedy"]', 'solved', 1, 300, 0, 150, '').lastInsertRowid
      )
    );
    // 5. Today pending
    problemIds.push(
      Number(
        insert.run(set2, userId, 4005, 'B', 'Epsilon Pending', 1500, '["dp"]', 'pending', 0, null, 0, 0, '').lastInsertRowid
      )
    );
  });

  it('filters by status, rating range, tags (any/all), hintsHidden, hasNotes, date, and search', () => {
    const solvedOnly = querySheet({ userId, filters: { status: 'solved' } });
    assert.equal(solvedOnly.totalFiltered, 3);
    assert.equal(solvedOnly.summary.solvedPct, 100);

    const dpAndGraphs = querySheet({
      userId,
      filters: { tags: ['dp', 'graphs'], tagMode: 'all' },
    });
    assert.equal(dpAndGraphs.totalFiltered, 1);
    assert.equal(dpAndGraphs.rows[0].name, 'Beta Slow');

    const dpOrTrees = querySheet({
      userId,
      filters: { tags: ['dp', 'trees'], tagMode: 'any' },
    });
    assert.equal(dpOrTrees.totalFiltered, 4);

    const hiddenAndNotes = querySheet({
      userId,
      filters: { hintsHidden: true, hasNotes: true },
    });
    assert.equal(hiddenAndNotes.totalFiltered, 2);

    const searchNotes = querySheet({
      userId,
      filters: { search: 'overflow' },
    });
    assert.equal(searchNotes.totalFiltered, 1);
    assert.equal(searchNotes.rows[0].problemCode, '4002B');

    const dateFiltered = querySheet({
      userId,
      filters: { dateFrom: '2026-12-06', dateTo: '2026-12-06' },
    });
    assert.equal(dateFiltered.totalFiltered, 2);
  });

  it('sorts and paginates accurately across page boundaries', () => {
    const page1 = querySheet({
      userId,
      sortBy: 'rating',
      sortDir: 'asc',
      page: 1,
      pageSize: 2,
    });
    assert.equal(page1.rows.length, 2);
    assert.equal(page1.totalPages, 3);
    assert.equal(page1.rows[0].rating, 1200);
    assert.equal(page1.rows[1].rating, 1300);

    const page3 = querySheet({
      userId,
      sortBy: 'rating',
      sortDir: 'asc',
      page: 3,
      pageSize: 2,
    });
    assert.equal(page3.rows.length, 1);
    assert.equal(page3.rows[0].rating, 1600);

    // Out-of-bounds page clamps to last page
    const clamped = querySheet({ userId, page: 99, pageSize: 2 });
    assert.equal(clamped.page, 3);
  });

  it('saves, sanitizes, and reloads inline notes', () => {
    const longNote = 'x'.repeat(2500);
    const sanitized = sanitizeNotes(longNote);
    assert.equal(sanitized.length, 2000);

    updateProblemNotes(userId, problemIds[0], 'Updated note\x00with control');
    const reloaded = querySheet({ userId, filters: { search: 'Updated note' } });
    assert.equal(reloaded.totalFiltered, 1);
    assert.equal(reloaded.rows[0].notes, 'Updated notewith control');
  });

  it('exports CSV with UTF-8 BOM and proper escaping for commas, quotes, newlines, and unicode', () => {
    const res = querySheet({ userId, sortBy: 'rating', sortDir: 'asc' });
    const csv = generateSheetCsv(res.allFilteredRows, ['date', 'name', 'rating', 'notes']);

    assert.ok(csv.startsWith('\uFEFF'), 'CSV should start with UTF-8 BOM');
    assert.ok(csv.includes('"Alpha, ""Quoted"" Problem"'), 'Commas and quotes should be escaped');
    assert.ok(csv.includes('"Watch out for overflow\nLine 2"'), 'Newlines should be quoted');
    assert.ok(csv.includes('Unicode: café 🚀'), 'Unicode should be preserved');
  });

  it('evaluates auto-revisit rules and awards revisit XP only once per problem', () => {
    const added = evaluateAutoRevisits(userId, '2026-12-06', 60);
    assert.equal(added, 3); // 4001A (unsolved), 4002B (slow), 4003C (many_attempts)

    const list = getRevisitList(userId);
    assert.equal(list.pending.length, 3);
    const reasons = new Map(list.pending.map((i) => [i.problemCode, i.reason]));
    assert.equal(reasons.get('4001A'), 'unsolved');
    assert.equal(reasons.get('4002B'), 'slow');
    assert.equal(reasons.get('4003C'), 'many_attempts');

    // Manual add
    addManualRevisit(userId, problemIds[3]);
    assert.equal(getRevisitList(userId).pending.length, 4);

    // Mark done -> +20 revisit XP once (plus any newly unlocked achievements)
    const firstDone = updateRevisitItem(userId, problemIds[0], {
      notes: 'Used DP state compression',
      status: 'done',
    });
    assert.ok(firstDone.rewardResult.xpGained >= 20);
    const revisitEvent = db
      .prepare("SELECT amount FROM reward_events WHERE source_key = ?")
      .get(`xp:revisit_done:${userId}:${problemIds[0]}`);
    assert.equal(revisitEvent.amount, 20);
    assert.equal(firstDone.done.length, 1);

    // Restore and mark done again -> 0 XP
    updateRevisitItem(userId, problemIds[0], { status: 'pending' });
    const secondDone = updateRevisitItem(userId, problemIds[0], { status: 'done' });
    assert.equal(secondDone.rewardResult.xpGained, 0);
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
