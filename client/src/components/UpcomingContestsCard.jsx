import { useEffect, useState } from 'react';
import { Bell, BellRing, Calendar, ExternalLink } from 'lucide-react';
import { api } from '../api/client';
import { getStarredContestIds, toggleStarredContestId } from '../utils/notifications';

function formatStartsIn(startSec) {
  const diff = Math.max(0, startSec * 1000 - Date.now());
  const totalMin = Math.floor(diff / 60000);
  const days = Math.floor(totalMin / 1440);
  const hrs = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `in ${days}d ${hrs}h`;
  if (hrs > 0) return `in ${hrs}h ${mins}m`;
  return `in ${mins}m`;
}

function formatDuration(sec) {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

export default function UpcomingContestsCard({ contests, loading, error }) {
  const [starred, setStarred] = useState(getStarredContestIds);
  const [, setTick] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 60000);
    return () => clearInterval(t);
  }, []);

  if (loading) {
    return (
      <section className="rounded-2xl border border-slate-800 bg-[#111a2e] p-5">
        <div className="h-4 w-44 animate-pulse rounded bg-slate-800" />
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="h-16 animate-pulse rounded-xl bg-slate-900/60" />
          <div className="h-16 animate-pulse rounded-xl bg-slate-900/60" />
        </div>
      </section>
    );
  }

  if (error || !contests || contests.length === 0) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-[#111a2e] p-5">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-sky-400" />
          <h2 className="text-sm font-semibold text-white">Upcoming Codeforces Contests</h2>
        </div>
        <span className="text-[11px] text-slate-400">Bell = 1h reminder</span>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {contests.slice(0, 4).map((c) => {
          const isStarred = starred.includes(c.id);
          const localStart = new Date(c.startTimeSeconds * 1000).toLocaleString(undefined, {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          });
          return (
            <div
              key={c.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0f172a] px-3.5 py-2.5 text-xs"
            >
              <div className="min-w-0">
                <a
                  href={c.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-slate-100 hover:text-sky-400"
                >
                  <span className="truncate">{c.name}</span>
                  <ExternalLink className="h-3 w-3 shrink-0 text-slate-500" />
                </a>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {localStart} · {formatDuration(c.durationSeconds)} ·{' '}
                  <strong className="text-sky-300">{formatStartsIn(c.startTimeSeconds)}</strong>
                </p>
              </div>
              <button
                type="button"
                aria-label={isStarred ? 'Cancel 1h contest reminder' : 'Set 1h contest reminder'}
                onClick={() => setStarred(toggleStarredContestId(c.id))}
                className={`shrink-0 rounded-lg border p-1.5 transition ${
                  isStarred
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
                }`}
              >
                {isStarred ? <BellRing className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
