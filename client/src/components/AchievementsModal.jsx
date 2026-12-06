import { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Compass,
  Crown,
  Flame,
  Gem,
  Loader2,
  Lock,
  Moon,
  RotateCcw,
  Snowflake,
  Sparkles,
  Star,
  Sun,
  Sword,
  Timer,
  TrendingUp,
  Trophy,
  X,
  Zap,
  EyeOff,
} from 'lucide-react';
import { api } from '../api/client';

const ICON_MAP = {
  Award,
  CheckCircle2,
  Compass,
  Crown,
  EyeOff,
  Flame,
  Lock,
  Moon,
  RotateCcw,
  Snowflake,
  Sparkles,
  Star,
  Sun,
  Sword,
  Timer,
  TrendingUp,
  Trophy,
  Zap,
};

export default function AchievementsModal({ onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .getAchievements()
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-700 bg-[#111a2e] shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-800 bg-[#111a2e]/95 px-5 py-4 backdrop-blur">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-base font-semibold text-white">Achievements</h2>
              {data && (
                <p className="text-xs text-slate-400">
                  Unlocked <strong className="text-white">{data.unlockedCount}</strong> of{' '}
                  {data.totalCount} badges
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-xs text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-sky-400" />
              Loading achievements...
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-300">
              {error}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.achievements.map((ach) => {
                const Icon = ICON_MAP[ach.icon] || Award;
                const pct =
                  ach.target && ach.target > 0
                    ? Math.min(100, Math.round((ach.progress / ach.target) * 100))
                    : ach.unlocked
                    ? 100
                    : 0;

                return (
                  <div
                    key={ach.id}
                    className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                      ach.unlocked
                        ? 'border-amber-500/40 bg-amber-500/10'
                        : 'border-slate-800 bg-[#0f172a]/80 opacity-75'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                              ach.unlocked
                                ? 'border-amber-400/40 bg-amber-500/20 text-amber-300'
                                : 'border-slate-700 bg-slate-900 text-slate-500'
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-white">{ach.name}</h3>
                            <div className="mt-0.5 flex items-center gap-2 text-[10px]">
                              <span className="text-amber-300">+{ach.xpReward} XP</span>
                              <span className="inline-flex items-center gap-0.5 text-cyan-300">
                                +{ach.gemReward} <Gem className="h-2.5 w-2.5" />
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <p className="mt-2.5 text-[11px] text-slate-300">{ach.description}</p>
                    </div>

                    <div className="mt-3 space-y-1.5">
                      {ach.target && (
                        <div>
                          <div className="mb-1 flex justify-between text-[10px] text-slate-400">
                            <span>Progress</span>
                            <span>
                              {ach.progress}/{ach.target}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                            <div
                              className={`h-full rounded-full ${
                                ach.unlocked ? 'bg-amber-400' : 'bg-sky-500'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {ach.unlocked && ach.unlockedAt && (
                        <p className="text-[10px] text-emerald-300">
                          Unlocked {new Date(ach.unlockedAt.replace(' ', 'T') + 'Z').toLocaleDateString()}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
