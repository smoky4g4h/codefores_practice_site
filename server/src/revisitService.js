import db from './db.js';
import { sanitizeNotes } from './sheetService.js';
import { awardRevisitDoneXp } from './rewardService.js';

function formatRevisitRow(r) {
  return {
    id: r.id,
    problemId: r.problem_id,
    date: r.date,
    contestId: r.contest_id,
    index: r.problem_index,
    problemCode: `${r.contest_id}${r.problem_index}`,
    name: r.name,
    url: `https://codeforces.com/problemset/problem/${r.contest_id}/${r.problem_index}`,
    rating: r.rating,
    tags: JSON.parse(r.tags || '[]'),
    problemStatus: r.problem_status,
    attempts: r.attempts || 0,
    timeTakenSeconds: r.time_taken_seconds ?? null,
    reason: r.reason,
    notes: r.notes || '',
    status: r.status,
    addedAt: r.added_at,
    doneAt: r.done_at,
  };
}

export function evaluateAutoRevisits(userId, todayDateStr, slowMinutes = 60) {
  const slowSeconds = Math.max(60, (Number(slowMinutes) || 60) * 60);

  const candidates = db
    .prepare(
      `SELECT dp.id, dp.status, dp.attempts, dp.time_taken_seconds, ds.date
       FROM daily_problems dp
       JOIN daily_sets ds ON ds.id = dp.set_id
       WHERE dp.user_id = ?
         AND NOT EXISTS (SELECT 1 FROM revisit_items ri WHERE ri.problem_id = dp.id)`
    )
    .all(userId);

  const insert = db.prepare(
    `INSERT OR IGNORE INTO revisit_items (user_id, problem_id, reason)
     VALUES (?, ?, ?)`
  );

  let added = 0;
  for (const c of candidates) {
    let reason = null;
    if (c.status === 'attempted' && c.date < todayDateStr) {
      reason = 'unsolved';
    } else if (c.status === 'solved' && typeof c.time_taken_seconds === 'number' && c.time_taken_seconds > slowSeconds) {
      reason = 'slow';
    } else if ((c.attempts || 0) >= 3) {
      reason = 'many_attempts';
    }

    if (reason) {
      const info = insert.run(userId, c.id, reason);
      if (info.changes > 0) added++;
    }
  }

  return added;
}

export function getRevisitList(userId) {
  const rows = db
    .prepare(
      `SELECT ri.*, dp.contest_id, dp.problem_index, dp.name, dp.rating, dp.tags,
              dp.status as problem_status, dp.attempts, dp.time_taken_seconds, ds.date
       FROM revisit_items ri
       JOIN daily_problems dp ON dp.id = ri.problem_id
       JOIN daily_sets ds ON ds.id = dp.set_id
       WHERE ri.user_id = ?
       ORDER BY ri.added_at ASC, ri.id ASC`
    )
    .all(userId);

  const formatted = rows.map(formatRevisitRow);
  const pending = formatted.filter((r) => r.status === 'pending');
  const done = formatted
    .filter((r) => r.status === 'done')
    .sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));

  return {
    pending,
    done,
    counts: {
      pending: pending.length,
      done: done.length,
    },
  };
}

export function addManualRevisit(userId, problemId) {
  const problem = db
    .prepare('SELECT id FROM daily_problems WHERE id = ? AND user_id = ?')
    .get(Number(problemId), userId);
  if (!problem) {
    const err = new Error('Problem not found.');
    err.status = 404;
    throw err;
  }

  db.prepare(
    `INSERT OR IGNORE INTO revisit_items (user_id, problem_id, reason)
     VALUES (?, ?, 'manual')`
  ).run(userId, problem.id);

  return getRevisitList(userId);
}

function findRevisitItem(userId, idOrProblemId) {
  const numId = Number(idOrProblemId);
  return db
    .prepare(
      `SELECT ri.*, dp.contest_id, dp.problem_index, dp.name
       FROM revisit_items ri
       JOIN daily_problems dp ON dp.id = ri.problem_id
       WHERE ri.user_id = ? AND (ri.id = ? OR ri.problem_id = ?)
       LIMIT 1`
    )
    .get(userId, numId, numId);
}

export function updateRevisitItem(userId, idOrProblemId, { notes, status } = {}) {
  const existing = findRevisitItem(userId, idOrProblemId);
  if (!existing) {
    const err = new Error('Revisit item not found.');
    err.status = 404;
    throw err;
  }

  let rewardResult = null;
  if (notes !== undefined) {
    const sanitized = sanitizeNotes(notes);
    db.prepare('UPDATE revisit_items SET notes = ? WHERE id = ?').run(sanitized, existing.id);
  }

  if (status === 'done' && existing.status !== 'done') {
    db.prepare("UPDATE revisit_items SET status = 'done', done_at = datetime('now') WHERE id = ?").run(
      existing.id
    );
    rewardResult = awardRevisitDoneXp(
      userId,
      existing.problem_id,
      `${existing.contest_id}${existing.problem_index}: ${existing.name}`
    );
  } else if (status === 'pending' && existing.status !== 'pending') {
    db.prepare("UPDATE revisit_items SET status = 'pending', done_at = NULL WHERE id = ?").run(
      existing.id
    );
  }

  return {
    ...getRevisitList(userId),
    rewardResult,
  };
}

export function removeRevisitItem(userId, idOrProblemId) {
  const existing = findRevisitItem(userId, idOrProblemId);
  if (!existing) {
    const err = new Error('Revisit item not found.');
    err.status = 404;
    throw err;
  }
  db.prepare('DELETE FROM revisit_items WHERE id = ?').run(existing.id);
  return getRevisitList(userId);
}
