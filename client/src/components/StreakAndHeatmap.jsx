import { useMemo, useState } from 'react';
import { CalendarDays, Flame, Snowflake, Target, Trophy } from 'lucide-react';

const CELL_COLORS = {
  none: 'bg-slate-800/75 hover:ring-slate-500',
  missed: 'bg-rose-950/70 border border-rose-800/40 hover:ring-rose-500',
  partial: 'bg-amber-500/70 hover:ring-amber-300',
  frozen: 'bg-sky-500/80 hover:ring-sky-300',
  complete: 'bg-emerald-500 hover:ring-emerald-300',
};

const DAY_LABELS = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];

function buildWeeksGrid(heatmap) {
  if (!heatmap.length) return { weeks: [], monthLabels: [] };

  // Find weekday of first cell (Mon=0 .. Sun=6)
  const firstDt = new Date(`${heatmap[0].date}T00:00:00Z`);
  const firstDow = (firstDt.getUTCDay() + 6) % 7;

  const padded = [
    ...Array.from({ length: firstDow }, () => null),
    ...heatmap,
  ];

  const weeks = [];
  for (let i = 0; i < padded.length; i += 7) {
    weeks.push(padded.slice(i, i + 7));
  }

  const monthLabels = [];
  let lastMonth = '';
  weeks.forEach((week, colIdx) => {
    const firstValid = week.find(Boolean);
    if (!firstValid) return;
    const dt = new Date(`${firstValid.date}T00:00:00Z`);
    const label = dt.toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' });
    if (label !== lastMonth) {
      monthLabels.push({ colIdx, label });
      lastMonth = label;
    }
  });

  return { weeks, monthLabels };
}

export default function StreakAndHeatmap({ streakData, onApplyFreeze, onOpenShop }) {
  const [hovered, setHovered] = useState(null);
  const [freezing, setFreezing] = useState(false);

  const { streaks, heatmap = [], missedCandidates = [] } = streakData || {};
  const { weeks, monthLabels } = useMemo(() => buildWeeksGrid(heatmap), [heatmap]);

  if (!streakData) return null;

  const weeklyPct =
    streaks.weeklyGoal > 0
      ? Math.min(100, Math.round((streaks.weeklyCompleted / streaks.weeklyGoal) * 100))
      : 0;

  const handleFreeze = async (date) => {
    setFreezing(true);
    try {
      await onApplyFreeze(date);
    } finally {
      setFreezing(false);
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#111a2e] p-5 sm:p-6">
      {/* Streak Stat Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">Current Streak</span>
            <Flame className="h-4 w-4 text-orange-400" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-white">
            {streaks.currentStreak}{' '}
            <span className="text-xs font-normal text-slate-400">
              {streaks.currentStreak === 1 ? 'day' : 'days'}
            </span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Consecutive complete days</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">Longest Streak</span>
            <Trophy className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-white">
            {streaks.longestStreak}{' '}
            <span className="text-xs font-normal text-slate-400">
              {streaks.longestStreak === 1 ? 'day' : 'days'}
            </span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500">All-time best run</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">Weekly Goal</span>
            <Target className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-white">
            {streaks.weeklyCompleted}/{streaks.weeklyGoal}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${weeklyPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">Streak Freezes</span>
            <Snowflake className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-white">
            {streaks.freezesLeft}
            <span className="text-xs font-normal text-slate-400">
              {' '}/ {streaks.maxFreezes || 3} held
            </span>
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {streaks.freezesLeft > 0 && missedCandidates.length > 0 && (
              <button
                type="button"
                disabled={freezing}
                onClick={() => handleFreeze(missedCandidates[0])}
                className="rounded border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300 hover:bg-sky-500/25 disabled:opacity-50"
              >
                Use freeze ({missedCandidates[0]})
              </button>
            )}
            {onOpenShop && (
              <button
                type="button"
                onClick={onOpenShop}
                className="rounded border border-cyan-500/40 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-medium text-cyan-300 hover:bg-cyan-500/20"
              >
                Shop
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 365-Day Heatmap */}
      <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0f172a] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-sky-400" />
            <h3 className="text-xs font-semibold text-slate-200">
              365-Day Consistency Heatmap
            </h3>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-slate-800" /> None
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-500/70" /> Partial
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-sky-500/80" /> Frozen
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Complete
            </span>
          </div>
        </div>

        <div className="overflow-x-auto pb-2">
          <div className="inline-block min-w-max">
            {/* Month labels */}
            <div className="mb-1.5 flex pl-7 text-[10px] text-slate-400">
              {weeks.map((_, colIdx) => {
                const m = monthLabels.find((ml) => ml.colIdx === colIdx);
                return (
                  <div key={colIdx} className="w-[14px] shrink-0">
                    {m ? m.label : ''}
                  </div>
                );
              })}
            </div>

            <div className="flex">
              {/* Day of week labels */}
              <div className="mr-1.5 flex flex-col gap-[3px] text-[10px] text-slate-500">
                {DAY_LABELS.map((lbl, idx) => (
                  <div key={idx} className="h-[11px] leading-[11px]">
                    {lbl}
                  </div>
                ))}
              </div>

              {/* Grid */}
              <div className="flex gap-[3px]">
                {weeks.map((week, colIdx) => (
                  <div key={colIdx} className="flex flex-col gap-[3px]">
                    {Array.from({ length: 7 }, (_, rowIdx) => {
                      const cell = week[rowIdx];
                      if (!cell) {
                        return <div key={rowIdx} className="h-[11px] w-[11px]" />;
                      }
                      const colorCls = CELL_COLORS[cell.status] || CELL_COLORS.none;
                      return (
                        <button
                          key={cell.date}
                          type="button"
                          onMouseEnter={() => setHovered(cell)}
                          onMouseLeave={() => setHovered(null)}
                          onFocus={() => setHovered(cell)}
                          aria-label={`${cell.date}: ${cell.solvedCount} solved`}
                          className={`h-[11px] w-[11px] rounded-[2px] transition hover:ring-1 ${colorCls}`}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Tooltip / Inspector Bar */}
        <div className="min-h-[28px] rounded-lg border border-slate-800/80 bg-slate-900/70 px-3 py-1.5 text-xs text-slate-300">
          {hovered ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <strong className="font-mono text-white">{hovered.date}</strong>
              <span>
                {hovered.status === 'frozen'
                  ? 'Freeze used'
                  : hovered.assignedCount > 0
                  ? `${hovered.solvedCount}/${hovered.assignedCount} solved (${hovered.status})`
                  : 'No daily set'}
              </span>
              {hovered.solvedProblemNames?.length > 0 && (
                <span className="text-emerald-300">
                  Solved: {hovered.solvedProblemNames.join(', ')}
                </span>
              )}
            </div>
          ) : (
            <span className="text-slate-500">
              Hover over any day to see problems solved and completion details.
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
