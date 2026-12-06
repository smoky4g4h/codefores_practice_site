import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Loader2,
  Search,
  UserCheck,
} from 'lucide-react';
import { api } from '../api/client';
import { formatCfRank, getRankStyle } from '../utils/cfRanks';
import RatingRangeSelector from './RatingRangeSelector';
import TagPicker from './TagPicker';

export default function OnboardingView({ savedUsers = [], onComplete, onCancel }) {
  const [handleInput, setHandleInput] = useState('');
  const [validating, setValidating] = useState(false);
  const [validateError, setValidateError] = useState('');
  const [verifiedUser, setVerifiedUser] = useState(null);

  const [rangeState, setRangeState] = useState({
    ratingMode: 'manual',
    minRating: 1000,
    maxRating: 1400,
    offsetMin: 100,
    offsetMax: 200,
  });

  const [dailyCount, setDailyCount] = useState(4);
  const [weekdayCount, setWeekdayCount] = useState('');
  const [weekendCount, setWeekendCount] = useState('');
  const [preferredTags, setPreferredTags] = useState([]);
  const [avoidedTags, setAvoidedTags] = useState([]);
  const [resetTime, setResetTime] = useState('00:00');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [availableTags, setAvailableTags] = useState([]);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    api
      .getTags()
      .then((res) => setAvailableTags(res.tags || []))
      .catch(() => {});
  }, []);

  const handleValidate = async (targetHandle) => {
    const clean = (targetHandle ?? handleInput).trim();
    if (!clean) {
      setValidateError('Enter your Codeforces handle first.');
      return;
    }
    setValidating(true);
    setValidateError('');
    try {
      const res = await api.validateHandle(clean);
      setVerifiedUser(res.user);
      setHandleInput(res.user.handle);
      // Suggest a sensible initial manual range near their rating if rated
      if (typeof res.user.rating === 'number') {
        const base = Math.max(800, Math.min(3300, Math.round(res.user.rating / 100) * 100));
        setRangeState((prev) => ({
          ...prev,
          minRating: base,
          maxRating: Math.min(3500, base + 200),
        }));
      }
    } catch (err) {
      setVerifiedUser(null);
      setValidateError(err.message);
    } finally {
      setValidating(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const clean = handleInput.trim();
    if (!clean) {
      setSubmitError('Please enter your Codeforces handle.');
      return;
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      const res = await api.onboardUser(clean, {
        ...rangeState,
        dailyCount,
        weekdayCount: weekdayCount === '' ? null : Number(weekdayCount),
        weekendCount: weekendCount === '' ? null : Number(weekendCount),
        preferredTags,
        avoidedTags,
        resetTime,
      });
      onComplete(res);
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickSwitch = async (handle) => {
    setSubmitting(true);
    setSubmitError('');
    try {
      const res = await api.onboardUser(handle, {});
      onComplete(res);
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const rankStyle = verifiedUser ? getRankStyle(verifiedUser.rating ?? verifiedUser.rank) : null;

  return (
    <div className="min-h-screen bg-[#0b1120] px-4 py-10 sm:py-14">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/15 text-sky-400">
              <Code2 className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white">CF Daily</h1>
              <p className="text-xs text-slate-400">
                Daily Codeforces practice tailored to your exact rating window
              </p>
            </div>
          </div>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
            >
              Back to Dashboard
            </button>
          )}
        </div>

        {savedUsers.length > 0 && (
          <div className="rounded-xl border border-slate-800 bg-[#111a2e] p-4">
            <p className="mb-2.5 text-xs font-medium text-slate-400">Saved Accounts (Quick Switch)</p>
            <div className="flex flex-wrap gap-2">
              {savedUsers.map((u) => {
                const rs = getRankStyle(u.rating ?? u.rank);
                return (
                  <button
                    key={u.id}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleQuickSwitch(u.handle)}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-sky-500"
                  >
                    <UserCheck className="h-3.5 w-3.5 text-sky-400" />
                    <span style={{ color: rs.color }}>{u.handle}</span>
                    {typeof u.rating === 'number' && (
                      <span className="text-slate-400">({u.rating})</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-2xl border border-slate-800 bg-[#111a2e] p-5 sm:p-7 shadow-xl"
        >
          {/* Step 1: Handle */}
          <div className="space-y-3">
            <label className="block text-sm font-semibold text-slate-100">
              Codeforces Handle
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={handleInput}
                onChange={(e) => {
                  setHandleInput(e.target.value);
                  setValidateError('');
                }}
                placeholder="e.g. tourist, Benq, or your handle"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleValidate()}
                disabled={validating || !handleInput.trim()}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-100 transition hover:bg-slate-700 disabled:opacity-50"
              >
                {validating ? (
                  <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
                ) : (
                  <Search className="h-4 w-4 text-sky-400" />
                )}
                Verify
              </button>
            </div>

            {validateError && (
              <p className="text-xs text-rose-400">{validateError}</p>
            )}

            {verifiedUser && rankStyle && (
              <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                <div className="flex items-center gap-3">
                  {verifiedUser.avatar && (
                    <img
                      src={verifiedUser.avatar}
                      alt={verifiedUser.handle}
                      className="h-10 w-10 rounded-lg border border-slate-700 object-cover"
                    />
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold" style={{ color: rankStyle.color }}>
                        {verifiedUser.handle}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${rankStyle.bg} ${rankStyle.border} ${rankStyle.text}`}
                      >
                        {formatCfRank(verifiedUser.rank)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      Rating:{' '}
                      <strong className="text-slate-200">
                        {verifiedUser.rating ?? 'Unrated'}
                      </strong>{' '}
                      · Max:{' '}
                      <strong className="text-slate-200">
                        {verifiedUser.maxRating ?? '—'}
                      </strong>
                    </p>
                  </div>
                </div>
                <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              </div>
            )}
          </div>

          {/* Step 2: Rating Range Selector */}
          <RatingRangeSelector
            value={rangeState}
            onChange={setRangeState}
            userRating={verifiedUser?.rating}
            handle={verifiedUser?.handle}
            preferredTags={preferredTags}
            avoidedTags={avoidedTags}
          />

          {/* Step 3: Practice Preferences */}
          <div className="rounded-xl border border-slate-800 bg-[#0f172a]">
            <button
              type="button"
              onClick={() => setShowAdvanced((s) => !s)}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-slate-200"
            >
              <span>Practice Preferences (Daily count, Tags, Reset time)</span>
              {showAdvanced ? (
                <ChevronUp className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {showAdvanced && (
              <div className="space-y-4 border-t border-slate-800 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-400">
                      Daily Problems (1–8)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      value={dailyCount}
                      onChange={(e) =>
                        setDailyCount(Math.max(1, Math.min(8, Number(e.target.value) || 4)))
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-400">
                      Day Reset Time (Local)
                    </span>
                    <input
                      type="time"
                      value={resetTime}
                      onChange={(e) => setResetTime(e.target.value || '00:00')}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-400">
                      Weekday Count (optional)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      placeholder="Same as daily"
                      value={weekdayCount}
                      onChange={(e) => setWeekdayCount(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-400">
                      Weekend Count (optional)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      placeholder="Same as daily"
                      value={weekendCount}
                      onChange={(e) => setWeekendCount(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
                    />
                  </label>
                </div>

                <TagPicker
                  label="Preferred Tags (optional)"
                  availableTags={availableTags}
                  selectedTags={preferredTags}
                  onChange={setPreferredTags}
                  accent="sky"
                />

                <TagPicker
                  label="Tags to Avoid (optional)"
                  availableTags={availableTags}
                  selectedTags={avoidedTags}
                  onChange={setAvoidedTags}
                  accent="rose"
                />
              </div>
            )}
          </div>

          {submitError && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
              {submitError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !handleInput.trim()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Connecting Codeforces Account...
              </>
            ) : (
              <>
                Save & Open Dashboard
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
