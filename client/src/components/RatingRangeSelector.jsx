import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, SlidersHorizontal, Sparkles } from 'lucide-react';
import { api } from '../api/client';

const MIN_RATING = 800;
const MAX_RATING = 3500;
const STEP = 100;

const PRESETS = [
  { label: '800–1000', min: 800, max: 1000 },
  { label: '1000–1200', min: 1000, max: 1200 },
  { label: '1200–1400', min: 1200, max: 1400 },
  { label: '1400–1600', min: 1400, max: 1600 },
  { label: '1600–1800', min: 1600, max: 1800 },
  { label: '1800–2000', min: 1800, max: 2000 },
];

function clampRating(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return MIN_RATING;
  const rounded = Math.round(num / STEP) * STEP;
  return Math.max(MIN_RATING, Math.min(MAX_RATING, rounded));
}

export default function RatingRangeSelector({
  value,
  onChange,
  userRating,
  handle,
  preferredTags = [],
  avoidedTags = [],
}) {
  const isRated = typeof userRating === 'number';
  const mode = value.ratingMode || 'manual';
  const minRating = clampRating(value.minRating ?? 1000);
  const maxRating = clampRating(value.maxRating ?? 1400);
  const offsetMin = value.offsetMin ?? 100;
  const offsetMax = value.offsetMax ?? 200;

  const effectiveMin =
    mode === 'auto' && isRated ? clampRating(userRating + offsetMin) : minRating;
  const effectiveMax =
    mode === 'auto' && isRated
      ? Math.max(effectiveMin, clampRating(userRating + offsetMax))
      : maxRating;

  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setPreviewLoading(true);
      setPreviewError('');
      try {
        const res = await api.getProblemPreview({
          minRating: effectiveMin,
          maxRating: effectiveMax,
          handle,
          preferredTags,
          avoidedTags,
        });
        if (!cancelled) setPreview(res);
      } catch (err) {
        if (!cancelled) setPreviewError(err.message);
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [effectiveMin, effectiveMax, handle, preferredTags, avoidedTags]);

  const activePreset = PRESETS.find((p) => p.min === minRating && p.max === maxRating);

  const handleModeChange = (nextMode) => {
    if (nextMode === 'auto' && !isRated) return;
    onChange({ ...value, ratingMode: nextMode });
  };

  const updateManualRange = (nextMin, nextMax) => {
    const cMin = clampRating(nextMin);
    const cMax = clampRating(nextMax);
    onChange({
      ...value,
      ratingMode: 'manual',
      minRating: Math.min(cMin, cMax),
      maxRating: Math.max(cMin, cMax),
    });
  };

  const leftPct = ((minRating - MIN_RATING) / (MAX_RATING - MIN_RATING)) * 100;
  const rightPct = ((maxRating - MIN_RATING) / (MAX_RATING - MIN_RATING)) * 100;

  return (
    <div className="space-y-4 rounded-xl border border-slate-800 bg-[#0f172a] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">Problem Rating Range</h3>
          <p className="text-xs text-slate-400">
            Choose the difficulty window (800–3500, step 100) for your daily problems.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900/90 p-1">
          <button
            type="button"
            onClick={() => handleModeChange('manual')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              mode === 'manual'
                ? 'bg-sky-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Manual
          </button>
          <button
            type="button"
            onClick={() => handleModeChange('auto')}
            disabled={!isRated}
            title={!isRated ? 'Auto mode requires a rated Codeforces account' : 'Track your current rating + offsets'}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              mode === 'auto'
                ? 'bg-sky-500 text-slate-950 shadow-sm'
                : isRated
                ? 'text-slate-300 hover:text-white'
                : 'cursor-not-allowed text-slate-600'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Auto
          </button>
        </div>
      </div>

      {!isRated && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <span>
            This handle is currently <strong>unrated</strong>, so Auto mode is unavailable. Using{' '}
            <strong>Manual</strong> mode — pick a starting range below.
          </span>
        </div>
      )}

      {mode === 'manual' ? (
        <div className="space-y-4">
          {/* Quick Presets */}
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((preset) => {
              const isSelected = activePreset?.label === preset.label;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => updateManualRange(preset.min, preset.max)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                    isSelected
                      ? 'border-sky-400 bg-sky-500/20 text-sky-300'
                      : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
            <span
              className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                !activePreset
                  ? 'border-sky-400 bg-sky-500/20 text-sky-300'
                  : 'border-slate-800 bg-slate-900/40 text-slate-500'
              }`}
            >
              Custom
            </span>
          </div>

          {/* Dual-handle slider */}
          <div className="pt-2">
            <div className="relative h-6 flex items-center">
              <div className="h-1.5 w-full rounded-full bg-slate-800" />
              <div
                className="absolute h-1.5 rounded-full bg-sky-500"
                style={{ left: `${leftPct}%`, right: `${100 - rightPct}%` }}
              />
              <input
                type="range"
                min={MIN_RATING}
                max={MAX_RATING}
                step={STEP}
                value={minRating}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  onChange({
                    ...value,
                    ratingMode: 'manual',
                    minRating: Math.min(next, maxRating),
                  });
                }}
                aria-label="Minimum rating slider"
                className="dual-range-input absolute inset-0 w-full z-10"
              />
              <input
                type="range"
                min={MIN_RATING}
                max={MAX_RATING}
                step={STEP}
                value={maxRating}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  onChange({
                    ...value,
                    ratingMode: 'manual',
                    maxRating: Math.max(next, minRating),
                  });
                }}
                aria-label="Maximum rating slider"
                className="dual-range-input absolute inset-0 w-full z-20"
              />
            </div>
            <div className="mt-1 flex justify-between text-[11px] text-slate-500">
              <span>800</span>
              <span>1400</span>
              <span>2100</span>
              <span>2800</span>
              <span>3500</span>
            </div>
          </div>

          {/* Number inputs */}
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-xs text-slate-400">Min Rating</span>
              <input
                type="number"
                min={MIN_RATING}
                max={maxRating}
                step={STEP}
                value={minRating}
                onChange={(e) => {
                  const next = clampRating(e.target.value);
                  onChange({
                    ...value,
                    ratingMode: 'manual',
                    minRating: Math.min(next, maxRating),
                  });
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-medium text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-slate-400">Max Rating</span>
              <input
                type="number"
                min={minRating}
                max={MAX_RATING}
                step={STEP}
                value={maxRating}
                onChange={(e) => {
                  const next = clampRating(e.target.value);
                  onChange({
                    ...value,
                    ratingMode: 'manual',
                    maxRating: Math.max(next, minRating),
                  });
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-medium text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </label>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-slate-300">
            Range automatically tracks your current rating (
            <span className="font-semibold text-sky-300">{userRating}</span>) + offsets:
          </p>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-xs text-slate-400">Offset Min</span>
              <input
                type="number"
                step={100}
                min={-1000}
                max={offsetMax}
                value={offsetMin}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  onChange({ ...value, offsetMin: Math.min(next, offsetMax) });
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-medium text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-slate-400">Offset Max</span>
              <input
                type="number"
                step={100}
                min={offsetMin}
                max={1500}
                value={offsetMax}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  onChange({ ...value, offsetMax: Math.max(next, offsetMin) });
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-medium text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </label>
          </div>
          <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
            Effective range right now: <strong>{effectiveMin}–{effectiveMax}</strong>
          </div>
        </div>
      )}

      {/* Live Preview */}
      <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2.5 text-xs">
        {previewLoading ? (
          <span className="inline-flex items-center gap-2 text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
            Checking available problems in {effectiveMin}–{effectiveMax}...
          </span>
        ) : previewError ? (
          <span className="text-amber-300">{previewError}</span>
        ) : preview ? (
          <span className="inline-flex items-center gap-2 text-slate-200">
            {preview.availableCount >= 10 ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-amber-400" />
            )}
            <span>
              <strong className="text-white">{preview.availableCount.toLocaleString()}</strong>{' '}
              problems available in this range
              {handle ? ' (excluding solved/attempted)' : ''}
            </span>
          </span>
        ) : null}
        <span className="font-mono text-[11px] text-slate-400">
          {effectiveMin}–{effectiveMax}
        </span>
      </div>
    </div>
  );
}
