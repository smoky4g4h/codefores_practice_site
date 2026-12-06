async function request(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getCurrentUser: () => request('/user/current'),
  onboardUser: (handle, settings) =>
    request('/user/onboard', {
      method: 'POST',
      body: JSON.stringify({ handle, settings }),
    }),
  refreshProfile: () =>
    request('/user/refresh', {
      method: 'POST',
    }),
  updateSettings: (settings) =>
    request('/user/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),
  validateHandle: (handle) => request(`/cf/validate/${encodeURIComponent(handle)}`),
  getProblemPreview: ({ minRating, maxRating, handle, preferredTags = [], avoidedTags = [] }) => {
    const params = new URLSearchParams({
      minRating: String(minRating),
      maxRating: String(maxRating),
    });
    if (handle) params.set('handle', handle);
    if (preferredTags.length) params.set('preferredTags', preferredTags.join(','));
    if (avoidedTags.length) params.set('avoidedTags', avoidedTags.join(','));
    return request(`/cf/problems/preview?${params.toString()}`);
  },
  getTags: () => request('/cf/tags'),
  getDailySet: () => {
    const tzOffset = new Date().getTimezoneOffset();
    return request(`/daily?tzOffset=${tzOffset}`);
  },
  rerollProblem: (problemId) => {
    const tzOffset = new Date().getTimezoneOffset();
    return request(`/daily/reroll/${problemId}`, {
      method: 'POST',
      body: JSON.stringify({ tzOffset }),
    });
  },
  regenerateDaily: () => {
    const tzOffset = new Date().getTimezoneOffset();
    return request('/daily/regenerate', {
      method: 'POST',
      body: JSON.stringify({ tzOffset }),
    });
  },
  syncSubmissions: (force = true) => {
    const tzOffset = new Date().getTimezoneOffset();
    return request('/sync', {
      method: 'POST',
      body: JSON.stringify({ tzOffset, force }),
    });
  },
  getStreaks: () => {
    const tzOffset = new Date().getTimezoneOffset();
    return request(`/streaks?tzOffset=${tzOffset}`);
  },
  applyStreakFreeze: (date) => {
    const tzOffset = new Date().getTimezoneOffset();
    return request('/streaks/freeze', {
      method: 'POST',
      body: JSON.stringify({ date, tzOffset }),
    });
  },
  getRewards: () => request('/rewards'),
  buyStreakFreeze: () => request('/shop/buy-freeze', { method: 'POST' }),
  getAchievements: () => {
    const tzOffset = new Date().getTimezoneOffset();
    return request(`/achievements?tzOffset=${tzOffset}`);
  },
  getSheet: (params = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') {
        qs.set(k, String(v));
      }
    }
    return request(`/sheet?${qs.toString()}`);
  },
  updateSheetNotes: (id, notes) =>
    request(`/sheet/${id}/notes`, {
      method: 'PATCH',
      body: JSON.stringify({ notes }),
    }),
  getRevisitList: () => {
    const tzOffset = new Date().getTimezoneOffset();
    return request(`/revisit?tzOffset=${tzOffset}`);
  },
  addRevisit: (problemId) =>
    request(`/revisit/${problemId}`, { method: 'POST' }),
  updateRevisit: (id, payload) =>
    request(`/revisit/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  removeRevisit: (id) =>
    request(`/revisit/${id}`, { method: 'DELETE' }),
  getCsvExportUrl: (params = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') {
        qs.set(k, String(v));
      }
    }
    return `/api/export/csv?${qs.toString()}`;
  },
  getUpcomingContests: () => request('/cf/contests'),
  getWeeklySummary: () => {
    const tzOffset = new Date().getTimezoneOffset();
    return request(`/weekly-summary?tzOffset=${tzOffset}`);
  },
  getRangeHistory: () => request('/user/range-history'),
  getJsonExportUrl: () => '/api/data/export',
  importJsonBackup: (payload) =>
    request('/data/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  resetProgress: () =>
    request('/data/reset', {
      method: 'POST',
    }),
};
