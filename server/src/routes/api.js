import express from 'express';
import {
  CfApiError,
  countProblemsInRange,
  getAvailableTags,
  getUpcomingContests,
  getUserInfo,
  getUserRating,
} from '../cfClient.js';
import {
  getActiveUserWithSettings,
  getRangeHistory,
  listSavedUsers,
  onboardOrSwitchUser,
  refreshActiveUserProfile,
  saveUserSettings,
} from '../userService.js';
import { getWeeklySummary } from '../summaryService.js';
import { exportUserData, importUserData, resetUserProgress } from '../dataService.js';
import {
  getOrCreateDailySet,
  regenerateUnsolvedDailyProblems,
  rerollDailyProblem,
} from '../dailyService.js';
import { syncUserSubmissions } from '../syncService.js';
import { applyStreakFreeze, getStreaksAndHeatmap } from '../streakService.js';
import {
  buyStreakFreeze,
  getAchievementsForUser,
  getRewardsSummary,
} from '../rewardService.js';
import {
  generateRevisitCsv,
  generateSheetCsv,
  MAX_NOTES_LENGTH,
  querySheet,
  updateProblemNotes,
} from '../sheetService.js';
import {
  addManualRevisit,
  evaluateAutoRevisits,
  getRevisitList,
  removeRevisitItem,
  updateRevisitItem,
} from '../revisitService.js';
import { getPracticeDateInfo } from '../dailyService.js';

const router = express.Router();

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

router.get(
  '/user/current',
  asyncHandler(async (_req, res) => {
    const active = getActiveUserWithSettings();
    const savedUsers = listSavedUsers();
    if (!active) {
      return res.json({ active: null, savedUsers });
    }
    let ratingHistory = [];
    try {
      ratingHistory = await getUserRating(active.user.handle);
    } catch {
      ratingHistory = [];
    }
    res.json({ active: { ...active, ratingHistory }, savedUsers });
  })
);

router.post(
  '/user/onboard',
  asyncHandler(async (req, res) => {
    const { handle, settings } = req.body || {};
    if (!handle || typeof handle !== 'string' || !handle.trim()) {
      return res.status(400).json({ error: 'Please enter a valid Codeforces handle.' });
    }
    const active = await onboardOrSwitchUser(handle.trim(), settings || {});
    let ratingHistory = [];
    try {
      ratingHistory = await getUserRating(active.user.handle);
    } catch {
      ratingHistory = [];
    }
    const savedUsers = listSavedUsers();
    res.json({ active: { ...active, ratingHistory }, savedUsers });
  })
);

router.post(
  '/user/refresh',
  asyncHandler(async (_req, res) => {
    const active = await refreshActiveUserProfile();
    if (!active) {
      return res.status(404).json({ error: 'No active user configured.' });
    }
    res.json({ active });
  })
);

router.put(
  '/user/settings',
  asyncHandler(async (req, res) => {
    const current = getActiveUserWithSettings();
    if (!current) {
      return res.status(404).json({ error: 'No active user configured.' });
    }
    const updated = await saveUserSettings(current.user.id, req.body || {}, 'User updated settings');
    res.json({ active: updated });
  })
);

router.get(
  '/cf/validate/:handle',
  asyncHandler(async (req, res) => {
    const handle = req.params.handle?.trim();
    if (!handle) {
      return res.status(400).json({ error: 'Handle is required.' });
    }
    const user = await getUserInfo(handle);
    res.json({ user });
  })
);

router.get(
  '/cf/user/:handle/rating',
  asyncHandler(async (req, res) => {
    const handle = req.params.handle?.trim();
    if (!handle) {
      return res.status(400).json({ error: 'Handle is required.' });
    }
    const ratingHistory = await getUserRating(handle);
    res.json({ ratingHistory });
  })
);

router.get(
  '/cf/problems/preview',
  asyncHandler(async (req, res) => {
    const minRating = Number(req.query.minRating ?? 1000);
    const maxRating = Number(req.query.maxRating ?? 1400);
    const handle = typeof req.query.handle === 'string' ? req.query.handle.trim() : '';
    const preferredTags = req.query.preferredTags
      ? String(req.query.preferredTags).split(',').filter(Boolean)
      : [];
    const avoidedTags = req.query.avoidedTags
      ? String(req.query.avoidedTags).split(',').filter(Boolean)
      : [];

    if (minRating > maxRating) {
      return res.status(400).json({ error: 'Minimum rating cannot exceed maximum rating.' });
    }

    const counts = await countProblemsInRange({
      minRating,
      maxRating,
      handle,
      preferredTags,
      avoidedTags,
    });
    res.json(counts);
  })
);

router.get(
  '/cf/tags',
  asyncHandler(async (_req, res) => {
    const tags = await getAvailableTags();
    res.json({ tags });
  })
);

router.get(
  '/daily',
  asyncHandler(async (req, res) => {
    const tzOffsetMinutes = Number(req.query.tzOffset ?? 0) || 0;
    const dailySet = await getOrCreateDailySet({ tzOffsetMinutes });
    res.json({ dailySet });
  })
);

router.post(
  '/daily/reroll/:problemId',
  asyncHandler(async (req, res) => {
    const tzOffsetMinutes = Number(req.body?.tzOffset ?? req.query.tzOffset ?? 0) || 0;
    const dailySet = await rerollDailyProblem(req.params.problemId, { tzOffsetMinutes });
    res.json({ dailySet });
  })
);

router.post(
  '/daily/regenerate',
  asyncHandler(async (req, res) => {
    const tzOffsetMinutes = Number(req.body?.tzOffset ?? req.query.tzOffset ?? 0) || 0;
    const dailySet = await regenerateUnsolvedDailyProblems({ tzOffsetMinutes });
    res.json({ dailySet });
  })
);

router.post(
  '/sync',
  asyncHandler(async (req, res) => {
    const tzOffsetMinutes = Number(req.body?.tzOffset ?? req.query.tzOffset ?? 0) || 0;
    const force = req.body?.force !== false;
    const tagsHidden = req.body?.tagsHidden;
    const result = await syncUserSubmissions({ tzOffsetMinutes, force, tagsHidden });
    res.json(result);
  })
);

router.get(
  '/rewards',
  asyncHandler(async (_req, res) => {
    const active = getActiveUserWithSettings();
    if (!active) return res.status(404).json({ error: 'No active user configured.' });
    const rewards = getRewardsSummary(active.user.id);
    res.json({ rewards });
  })
);

router.post(
  '/shop/buy-freeze',
  asyncHandler(async (_req, res) => {
    const active = getActiveUserWithSettings();
    if (!active) return res.status(404).json({ error: 'No active user configured.' });
    const rewards = buyStreakFreeze(active.user.id);
    res.json({ rewards });
  })
);

router.get(
  '/achievements',
  asyncHandler(async (req, res) => {
    const active = getActiveUserWithSettings();
    if (!active) return res.status(404).json({ error: 'No active user configured.' });
    const tzOffsetMinutes = Number(req.query.tzOffset ?? 0) || 0;
    const streakData = getStreaksAndHeatmap({ tzOffsetMinutes });
    const bestStreak = Math.max(
      streakData.streaks.currentStreak,
      streakData.streaks.longestStreak
    );
    const data = getAchievementsForUser(active.user.id, bestStreak);
    res.json(data);
  })
);

// Phase 4: Sheet, Revisit & CSV Export
function parseSheetQuery(query) {
  return {
    filters: {
      dateFrom: query.dateFrom || '',
      dateTo: query.dateTo || '',
      status: query.status || '',
      minRating: query.minRating ?? '',
      maxRating: query.maxRating ?? '',
      tags: query.tags || '',
      tagMode: query.tagMode === 'all' ? 'all' : 'any',
      hintsHidden:
        query.hintsHidden === 'true'
          ? true
          : query.hintsHidden === 'false'
          ? false
          : undefined,
      hasNotes: query.hasNotes === 'true' ? true : undefined,
      search: query.search || '',
    },
    sortBy: query.sortBy || 'date',
    sortDir: query.sortDir === 'asc' ? 'asc' : 'desc',
    page: Number(query.page || 1),
    pageSize: Number(query.pageSize || 50),
  };
}

router.get(
  '/sheet',
  asyncHandler(async (req, res) => {
    const active = getActiveUserWithSettings();
    if (!active) return res.status(404).json({ error: 'No active user configured.' });

    const opts = parseSheetQuery(req.query);
    const result = querySheet({ userId: active.user.id, ...opts });
    const { allFilteredRows: _omit, ...publicResult } = result;
    res.json(publicResult);
  })
);

router.patch(
  '/sheet/:id/notes',
  asyncHandler(async (req, res) => {
    const active = getActiveUserWithSettings();
    if (!active) return res.status(404).json({ error: 'No active user configured.' });

    const notes = req.body?.notes ?? '';
    if (typeof notes !== 'string') {
      return res.status(400).json({ error: 'Notes must be a string.' });
    }
    if (notes.length > MAX_NOTES_LENGTH) {
      return res
        .status(400)
        .json({ error: `Notes cannot exceed ${MAX_NOTES_LENGTH} characters.` });
    }

    const updated = updateProblemNotes(active.user.id, req.params.id, notes);
    res.json(updated);
  })
);

router.get(
  '/revisit',
  asyncHandler(async (req, res) => {
    const active = getActiveUserWithSettings();
    if (!active) return res.status(404).json({ error: 'No active user configured.' });

    const tzOffsetMinutes = Number(req.query.tzOffset ?? 0) || 0;
    const { date: todayDate } = getPracticeDateInfo({
      tzOffsetMinutes,
      resetTime: active.settings.resetTime,
    });
    evaluateAutoRevisits(active.user.id, todayDate, active.settings.revisitSlowMinutes ?? 60);
    const list = getRevisitList(active.user.id);
    res.json(list);
  })
);

router.post(
  '/revisit/:id',
  asyncHandler(async (req, res) => {
    const active = getActiveUserWithSettings();
    if (!active) return res.status(404).json({ error: 'No active user configured.' });

    const list = addManualRevisit(active.user.id, req.params.id);
    res.json(list);
  })
);

router.patch(
  '/revisit/:id',
  asyncHandler(async (req, res) => {
    const active = getActiveUserWithSettings();
    if (!active) return res.status(404).json({ error: 'No active user configured.' });

    const { notes, status } = req.body || {};
    if (notes !== undefined && typeof notes !== 'string') {
      return res.status(400).json({ error: 'Notes must be a string.' });
    }
    if (typeof notes === 'string' && notes.length > MAX_NOTES_LENGTH) {
      return res
        .status(400)
        .json({ error: `Notes cannot exceed ${MAX_NOTES_LENGTH} characters.` });
    }

    const result = updateRevisitItem(active.user.id, req.params.id, { notes, status });
    res.json(result);
  })
);

router.delete(
  '/revisit/:id',
  asyncHandler(async (req, res) => {
    const active = getActiveUserWithSettings();
    if (!active) return res.status(404).json({ error: 'No active user configured.' });

    const list = removeRevisitItem(active.user.id, req.params.id);
    res.json(list);
  })
);

router.get(
  '/export/csv',
  asyncHandler(async (req, res) => {
    const active = getActiveUserWithSettings();
    if (!active) return res.status(404).json({ error: 'No active user configured.' });

    if (req.query.type === 'revisit') {
      const list = getRevisitList(active.user.id);
      const csv = generateRevisitCsv([...list.pending, ...list.done]);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="cf-daily-revisit.csv"');
      return res.send(csv);
    }

    const exportAll = req.query.all === 'true';
    const opts = exportAll
      ? { filters: {}, sortBy: 'date', sortDir: 'desc', page: 1, pageSize: 10000 }
      : parseSheetQuery(req.query);
    const result = querySheet({ userId: active.user.id, ...opts });
    const visibleColumns = req.query.columns
      ? String(req.query.columns).split(',').filter(Boolean)
      : undefined;

    const csv = generateSheetCsv(result.allFilteredRows, visibleColumns);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="cf-daily-sheet.csv"');
    res.send(csv);
  })
);

// Phase 5: Contests, Weekly Summary, Range History & Data Backup/Restore
router.get(
  '/cf/contests',
  asyncHandler(async (_req, res) => {
    const contests = await getUpcomingContests();
    res.json({ contests });
  })
);

router.get(
  '/weekly-summary',
  asyncHandler(async (req, res) => {
    const active = getActiveUserWithSettings();
    if (!active) return res.status(404).json({ error: 'No active user configured.' });

    const tzOffsetMinutes = Number(req.query.tzOffset ?? 0) || 0;
    const { date: todayDate } = getPracticeDateInfo({
      tzOffsetMinutes,
      resetTime: active.settings.resetTime,
    });
    const summary = getWeeklySummary(active.user.id, todayDate);
    res.json({ summary });
  })
);

router.get(
  '/user/range-history',
  asyncHandler(async (_req, res) => {
    const active = getActiveUserWithSettings();
    if (!active) return res.status(404).json({ error: 'No active user configured.' });
    const history = getRangeHistory(active.user.id);
    res.json({ history });
  })
);

router.get(
  '/data/export',
  asyncHandler(async (_req, res) => {
    const active = getActiveUserWithSettings();
    if (!active) return res.status(404).json({ error: 'No active user configured.' });
    const data = exportUserData(active.user.id);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="cf-daily-backup-${active.user.handle}.json"`);
    res.json(data);
  })
);

router.post(
  '/data/import',
  asyncHandler(async (req, res) => {
    const active = getActiveUserWithSettings();
    if (!active) return res.status(404).json({ error: 'No active user configured.' });
    const updated = importUserData(active.user.id, req.body);
    res.json({ active: updated });
  })
);

router.post(
  '/data/reset',
  asyncHandler(async (_req, res) => {
    const active = getActiveUserWithSettings();
    if (!active) return res.status(404).json({ error: 'No active user configured.' });
    resetUserProgress(active.user.id);
    const updated = getActiveUserWithSettings();
    res.json({ active: updated });
  })
);

router.get(
  '/streaks',
  asyncHandler(async (req, res) => {
    const tzOffsetMinutes = Number(req.query.tzOffset ?? 0) || 0;
    const streakData = getStreaksAndHeatmap({ tzOffsetMinutes });
    res.json(streakData);
  })
);

router.post(
  '/streaks/freeze',
  asyncHandler(async (req, res) => {
    const tzOffsetMinutes = Number(req.body?.tzOffset ?? req.query.tzOffset ?? 0) || 0;
    const { date } = req.body || {};
    const streakData = applyStreakFreeze({ date, tzOffsetMinutes });
    res.json(streakData);
  })
);

router.use((err, _req, res, _next) => {
  if (err instanceof CfApiError) {
    return res.status(err.status).json({ error: err.message, code: err.code });
  }
  if (err.status) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error('[API Error]', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

export default router;
