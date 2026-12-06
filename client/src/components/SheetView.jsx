import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BookmarkCheck,
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  ExternalLink,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { getRankStyle } from '../utils/cfRanks';

const ALL_COLUMNS = [
  { key: 'date', label: 'Date', defaultVisible: true },
  { key: 'name', label: 'Problem', defaultVisible: true, locked: true },
  { key: 'problemCode', label: 'Code', defaultVisible: true },
  { key: 'rating', label: 'Rating', defaultVisible: true },
  { key: 'tags', label: 'Tags', defaultVisible: true },
  { key: 'status', label: 'Status', defaultVisible: true },
  { key: 'attempts', label: 'Attempts', defaultVisible: true },
  { key: 'timeTakenSeconds', label: 'Time', defaultVisible: true },
  { key: 'xpEarned', label: 'XP', defaultVisible: true },
  { key: 'hintsHidden', label: 'Hints Hidden', defaultVisible: true },
  { key: 'notes', label: 'Notes', defaultVisible: true },
];

const STATUS_BADGE = {
  pending: 'border-slate-600/50 bg-slate-800 text-slate-300',
  attempted: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  solved: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
};

function formatDuration(sec) {
  if (sec === null || sec === undefined) return '—';
  const s = Math.max(0, Number(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${rem}s`;
  return `${rem}s`;
}

function readInitialFiltersFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return {
    search: params.get('search') || '',
    dateFrom: params.get('dateFrom') || '',
    dateTo: params.get('dateTo') || '',
    status: params.get('status') || '',
    minRating: params.get('minRating') || '',
    maxRating: params.get('maxRating') || '',
    tags: params.get('tags') ? params.get('tags').split(',').filter(Boolean) : [],
    tagMode: params.get('tagMode') === 'all' ? 'all' : 'any',
    hintsHidden: params.get('hintsHidden') || '',
    hasNotes: params.get('hasNotes') === 'true',
    sortBy: params.get('sortBy') || 'date',
    sortDir: params.get('sortDir') === 'asc' ? 'asc' : 'desc',
    page: Math.max(1, Number(params.get('page') || 1)),
  };
}

function InlineNoteCell({ problemId, initialNotes, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(initialNotes || '');
  const [saveState, setSaveState] = useState(''); // '', 'saving', 'saved', 'error'
  const lastSavedRef = useRef(initialNotes || '');
  const debounceRef = useRef(null);

  useEffect(() => {
    setValue(initialNotes || '');
    lastSavedRef.current = initialNotes || '';
  }, [initialNotes]);

  const persist = useCallback(
    async (nextVal) => {
      if (nextVal === lastSavedRef.current) return;
      setSaveState('saving');
      try {
        const res = await api.updateSheetNotes(problemId, nextVal);
        lastSavedRef.current = res.notes;
        setSaveState('saved');
        onSaved(problemId, res.notes);
        setTimeout(() => setSaveState((s) => (s === 'saved' ? '' : s)), 2000);
      } catch {
        setSaveState('error');
      }
    },
    [problemId, onSaved]
  );

  const handleChange = (e) => {
    const next = e.target.value;
    setValue(next);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      persist(next);
    }, 600);
  };

  const handleBlur = () => {
    setEditing(false);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    persist(value);
  };

  if (editing) {
    return (
      <div className="min-w-[180px]">
        <textarea
          autoFocus
          rows={2}
          maxLength={2000}
          value={value}
          onChange={handleChange}
          onBlur={handleBlur}
          placeholder="Add a note..."
          className="w-full rounded border border-sky-500 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:outline-none"
        />
      </div>
    );
  }

  return (
    <div
      onClick={() => setEditing(true)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter') setEditing(true);
      }}
      className="group min-w-[160px] max-w-[260px] cursor-pointer rounded px-1.5 py-1 hover:bg-slate-800/70"
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`truncate text-xs ${value ? 'text-slate-200' : 'text-slate-500 italic'}`}>
          {value || 'Click to add note...'}
        </span>
        {saveState === 'saving' && <span className="text-[10px] text-sky-400">saving...</span>}
        {saveState === 'saved' && <span className="text-[10px] text-emerald-400">saved</span>}
        {saveState === 'error' && <span className="text-[10px] text-rose-400">failed</span>}
      </div>
    </div>
  );
}

export default function SheetView({ onRevisitChanged }) {
  const [state, setState] = useState(readInitialFiltersFromUrl);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [availableTags, setAvailableTags] = useState([]);
  const [tagQuery, setTagQuery] = useState('');
  const [showColMenu, setShowColMenu] = useState(false);
  const [visibleCols, setVisibleCols] = useState(() =>
    ALL_COLUMNS.filter((c) => c.defaultVisible).map((c) => c.key)
  );

  useEffect(() => {
    api
      .getTags()
      .then((res) => setAvailableTags(res.tags || []))
      .catch(() => {});
  }, []);

  // Sync filter state to URL query string
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    params.set('view', 'sheet');
    const keys = [
      'search',
      'dateFrom',
      'dateTo',
      'status',
      'minRating',
      'maxRating',
      'tagMode',
      'hintsHidden',
      'sortBy',
      'sortDir',
      'page',
    ];
    for (const k of keys) {
      if (state[k] && state[k] !== '' && !(k === 'page' && state[k] === 1)) {
        params.set(k, String(state[k]));
      } else {
        params.delete(k);
      }
    }
    if (state.tags.length > 0) params.set('tags', state.tags.join(','));
    else params.delete('tags');

    if (state.hasNotes) params.set('hasNotes', 'true');
    else params.delete('hasNotes');

    window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}`);
  }, [state]);

  const buildApiParams = useCallback(
    () => ({
      search: state.search,
      dateFrom: state.dateFrom,
      dateTo: state.dateTo,
      status: state.status,
      minRating: state.minRating,
      maxRating: state.maxRating,
      tags: state.tags.join(','),
      tagMode: state.tagMode,
      hintsHidden: state.hintsHidden,
      hasNotes: state.hasNotes ? 'true' : '',
      sortBy: state.sortBy,
      sortDir: state.sortDir,
      page: state.page,
      pageSize: 50,
    }),
    [state]
  );

  const fetchSheet = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getSheet(buildApiParams());
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [buildApiParams]);

  useEffect(() => {
    const t = setTimeout(fetchSheet, 180);
    return () => clearTimeout(t);
  }, [fetchSheet]);

  const updateFilter = (patch) => {
    setState((prev) => ({ ...prev, ...patch, page: 1 }));
  };

  const clearFilters = () => {
    setState((prev) => ({
      ...prev,
      search: '',
      dateFrom: '',
      dateTo: '',
      status: '',
      minRating: '',
      maxRating: '',
      tags: [],
      tagMode: 'any',
      hintsHidden: '',
      hasNotes: false,
      page: 1,
    }));
  };

  const toggleSort = (colKey) => {
    setState((prev) => ({
      ...prev,
      sortBy: colKey,
      sortDir: prev.sortBy === colKey && prev.sortDir === 'desc' ? 'asc' : 'desc',
      page: 1,
    }));
  };

  const handleToggleRevisit = async (row) => {
    try {
      if (row.inRevisit) {
        await api.removeRevisit(row.revisitId || row.id);
      } else {
        await api.addRevisit(row.id);
      }
      fetchSheet();
      if (onRevisitChanged) onRevisitChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleNoteSaved = useCallback((problemId, notes) => {
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        rows: prev.rows.map((r) => (r.id === problemId ? { ...r, notes } : r)),
      };
    });
  }, []);

  const filteredTagOptions = availableTags
    .filter((t) => !state.tags.includes(t.tag) && t.tag.toLowerCase().includes(tagQuery.toLowerCase()))
    .slice(0, 8);

  const exportFilteredUrl = api.getCsvExportUrl({
    ...buildApiParams(),
    columns: visibleCols.join(','),
  });
  const exportAllUrl = api.getCsvExportUrl({
    all: 'true',
    columns: visibleCols.join(','),
  });

  const isColVisible = (key) => visibleCols.includes(key);

  const SortIcon = ({ colKey }) => {
    if (state.sortBy !== colKey) return <ArrowUpDown className="h-3 w-3 opacity-40" />;
    return state.sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-sky-400" />
    ) : (
      <ArrowDown className="h-3 w-3 text-sky-400" />
    );
  };

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <section className="space-y-3 rounded-2xl border border-slate-800 bg-[#111a2e] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-white">Problem Sheet</h2>
          <div className="flex flex-wrap items-center gap-2">
            {data && (
              <span className="text-xs text-slate-400">
                Showing <strong className="text-white">{data.totalFiltered}</strong> of{' '}
                <strong className="text-white">{data.totalAll}</strong>
              </span>
            )}
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
            >
              Clear all filters
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
            <input
              type="text"
              value={state.search}
              onChange={(e) => updateFilter({ search: e.target.value })}
              placeholder="Search problem name or notes..."
              className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <select
            value={state.status}
            onChange={(e) => updateFilter({ status: e.target.value })}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="attempted">Attempted</option>
            <option value="solved">Solved</option>
          </select>

          <select
            value={state.hintsHidden}
            onChange={(e) => updateFilter({ hintsHidden: e.target.value })}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
          >
            <option value="">Hints: Any</option>
            <option value="true">Solved w/ Hints Hidden</option>
            <option value="false">Hints Shown</option>
          </select>

          <input
            type="date"
            value={state.dateFrom}
            onChange={(e) => updateFilter({ dateFrom: e.target.value })}
            aria-label="Date from"
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
          />

          <input
            type="date"
            value={state.dateTo}
            onChange={(e) => updateFilter({ dateTo: e.target.value })}
            aria-label="Date to"
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="number"
            placeholder="Min rating"
            step={100}
            value={state.minRating}
            onChange={(e) => updateFilter({ minRating: e.target.value })}
            className="w-28 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
          <input
            type="number"
            placeholder="Max rating"
            step={100}
            value={state.maxRating}
            onChange={(e) => updateFilter({ maxRating: e.target.value })}
            className="w-28 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />

          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={state.hasNotes}
              onChange={(e) => updateFilter({ hasNotes: e.target.checked })}
              className="rounded border-slate-600 bg-slate-800 text-sky-500"
            />
            Has notes
          </label>

          {/* Tag filter */}
          <div className="relative flex flex-wrap items-center gap-1.5">
            <input
              type="text"
              value={tagQuery}
              onChange={(e) => setTagQuery(e.target.value)}
              placeholder="Filter by tag..."
              className="w-36 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
            {state.tags.length > 0 && (
              <button
                type="button"
                onClick={() => updateFilter({ tagMode: state.tagMode === 'any' ? 'all' : 'any' })}
                className="rounded border border-sky-500/40 bg-sky-500/15 px-2 py-1 text-[11px] font-medium text-sky-200"
              >
                Match: {state.tagMode.toUpperCase()}
              </button>
            )}
            {state.tags.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[11px] text-sky-200"
              >
                {t}
                <button
                  type="button"
                  onClick={() => updateFilter({ tags: state.tags.filter((x) => x !== t) })}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            {tagQuery.trim() && filteredTagOptions.length > 0 && (
              <div className="absolute left-0 top-9 z-20 flex max-w-xs flex-wrap gap-1 rounded-lg border border-slate-700 bg-slate-950 p-2 shadow-xl">
                {filteredTagOptions.map((t) => (
                  <button
                    key={t.tag}
                    type="button"
                    onClick={() => {
                      updateFilter({ tags: [...state.tags, t.tag] });
                      setTagQuery('');
                    }}
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300 hover:border-sky-500 hover:text-white"
                  >
                    + {t.tag}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Summary Strip & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0f172a] px-4 py-3 text-xs">
        {data?.summary ? (
          <div className="flex flex-wrap items-center gap-4 text-slate-300">
            <span>
              Total: <strong className="text-white">{data.summary.total}</strong>
            </span>
            <span>
              Solved: <strong className="text-emerald-300">{data.summary.solvedPct}%</strong>
            </span>
            <span>
              Avg Rating: <strong className="text-white">{data.summary.avgRating || '—'}</strong>
            </span>
            <span>
              Avg Time:{' '}
              <strong className="text-white">{formatDuration(data.summary.avgTimeTakenSeconds)}</strong>
            </span>
          </div>
        ) : (
          <div />
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowColMenu((s) => !s)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600"
            >
              <Columns3 className="h-3.5 w-3.5 text-sky-400" />
              Columns
            </button>
            {showColMenu && (
              <div className="absolute right-0 top-9 z-30 w-44 rounded-xl border border-slate-700 bg-slate-950 p-2 shadow-2xl">
                {ALL_COLUMNS.map((c) => (
                  <label
                    key={c.key}
                    className="flex items-center gap-2 rounded px-2 py-1 text-xs text-slate-200 hover:bg-slate-900 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      disabled={c.locked}
                      checked={isColVisible(c.key)}
                      onChange={() => {
                        setVisibleCols((prev) =>
                          prev.includes(c.key)
                            ? prev.filter((x) => x !== c.key)
                            : [...prev, c.key]
                        );
                      }}
                      className="rounded border-slate-600 bg-slate-800 text-sky-500"
                    />
                    {c.label}
                  </label>
                ))}
              </div>
            )}
          </div>

          <a
            href={exportFilteredUrl}
            download
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500"
          >
            <Download className="h-3.5 w-3.5 text-sky-400" />
            Export Filtered CSV
          </a>

          <a
            href={exportAllUrl}
            download
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-emerald-500"
          >
            <Download className="h-3.5 w-3.5 text-emerald-400" />
            Export All
          </a>
        </div>
      </div>

      {/* Table */}
      {loading && !data ? (
        <div className="space-y-2 rounded-2xl border border-slate-800 bg-[#111a2e] p-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-10 animate-pulse rounded bg-slate-800/70" />
          ))}
        </div>
      ) : error ? (
        <div className="flex items-center justify-between rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchSheet}
            className="inline-flex items-center gap-1 rounded border border-rose-400/40 px-2.5 py-1 hover:bg-rose-500/20"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      ) : !data || data.rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-[#111a2e] p-10 text-center text-xs text-slate-400">
          No problems match the current filters.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#111a2e]">
          <div className="max-h-[65vh] overflow-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-20 bg-[#0f172a] text-[11px] uppercase tracking-wider text-slate-400 shadow-sm">
                <tr>
                  {isColVisible('date') && (
                    <th className="whitespace-nowrap px-3 py-3">
                      <button type="button" onClick={() => toggleSort('date')} className="inline-flex items-center gap-1 hover:text-white">
                        Date <SortIcon colKey="date" />
                      </button>
                    </th>
                  )}
                  <th className="sticky left-0 z-30 whitespace-nowrap bg-[#0f172a] px-3 py-3 shadow-[2px_0_6px_rgba(0,0,0,0.35)]">
                    <button type="button" onClick={() => toggleSort('name')} className="inline-flex items-center gap-1 hover:text-white">
                      Problem <SortIcon colKey="name" />
                    </button>
                  </th>
                  {isColVisible('problemCode') && (
                    <th className="whitespace-nowrap px-3 py-3">
                      <button type="button" onClick={() => toggleSort('problemCode')} className="inline-flex items-center gap-1 hover:text-white">
                        Code <SortIcon colKey="problemCode" />
                      </button>
                    </th>
                  )}
                  {isColVisible('rating') && (
                    <th className="whitespace-nowrap px-3 py-3">
                      <button type="button" onClick={() => toggleSort('rating')} className="inline-flex items-center gap-1 hover:text-white">
                        Rating <SortIcon colKey="rating" />
                      </button>
                    </th>
                  )}
                  {isColVisible('tags') && <th className="whitespace-nowrap px-3 py-3">Tags</th>}
                  {isColVisible('status') && (
                    <th className="whitespace-nowrap px-3 py-3">
                      <button type="button" onClick={() => toggleSort('status')} className="inline-flex items-center gap-1 hover:text-white">
                        Status <SortIcon colKey="status" />
                      </button>
                    </th>
                  )}
                  {isColVisible('attempts') && (
                    <th className="whitespace-nowrap px-3 py-3">
                      <button type="button" onClick={() => toggleSort('attempts')} className="inline-flex items-center gap-1 hover:text-white">
                        Attempts <SortIcon colKey="attempts" />
                      </button>
                    </th>
                  )}
                  {isColVisible('timeTakenSeconds') && (
                    <th className="whitespace-nowrap px-3 py-3">
                      <button type="button" onClick={() => toggleSort('timeTakenSeconds')} className="inline-flex items-center gap-1 hover:text-white">
                        Time <SortIcon colKey="timeTakenSeconds" />
                      </button>
                    </th>
                  )}
                  {isColVisible('xpEarned') && (
                    <th className="whitespace-nowrap px-3 py-3">
                      <button type="button" onClick={() => toggleSort('xpEarned')} className="inline-flex items-center gap-1 hover:text-white">
                        XP <SortIcon colKey="xpEarned" />
                      </button>
                    </th>
                  )}
                  {isColVisible('hintsHidden') && (
                    <th className="whitespace-nowrap px-3 py-3">
                      <button type="button" onClick={() => toggleSort('hintsHidden')} className="inline-flex items-center gap-1 hover:text-white">
                        Hints Hidden <SortIcon colKey="hintsHidden" />
                      </button>
                    </th>
                  )}
                  {isColVisible('notes') && <th className="whitespace-nowrap px-3 py-3">Notes</th>}
                  <th className="whitespace-nowrap px-3 py-3">Revisit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {data.rows.map((row) => {
                  const rs = getRankStyle(row.rating);
                  return (
                    <tr key={row.id} className="hover:bg-slate-900/50">
                      {isColVisible('date') && (
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-slate-400">
                          {row.date}
                        </td>
                      )}
                      <td className="sticky left-0 z-10 max-w-[220px] truncate bg-[#111a2e] px-3 py-2.5 shadow-[2px_0_6px_rgba(0,0,0,0.35)]">
                        <a
                          href={row.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-slate-100 hover:text-sky-400"
                        >
                          <span className="truncate">{row.name}</span>
                          <ExternalLink className="h-3 w-3 shrink-0 text-slate-500" />
                        </a>
                      </td>
                      {isColVisible('problemCode') && (
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-slate-300">
                          {row.problemCode}
                        </td>
                      )}
                      {isColVisible('rating') && (
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <span className={`rounded border px-1.5 py-0.5 text-[11px] font-bold ${rs.bg} ${rs.border} ${rs.text}`}>
                            {row.rating}
                          </span>
                        </td>
                      )}
                      {isColVisible('tags') && (
                        <td className="px-3 py-2.5">
                          <div className="flex max-w-[220px] flex-wrap gap-1">
                            {row.tags.slice(0, 3).map((t) => (
                              <span key={t} className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                                {t}
                              </span>
                            ))}
                            {row.tags.length > 3 && (
                              <span className="text-[10px] text-slate-500">+{row.tags.length - 3}</span>
                            )}
                          </div>
                        </td>
                      )}
                      {isColVisible('status') && (
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${STATUS_BADGE[row.status]}`}>
                            {row.status}
                          </span>
                        </td>
                      )}
                      {isColVisible('attempts') && (
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-300">{row.attempts}</td>
                      )}
                      {isColVisible('timeTakenSeconds') && (
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-300">
                          {formatDuration(row.timeTakenSeconds)}
                        </td>
                      )}
                      {isColVisible('xpEarned') && (
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-amber-300">
                          {row.xpEarned > 0 ? `+${row.xpEarned}` : '—'}
                        </td>
                      )}
                      {isColVisible('hintsHidden') && (
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-300">
                          {row.hintsHidden ? 'Yes' : 'No'}
                        </td>
                      )}
                      {isColVisible('notes') && (
                        <td className="px-3 py-2">
                          <InlineNoteCell
                            problemId={row.id}
                            initialNotes={row.notes}
                            onSaved={handleNoteSaved}
                          />
                        </td>
                      )}
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => handleToggleRevisit(row)}
                          className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition ${
                            row.inRevisit
                              ? 'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                              : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-sky-500 hover:text-white'
                          }`}
                        >
                          {row.inRevisit ? (
                            <>
                              <BookmarkCheck className="h-3 w-3" /> In Revisit
                            </>
                          ) : (
                            <>
                              <BookmarkPlus className="h-3 w-3" /> Revisit
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between border-t border-slate-800 px-4 py-2.5 text-xs text-slate-400">
            <span>
              Page <strong className="text-white">{data.page}</strong> of{' '}
              <strong className="text-white">{data.totalPages}</strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => setState((p) => ({ ...p, page: p.page - 1 }))}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-200 hover:bg-slate-800 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={data.page >= data.totalPages}
                onClick={() => setState((p) => ({ ...p, page: p.page + 1 }))}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-200 hover:bg-slate-800 disabled:opacity-40"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
