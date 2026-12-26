import { getPreviousUtcKey } from './rng';
import type { DailyRecord, GameSettings, LevelBest, PersistedProgress } from './types';

const STORAGE_KEY = 'arrow_cascade_v1';

const DEFAULT_SETTINGS: GameSettings = {
  sound: true,
  haptics: true,
  theme: 'paper',
  aimGuide: false,
  colorblind: false,
};

export function createDefaultProgress(): PersistedProgress {
  return {
    currentLevel: 1,
    highestUnlocked: 1,
    totalClearedArrows: 0,
    totalLevelsWon: 0,
    totalScore: 0,
    bestCascade: 1,
    levelStars: {},
    dailyRecords: {},
    currentStreak: 0,
    bestStreak: 0,
    lastDailyWon: null,
    settings: { ...DEFAULT_SETTINGS },
    levelBest: {},
  };
}

export function loadProgress(): PersistedProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProgress();
    const parsed = JSON.parse(raw) as Partial<PersistedProgress>;
    return {
      ...createDefaultProgress(),
      ...parsed,
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings ?? {}),
      },
      levelStars: parsed.levelStars ?? {},
      dailyRecords: parsed.dailyRecords ?? {},
      levelBest: parsed.levelBest ?? {},
    };
  } catch {
    return createDefaultProgress();
  }
}

export function saveProgress(progress: PersistedProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore quota errors in restricted webviews.
  }
}

export function recordClassicWin(
  progress: PersistedProgress,
  levelId: number,
  stars: number,
  scoreDelta: number,
  arrowsCleared: number,
  maxCascade: number,
  timeMs: number,
): PersistedProgress {
  const prevStars = progress.levelStars[levelId] ?? 0;
  const nextHighest = Math.max(progress.highestUnlocked, levelId + 1);
  const prevBest: LevelBest | undefined = progress.levelBest[levelId];
  const best: LevelBest = {
    score: Math.max(prevBest?.score ?? 0, scoreDelta),
    timeMs: prevBest ? Math.min(prevBest.timeMs, timeMs) : timeMs,
  };
  return {
    ...progress,
    // Replaying an older level must not pull the player back down the ladder.
    currentLevel: Math.max(progress.currentLevel, levelId + 1),
    levelBest: { ...progress.levelBest, [levelId]: best },
    highestUnlocked: nextHighest,
    totalClearedArrows: progress.totalClearedArrows + arrowsCleared,
    totalLevelsWon: progress.totalLevelsWon + 1,
    totalScore: progress.totalScore + scoreDelta,
    bestCascade: Math.max(progress.bestCascade, maxCascade),
    levelStars: {
      ...progress.levelStars,
      [levelId]: Math.max(prevStars, stars),
    },
  };
}

export function recordDailyWin(
  progress: PersistedProgress,
  record: DailyRecord,
  scoreDelta: number,
): PersistedProgress {
  const alreadyWon = progress.dailyRecords[record.dateKey]?.cleared === true;
  let currentStreak = progress.currentStreak;
  let bestStreak = progress.bestStreak;
  let lastDailyWon = progress.lastDailyWon;

  if (!alreadyWon) {
    const yesterday = getPreviousUtcKey(record.dateKey);
    if (progress.lastDailyWon === yesterday) {
      currentStreak = progress.currentStreak + 1;
    } else if (progress.lastDailyWon !== record.dateKey) {
      currentStreak = 1;
    }
    bestStreak = Math.max(bestStreak, currentStreak);
    lastDailyWon = record.dateKey;
  }

  return {
    ...progress,
    totalClearedArrows: alreadyWon
      ? progress.totalClearedArrows
      : progress.totalClearedArrows + record.arrowCount,
    totalLevelsWon: alreadyWon
      ? progress.totalLevelsWon
      : progress.totalLevelsWon + 1,
    totalScore: alreadyWon ? progress.totalScore : progress.totalScore + scoreDelta,
    bestCascade: Math.max(progress.bestCascade, record.maxCascade),
    currentStreak,
    bestStreak,
    lastDailyWon,
    dailyRecords: {
      ...progress.dailyRecords,
      [record.dateKey]: alreadyWon
        ? progress.dailyRecords[record.dateKey]
        : record,
    },
  };
}

export function getActiveStreak(
  progress: PersistedProgress,
  todayKey: string,
): number {
  if (!progress.lastDailyWon) return 0;
  if (
    progress.lastDailyWon === todayKey ||
    progress.lastDailyWon === getPreviousUtcKey(todayKey)
  ) {
    return progress.currentStreak;
  }
  return 0;
}
