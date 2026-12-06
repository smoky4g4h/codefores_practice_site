import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Dices,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Timer,
} from 'lucide-react';
import { api } from '../api/client';
import { getRankStyle } from '../utils/cfRanks';

function formatCountdown(nextResetIso) {
  if (!nextResetIso) return '--:--:--';
  const diff = Math.max(0, new Date(nextResetIso).getTime() - Date.now());
  const totalSec = Math.floor(diff / 1000);
  const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function formatTimeTaken(seconds) {
  if (seconds === null || seconds === undefined) return null;
  const s = Math.max(0, Number(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function formatLastSynced(ts) {
  if (!ts) return 'Not synced yet';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Last synced just now';
  const mins = Math.floor(diffSec / 60);
  return `Last synced ${mins} ${mins === 1 ? 'minute' : 'minutes'} ago`;
}

const STATUS_BADGE = {
  pending: 'border-slate-600/50 bg-slate-800 text-slate-300',
  attempted: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  solved: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
};

const STATUS_LABEL = {
  pending: 'Pending',
  attempted: 'Attempted',
  solved: 'Solved',
};

const SLOT_LABEL = {
  warmup: 'Warm-up',
  core: 'Core',
  stretch: 'Stretch',
  weak_tag: 'Weak Tag',
};

export default function DailyProblemSection({
  dailySet,
  loading,
  error,
  onRetry,
  onDailySetChange,
  settings,
  onOpenSettings,
  syncing,
  lastSyncedAt,
  onSyncNow,
}) {
  const [hideTags, setHideTags] = useState(settings?.hideTags ?? true);
  const [rerollingId, setRerollingId] = useState(null);
  const [regenerating, setRegenerating] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [actionError, setActionError] = useState('');
  const [countdown, setCountdown] = useState('--:--:--');
  const [, setTick] = useState(0);

  useEffect(() => {
    setHideTags(settings?.hideTags ?? true);
  }, [settings?.hideTags]);

  useEffect(() => {
    if (!dailySet?.nextResetIso) return;
    setCountdown(formatCountdown(dailySet.nextResetIso));
    const timer = setInterval(() => {
      setCountdown(formatCountdown(dailySet.nextResetIso));
    }, 1000);
    return () => clearInterval(timer);
  }, [dailySet?.nextResetIso]);

  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 30000);
    return () => clearInterval(t);
  }, []);

  const handleReroll = async (problemId) => {
    setRerollingId(problemId);
    setActionError('');
    try {
      const res = await api.rerollProblem(problemId);
      onDailySetChange(res.dailySet);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setRerollingId(null);
    }
  };

  const handleRegenerate = async () => {
    setConfirmRegen(false);
    setRegenerating(true);
    setActionError('');
    try {
      const res = await api.regenerateDaily();
      onDailySetChange(res.dailySet);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setRegenerating(false);
    }
  };

  if (loading) {
    return (
      <section className="rounded-2xl border border-slate-800 bg-[#111a2e] p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div className="h-5 w-48 animate-pulse rounded bg-slate-800" />
          <div className="h-5 w-32 animate-pulse rounded bg-slate-800" />
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-32 animate-pulse rounded-xl border border-slate-800 bg-slate-900/60"
            />
          ))}
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-rose-200">
              Could not load today&apos;s problem set
            </h2>
            <p className="mt-1 text-xs text-rose-300/90">{error}</p>
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      </section>
    );
  }

  if (!dailySet) return null;

  const progressPct =
    dailySet.totalCount > 0
      ? Math.round((dailySet.solvedCount / dailySet.totalCount) * 100)
      : 0;

  return (
    <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#111a2e] p-5 sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-bold text-white">Today&apos;s Problems</h2>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
              {dailySet.solvedCount}/{dailySet.totalCount} solved
            </span>
            <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-xs font-medium text-sky-300">
              Range: {dailySet.minRating}–{dailySet.maxRating}
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-4 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-slate-500" />
              Resets in <strong className="font-mono text-slate-200">{countdown}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Dices className="h-3.5 w-3.5 text-slate-500" />
              <strong className="text-slate-200">{dailySet.rerollsRemaining}</strong>/2 rerolls left
            </span>
            <span className="text-slate-500">{formatLastSynced(lastSyncedAt)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSyncNow}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync now'}
          </button>

          <button
            type="button"
            onClick={() => setHideTags((h) => !h)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:text-white"
          >
            {hideTags ? <Eye className="h-3.5 w-3.5 text-sky-400" /> : <EyeOff className="h-3.5 w-3.5 text-sky-400" />}
            {hideTags ? 'Show Tags' : 'Hide Tags'}
          </button>

          <button
            type="button"
            onClick={() => setConfirmRegen(true)}
            disabled={regenerating}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:text-white disabled:opacity-50"
          >
            {regenerating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5 text-sky-400" />
            )}
            Regenerate Unsolved
          </button>
        </div>
      </div>

      {/* Progress bar */}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-emerald-500 transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Warning banner */}
      {dailySet.warning && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>{dailySet.warning}</span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded-lg border border-amber-400/40 bg-amber-500/20 px-3 py-1 text-xs font-semibold text-amber-100 hover:bg-amber-500/30"
          >
            Widen Range
          </button>
        </div>
      )}

      {actionError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
          {actionError}
        </div>
      )}

      {/* Problem Cards */}
      {dailySet.problems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center text-xs text-slate-400">
          No problems could be generated for this range. Adjust your rating range or tag filters in Settings, then click{' '}
          <strong>Regenerate Unsolved</strong>.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {dailySet.problems.map((p) => {
            const ratingStyle = getRankStyle(p.rating);
            const isSolved = p.status === 'solved';
            const isRerolling = rerollingId === p.id;
            const timeTakenStr = formatTimeTaken(p.timeTakenSeconds);

            return (
              <div
                key={p.id}
                className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                  isSolved
                    ? 'border-emerald-500/30 bg-emerald-950/15'
                    : 'border-slate-800 bg-[#0f172a] hover:border-slate-700'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-slate-400">
                          {p.contestId}
                          {p.index}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[11px] font-bold ${ratingStyle.bg} ${ratingStyle.border} ${ratingStyle.text}`}
                        >
                          {p.rating}
                        </span>
                        {p.slotType && (
                          <span className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                            {p.slotType === 'weak_tag' && (
                              <Sparkles className="h-2.5 w-2.5 text-amber-400" />
                            )}
                            {SLOT_LABEL[p.slotType] || p.slotType}
                          </span>
                        )}
                      </div>

                      <a
                        href={p.url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:text-sky-400"
                      >
                        <span className="truncate">{p.name}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      </a>
                    </div>

                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        STATUS_BADGE[p.status] || STATUS_BADGE.pending
                      }`}
                    >
                      {isSolved && <CheckCircle2 className="h-3 w-3" />}
                      {STATUS_LABEL[p.status] || 'Pending'}
                    </span>
                  </div>

                  {/* Time taken & Attempts metadata */}
                  {(isSolved || p.attempts > 0) && (
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                      {isSolved && timeTakenStr && (
                        <span className="inline-flex items-center gap-1 text-emerald-300">
                          <Timer className="h-3 w-3" />
                          Solved in {timeTakenStr}
                        </span>
                      )}
                      {p.attempts > 0 && (
                        <span>
                          {p.attempts} {p.attempts === 1 ? 'attempt' : 'attempts'}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Tags */}
                  <div className="min-h-[24px]">
                    {hideTags ? (
                      <span className="inline-block rounded border border-slate-800 bg-slate-900/70 px-2 py-0.5 text-[11px] text-slate-500">
                        Tags hidden (practice mode)
                      </span>
                    ) : p.tags.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {p.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded border border-slate-700/80 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-500">No tags</span>
                    )}
                  </div>
                </div>

                {/* Card Footer */}
                <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2.5 text-[11px] text-slate-400">
                  <a
                    href={p.url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-sky-400 hover:text-sky-300"
                  >
                    Open on Codeforces →
                  </a>

                  {!isSolved && (
                    <button
                      type="button"
                      onClick={() => handleReroll(p.id)}
                      disabled={dailySet.rerollsRemaining <= 0 || isRerolling}
                      title={
                        dailySet.rerollsRemaining <= 0
                          ? 'Daily reroll limit (2) reached'
                          : 'Replace with another problem in your range'
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-200 transition hover:border-sky-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {isRerolling ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Dices className="h-3 w-3 text-sky-400" />
                      )}
                      Reroll
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Confirmation Modal for Regenerating Unsolved */}
      {confirmRegen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#111a2e] p-5 shadow-2xl">
            <h3 className="text-sm font-semibold text-white">Regenerate Unsolved Problems?</h3>
            <p className="mt-2 text-xs text-slate-300">
              This will replace all unsolved problems in today&apos;s set using your current rating
              range (<strong>{settings?.minRating}–{settings?.maxRating}</strong>). Any problems you
              already solved today will be kept.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRegen(false)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRegenerate}
                className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
              >
                Regenerate
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
