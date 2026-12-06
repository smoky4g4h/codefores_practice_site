import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TrendingUp } from 'lucide-react';
import { getRankStyle } from '../utils/cfRanks';

const TIER_LINES = [
  { value: 1200, color: '#22c55e', label: 'Pupil' },
  { value: 1400, color: '#2dd4bf', label: 'Specialist' },
  { value: 1600, color: '#3b82f6', label: 'Expert' },
  { value: 1900, color: '#a855f7', label: 'CM' },
  { value: 2100, color: '#f59e0b', label: 'Master' },
  { value: 2400, color: '#ef4444', label: 'GM' },
];

function CustomTooltip({ active, payload }) {
  if (!active || !payload || !payload.length) return null;
  const item = payload[0].payload;
  const delta = item.newRating - item.oldRating;
  const deltaStr = delta >= 0 ? `+${delta}` : `${delta}`;
  const rs = getRankStyle(item.newRating);

  return (
    <div className="max-w-xs rounded-xl border border-slate-700 bg-slate-950/95 p-3 shadow-xl backdrop-blur">
      <p className="text-xs font-semibold text-slate-100 line-clamp-2">{item.contestName}</p>
      <p className="mt-1 text-[11px] text-slate-400">{item.dateLabel}</p>
      <div className="mt-2 flex items-center gap-3 text-xs">
        <span>
          Rating:{' '}
          <strong style={{ color: rs.color }}>{item.newRating}</strong>
        </span>
        <span className={delta >= 0 ? 'font-semibold text-emerald-400' : 'font-semibold text-rose-400'}>
          {deltaStr}
        </span>
        <span className="text-slate-400">Rank #{item.rank}</span>
      </div>
    </div>
  );
}

export default function RatingChart({ ratingHistory = [], currentRating }) {
  if (!ratingHistory.length) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-[#111a2e] p-6">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <TrendingUp className="h-4 w-4 text-sky-400" />
          Rating History
        </div>
        <div className="mt-6 flex h-52 items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-900/40 text-center">
          <p className="max-w-sm text-xs text-slate-400">
            No rated contests found for this handle yet. Once you participate in a rated Codeforces round, your rating progression will appear here.
          </p>
        </div>
      </div>
    );
  }

  const data = ratingHistory.map((item) => {
    const d = new Date(item.ratingUpdateTimeSeconds * 1000);
    return {
      ...item,
      dateLabel: d.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }),
      shortDate: d.toLocaleDateString(undefined, {
        month: 'short',
        year: '2-digit',
      }),
    };
  });

  const ratings = data.map((d) => d.newRating);
  const minVal = Math.min(...ratings);
  const maxVal = Math.max(...ratings);
  const yMin = Math.max(0, Math.floor((minVal - 150) / 100) * 100);
  const yMax = Math.ceil((maxVal + 150) / 100) * 100;

  const strokeColor = getRankStyle(currentRating ?? maxVal).color;

  return (
    <div className="rounded-2xl border border-slate-800 bg-[#111a2e] p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-sky-400" />
          <h2 className="text-sm font-semibold text-slate-100">Rating Over Time</h2>
        </div>
        <span className="text-xs text-slate-400">
          {data.length} rated {data.length === 1 ? 'contest' : 'contests'}
        </span>
      </div>

      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id="cfRatingGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={strokeColor} stopOpacity={0.28} />
                <stop offset="95%" stopColor={strokeColor} stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis
              dataKey="shortDate"
              tick={{ fill: '#94a3b8', fontSize: 11 }}
              axisLine={{ stroke: '#334155' }}
              tickLine={false}
              minTickGap={28}
            />
            <YAxis
              domain={[yMin, yMax]}
              tick={{ fill: '#94a3b8', fontSize: 11 }}
              axisLine={{ stroke: '#334155' }}
              tickLine={false}
            />
            <Tooltip content={<CustomTooltip />} />
            {TIER_LINES.filter((t) => t.value >= yMin && t.value <= yMax).map((tier) => (
              <ReferenceLine
                key={tier.value}
                y={tier.value}
                stroke={tier.color}
                strokeDasharray="4 4"
                strokeOpacity={0.35}
              />
            ))}
            <Area
              type="monotone"
              dataKey="newRating"
              stroke={strokeColor}
              strokeWidth={2.2}
              fill="url(#cfRatingGrad)"
              dot={{ r: data.length > 40 ? 0 : 3, fill: strokeColor, strokeWidth: 0 }}
              activeDot={{ r: 5, stroke: '#0f172a', strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
