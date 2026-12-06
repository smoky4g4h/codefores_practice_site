import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Database,
  Download,
  Flame,
  History,
  Loader2,
  Moon,
  Palette,
  Save,
  Sliders,
  Sun,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { requestNotificationPermission } from '../utils/notifications';
import { applyTheme, getInitialTheme } from '../utils/theme';
import RatingRangeSelector from './RatingRangeSelector';
import TagPicker from './TagPicker';

const SECTIONS = [
  { id: 'generation', label: 'Generation', icon: Sliders },
  { id: 'rewards', label: 'Rewards & Streak', icon: Flame },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'data', label: 'Data & History', icon: Database },
];

export default function SettingsModal({
  user,
  settings,
  onClose,
  onSaved,
  onSwitchHandle,
  onResetComplete,
}) {
  const [section, setSection] = useState('generation');
  const [form, setForm] = useState({
    ratingMode: settings.ratingMode || 'manual',
    minRating: settings.minRating ?? 1000,
    maxRating: settings.maxRating ?? 1400,
    offsetMin: settings.offsetMin ?? 100,
    offsetMax: settings.offsetMax ?? 200,
    dailyCount: settings.dailyCount ?? 4,
    weekdayCount: settings.weekdayCount ?? '',
    weekendCount: settings.weekendCount ?? '',
    preferredTags: settings.preferredTags || [],
    avoidedTags: settings.avoidedTags || [],
    resetTime: settings.resetTime || '00:00',
    hideTags: settings.hideTags ?? true,
    weeklyGoal: settings.weeklyGoal ?? 5,
    autoUseFreeze: settings.autoUseFreeze ?? true,
    revisitSlowMinutes: settings.revisitSlowMinutes ?? 60,
    notificationPrefs: settings.notificationPrefs || {
      enabled: false,
      reminderTime: '20:00',
      streakRiskAlert: true,
      freezeUsedAlert: true,
      contestReminder: true,
      quietStart: '23:00',
      quietEnd: '07:00',
    },
  });

  const [theme, setTheme] = useState(getInitialTheme);
  const [availableTags, setAvailableTags] = useState([]);
  const [rangeHistory, setRangeHistory] = useState([]);
  const [notifPerm, setNotifPerm] = useState(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [dataMessage, setDataMessage] = useState('');
  const [resetStep, setResetStep] = useState(0); // 0, 1, 2

  useEffect(() => {
    api.getTags().then((res) => setAvailableTags(res.tags || [])).catch(() => {});
    api.getRangeHistory().then((res) => setRangeHistory(res.history || [])).catch(() => {});
  }, []);

  const handleToggleNotifications = async (checked) => {
    if (checked) {
      const perm = await requestNotificationPermission();
      setNotifPerm(perm);
      if (perm !== 'granted') {
        setError('Browser notification permission was not granted.');
        return;
      }
    }
    setForm((p) => ({
      ...p,
      notificationPrefs: { ...p.notificationPrefs, enabled: checked },
    }));
  };

  const handleThemeChange = (next) => {
    setTheme(next);
    applyTheme(next);
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setDataMessage('');
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await api.importJsonBackup(json);
      setDataMessage('Backup imported successfully!');
      if (onResetComplete) onResetComplete(res.active);
    } catch (err) {
      setError(`Import failed: ${err.message}`);
    }
  };

  const handleResetProgress = async () => {
    if (resetStep < 2) {
      setResetStep((s) => s + 1);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await api.resetProgress();
      setResetStep(0);
      setDataMessage('Progress reset to starting state.');
      if (onResetComplete) onResetComplete(res.active);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await api.updateSettings({
        ...form,
        weekdayCount: form.weekdayCount === '' ? null : Number(form.weekdayCount),
        weekendCount: form.weekendCount === '' ? null : Number(form.weekendCount),
      });
      onSaved(res.active);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#111a2e] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">Settings</h2>
            <p className="text-xs text-slate-400">Configure problem generation, notifications, theme, and data.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-1 flex-col overflow-hidden sm:flex-row">
          {/* Section Sidebar */}
          <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-800 bg-[#0f172a] p-2 sm:w-48 sm:flex-col sm:border-b-0 sm:border-r">
            {SECTIONS.map((s) => {
              const Icon = s.icon;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSection(s.id)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium transition ${
                    section === s.id
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {s.label}
                </button>
              );
            })}
          </nav>

          {/* Content */}
          <form onSubmit={handleSave} className="flex-1 space-y-5 overflow-y-auto p-5">
            {section === 'generation' && (
              <>
                <RatingRangeSelector
                  value={form}
                  onChange={(nextRange) => setForm((prev) => ({ ...prev, ...nextRange }))}
                  userRating={user?.rating}
                  handle={user?.handle}
                  preferredTags={form.preferredTags}
                  avoidedTags={form.avoidedTags}
                />
                <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-800 bg-[#0f172a] p-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-400">Daily Problems (1–8)</span>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      value={form.dailyCount}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          dailyCount: Math.max(1, Math.min(8, Number(e.target.value) || 4)),
                        }))
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-400">Day Reset Time (Local)</span>
                    <input
                      type="time"
                      value={form.resetTime}
                      onChange={(e) => setForm((p) => ({ ...p, resetTime: e.target.value || '00:00' }))}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-400">Weekday Count (optional)</span>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      placeholder="Same as daily"
                      value={form.weekdayCount}
                      onChange={(e) => setForm((p) => ({ ...p, weekdayCount: e.target.value }))}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-400">Weekend Count (optional)</span>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      placeholder="Same as daily"
                      value={form.weekendCount}
                      onChange={(e) => setForm((p) => ({ ...p, weekendCount: e.target.value }))}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
                    />
                  </label>
                </div>
                <div className="space-y-4 rounded-xl border border-slate-800 bg-[#0f172a] p-4">
                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2.5">
                    <div>
                      <span className="block text-xs font-medium text-slate-200">
                        Hide problem tags by default
                      </span>
                      <span className="block text-[11px] text-slate-400">
                        Practice without hints (+10% XP bonus when solved).
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={form.hideTags}
                      onChange={(e) => setForm((p) => ({ ...p, hideTags: e.target.checked }))}
                      className="h-4 w-4 rounded border-slate-600 bg-slate-800 text-sky-500"
                    />
                  </label>
                  <TagPicker
                    label="Preferred Tags"
                    availableTags={availableTags}
                    selectedTags={form.preferredTags}
                    onChange={(preferredTags) => setForm((p) => ({ ...p, preferredTags }))}
                    accent="sky"
                  />
                  <TagPicker
                    label="Tags to Avoid"
                    availableTags={availableTags}
                    selectedTags={form.avoidedTags}
                    onChange={(avoidedTags) => setForm((p) => ({ ...p, avoidedTags }))}
                    accent="rose"
                  />
                </div>
              </>
            )}

            {section === 'rewards' && (
              <div className="space-y-4 rounded-xl border border-slate-800 bg-[#0f172a] p-4">
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2.5">
                  <div>
                    <span className="block text-xs font-medium text-slate-200">Auto-use streak freeze</span>
                    <span className="block text-[11px] text-slate-400">
                      Automatically consume a freeze if a day ends with 0 solved problems.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.autoUseFreeze}
                    onChange={(e) => setForm((p) => ({ ...p, autoUseFreeze: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-600 bg-slate-800 text-sky-500"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs text-slate-400">Weekly Goal (complete days/week, 1–7)</span>
                  <input
                    type="number"
                    min={1}
                    max={7}
                    value={form.weeklyGoal}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        weeklyGoal: Math.max(1, Math.min(7, Number(e.target.value) || 5)),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs text-slate-400">Auto-Revisit Slow Threshold (minutes)</span>
                  <input
                    type="number"
                    min={5}
                    max={600}
                    value={form.revisitSlowMinutes}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        revisitSlowMinutes: Math.max(5, Math.min(600, Number(e.target.value) || 60)),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                  />
                </label>
              </div>
            )}

            {section === 'notifications' && (
              <div className="space-y-4 rounded-xl border border-slate-800 bg-[#0f172a] p-4">
                <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2.5">
                  <div>
                    <span className="block text-xs font-medium text-slate-200">Enable Browser Notifications</span>
                    <span className="block text-[11px] text-slate-400">
                      Permission status: <strong>{notifPerm}</strong> (active while app is open)
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.notificationPrefs.enabled}
                    onChange={(e) => handleToggleNotifications(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-600 bg-slate-800 text-sky-500"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-400">Daily Reminder Time</span>
                    <input
                      type="time"
                      value={form.notificationPrefs.reminderTime}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          notificationPrefs: { ...p.notificationPrefs, reminderTime: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-400">Quiet Hours Start</span>
                    <input
                      type="time"
                      value={form.notificationPrefs.quietStart}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          notificationPrefs: { ...p.notificationPrefs, quietStart: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-400">Quiet Hours End</span>
                    <input
                      type="time"
                      value={form.notificationPrefs.quietEnd}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          notificationPrefs: { ...p.notificationPrefs, quietEnd: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                    />
                  </label>
                </div>

                {[
                  { key: 'streakRiskAlert', label: 'Streak at risk alert (3h before reset with 0 solved)' },
                  { key: 'freezeUsedAlert', label: 'Notify when a streak freeze is auto-used' },
                  { key: 'contestReminder', label: 'Contest reminders (1h before starred contests)' },
                ].map((item) => (
                  <label key={item.key} className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
                    <span>{item.label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(form.notificationPrefs[item.key])}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          notificationPrefs: { ...p.notificationPrefs, [item.key]: e.target.checked },
                        }))
                      }
                      className="h-4 w-4 rounded border-slate-600 bg-slate-800 text-sky-500"
                    />
                  </label>
                ))}
              </div>
            )}

            {section === 'appearance' && (
              <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0f172a] p-4">
                <p className="text-xs font-semibold text-slate-200">Theme</p>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleThemeChange('dark')}
                    className={`flex items-center justify-center gap-2 rounded-xl border p-3 text-xs font-semibold transition ${
                      theme === 'dark'
                        ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    <Moon className="h-4 w-4" /> Dark Mode
                  </button>
                  <button
                    type="button"
                    onClick={() => handleThemeChange('light')}
                    className={`flex items-center justify-center gap-2 rounded-xl border p-3 text-xs font-semibold transition ${
                      theme === 'light'
                        ? 'border-sky-400 bg-sky-500/20 text-sky-600'
                        : 'border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    <Sun className="h-4 w-4" /> Light Mode
                  </button>
                </div>
              </div>
            )}

            {section === 'profile' && (
              <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0f172a] p-4 text-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-white">{user?.handle}</p>
                    <p className="text-slate-400">
                      Rating: {user?.rating ?? 'Unrated'} · Max: {user?.maxRating ?? '—'}
                    </p>
                  </div>
                  {onSwitchHandle && (
                    <button
                      type="button"
                      onClick={onSwitchHandle}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-200 hover:border-sky-500"
                    >
                      Switch Handle
                    </button>
                  )}
                </div>
              </div>
            )}

            {section === 'data' && (
              <div className="space-y-4">
                <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0f172a] p-4 text-xs">
                  <p className="font-semibold text-slate-200">Backup & Restore</p>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={api.getJsonExportUrl()}
                      download
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-medium text-slate-200 hover:border-sky-500"
                    >
                      <Download className="h-3.5 w-3.5 text-sky-400" /> Export JSON Backup
                    </a>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-medium text-slate-200 hover:border-emerald-500">
                      <Upload className="h-3.5 w-3.5 text-emerald-400" /> Import JSON Backup
                      <input type="file" accept="application/json" onChange={handleImportFile} className="hidden" />
                    </label>
                  </div>

                  <div className="border-t border-slate-800 pt-3">
                    <p className="mb-2 flex items-center gap-1.5 font-semibold text-rose-300">
                      <AlertTriangle className="h-3.5 w-3.5" /> Danger Zone
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleResetProgress}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 font-semibold text-rose-200 hover:bg-rose-500/25"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {resetStep === 0
                          ? 'Reset Progress'
                          : resetStep === 1
                          ? 'Click again to confirm'
                          : 'FINAL CONFIRM: Wipe all progress'}
                      </button>
                      {resetStep > 0 && (
                        <button
                          type="button"
                          onClick={() => setResetStep(0)}
                          className="text-slate-400 hover:text-white"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Rating Range History */}
                <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-4 text-xs">
                  <p className="mb-2 flex items-center gap-1.5 font-semibold text-slate-200">
                    <History className="h-3.5 w-3.5 text-sky-400" /> Rating Range History
                  </p>
                  {rangeHistory.length === 0 ? (
                    <p className="text-slate-500">No range changes recorded yet.</p>
                  ) : (
                    <div className="max-h-40 space-y-1.5 overflow-y-auto">
                      {rangeHistory.map((h) => (
                        <div
                          key={h.id}
                          className="flex items-center justify-between rounded border border-slate-800 bg-slate-900/60 px-2.5 py-1.5"
                        >
                          <span className="font-mono text-slate-200">
                            {h.minRating}–{h.maxRating} ({h.mode})
                          </span>
                          <span className="text-slate-400">
                            {h.reason} · {new Date(h.createdAt.replace(' ', 'T') + 'Z').toLocaleDateString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {dataMessage && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                {dataMessage}
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save Settings
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
