export const XP_CONFIG = {
  baseXpFromRating: (rating) => Math.round((Number(rating) || 800) / 10),
  tagsHiddenBonusPct: 0.10, // +10%
  firstTryBonusPct: 0.15,   // +15%
  fullDayFlatXp: 50,        // +50 XP flat
  revisitDoneFlatXp: 20,    // +20 XP once per problem on first revisit completion
  streakBonusPerDayPct: 0.02, // +2% per streak day
  streakBonusCapPct: 0.30,    // capped at +30%
};

export const LEVEL_TITLES = [
  { minLevel: 21, title: 'Grandmaster', color: '#ef4444' },
  { minLevel: 16, title: 'Master', color: '#f59e0b' },
  { minLevel: 12, title: 'Candidate Master', color: '#a855f7' },
  { minLevel: 8, title: 'Expert', color: '#3b82f6' },
  { minLevel: 5, title: 'Specialist', color: '#2dd4bf' },
  { minLevel: 3, title: 'Pupil', color: '#22c55e' },
  { minLevel: 1, title: 'Newbie', color: '#94a3b8' },
];

export function cumulativeXpForLevel(level) {
  if (level <= 1) return 0;
  return Math.round(100 * Math.pow(level - 1, 1.5));
}

export function getLevelInfo(totalXp = 0) {
  const xp = Math.max(0, Number(totalXp) || 0);
  let level = 1;
  while (cumulativeXpForLevel(level + 1) <= xp) {
    level++;
  }
  const currentLevelFloor = cumulativeXpForLevel(level);
  const nextLevelFloor = cumulativeXpForLevel(level + 1);
  const xpIntoLevel = xp - currentLevelFloor;
  const xpForNextLevel = nextLevelFloor - currentLevelFloor;
  const titleObj =
    LEVEL_TITLES.find((t) => level >= t.minLevel) || LEVEL_TITLES[LEVEL_TITLES.length - 1];

  return {
    xp,
    level,
    title: titleObj.title,
    titleColor: titleObj.color,
    xpIntoLevel,
    xpForNextLevel,
    progressPct: xpForNextLevel > 0 ? Math.min(100, Math.round((xpIntoLevel / xpForNextLevel) * 100)) : 100,
  };
}

export const GEM_CONFIG = {
  startingXp: 0,
  startingGems: 0,
  startingFreezes: 1,
  fullDayCompleteGems: 10,
  levelUpGems: 25,
  streakMilestoneDays: 7,
  streakMilestoneGems: 20,
  freezePriceGems: 50,
  maxFreezesInventory: 3,
};
