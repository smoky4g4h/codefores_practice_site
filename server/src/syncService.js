import db from './db.js';
import * as defaultCfClient from './cfClient.js';
import { getOrCreateDailySet, getPracticeDateInfo } from './dailyService.js';
import { addDays, getStreaksAndHeatmap, upsertDailySummary } from './streakService.js';
import { getActiveUserWithSettings } from './userService.js';
import { processSyncRewards } from './rewardService.js';
import { evaluateAutoRevisits } from './revisitService.js';

export function parseTimestampMs(ts) {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  const iso = ts.includes('T') ? ts : ts.replace(' ', 'T') + 'Z';
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function syncSetProblems(setId, submissions, { tagsHidden = true, tzOffsetMinutes = 0 } = {}) {
  const problems = db
    .prepare('SELECT * FROM daily_problems WHERE set_id = ? ORDER BY id ASC')
    .all(setId);

  const newlySolved = [];

  for (const p of problems) {
    const assignedAtMs = parseTimestampMs(p.assigned_at);
    const matching = submissions
      .filter(
        (sub) =>
          sub.problem?.contestId === p.contest_id &&
          sub.problem?.index === p.problem_index &&
          sub.creationTimeSeconds * 1000 >= assignedAtMs
      )
      .sort((a, b) => a.creationTimeSeconds - b.creationTimeSeconds);

    if (matching.length === 0) continue;

    const attempts = Math.max(p.attempts || 0, matching.length);
    const okSub = matching.find((sub) => sub.verdict === 'OK');

    if (okSub) {
      const okMs = okSub.creationTimeSeconds * 1000;
      const solvedAtIso = new Date(okMs).toISOString();
      const timeTakenSeconds = Math.max(0, Math.round((okMs - assignedAtMs) / 1000));

      if (p.status !== 'solved') {
        db.prepare(
          `UPDATE daily_problems
           SET status = 'solved', solved_at = ?, time_taken_seconds = ?, attempts = ?,
               solved_with_hidden_tags = ?, solve_tz_offset = ?
           WHERE id = ?`
        ).run(solvedAtIso, timeTakenSeconds, attempts, tagsHidden ? 1 : 0, tzOffsetMinutes, p.id);

        newlySolved.push({
          id: p.id,
          contestId: p.contest_id,
          index: p.problem_index,
          name: p.name,
          rating: p.rating,
          attempts,
          timeTakenSeconds,
        });
      } else if (attempts > (p.attempts || 0)) {
        db.prepare('UPDATE daily_problems SET attempts = ? WHERE id = ?').run(attempts, p.id);
      }
    } else if (p.status !== 'solved') {
      // Never downgrade a Solved problem; only upgrade pending -> attempted
      db.prepare(
        `UPDATE daily_problems SET status = 'attempted', attempts = ? WHERE id = ?`
      ).run(attempts, p.id);
    }
  }

  return newlySolved;
}

export async function syncUserSubmissions({
  tzOffsetMinutes = 0,
  cfClient = defaultCfClient,
  now = new Date(),
  force = true,
  tagsHidden,
} = {}) {
  const active = getActiveUserWithSettings();
  if (!active) throw new Error('No active user configured.');

  const { user, settings } = active;
  const effectiveTagsHidden = tagsHidden !== undefined ? Boolean(tagsHidden) : settings.hideTags !== false;
  const { date: todayDate } = getPracticeDateInfo({
    now,
    tzOffsetMinutes,
    resetTime: settings.resetTime,
  });
  const yesterdayDate = addDays(todayDate, -1);

  // Ensure today's set exists before syncing
  const beforeTodaySet = await getOrCreateDailySet({ tzOffsetMinutes, cfClient, now });
  const wasTodayComplete =
    beforeTodaySet.totalCount > 0 && beforeTodaySet.solvedCount >= beforeTodaySet.totalCount;

  const submissions = await cfClient.getUserStatus(user.handle, { force });

  const setsToCheck = db
    .prepare('SELECT id, date FROM daily_sets WHERE user_id = ? AND date IN (?, ?)')
    .all(user.id, todayDate, yesterdayDate);

  const allNewlySolved = [];
  const todayNewlySolved = [];
  for (const s of setsToCheck) {
    const solvedInSet = syncSetProblems(s.id, submissions, {
      tagsHidden: effectiveTagsHidden,
      tzOffsetMinutes,
    });
    allNewlySolved.push(...solvedInSet);
    if (s.date === todayDate) {
      todayNewlySolved.push(...solvedInSet);
    }
    upsertDailySummary(user.id, s.date);
  }

  const dailySet = await getOrCreateDailySet({ tzOffsetMinutes, cfClient, now });
  const isTodayComplete =
    dailySet.totalCount > 0 && dailySet.solvedCount >= dailySet.totalCount;
  const dayCompletedNow = !wasTodayComplete && isTodayComplete;

  const streakData = getStreaksAndHeatmap({ tzOffsetMinutes, now });

  evaluateAutoRevisits(user.id, todayDate, settings.revisitSlowMinutes ?? 60);

  const rewardResult = processSyncRewards({
    userId: user.id,
    newlySolved: allNewlySolved,
    dayCompletedNow,
    todayDateStr: todayDate,
    streakData,
    tagsHidden: effectiveTagsHidden,
  });

  return {
    dailySet,
    newlySolved: todayNewlySolved,
    dayCompletedNow,
    streakData,
    rewardResult,
    syncedAt: now.toISOString(),
  };
}
