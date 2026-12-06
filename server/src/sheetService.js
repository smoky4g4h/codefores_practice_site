import db from './db.js';

export const MAX_NOTES_LENGTH = 2000;

export function sanitizeNotes(input, maxLen = MAX_NOTES_LENGTH) {
  if (input === null || input === undefined) return '';
  // Strip null bytes and non-printable control chars (except \n, \r, \t)
  const cleaned = String(input).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  return cleaned.slice(0, maxLen);
}

function formatSheetRow(r) {
  return {
    id: r.id,
    setId: r.set_id,
    date: r.date,
    contestId: r.contest_id,
    index: r.problem_index,
    problemCode: `${r.contest_id}${r.problem_index}`,
    name: r.name,
    url: `https://codeforces.com/problemset/problem/${r.contest_id}/${r.problem_index}`,
    rating: r.rating,
    tags: JSON.parse(r.tags || '[]'),
    status: r.status,
    attempts: r.attempts || 0,
    timeTakenSeconds: r.time_taken_seconds ?? null,
    xpEarned: r.xp_earned || 0,
    hintsHidden: Boolean(r.solved_with_hidden_tags),
    notes: r.notes || '',
    assignedAt: r.assigned_at,
    solvedAt: r.solved_at,
    inRevisit: Boolean(r.revisit_id),
    revisitId: r.revisit_id || null,
    revisitStatus: r.revisit_status || null,
    revisitReason: r.revisit_reason || null,
  };
}

export function querySheet({
  userId,
  filters = {},
  sortBy = 'date',
  sortDir = 'desc',
  page = 1,
  pageSize = 50,
} = {}) {
  const where = ['dp.user_id = ?'];
  const params = [userId];

  if (filters.dateFrom) {
    where.push('ds.date >= ?');
    params.push(filters.dateFrom);
  }
  if (filters.dateTo) {
    where.push('ds.date <= ?');
    params.push(filters.dateTo);
  }
  if (filters.status && ['pending', 'attempted', 'solved'].includes(filters.status)) {
    where.push('dp.status = ?');
    params.push(filters.status);
  }
  if (filters.minRating !== undefined && filters.minRating !== '' && Number.isFinite(Number(filters.minRating))) {
    where.push('dp.rating >= ?');
    params.push(Number(filters.minRating));
  }
  if (filters.maxRating !== undefined && filters.maxRating !== '' && Number.isFinite(Number(filters.maxRating))) {
    where.push('dp.rating <= ?');
    params.push(Number(filters.maxRating));
  }
  if (filters.hintsHidden === true || filters.hintsHidden === 'true') {
    where.push('dp.solved_with_hidden_tags = 1');
  } else if (filters.hintsHidden === false || filters.hintsHidden === 'false') {
    where.push('dp.solved_with_hidden_tags = 0');
  }
  if (filters.hasNotes === true || filters.hasNotes === 'true') {
    where.push("TRIM(dp.notes) != ''");
  }

  const totalAll =
    db.prepare('SELECT COUNT(*) as cnt FROM daily_problems WHERE user_id = ?').get(userId)?.cnt || 0;

  const rawRows = db
    .prepare(
      `SELECT dp.*, ds.date,
              ri.id as revisit_id, ri.status as revisit_status, ri.reason as revisit_reason
       FROM daily_problems dp
       JOIN daily_sets ds ON ds.id = dp.set_id
       LEFT JOIN revisit_items ri ON ri.problem_id = dp.id
       WHERE ${where.join(' AND ')}`
    )
    .all(...params);

  let rows = rawRows.map(formatSheetRow);

  // Filter by tags (any/all)
  const filterTags = Array.isArray(filters.tags)
    ? filters.tags.filter(Boolean)
    : typeof filters.tags === 'string'
    ? filters.tags.split(',').map((t) => t.trim()).filter(Boolean)
    : [];

  if (filterTags.length > 0) {
    const tagMode = filters.tagMode === 'all' ? 'all' : 'any';
    rows = rows.filter((r) => {
      if (tagMode === 'all') {
        return filterTags.every((t) => r.tags.includes(t));
      }
      return filterTags.some((t) => r.tags.includes(t));
    });
  }

  // Text search on problem name, code, and notes
  if (filters.search && String(filters.search).trim()) {
    const q = String(filters.search).trim().toLowerCase();
    rows = rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q) ||
        r.problemCode.toLowerCase().includes(q)
    );
  }

  // Sort
  const dir = sortDir === 'asc' ? 1 : -1;
  rows.sort((a, b) => {
    let cmp = 0;
    switch (sortBy) {
      case 'name':
        cmp = a.name.localeCompare(b.name);
        break;
      case 'problemCode':
        cmp = a.contestId - b.contestId || a.index.localeCompare(b.index);
        break;
      case 'rating':
        cmp = a.rating - b.rating;
        break;
      case 'status':
        cmp = a.status.localeCompare(b.status);
        break;
      case 'attempts':
        cmp = a.attempts - b.attempts;
        break;
      case 'timeTakenSeconds':
        cmp = (a.timeTakenSeconds ?? -1) - (b.timeTakenSeconds ?? -1);
        break;
      case 'xpEarned':
        cmp = a.xpEarned - b.xpEarned;
        break;
      case 'hintsHidden':
        cmp = Number(a.hintsHidden) - Number(b.hintsHidden);
        break;
      case 'date':
      default:
        cmp = a.date.localeCompare(b.date) || a.id - b.id;
        break;
    }
    return cmp * dir;
  });

  // Summary over filtered rows
  const totalFiltered = rows.length;
  const solvedRows = rows.filter((r) => r.status === 'solved');
  const solvedCount = solvedRows.length;
  const solvedPct = totalFiltered > 0 ? Math.round((solvedCount / totalFiltered) * 100) : 0;
  const avgRating =
    totalFiltered > 0
      ? Math.round(rows.reduce((sum, r) => sum + r.rating, 0) / totalFiltered)
      : 0;
  const timedRows = solvedRows.filter((r) => typeof r.timeTakenSeconds === 'number');
  const avgTimeTakenSeconds =
    timedRows.length > 0
      ? Math.round(timedRows.reduce((sum, r) => sum + r.timeTakenSeconds, 0) / timedRows.length)
      : null;

  // Pagination
  const safePageSize = Math.max(1, Math.min(200, Number(pageSize) || 50));
  const totalPages = Math.max(1, Math.ceil(totalFiltered / safePageSize));
  const safePage = Math.max(1, Math.min(totalPages, Number(page) || 1));
  const start = (safePage - 1) * safePageSize;
  const paginatedRows = rows.slice(start, start + safePageSize);

  return {
    rows: paginatedRows,
    allFilteredRows: rows,
    totalFiltered,
    totalAll,
    page: safePage,
    pageSize: safePageSize,
    totalPages,
    summary: {
      total: totalFiltered,
      solvedCount,
      solvedPct,
      avgRating,
      avgTimeTakenSeconds,
    },
  };
}

export function updateProblemNotes(userId, problemId, rawNotes) {
  const existing = db
    .prepare('SELECT id FROM daily_problems WHERE id = ? AND user_id = ?')
    .get(Number(problemId), userId);
  if (!existing) {
    const err = new Error('Problem not found.');
    err.status = 404;
    throw err;
  }

  const sanitized = sanitizeNotes(rawNotes);
  db.prepare('UPDATE daily_problems SET notes = ? WHERE id = ?').run(sanitized, existing.id);
  return { id: existing.id, notes: sanitized };
}

export function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const SHEET_COLUMN_DEFS = {
  date: { label: 'Date Assigned', get: (r) => r.date },
  name: { label: 'Problem Name', get: (r) => r.name },
  url: { label: 'Codeforces URL', get: (r) => r.url },
  problemCode: { label: 'Code', get: (r) => r.problemCode },
  rating: { label: 'Rating', get: (r) => r.rating },
  tags: { label: 'Tags', get: (r) => (r.tags || []).join('; ') },
  status: { label: 'Status', get: (r) => r.status },
  attempts: { label: 'Attempts', get: (r) => r.attempts },
  timeTakenSeconds: { label: 'Time Taken (s)', get: (r) => r.timeTakenSeconds ?? '' },
  xpEarned: { label: 'XP Earned', get: (r) => r.xpEarned },
  hintsHidden: { label: 'Hints Hidden', get: (r) => (r.hintsHidden ? 'Yes' : 'No') },
  notes: { label: 'Notes', get: (r) => r.notes || '' },
};

export function generateSheetCsv(rows, visibleColumns) {
  const defaultCols = Object.keys(SHEET_COLUMN_DEFS);
  const cols =
    Array.isArray(visibleColumns) && visibleColumns.length > 0
      ? visibleColumns.filter((c) => SHEET_COLUMN_DEFS[c])
      : defaultCols;
  if (!cols.includes('notes')) cols.push('notes');

  const header = cols.map((c) => escapeCsvCell(SHEET_COLUMN_DEFS[c].label)).join(',');
  const lines = rows.map((r) =>
    cols.map((c) => escapeCsvCell(SHEET_COLUMN_DEFS[c].get(r))).join(',')
  );

  return '\uFEFF' + [header, ...lines].join('\r\n');
}

export function generateRevisitCsv(items) {
  const headers = ['Date Assigned', 'Code', 'Problem Name', 'Codeforces URL', 'Rating', 'Reason', 'Status', 'Done Date', 'Notes'];
  const headerLine = headers.map(escapeCsvCell).join(',');
  const lines = items.map((item) =>
    [
      item.date,
      item.problemCode,
      item.name,
      item.url,
      item.rating,
      item.reason,
      item.status,
      item.doneAt || '',
      item.notes || '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return '\uFEFF' + [headerLine, ...lines].join('\r\n');
}
