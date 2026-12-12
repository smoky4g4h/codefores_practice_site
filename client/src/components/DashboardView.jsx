import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  BarChart3,
  BookmarkCheck,
  CheckCircle2,
  Code2,
  ExternalLink,
  Gem,
  Keyboard,
  LayoutDashboard,
  Moon,
  PartyPopper,
  Pencil,
  RefreshCw,
  Settings,
  ShoppingBag,
  Sliders,
  Snowflake,
  Sparkles,
  Sun,
  Table2,
  Trophy,
  WifiOff,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { formatCfRank, getRankStyle } from '../utils/cfRanks';
import {
  getStarredContestIds,
  sendBrowserNotification,
} from '../utils/notifications';
import { applyTheme, getInitialTheme } from '../utils/theme';
import AchievementsModal from './AchievementsModal';
import DailyProblemSection from './DailyProblemSection';
import SettingsModal from './SettingsModal';
import ShopModal from './ShopModal';
import ShortcutsModal from './ShortcutsModal';
import StreakAndHeatmap from './StreakAndHeatmap';
import UpcomingContestsCard from './UpcomingContestsCard';

const RatingChart = lazy(() => import('./RatingChart'));
const SheetView = lazy(() => import('./SheetView'));
const RevisitView = lazy(() => import('./RevisitView'));
const WeeklySummaryView = lazy(() => import('./WeeklySummaryView'));

const AUTO_SYNC_INTERVAL_MS = 10 * 60 * 1000;
const FOCUS_SYNC_MIN_GAP_MS = 2 * 60 * 1000;

function LazyFallback() {
  return (
    <div className="h-48 animate-pulse rounded-2xl border border-line bg-panel" />
  );
}

export default function DashboardView({
  activeData,
  onRefreshProfile,
  onUpdateActive,
  onSwitchHandle,
}) {
  const { user, settings, effectiveRange, ratingHistory = [] } = activeData;
  const [activeTab, setActiveTab] = useState(() => {
    const v = new URLSearchParams(window.location.search).get('view');
    return v === 'sheet' || v === 'revisit' || v === 'summary' ? v : 'dashboard';
  });
  const [theme, setTheme] = useState(getInitialTheme);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [achievementsOpen, setAchievementsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [dailySet, setDailySet] = useState(null);
  const [dailyLoading, setDailyLoading] = useState(true);
  const [dailyError, setDailyError] = useState('');

  const [streakData, setStreakData] = useState(null);
  const [rewards, setRewards] = useState(null);
  const [revisitQueue, setRevisitQueue] = useState([]);
  const [revisitPendingCount, setRevisitPendingCount] = useState(0);

  const [contests, setContests] = useState([]);
  const [contestsLoading, setContestsLoading] = useState(true);
  const [contestsError, setContestsError] = useState('');

  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const lastSyncAttemptRef = useRef(0);
  const gPressedRef = useRef(false);

  const [toasts, setToasts] = useState([]);

  const pushToast = useCallback((toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, ...toast }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6000);
  }, []);

  const switchTab = useCallback((tab) => {
    setActiveTab(tab);
    const params = new URLSearchParams(window.location.search);
    if (tab === 'dashboard') {
      window.history.replaceState({}, '', window.location.pathname);
    } else {
      params.set('view', tab);
      window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}`);
    }
  }, []);

  // Online / Offline detection
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const loadInitialData = useCallback(async () => {
    setDailyLoading(true);
    setDailyError('');
    setContestsLoading(true);
    setContestsError('');
    try {
      const [dailyRes, streakRes, rewardsRes, revisitRes] = await Promise.all([
        api.getDailySet(),
        api.getStreaks(),
        api.getRewards(),
        api.getRevisitList(),
      ]);
      setDailySet(dailyRes.dailySet);
      setStreakData(streakRes);
      setRewards(rewardsRes.rewards);
      setRevisitQueue((revisitRes.pending || []).slice(0, 3));
      setRevisitPendingCount(revisitRes.counts?.pending || 0);

      // Notify if freeze was auto-used
      const prefs = settings.notificationPrefs;
      if (prefs?.freezeUsedAlert && streakRes.autoFrozenDates?.length) {
        for (const d of streakRes.autoFrozenDates) {
          sendBrowserNotification({
            title: 'CF Daily: Streak Freeze Auto-Used',
            body: `A freeze protected your streak for ${d}.`,
            dedupeKey: `freeze-${d}`,
            prefs,
          });
        }
      }
    } catch (err) {
      setDailyError(err.message);
    } finally {
      setDailyLoading(false);
    }

    api
      .getUpcomingContests()
      .then((res) => setContests(res.contests || []))
      .catch((err) => setContestsError(err.message))
      .finally(() => setContestsLoading(false));
  }, [user.handle, settings.notificationPrefs]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const handleSync = useCallback(
    async ({ force = true, silent = false } = {}) => {
      if (syncing || !isOnline) return;
      lastSyncAttemptRef.current = Date.now();
      setSyncing(true);
      try {
        const res = await api.syncSubmissions(force);
        setDailySet(res.dailySet);
        setStreakData(res.streakData);
        if (res.rewardResult?.rewardsSummary) {
          setRewards(res.rewardResult.rewardsSummary);
        }
        api
          .getRevisitList()
          .then((r) => {
            setRevisitQueue((r.pending || []).slice(0, 3));
            setRevisitPendingCount(r.counts?.pending || 0);
          })
          .catch(() => {});
        setLastSyncedAt(Date.now());

        if (res.newlySolved?.length > 0) {
          for (const p of res.newlySolved) {
            pushToast({
              type: 'success',
              title: `Solved ${p.contestId}${p.index}: ${p.name}!`,
              message: `Marked Solved (${p.rating})`,
            });
          }
        }
        if (res.dayCompletedNow) {
          pushToast({
            type: 'celebrate',
            title: 'Daily Set Complete!',
            message: `All ${res.dailySet.totalCount} problems solved! +50 XP & +10 Gems`,
          });
        }
        if (res.rewardResult?.leveledUpTo) {
          pushToast({
            type: 'celebrate',
            title: `Level Up! You reached Level ${res.rewardResult.leveledUpTo}`,
            message: '+25 Gems bonus awarded!',
          });
        }
        for (const ach of res.rewardResult?.unlockedAchievements || []) {
          pushToast({
            type: 'celebrate',
            title: `Achievement Unlocked: ${ach.name}`,
            message: `+${ach.xpReward} XP · +${ach.gemReward} Gems`,
          });
        }
      } catch (err) {
        if (!silent) {
          pushToast({
            type: 'error',
            title: 'Sync failed',
            message: `${err.message} Showing last synced data.`,
          });
        }
      } finally {
        setSyncing(false);
      }
    },
    [syncing, isOnline, pushToast]
  );

  // Automatic sync every 10 minutes while open
  useEffect(() => {
    const interval = setInterval(() => {
      handleSync({ force: true, silent: true });
    }, AUTO_SYNC_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [handleSync]);

  // Sync when tab regains focus (minimum 2-minute gap)
  useEffect(() => {
    const onFocus = () => {
      if (Date.now() - lastSyncAttemptRef.current >= FOCUS_SYNC_MIN_GAP_MS) {
        handleSync({ force: false, silent: true });
      }
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [handleSync]);

  // Periodic notification scheduler (daily reminder, streak risk, 1h contest reminder)
  useEffect(() => {
    const prefs = settings.notificationPrefs;
    if (!prefs?.enabled) return;

    const checkNotifications = () => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const todayKey = dailySet?.date || now.toISOString().slice(0, 10);

      if (
        dailySet &&
        dailySet.solvedCount < dailySet.totalCount &&
        prefs.reminderTime &&
        hhmm >= prefs.reminderTime
      ) {
        sendBrowserNotification({
          title: 'CF Daily Reminder',
          body: `You have ${dailySet.totalCount - dailySet.solvedCount} problems left today (${dailySet.solvedCount}/${dailySet.totalCount}).`,
          dedupeKey: `daily-${todayKey}`,
          prefs,
        });
      }

      if (
        prefs.streakRiskAlert &&
        dailySet &&
        dailySet.solvedCount === 0 &&
        dailySet.nextResetIso
      ) {
        const msLeft = new Date(dailySet.nextResetIso).getTime() - Date.now();
        if (msLeft > 0 && msLeft <= 3 * 3600 * 1000) {
          sendBrowserNotification({
            title: 'Streak at Risk!',
            body: 'Less than 3 hours until day reset with 0 problems solved today.',
            dedupeKey: `risk-${todayKey}`,
            prefs,
          });
        }
      }

      if (prefs.contestReminder && contests.length > 0) {
        const starred = getStarredContestIds();
        for (const c of contests) {
          if (!starred.includes(c.id)) continue;
          const msUntil = c.startTimeSeconds * 1000 - Date.now();
          if (msUntil > 0 && msUntil <= 60 * 60 * 1000) {
            sendBrowserNotification({
              title: `Contest Starting Soon: ${c.name}`,
              body: 'Starts in less than 1 hour on Codeforces.',
              dedupeKey: `contest-${c.id}`,
              prefs,
            });
          }
        }
      }
    };

    checkNotifications();
    const timer = setInterval(checkNotifications, 60 * 1000);
    return () => clearInterval(timer);
  }, [settings.notificationPrefs, dailySet, contests]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((o) => !o);
        return;
      }
      if (e.key === 's' && !gPressedRef.current) {
        e.preventDefault();
        handleSync({ force: true });
        return;
      }
      if (e.key === 'g') {
        gPressedRef.current = true;
        setTimeout(() => {
          gPressedRef.current = false;
        }, 900);
        return;
      }
      if (gPressedRef.current) {
        gPressedRef.current = false;
        if (e.key === 'd') switchTab('dashboard');
        else if (e.key === 's') switchTab('sheet');
        else if (e.key === 'r') switchTab('revisit');
        else if (e.key === 'w') switchTab('summary');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSync, switchTab]);

  const handleApplyFreeze = async (date) => {
    try {
      const updated = await api.applyStreakFreeze(date);
      setStreakData(updated);
      const r = await api.getRewards();
      setRewards(r.rewards);
      pushToast({
        type: 'success',
        title: 'Streak Freeze Used',
        message: `Protected your streak for ${date}.`,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Could not apply freeze',
        message: err.message,
      });
    }
  };

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
  };

  const rankStyle = getRankStyle(user.rating ?? user.rank);
  const maxRankStyle = getRankStyle(user.maxRating ?? user.maxRank);

  const handleRefresh = async () => {
    if (!isOnline) return;
    setRefreshing(true);
    try {
      await onRefreshProfile();
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Profile sync failed',
        message: err.message,
      });
    } finally {
      setRefreshing(false);
    }
  };

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'sheet', label: 'Sheet', icon: Table2 },
    { id: 'revisit', label: 'Revisit', icon: BookmarkCheck, badge: revisitPendingCount },
    { id: 'summary', label: 'Summary', icon: BarChart3 },
  ];

  return (
    <div className="min-h-screen pb-20 text-ink sm:pb-8">
      {/* Offline Banner */}
      {!isOnline && (
        <div className="flex items-center justify-center gap-2 bg-amber-500/20 px-4 py-2 text-xs font-medium text-amber-200 border-b border-amber-500/40">
          <WifiOff className="h-3.5 w-3.5" />
          You are offline. Showing cached data — sync is paused until connection returns.
        </div>
      )}

      {/* Toasts */}
      {toasts.length > 0 && (
        <div className="fixed bottom-20 right-4 z-50 flex max-w-sm flex-col gap-2 sm:bottom-4">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs shadow-2xl backdrop-blur ${
                t.type === 'celebrate'
                  ? 'border-emerald-400/50 bg-emerald-950/95 text-emerald-100'
                  : t.type === 'error'
                  ? 'border-rose-500/50 bg-rose-950/95 text-rose-100'
                  : 'border-sky-500/40 bg-panel-2/95 text-ink'
              }`}
            >
              {t.type === 'celebrate' ? (
                <PartyPopper className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              ) : t.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              )}
              <div className="flex-1">
                <p className="font-semibold">{t.title}</p>
                {t.message && <p className="mt-0.5 opacity-85">{t.message}</p>}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="opacity-70 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-line/90 bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/15 text-sky-400">
                <Code2 className="h-5 w-5" />
              </div>
              <span className="font-display text-base font-bold tracking-tight text-ink">CF Daily</span>
            </div>

            {/* Desktop Navigation */}
            <nav className="hidden items-center rounded-lg border border-line bg-panel-2/90 p-1 sm:flex">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => switchTab(item.id)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      activeTab === item.id
                        ? 'bg-sky-500 text-white'
                        : 'text-ink-2 hover:text-ink'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                    {item.badge > 0 && (
                      <span
                        className={`rounded-full px-1.5 text-[10px] font-bold ${
                          activeTab === item.id
                            ? 'bg-bg text-sky-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {rewards && (
              <button
                type="button"
                aria-label="Open Gem Shop"
                onClick={() => setShopOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-xs font-semibold text-cyan-200 transition hover:border-cyan-400/60"
              >
                <Gem className="h-3.5 w-3.5 text-cyan-400" />
                <span>{rewards.gems}</span>
                <span className="text-ink-4">·</span>
                <Snowflake className="h-3.5 w-3.5 text-sky-400" />
                <span>{rewards.freezes}</span>
                <ShoppingBag className="ml-0.5 h-3.5 w-3.5 text-cyan-300" />
              </button>
            )}

            <button
              type="button"
              aria-label="Open Achievements"
              onClick={() => setAchievementsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-200 transition hover:border-amber-400/60"
            >
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden md:inline">Achievements</span>
            </button>

            <button
              type="button"
              aria-label="Edit Rating Range"
              onClick={() => setSettingsOpen(true)}
              className="hidden items-center gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-200 transition hover:border-sky-400/60 md:inline-flex"
            >
              {effectiveRange.effectiveMode === 'auto' ? (
                <Sparkles className="h-3.5 w-3.5 text-sky-400" />
              ) : (
                <Sliders className="h-3.5 w-3.5 text-sky-400" />
              )}
              <span>
                Range: <strong>{effectiveRange.minRating}–{effectiveRange.maxRating}</strong>
              </span>
              <Pencil className="h-3 w-3 text-sky-400" />
            </button>

            <button
              type="button"
              aria-label="Toggle color theme"
              onClick={toggleTheme}
              className="rounded-lg border border-line-2 bg-panel-2 p-1.5 text-ink hover:border-line-2"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4 text-sky-500" />}
            </button>

            <button
              type="button"
              aria-label="Keyboard shortcuts"
              onClick={() => setShortcutsOpen(true)}
              className="hidden rounded-lg border border-line-2 bg-panel-2 p-1.5 text-ink-2 hover:border-line-2 sm:inline-flex"
            >
              <Keyboard className="h-4 w-4" />
            </button>

            <button
              type="button"
              aria-label="Sync Profile"
              onClick={handleRefresh}
              disabled={refreshing || !isOnline}
              className="hidden items-center gap-1.5 rounded-lg border border-line-2 bg-panel-2 px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-line-2 disabled:opacity-50 lg:inline-flex"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-sky-400' : ''}`} />
              Sync Profile
            </button>

            <button
              type="button"
              aria-label="Open Settings"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line-2 bg-panel-2 px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-line-2"
            >
              <Settings className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Settings</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <Suspense fallback={<LazyFallback />}>
          {activeTab === 'sheet' ? (
            <SheetView
              onRevisitChanged={() => {
                api
                  .getRevisitList()
                  .then((r) => {
                    setRevisitQueue((r.pending || []).slice(0, 3));
                    setRevisitPendingCount(r.counts?.pending || 0);
                  })
                  .catch(() => {});
              }}
            />
          ) : activeTab === 'revisit' ? (
            <RevisitView
              onRewardsUpdated={setRewards}
              onToast={pushToast}
              onCountChange={setRevisitPendingCount}
            />
          ) : activeTab === 'summary' ? (
            <WeeklySummaryView />
          ) : (
            <>
              {/* Profile + XP Level Banner */}
              <section className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-2xl border border-line bg-panel p-5">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-24 -right-16 h-56 w-56 rounded-full opacity-50 blur-3xl"
                  style={{
                    background:
                      "radial-gradient(closest-side, var(--color-accent), transparent 72%)",
                  }}
                />
                <div className="relative flex items-center gap-4">

                  {user.titlePhoto || user.avatar ? (
                    <img
                      src={user.avatar || user.titlePhoto}
                      alt={user.handle}
                      className="h-14 w-14 rounded-xl border border-line-2 object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-line-2 bg-panel-2 text-lg font-bold text-ink-3">
                      {user.handle.slice(0, 2).toUpperCase()}
                    </div>
                  )}

                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h1 className="text-xl font-bold" style={{ color: rankStyle.color }}>
                        {user.handle}
                      </h1>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${rankStyle.bg} ${rankStyle.border} ${rankStyle.text}`}
                      >
                        {formatCfRank(user.rank)}
                      </span>
                      <a
                        href={`https://codeforces.com/profile/${encodeURIComponent(user.handle)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-ink-3 hover:text-sky-400"
                      >
                        Profile
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <p className="mt-1 text-xs text-ink-3">
                      Daily goal: <strong className="text-ink">{settings.dailyCount}</strong>{' '}
                      problems · Reset at{' '}
                      <strong className="text-ink">{settings.resetTime}</strong> local
                    </p>
                  </div>
                </div>

                {/* XP & Level Bar */}
                {rewards && (
                  <div className="w-full rounded-xl border border-line bg-panel-2 p-3 sm:w-72">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-ink">
                        Level {rewards.level}{' '}
                        <span style={{ color: rewards.titleColor }}>· {rewards.title}</span>
                      </span>
                      <span className="font-mono text-[11px] text-amber-300">{rewards.xp} XP</span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-panel-hover">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-500 to-amber-400 transition-all duration-300"
                        style={{ width: `${rewards.progressPct}%` }}
                      />
                    </div>
                    <div className="mt-1 flex justify-between text-[10px] text-ink-3">
                      <span>
                        {rewards.xpIntoLevel} / {rewards.xpForNextLevel} XP to Lv.{rewards.level + 1}
                      </span>
                      <span>{rewards.progressPct}%</span>
                    </div>
                  </div>
                )}
              </section>

              {/* Stat Cards */}
              <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
                <div className="rounded-2xl border border-line bg-panel p-4">
                  <p className="text-xs text-ink-3">Current Rating</p>
                  <p className="mt-1.5 text-2xl font-bold font-display" style={{ color: rankStyle.color }}>
                    {user.rating ?? 'Unrated'}
                  </p>
                  <p className="mt-1 text-[11px] text-ink-4">{formatCfRank(user.rank)}</p>
                </div>

                <div className="rounded-2xl border border-line bg-panel p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-ink-3">Max Rating</p>
                    <Trophy className="h-4 w-4 text-amber-400/80" />
                  </div>
                  <p className="mt-1.5 text-2xl font-bold font-display" style={{ color: maxRankStyle.color }}>
                    {user.maxRating ?? '—'}
                  </p>
                  <p className="mt-1 text-[11px] text-ink-4">{formatCfRank(user.maxRank)}</p>
                </div>

                <div className="rounded-2xl border border-line bg-panel p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-ink-3">Active Range</p>
                    <Award className="h-4 w-4 text-sky-400/80" />
                  </div>
                  <p className="mt-1.5 text-2xl font-bold font-display text-ink">
                    {effectiveRange.minRating}–{effectiveRange.maxRating}
                  </p>
                  <p className="mt-1 text-[11px] text-ink-4">
                    {effectiveRange.effectiveMode === 'auto'
                      ? `Auto (+${settings.offsetMin} to +${settings.offsetMax})`
                      : 'Manual fixed window'}
                  </p>
                </div>

                <div className="rounded-2xl border border-line bg-panel p-4">
                  <p className="text-xs text-ink-3">Rated Contests</p>
                  <p className="mt-1.5 text-2xl font-bold font-display text-ink">{ratingHistory.length}</p>
                  <p className="mt-1 text-[11px] text-ink-4">Official Codeforces rounds</p>
                </div>
              </section>

              {/* Today's Daily Problems */}
              <DailyProblemSection
                dailySet={dailySet}
                loading={dailyLoading}
                error={dailyError}
                onRetry={loadInitialData}
                onDailySetChange={setDailySet}
                settings={settings}
                onOpenSettings={() => setSettingsOpen(true)}
                syncing={syncing || !isOnline}
                lastSyncedAt={lastSyncedAt}
                onSyncNow={() => handleSync({ force: true })}
              />

              {/* Streaks & 365-Day Heatmap */}
              <StreakAndHeatmap
                streakData={streakData}
                onApplyFreeze={handleApplyFreeze}
                onOpenShop={() => setShopOpen(true)}
              />

              {/* Revisit Queue Preview Card */}
              {revisitQueue.length > 0 && (
                <section className="rounded-2xl border border-line bg-panel p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <BookmarkCheck className="h-4 w-4 text-amber-400" />
                      <h2 className="text-sm font-semibold text-ink">
                        Revisit Queue ({revisitPendingCount} pending)
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => switchTab('revisit')}
                      className="text-xs font-medium text-sky-400 hover:text-sky-300"
                    >
                      View all →
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {revisitQueue.map((item) => (
                      <a
                        key={item.id}
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between rounded-xl border border-line bg-panel-2 px-3.5 py-2.5 text-xs hover:border-line-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-ink">
                            {item.problemCode}: {item.name}
                          </p>
                          <p className="mt-0.5 text-[11px] text-ink-3">
                            {item.rating} · {item.reason.replace('_', ' ')}
                          </p>
                        </div>
                        <ExternalLink className="ml-2 h-3.5 w-3.5 shrink-0 text-ink-4" />
                      </a>
                    ))}
                  </div>
                </section>
              )}

              {/* Upcoming Contests */}
              <UpcomingContestsCard
                contests={contests}
                loading={contestsLoading}
                error={contestsError}
              />

              {/* Rating Chart */}
              <RatingChart ratingHistory={ratingHistory} currentRating={user.rating} />
            </>
          )}
        </Suspense>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-line bg-bg/95 py-2 backdrop-blur sm:hidden">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => switchTab(item.id)}
              className={`relative flex flex-col items-center gap-0.5 px-3 py-1 text-[10px] font-medium ${
                activeTab === item.id ? 'text-sky-400' : 'text-ink-3'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
              {item.badge > 0 && (
                <span className="absolute right-1 top-0 rounded-full bg-amber-500 px-1 text-[9px] font-bold text-slate-950">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {settingsOpen && (
        <SettingsModal
          user={user}
          settings={settings}
          onClose={() => setSettingsOpen(false)}
          onSwitchHandle={() => {
            setSettingsOpen(false);
            onSwitchHandle();
          }}
          onResetComplete={(updated) => {
            onUpdateActive(updated);
            loadInitialData();
          }}
          onSaved={(updated) => {
            onUpdateActive(updated);
            setSettingsOpen(false);
            api.getStreaks().then(setStreakData).catch(() => {});
          }}
        />
      )}

      {shopOpen && (
        <ShopModal
          rewards={rewards}
          onClose={() => setShopOpen(false)}
          onPurchased={(updatedRewards) => {
            setRewards(updatedRewards);
            api.getStreaks().then(setStreakData).catch(() => {});
            pushToast({
              type: 'success',
              title: 'Purchased Streak Freeze!',
              message: `You now hold ${updatedRewards.freezes}/${updatedRewards.maxFreezes} freezes.`,
            });
          }}
        />
      )}

      {achievementsOpen && (
        <AchievementsModal onClose={() => setAchievementsOpen(false)} />
      )}

      {shortcutsOpen && (
        <ShortcutsModal onClose={() => setShortcutsOpen(false)} />
      )}
    </div>
  );
}
