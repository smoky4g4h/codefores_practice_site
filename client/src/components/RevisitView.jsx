import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import { getRankStyle } from '../utils/cfRanks';

const REASON_BADGE = {
  unsolved: { label: 'Unsolved', cls: 'border-rose-500/40 bg-rose-500/15 text-rose-300' },
  slow: { label: 'Slow', cls: 'border-amber-500/40 bg-amber-500/15 text-amber-300' },
  many_attempts: { label: '3+ Attempts', cls: 'border-purple-500/40 bg-purple-500/15 text-purple-300' },
  manual: { label: 'Manual', cls: 'border-sky-500/40 bg-sky-500/15 text-sky-300' },
};

function RevisitNoteInput({ itemId, initialNotes }) {
  const [value, setValue] = useState(initialNotes || '');
  const [saveState, setSaveState] = useState('');
  const lastSavedRef = useRef(initialNotes || '');
  const timerRef = useRef(null);

  useEffect(() => {
    setValue(initialNotes || '');
    lastSavedRef.current = initialNotes || '';
  }, [initialNotes]);

  const persist = useCallback(
    async (next) => {
      if (next === lastSavedRef.current) return;
      setSaveState('saving');
      try {
        await api.updateRevisit(itemId, { notes: next });
        lastSavedRef.current = next;
        setSaveState('saved');
        setTimeout(() => setSaveState((s) => (s === 'saved' ? '' : s)), 2000);
      } catch {
        setSaveState('error');
      }
    },
    [itemId]
  );

  const handleChange = (e) => {
    const next = e.target.value;
    setValue(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => persist(next), 600);
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span>Key idea / mistake made</span>
        {saveState === 'saving' && <span className="text-sky-400">Saving...</span>}
        {saveState === 'saved' && <span className="text-emerald-400">Saved</span>}
        {saveState === 'error' && <span className="text-rose-400">Save failed</span>}
      </div>
      <textarea
        rows={2}
        maxLength={2000}
        value={value}
        onChange={handleChange}
        onBlur={() => {
          if (timerRef.current) clearTimeout(timerRef.current);
          persist(value);
        }}
        placeholder="Write the key trick, edge case, or mistake you made..."
        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
      />
    </div>
  );
}

export default function RevisitView({ onRewardsUpdated, onToast, onCountChange }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCompleted, setShowCompleted] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getRevisitList();
      setData(res);
      if (onCountChange) onCountChange(res.counts?.pending || 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [onCountChange]);

  useEffect(() => {
    load();
  }, [load]);

  const handleMarkDone = async (item) => {
    try {
      const res = await api.updateRevisit(item.id, { status: 'done' });
      setData(res);
      if (onCountChange) onCountChange(res.counts?.pending || 0);
      if (res.rewardResult) {
        if (onRewardsUpdated && res.rewardResult.rewardsSummary) {
          onRewardsUpdated(res.rewardResult.rewardsSummary);
        }
        if (onToast && res.rewardResult.xpGained > 0) {
          onToast({
            type: 'success',
            title: `Revisit Completed: ${item.problemCode}`,
            message: `+${res.rewardResult.xpGained} XP earned!`,
          });
        }
        for (const ach of res.rewardResult.unlockedAchievements || []) {
          if (onToast) {
            onToast({
              type: 'celebrate',
              title: `Achievement Unlocked: ${ach.name}`,
              message: `+${ach.xpReward} XP · +${ach.gemReward} Gems`,
            });
          }
        }
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRestore = async (item) => {
    try {
      const res = await api.updateRevisit(item.id, { status: 'pending' });
      setData(res);
      if (onCountChange) onCountChange(res.counts?.pending || 0);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRemove = async (item) => {
    try {
      const res = await api.removeRevisit(item.id);
      setData(res);
      if (onCountChange) onCountChange(res.counts?.pending || 0);
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#111a2e] p-5">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-800/70" />
        ))}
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

  const pending = data?.pending || [];
  const done = data?.done || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#111a2e] p-5">
        <div>
          <h2 className="text-base font-bold text-white">Revisit Queue</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Problems that were unsolved, slow, took 3+ attempts, or manually flagged.
          </p>
        </div>
        <a
          href={api.getCsvExportUrl({ type: 'revisit' })}
          download
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500"
        >
          <Download className="h-3.5 w-3.5 text-sky-400" />
          Export Revisit CSV
        </a>
      </div>

      {pending.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-[#111a2e] p-10 text-center text-xs text-slate-400">
          Your Revisit queue is empty! Keep solving or flag problems from the Sheet view.
        </div>
      ) : (
        <div className="space-y-3">
          {pending.map((item) => {
            const rs = getRankStyle(item.rating);
            const reason = REASON_BADGE[item.reason] || REASON_BADGE.manual;
            return (
              <div
                key={item.id}
                className="space-y-3 rounded-2xl border border-slate-800 bg-[#111a2e] p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-slate-400">{item.problemCode}</span>
                      <span className={`rounded border px-1.5 py-0.5 text-[11px] font-bold ${rs.bg} ${rs.border} ${rs.text}`}>
                        {item.rating}
                      </span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${reason.cls}`}>
                        {reason.label}
                      </span>
                      <span className="text-[11px] text-slate-500">Assigned {item.date}</span>
                    </div>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:text-sky-400"
                    >
                      {item.name}
                      <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                    </a>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleMarkDone(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark Done
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(item)}
                      title="Remove from revisit list"
                      className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-400 hover:border-rose-500/50 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <RevisitNoteInput itemId={item.id} initialNotes={item.notes} />
              </div>
            );
          })}
        </div>
      )}

      {/* Collapsible Completed Section */}
      {done.length > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-[#111a2e]">
          <button
            type="button"
            onClick={() => setShowCompleted((s) => !s)}
            className="flex w-full items-center justify-between px-5 py-3.5 text-left text-xs font-semibold text-slate-300 hover:text-white"
          >
            <span>Completed Revisits ({done.length})</span>
            {showCompleted ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {showCompleted && (
            <div className="divide-y divide-slate-800/80 border-t border-slate-800">
              {done.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs">
                  <div>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-slate-200 hover:text-sky-400"
                    >
                      {item.problemCode}: {item.name}
                    </a>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Done {item.doneAt ? new Date(item.doneAt.replace(' ', 'T') + 'Z').toLocaleDateString() : ''}
                      {item.notes ? ` · "${item.notes}"` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRestore(item)}
                    className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" /> Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
