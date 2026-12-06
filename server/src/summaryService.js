import db from './db.js';
import { addDays } from './streakService.js';
import { ACHIEVEMENTS } from '../config/achievements.js';

function computeWindowStats(userId, startDate, endDate) {
  const problems = db
    .prepare(
      `SELECT dp.*, ds.date
       FROM daily_problems dp
       JOIN daily_sets ds ON ds.id = dp.set_id
       WHERE dp.user_id = ? AND ds.date >= ? AND ds.date <= ?`
    )
    .all(userId, startDate, endDate);

  const assigned = problems.length;
  const solved = problems.filter((p) => p.status === 'solved');
  const completionRate = assigned > 0 ? Math.round((solved.length / assigned) * 100) : 0;

  const timed = solved.filter((p) => typeof p.time_taken_seconds === 'number');
  const avgSolveTimeSeconds =
    timed.length > 0
      ? Math.round(timed.reduce((s, p) => s + p.time_taken_seconds, 0) / timed.length)
      : null;

  let hardestProblem = null;
  for (const p of solved) {
    if (!hardestProblem || p.rating > hardestProblem.rating) {
      hardestProblem = {
        contestId: p.contest_id,
        index: p.problem_index,
        problemCode: `${p.contest_id}${p.problem_index}`,
        name: p.name,
        rating: p.rating,
        url: `https://codeforces.com/problemset/problem/${p.contest_id}/${p.problem_index}`,
      };
    }
  }

  const tagCounts = new Map();
  const tagAttempts = new Map();
  for (const p of problems) {
    for (const t of JSON.parse(p.tags || '[]')) {
      if (!tagAttempts.has(t)) tagAttempts.set(t, { assigned: 0, solved: 0 });
      tagAttempts.get(t).assigned++;
      if (p.status === 'solved') {
        tagAttempts.get(t).solved++;
        tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
      }
    }
  }

  const tagsPracticed = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([tag, count]) => ({ tag, count }));

  const weakestTags = Array.from(tagAttempts.entries())
    .filter(([, v]) => v.assigned >= 1 && v.solved < v.assigned)
    .map(([tag, v]) => ({
      tag,
      solved: v.solved,
      assigned: v.assigned,
      rate: Math.round((v.solved / v.assigned) * 100),
    }))
    .sort((a, b) => a.rate - b.rate || a.solved - b.solved)
    .slice(0, 3);

  const rewardRows = db
    .prepare(
      `SELECT type, SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END) as total
       FROM reward_events
       WHERE user_id = ? AND date(created_at) >= ? AND date(created_at) <= ?
       GROUP BY type`
    )
    .all(userId, startDate, endDate);

  const xpEarned = rewardRows.find((r) => r.type === 'xp')?.total || 0;
  const gemsEarned = rewardRows.find((r) => r.type === 'gem')?.total || 0;

  const achRows = db
    .prepare(
      `SELECT achievement_id, unlocked_at
       FROM user_achievements
       WHERE user_id = ? AND date(unlocked_at) >= ? AND date(unlocked_at) <= ?`
    )
    .all(userId, startDate, endDate);

  const achMap = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
  const achievementsUnlocked = achRows.map((r) => {
    const def = achMap.get(r.achievement_id);
    return {
      id: r.achievement_id,
      name: def?.name || r.achievement_id,
      unlockedAt: r.unlocked_at,
    };
  });

  return {
    startDate,
    endDate,
    problemsAssigned: assigned,
    problemsSolved: solved.length,
    completionRate,
    xpEarned,
    gemsEarned,
    achievementsUnlocked,
    avgSolveTimeSeconds,
    tagsPracticed,
    weakestTags,
    hardestProblem,
  };
}

export function getWeeklySummary(userId, todayDateStr) {
  const curStart = addDays(todayDateStr, -6);
  const prevEnd = addDays(todayDateStr, -7);
  const prevStart = addDays(todayDateStr, -13);

  const current = computeWindowStats(userId, curStart, todayDateStr);
  const previous = computeWindowStats(userId, prevStart, prevEnd);

  const deltas = {
    problemsSolved: current.problemsSolved - previous.problemsSolved,
    completionRate: current.completionRate - previous.completionRate,
    xpEarned: current.xpEarned - previous.xpEarned,
    gemsEarned: current.gemsEarned - previous.gemsEarned,
  };

  let recommendation = 'Stay consistent with your daily problem set!';
  if (current.problemsSolved === 0) {
    recommendation = 'Start with 1 warm-up problem today to build momentum.';
  } else if (current.completionRate >= 85 && current.problemsSolved >= 10) {
    recommendation = 'Strong 85%+ completion rate! Consider raising your rating range by +100.';
  } else if (current.weakestTags.length > 0) {
    recommendation = `Focus on "${current.weakestTags[0].tag}" problems — it had the lowest solve rate (${current.weakestTags[0].rate}%) this week.`;
  } else if (current.completionRate < 50) {
    recommendation = 'Completion rate is under 50% — consider lowering your daily count or widening the range.';
  }

  return {
    current,
    previous,
    deltas,
    recommendation,
  };
}
