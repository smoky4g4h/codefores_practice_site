import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  BarChart3,
  ExternalLink,
  Lightbulb,
  Printer,
  RefreshCw,
  Timer,
  Trophy,
} from 'lucide-react';
import { api } from '../api/client';
import { getRankStyle } from '../utils/cfRanks';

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

function DeltaBadge({ value, suffix = '' }) {
  if (value === 0 || value === undefined || value === null) {
    return <span className="text-[11px] text-slate-500">same as last week</span>;
  }
  const up = value > 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-semibold ${
        up ? 'text-emerald-400' : 'text-rose-400'
      }`}
    >
      {up ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
      {up ? `+${value}` : value}
      {suffix} vs prev week
    </span>
  );
}

export default function WeeklySummaryView() {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getWeeklySummary();
      setSummary(res.summary);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#111a2e] p-6">
        <div className="h-6 w-56 animate-pulse rounded bg-slate-800" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-900/70" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-between rounded-2xl border border-rose-500/40 bg-rose-500/10 p-5 text-xs text-rose-200">
        <span>{error}</span>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1 rounded border border-rose-400/40 px-3 py-1 hover:bg-rose-500/20"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      </div>
    );
  }

  if (!summary) return null;
  const { current, deltas, recommendation } = summary;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#111a2e] p-5">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-sky-400" />
            <h2 className="text-base font-bold text-white">Weekly Summary</h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            {current.startDate} to {current.endDate} (last 7 days)
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="no-print inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500"
        >
          <Printer className="h-3.5 w-3.5 text-sky-400" />
          Print / Save PDF
        </button>
      </div>

      {/* Recommendation Banner */}
      <div className="flex items-start gap-3 rounded-2xl border border-sky-500/30 bg-sky-500/10 p-4 text-xs text-sky-100">
        <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
        <div>
          <p className="font-semibold">Weekly Coach Note</p>
          <p className="mt-0.5 text-sky-200/90">{recommendation}</p>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-[#111a2e] p-4">
          <p className="text-xs text-slate-400">Problems Solved</p>
          <p className="mt-1 text-2xl font-bold text-white">
            {current.problemsSolved}
            <span className="text-xs font-normal text-slate-400"> / {current.problemsAssigned}</span>
          </p>
          <div className="mt-1">
            <DeltaBadge value={deltas.problemsSolved} />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#111a2e] p-4">
          <p className="text-xs text-slate-400">Completion Rate</p>
          <p className="mt-1 text-2xl font-bold text-emerald-300">{current.completionRate}%</p>
          <div className="mt-1">
            <DeltaBadge value={deltas.completionRate} suffix="%" />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#111a2e] p-4">
          <p className="text-xs text-slate-400">XP Earned</p>
          <p className="mt-1 text-2xl font-bold text-amber-300">+{current.xpEarned}</p>
          <div className="mt-1">
            <DeltaBadge value={deltas.xpEarned} />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#111a2e] p-4">
          <p className="text-xs text-slate-400">Gems Earned</p>
          <p className="mt-1 text-2xl font-bold text-cyan-300">+{current.gemsEarned}</p>
          <div className="mt-1">
            <DeltaBadge value={deltas.gemsEarned} />
          </div>
        </div>
      </div>

      {/* Details Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#111a2e] p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <Timer className="h-4 w-4 text-sky-400" />
            Performance Highlights
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between rounded-lg border border-slate-800 bg-[#0f172a] px-3 py-2">
              <span className="text-slate-400">Average Solve Time</span>
              <strong className="text-white">{formatDuration(current.avgSolveTimeSeconds)}</strong>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0f172a] px-3 py-2">
              <span className="text-slate-400">Hardest Problem Solved</span>
              {current.hardestProblem ? (
                <a
                  href={current.hardestProblem.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold hover:underline"
                  style={{ color: getRankStyle(current.hardestProblem.rating).color }}
                >
                  {current.hardestProblem.problemCode} ({current.hardestProblem.rating})
                  <ExternalLink className="h-3 w-3" />
                </a>
              ) : (
                <span className="text-slate-500">—</span>
              )}
            </div>
          </div>

          {current.achievementsUnlocked.length > 0 && (
            <div className="pt-2">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                <Trophy className="h-3.5 w-3.5" />
                Achievements Unlocked ({current.achievementsUnlocked.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {current.achievementsUnlocked.map((a) => (
                  <span
                    key={a.id}
                    className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-200"
                  >
                    <Award className="h-3 w-3" />
                    {a.name}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#111a2e] p-5">
          <p className="text-xs font-semibold text-slate-200">Tags Practiced This Week</p>
          {current.tagsPracticed.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {current.tagsPracticed.map((t) => (
                <span
                  key={t.tag}
                  className="rounded-lg border border-slate-700 bg-[#0f172a] px-2.5 py-1 text-xs text-slate-200"
                >
                  {t.tag} <strong className="text-sky-400">×{t.count}</strong>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">No solved problems this week yet.</p>
          )}

          {current.weakestTags.length > 0 && (
            <div className="pt-2">
              <p className="mb-2 text-xs font-semibold text-amber-300">
                Weakest Tags This Week
              </p>
              <div className="space-y-1.5">
                {current.weakestTags.map((wt) => (
                  <div
                    key={wt.tag}
                    className="flex items-center justify-between rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-1.5 text-xs"
                  >
                    <span className="text-slate-200">{wt.tag}</span>
                    <span className="text-amber-300">
                      {wt.solved}/{wt.assigned} solved ({wt.rate}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
