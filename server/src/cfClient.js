import db from './db.js';

const CF_API_BASE = process.env.CF_API_BASE || 'https://codeforces.com/api';
const MIN_INTERVAL_MS = Number(process.env.CF_MIN_INTERVAL_MS || 2100);

const TTL = {
  USER_INFO: 5 * 60 * 1000,
  USER_RATING: 10 * 60 * 1000,
  USER_STATUS: 2 * 60 * 1000,
  PROBLEMSET: 24 * 60 * 60 * 1000,
  CONTESTS: 30 * 60 * 1000,
};

export class CfApiError extends Error {
  constructor(message, status = 502, code = 'CF_API_ERROR') {
    super(message);
    this.name = 'CfApiError';
    this.status = status;
    this.code = code;
  }
}

const memoryCache = new Map();
let requestQueue = Promise.resolve();
let lastRequestAt = 0;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readCache(key) {
  const now = Date.now();
  const mem = memoryCache.get(key);
  if (mem && mem.expiresAt > now) {
    return mem.data;
  }

  const row = db
    .prepare('SELECT payload, expires_at FROM api_cache WHERE cache_key = ?')
    .get(key);
  if (row && row.expires_at > now) {
    const parsed = JSON.parse(row.payload);
    memoryCache.set(key, { data: parsed, expiresAt: row.expires_at });
    return parsed;
  }
  return null;
}

function writeCache(key, data, ttlMs) {
  const now = Date.now();
  const expiresAt = now + ttlMs;
  memoryCache.set(key, { data, expiresAt });
  db.prepare(
    `INSERT INTO api_cache (cache_key, payload, expires_at, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(cache_key) DO UPDATE SET
       payload = excluded.payload,
       expires_at = excluded.expires_at,
       updated_at = excluded.updated_at`
  ).run(key, JSON.stringify(data), expiresAt, now);
}

function enqueueRequest(fn) {
  const run = async () => {
    const elapsed = Date.now() - lastRequestAt;
    if (elapsed < MIN_INTERVAL_MS) {
      await sleep(MIN_INTERVAL_MS - elapsed);
    }
    lastRequestAt = Date.now();
    return fn();
  };

  const next = requestQueue.then(run, run);
  requestQueue = next.catch(() => {});
  return next;
}

async function fetchCfEndpoint(method, params = {}, retries = 2) {
  const url = new URL(`${CF_API_BASE}/${method}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) {
      url.searchParams.set(k, String(v));
    }
  }

  return enqueueRequest(async () => {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);
        const res = await fetch(url.toString(), { signal: controller.signal });
        clearTimeout(timeout);

        if (res.status === 429 || res.status === 503) {
          if (attempt < retries) {
            await sleep(2500 * (attempt + 1));
            continue;
          }
          throw new CfApiError(
            'Codeforces API is rate-limiting or temporarily unavailable. Please try again in a moment.',
            503,
            'CF_RATE_LIMIT'
          );
        }

        const body = await res.json().catch(() => null);
        if (!body) {
          throw new CfApiError('Invalid response from Codeforces API.', 502, 'CF_INVALID_RESPONSE');
        }

        if (body.status !== 'OK') {
          const comment = body.comment || 'Codeforces API returned an error.';
          const isNotFound = /not found/i.test(comment);
          throw new CfApiError(
            comment,
            isNotFound ? 404 : 400,
            isNotFound ? 'CF_NOT_FOUND' : 'CF_BAD_REQUEST'
          );
        }

        return body.result;
      } catch (err) {
        if (err instanceof CfApiError) {
          throw err;
        }
        if (attempt < retries) {
          await sleep(1500 * (attempt + 1));
          continue;
        }
        throw new CfApiError(
          `Unable to reach Codeforces API: ${err.message}`,
          503,
          'CF_NETWORK_ERROR'
        );
      }
    }
  });
}

export async function getUserInfo(handle, { force = false } = {}) {
  const clean = handle.trim();
  const key = `user.info:${clean.toLowerCase()}`;
  if (!force) {
    const cached = readCache(key);
    if (cached) return cached;
  }
  const result = await fetchCfEndpoint('user.info', { handles: clean });
  if (!Array.isArray(result) || result.length === 0) {
    throw new CfApiError(`Handle "${clean}" not found on Codeforces.`, 404, 'CF_NOT_FOUND');
  }
  const user = result[0];
  writeCache(key, user, TTL.USER_INFO);
  return user;
}

export async function getUserRating(handle, { force = false } = {}) {
  const clean = handle.trim();
  const key = `user.rating:${clean.toLowerCase()}`;
  if (!force) {
    const cached = readCache(key);
    if (cached) return cached;
  }
  const result = await fetchCfEndpoint('user.rating', { handle: clean });
  writeCache(key, result || [], TTL.USER_RATING);
  return result || [];
}

export async function getUserStatus(handle, { force = false } = {}) {
  const clean = handle.trim();
  const key = `user.status:${clean.toLowerCase()}`;
  if (!force) {
    const cached = readCache(key);
    if (cached) return cached;
  }
  const result = await fetchCfEndpoint('user.status', { handle: clean });
  writeCache(key, result || [], TTL.USER_STATUS);
  return result || [];
}

export async function getProblemset({ force = false } = {}) {
  const key = 'problemset.problems';
  if (!force) {
    const cached = readCache(key);
    if (cached) return cached;
  }
  const result = await fetchCfEndpoint('problemset.problems');
  const problems = (result?.problems || []).filter((p) => typeof p.rating === 'number');
  const statsMap = new Map();
  for (const s of result?.problemStatistics || []) {
    statsMap.set(`${s.contestId}-${s.index}`, s.solvedCount || 0);
  }
  const enriched = problems.map((p) => ({
    contestId: p.contestId,
    index: p.index,
    name: p.name,
    rating: p.rating,
    tags: p.tags || [],
    solvedCount: statsMap.get(`${p.contestId}-${p.index}`) || 0,
  }));
  writeCache(key, enriched, TTL.PROBLEMSET);
  return enriched;
}

export async function getAvailableTags() {
  const problems = await getProblemset();
  const tagCounts = new Map();
  for (const p of problems) {
    for (const tag of p.tags) {
      tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
    }
  }
  return Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([tag, count]) => ({ tag, count }));
}

export async function countProblemsInRange({
  minRating,
  maxRating,
  handle,
  preferredTags = [],
  avoidedTags = [],
}) {
  const problems = await getProblemset();
  const solvedOrAttempted = new Set();

  if (handle) {
    try {
      const submissions = await getUserStatus(handle);
      for (const sub of submissions) {
        if (sub.problem?.contestId && sub.problem?.index) {
          solvedOrAttempted.add(`${sub.problem.contestId}-${sub.problem.index}`);
        }
      }
    } catch {
      // If user.status fails (e.g. handle not yet validated), still return raw range count
    }
  }

  const avoidedSet = new Set(avoidedTags);
  const preferredSet = new Set(preferredTags);

  let totalInRange = 0;
  let availableCount = 0;

  for (const p of problems) {
    if (p.rating < minRating || p.rating > maxRating) continue;
    totalInRange++;

    if (p.solvedCount < 50) continue;
    if (p.tags.some((t) => avoidedSet.has(t))) continue;
    if (preferredSet.size > 0 && !p.tags.some((t) => preferredSet.has(t))) continue;
    if (solvedOrAttempted.has(`${p.contestId}-${p.index}`)) continue;

    availableCount++;
  }

  return { availableCount, totalInRange };
}

export async function getUpcomingContests({ force = false } = {}) {
  const key = 'contest.list';
  if (!force) {
    const cached = readCache(key);
    if (cached) return cached;
  }
  const result = await fetchCfEndpoint('contest.list', { gym: false });
  const upcoming = (result || [])
    .filter((c) => c.phase === 'BEFORE' && typeof c.startTimeSeconds === 'number')
    .sort((a, b) => a.startTimeSeconds - b.startTimeSeconds)
    .slice(0, 10)
    .map((c) => ({
      id: c.id,
      name: c.name,
      type: c.type,
      startTimeSeconds: c.startTimeSeconds,
      durationSeconds: c.durationSeconds,
      url: `https://codeforces.com/contests/${c.id}`,
    }));
  writeCache(key, upcoming, TTL.CONTESTS);
  return upcoming;
}
