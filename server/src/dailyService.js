import db from './db.js';
import * as defaultCfClient from './cfClient.js';
import { getActiveUserWithSettings } from './userService.js';

export const MAX_REROLLS_PER_DAY = 2;
const MIN_SOLVED_COUNT = 50;

export function problemKey(contestId, index) {
  return `${contestId}-${index}`;
}

export function getPracticeDateInfo({
  now = new Date(),
  tzOffsetMinutes = 0,
  resetTime = '00:00',
} = {}) {
  const [rh, rm] = String(resetTime || '00:00')
    .split(':')
    .map((n) => Number(n) || 0);

  const offsetMs = Number(tzOffsetMinutes || 0) * 60_000;
  const localNow = new Date(now.getTime() - offsetMs);

  const resetMinutes = rh * 60 + rm;
  const currentMinutes = localNow.getUTCHours() * 60 + localNow.getUTCMinutes();

  const practiceLocal = new Date(localNow.getTime());
  if (currentMinutes < resetMinutes) {
    practiceLocal.setUTCDate(practiceLocal.getUTCDate() - 1);
  }

  const yyyy = practiceLocal.getUTCFullYear();
  const mm = String(practiceLocal.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(practiceLocal.getUTCDate()).padStart(2, '0');
  const dateStr = `${yyyy}-${mm}-${dd}`;
  const dayOfWeek = practiceLocal.getUTCDay();
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

  // Next reset timestamp in UTC
  const nextResetLocal = new Date(
    Date.UTC(
      practiceLocal.getUTCFullYear(),
      practiceLocal.getUTCMonth(),
      practiceLocal.getUTCDate() + 1,
      rh,
      rm,
      0,
      0
    )
  );
  const nextResetIso = new Date(nextResetLocal.getTime() + offsetMs).toISOString();

  return { date: dateStr, isWeekend, nextResetIso };
}

export function analyzeUserSubmissions(submissions = []) {
  const attemptedOrSolvedKeys = new Set();
  const solvedKeys = new Set();
  const tagStats = new Map();

  for (const sub of submissions) {
    const cId = sub.problem?.contestId;
    const idx = sub.problem?.index;
    if (!cId || !idx) continue;

    const key = problemKey(cId, idx);
    attemptedOrSolvedKeys.add(key);

    const isOk = sub.verdict === 'OK';
    if (isOk) {
      solvedKeys.add(key);
    }

    for (const tag of sub.problem?.tags || []) {
      if (!tagStats.has(tag)) {
        tagStats.set(tag, { attempted: new Set(), solved: new Set() });
      }
      const entry = tagStats.get(tag);
      entry.attempted.add(key);
      if (isOk) {
        entry.solved.add(key);
      }
    }
  }

  let weakestTag = null;
  if (solvedKeys.size >= 30) {
    let lowestRatio = Infinity;
    let lowestSolved = Infinity;

    for (const [tag, entry] of tagStats.entries()) {
      if (entry.attempted.size < 3) continue;
      const ratio = entry.solved.size / entry.attempted.size;
      if (
        ratio < lowestRatio ||
        (ratio === lowestRatio && entry.solved.size < lowestSolved)
      ) {
        lowestRatio = ratio;
        lowestSolved = entry.solved.size;
        weakestTag = tag;
      }
    }
  }

  return {
    attemptedOrSolvedKeys,
    solvedCount: solvedKeys.size,
    weakestTag,
  };
}

function buildRatingSlots(count, minRating, maxRating) {
  if (count <= 0) return [];
  if (minRating === maxRating) {
    return Array.from({ length: count }, () => ({ target: minRating, slotType: 'core' }));
  }

  const span = maxRating - minRating;
  const low = minRating + span * 0.15;
  const mid = minRating + span * 0.5;
  const high = maxRating - span * 0.15;

  if (count === 1) {
    return [{ target: mid, slotType: 'core' }];
  }
  if (count === 2) {
    return [
      { target: low, slotType: 'warmup' },
      { target: high, slotType: 'stretch' },
    ];
  }

  const slots = [{ target: low, slotType: 'warmup' }];
  for (let i = 0; i < count - 2; i++) {
    slots.push({ target: mid, slotType: 'core' });
  }
  slots.push({ target: high, slotType: 'stretch' });
  return slots;
}

function pickBestCandidate(candidates, targetRating, rng = Math.random) {
  if (!candidates.length) return null;
  // Sort by distance to targetRating, with slight jitter among same-distance ratings
  const scored = candidates.map((p) => ({
    problem: p,
    dist: Math.abs(p.rating - targetRating),
    tie: rng(),
  }));
  scored.sort((a, b) => a.dist - b.dist || a.tie - b.tie);
  return scored[0].problem;
}

export function selectDailyProblems({
  pool,
  count,
  minRating,
  maxRating,
  preferredTags = [],
  avoidedTags = [],
  attemptedOrSolvedKeys = new Set(),
  pastAssignedKeys = new Set(),
  weakestTag = null,
  rng = Math.random,
}) {
  const avoidedSet = new Set(avoidedTags);
  const preferredSet = new Set(preferredTags);

  const eligible = pool.filter((p) => {
    if (typeof p.rating !== 'number') return false;
    if (p.rating < minRating || p.rating > maxRating) return false;
    if ((p.solvedCount ?? 0) < MIN_SOLVED_COUNT) return false;
    const key = problemKey(p.contestId, p.index);
    if (attemptedOrSolvedKeys.has(key)) return false;
    if (pastAssignedKeys.has(key)) return false;
    if ((p.tags || []).some((t) => avoidedSet.has(t))) return false;
    if (preferredSet.size > 0 && !(p.tags || []).some((t) => preferredSet.has(t))) return false;
    return true;
  });

  const slots = buildRatingSlots(count, minRating, maxRating);
  const chosen = [];
  const usedKeys = new Set();

  // Reserve 1 core slot for weakestTag if eligible problems exist
  let weakSlotIndex = -1;
  if (weakestTag && !avoidedSet.has(weakestTag)) {
    const hasWeakCandidate = eligible.some((p) => (p.tags || []).includes(weakestTag));
    if (hasWeakCandidate) {
      weakSlotIndex = slots.findIndex((s) => s.slotType === 'core');
      if (weakSlotIndex === -1 && slots.length > 0) weakSlotIndex = 0;
    }
  }

  if (weakSlotIndex !== -1) {
    const slot = slots[weakSlotIndex];
    const weakPool = eligible.filter(
      (p) => !usedKeys.has(problemKey(p.contestId, p.index)) && (p.tags || []).includes(weakestTag)
    );
    const picked = pickBestCandidate(weakPool, slot.target, rng);
    if (picked) {
      usedKeys.add(problemKey(picked.contestId, picked.index));
      chosen.push({ ...picked, slotType: 'weak_tag', weakTag: weakestTag, slotOrder: weakSlotIndex });
    }
  }

  for (let i = 0; i < slots.length; i++) {
    if (i === weakSlotIndex && chosen.some((c) => c.slotOrder === i)) continue;
    const remaining = eligible.filter((p) => !usedKeys.has(problemKey(p.contestId, p.index)));
    const picked = pickBestCandidate(remaining, slots[i].target, rng);
    if (!picked) break;
    usedKeys.add(problemKey(picked.contestId, picked.index));
    chosen.push({ ...picked, slotType: slots[i].slotType, weakTag: null, slotOrder: i });
  }

  chosen.sort((a, b) => a.rating - b.rating || a.slotOrder - b.slotOrder);

  let warning = null;
  if (chosen.length === 0) {
    warning = `No eligible unsolved problems found in range ${minRating}–${maxRating}. Try widening your rating range or relaxing tag filters.`;
  } else if (chosen.length < count) {
    warning = `Only ${chosen.length} of ${count} requested problems were available in range ${minRating}–${maxRating}. Consider widening your rating range.`;
  }

  return { problems: chosen, warning };
}

function getPastAssignedKeys(userId) {
  const rows = db
    .prepare('SELECT contest_id, problem_index FROM daily_problems WHERE user_id = ?')
    .all(userId);
  return new Set(rows.map((r) => problemKey(r.contest_id, r.problem_index)));
}

function formatDailyProblemRow(row) {
  return {
    id: row.id,
    setId: row.set_id,
    contestId: row.contest_id,
    index: row.problem_index,
    name: row.name,
    rating: row.rating,
    tags: JSON.parse(row.tags || '[]'),
    status: row.status,
    slotType: row.slot_type,
    weakTag: row.weak_tag,
    assignedAt: row.assigned_at,
    solvedAt: row.solved_at,
    timeTakenSeconds: row.time_taken_seconds ?? null,
    attempts: row.attempts,
    rerolled: Boolean(row.rerolled),
    url: `https://codeforces.com/problemset/problem/${row.contest_id}/${row.problem_index}`,
  };
}

function formatDailySetResponse(setRow, problemsRows, nextResetIso) {
  const problems = problemsRows.map(formatDailyProblemRow);
  const solvedCount = problems.filter((p) => p.status === 'solved').length;
  return {
    id: setRow.id,
    date: setRow.date,
    minRating: setRow.min_rating,
    maxRating: setRow.max_rating,
    targetCount: setRow.target_count,
    rerollsUsed: setRow.rerolls_used,
    rerollsRemaining: Math.max(0, MAX_REROLLS_PER_DAY - setRow.rerolls_used),
    warning: setRow.warning || null,
    solvedCount,
    totalCount: problems.length,
    nextResetIso,
    createdAt: setRow.created_at,
    problems,
  };
}

function getTargetCountForDay(settings, isWeekend) {
  if (isWeekend && typeof settings.weekendCount === 'number') {
    return settings.weekendCount;
  }
  if (!isWeekend && typeof settings.weekdayCount === 'number') {
    return settings.weekdayCount;
  }
  return settings.dailyCount || 4;
}

export async function getOrCreateDailySet({
  tzOffsetMinutes = 0,
  cfClient = defaultCfClient,
  now = new Date(),
} = {}) {
  const active = getActiveUserWithSettings();
  if (!active) {
    throw new Error('No active user configured.');
  }

  const { user, settings, effectiveRange } = active;
  const { date, isWeekend, nextResetIso } = getPracticeDateInfo({
    now,
    tzOffsetMinutes,
    resetTime: settings.resetTime,
  });

  const existingSet = db
    .prepare('SELECT * FROM daily_sets WHERE user_id = ? AND date = ?')
    .get(user.id, date);

  if (existingSet) {
    const rows = db
      .prepare('SELECT * FROM daily_problems WHERE set_id = ? ORDER BY rating ASC, id ASC')
      .all(existingSet.id);
    return formatDailySetResponse(existingSet, rows, nextResetIso);
  }

  const [pool, submissions] = await Promise.all([
    cfClient.getProblemset(),
    cfClient.getUserStatus(user.handle).catch(() => []),
  ]);

  const { attemptedOrSolvedKeys, weakestTag } = analyzeUserSubmissions(submissions);
  const pastAssignedKeys = getPastAssignedKeys(user.id);
  const targetCount = getTargetCountForDay(settings, isWeekend);

  const { problems, warning } = selectDailyProblems({
    pool,
    count: targetCount,
    minRating: effectiveRange.minRating,
    maxRating: effectiveRange.maxRating,
    preferredTags: settings.preferredTags,
    avoidedTags: settings.avoidedTags,
    attemptedOrSolvedKeys,
    pastAssignedKeys,
    weakestTag,
  });

  const insertSet = db
    .prepare(
      `INSERT INTO daily_sets (user_id, date, min_rating, max_rating, target_count, rerolls_used, warning)
       VALUES (?, ?, ?, ?, ?, 0, ?)`
    )
    .run(
      user.id,
      date,
      effectiveRange.minRating,
      effectiveRange.maxRating,
      targetCount,
      warning
    );

  const setId = Number(insertSet.lastInsertRowid);
  const insertProblem = db.prepare(
    `INSERT INTO daily_problems (set_id, user_id, contest_id, problem_index, name, rating, tags, status, slot_type, weak_tag)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
  );

  for (const p of problems) {
    insertProblem.run(
      setId,
      user.id,
      p.contestId,
      p.index,
      p.name,
      p.rating,
      JSON.stringify(p.tags || []),
      p.slotType || 'core',
      p.weakTag || null
    );
  }

  const createdSet = db.prepare('SELECT * FROM daily_sets WHERE id = ?').get(setId);
  const problemRows = db
    .prepare('SELECT * FROM daily_problems WHERE set_id = ? ORDER BY rating ASC, id ASC')
    .all(setId);

  return formatDailySetResponse(createdSet, problemRows, nextResetIso);
}

export async function rerollDailyProblem(
  problemId,
  { tzOffsetMinutes = 0, cfClient = defaultCfClient, now = new Date() } = {}
) {
  const active = getActiveUserWithSettings();
  if (!active) throw new Error('No active user configured.');

  const { user, settings, effectiveRange } = active;
  const { nextResetIso } = getPracticeDateInfo({
    now,
    tzOffsetMinutes,
    resetTime: settings.resetTime,
  });

  const problemRow = db
    .prepare('SELECT * FROM daily_problems WHERE id = ? AND user_id = ?')
    .get(Number(problemId), user.id);
  if (!problemRow) {
    const err = new Error('Daily problem not found.');
    err.status = 404;
    throw err;
  }

  if (problemRow.status === 'solved') {
    const err = new Error('Cannot reroll an already solved problem.');
    err.status = 400;
    throw err;
  }

  const setRow = db.prepare('SELECT * FROM daily_sets WHERE id = ?').get(problemRow.set_id);
  if (!setRow) {
    const err = new Error('Daily set not found.');
    err.status = 404;
    throw err;
  }

  if (setRow.rerolls_used >= MAX_REROLLS_PER_DAY) {
    const err = new Error(`Daily reroll limit (${MAX_REROLLS_PER_DAY}) reached.`);
    err.status = 400;
    throw err;
  }

  const [pool, submissions] = await Promise.all([
    cfClient.getProblemset(),
    cfClient.getUserStatus(user.handle).catch(() => []),
  ]);

  const { attemptedOrSolvedKeys } = analyzeUserSubmissions(submissions);
  const pastAssignedKeys = getPastAssignedKeys(user.id);

  const { problems } = selectDailyProblems({
    pool,
    count: 1,
    minRating: effectiveRange.minRating,
    maxRating: effectiveRange.maxRating,
    preferredTags: settings.preferredTags,
    avoidedTags: settings.avoidedTags,
    attemptedOrSolvedKeys,
    pastAssignedKeys,
    weakestTag: null,
  });

  if (problems.length === 0) {
    const err = new Error(
      `No eligible replacement problems found in range ${effectiveRange.minRating}–${effectiveRange.maxRating}.`
    );
    err.status = 400;
    throw err;
  }

  const replacement = problems[0];
  db.prepare(
    `UPDATE daily_problems SET
      contest_id = ?, problem_index = ?, name = ?, rating = ?, tags = ?,
      status = 'pending', attempts = 0, solved_at = NULL, rerolled = 1, assigned_at = datetime('now')
     WHERE id = ?`
  ).run(
    replacement.contestId,
    replacement.index,
    replacement.name,
    replacement.rating,
    JSON.stringify(replacement.tags || []),
    problemRow.id
  );

  db.prepare('UPDATE daily_sets SET rerolls_used = rerolls_used + 1 WHERE id = ?').run(setRow.id);

  const updatedSet = db.prepare('SELECT * FROM daily_sets WHERE id = ?').get(setRow.id);
  const updatedRows = db
    .prepare('SELECT * FROM daily_problems WHERE set_id = ? ORDER BY rating ASC, id ASC')
    .all(setRow.id);

  return formatDailySetResponse(updatedSet, updatedRows, nextResetIso);
}

export async function regenerateUnsolvedDailyProblems({
  tzOffsetMinutes = 0,
  cfClient = defaultCfClient,
  now = new Date(),
} = {}) {
  const active = getActiveUserWithSettings();
  if (!active) throw new Error('No active user configured.');

  const { user, settings, effectiveRange } = active;
  const { date, isWeekend, nextResetIso } = getPracticeDateInfo({
    now,
    tzOffsetMinutes,
    resetTime: settings.resetTime,
  });

  const setRow = db
    .prepare('SELECT * FROM daily_sets WHERE user_id = ? AND date = ?')
    .get(user.id, date);

  if (!setRow) {
    return getOrCreateDailySet({ tzOffsetMinutes, cfClient, now });
  }

  const solvedRows = db
    .prepare("SELECT * FROM daily_problems WHERE set_id = ? AND status = 'solved'")
    .all(setRow.id);

  const targetCount = getTargetCountForDay(settings, isWeekend);
  const needed = Math.max(0, targetCount - solvedRows.length);

  db.prepare("DELETE FROM daily_problems WHERE set_id = ? AND status != 'solved'").run(setRow.id);

  let warning = null;
  if (needed > 0) {
    const [pool, submissions] = await Promise.all([
      cfClient.getProblemset(),
      cfClient.getUserStatus(user.handle).catch(() => []),
    ]);
    const { attemptedOrSolvedKeys, weakestTag } = analyzeUserSubmissions(submissions);
    const pastAssignedKeys = getPastAssignedKeys(user.id);

    const result = selectDailyProblems({
      pool,
      count: needed,
      minRating: effectiveRange.minRating,
      maxRating: effectiveRange.maxRating,
      preferredTags: settings.preferredTags,
      avoidedTags: settings.avoidedTags,
      attemptedOrSolvedKeys,
      pastAssignedKeys,
      weakestTag: solvedRows.some((r) => r.slot_type === 'weak_tag') ? null : weakestTag,
    });
    warning = result.warning;

    const insertProblem = db.prepare(
      `INSERT INTO daily_problems (set_id, user_id, contest_id, problem_index, name, rating, tags, status, slot_type, weak_tag)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    );
    for (const p of result.problems) {
      insertProblem.run(
        setRow.id,
        user.id,
        p.contestId,
        p.index,
        p.name,
        p.rating,
        JSON.stringify(p.tags || []),
        p.slotType || 'core',
        p.weakTag || null
      );
    }
  }

  db.prepare(
    `UPDATE daily_sets SET min_rating = ?, max_rating = ?, target_count = ?, warning = ? WHERE id = ?`
  ).run(effectiveRange.minRating, effectiveRange.maxRating, targetCount, warning, setRow.id);

  const updatedSet = db.prepare('SELECT * FROM daily_sets WHERE id = ?').get(setRow.id);
  const updatedRows = db
    .prepare('SELECT * FROM daily_problems WHERE set_id = ? ORDER BY rating ASC, id ASC')
    .all(setRow.id);

  return formatDailySetResponse(updatedSet, updatedRows, nextResetIso);
}
