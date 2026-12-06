export const CF_RANK_TIERS = [
  { min: 3000, label: 'Legendary Grandmaster', color: '#ef4444', bg: 'bg-red-500/15', border: 'border-red-500/40', text: 'text-red-400' },
  { min: 2600, label: 'International Grandmaster', color: '#ef4444', bg: 'bg-red-500/15', border: 'border-red-500/40', text: 'text-red-400' },
  { min: 2400, label: 'Grandmaster', color: '#ef4444', bg: 'bg-red-500/15', border: 'border-red-500/40', text: 'text-red-400' },
  { min: 2300, label: 'International Master', color: '#f97316', bg: 'bg-orange-500/15', border: 'border-orange-500/40', text: 'text-orange-400' },
  { min: 2100, label: 'Master', color: '#f59e0b', bg: 'bg-amber-500/15', border: 'border-amber-500/40', text: 'text-amber-400' },
  { min: 1900, label: 'Candidate Master', color: '#a855f7', bg: 'bg-purple-500/15', border: 'border-purple-500/40', text: 'text-purple-400' },
  { min: 1600, label: 'Expert', color: '#3b82f6', bg: 'bg-blue-500/15', border: 'border-blue-500/40', text: 'text-blue-400' },
  { min: 1400, label: 'Specialist', color: '#2dd4bf', bg: 'bg-teal-500/15', border: 'border-teal-500/40', text: 'text-teal-300' },
  { min: 1200, label: 'Pupil', color: '#22c55e', bg: 'bg-green-500/15', border: 'border-green-500/40', text: 'text-green-400' },
  { min: 0, label: 'Newbie', color: '#94a3b8', bg: 'bg-slate-500/15', border: 'border-slate-500/40', text: 'text-slate-300' },
];

export function getRankStyle(ratingOrRank) {
  if (typeof ratingOrRank === 'number') {
    return CF_RANK_TIERS.find((t) => ratingOrRank >= t.min) || CF_RANK_TIERS[CF_RANK_TIERS.length - 1];
  }
  const normalized = String(ratingOrRank || '').toLowerCase();
  if (!normalized || normalized === 'unrated') {
    return { label: 'Unrated', color: '#94a3b8', bg: 'bg-slate-700/30', border: 'border-slate-600/40', text: 'text-slate-400' };
  }
  return (
    CF_RANK_TIERS.find((t) => normalized === t.label.toLowerCase()) ||
    CF_RANK_TIERS.find((t) => normalized.includes(t.label.toLowerCase())) ||
    CF_RANK_TIERS[CF_RANK_TIERS.length - 1]
  );
}

export function formatCfRank(rank) {
  if (!rank || rank === 'unrated') return 'Unrated';
  return rank
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}
