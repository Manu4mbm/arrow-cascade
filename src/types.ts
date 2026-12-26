export type Direction = 'up' | 'down' | 'left' | 'right';

export interface Cell {
  x: number;
  y: number;
}

export interface ArrowData {
  id: string;
  /** Ordered from tail (index 0) to head (last index). Minimum length 2. */
  cells: Cell[];
  /** Exit direction derived from (head - neck). */
  dir: Direction;
  /** Palette slot (0..4) for subtle visual distinction & colorblind accents. */
  tone: number;
  /** True when the arrow has been cleared from the board. */
  cleared?: boolean;
}

export type MaskShape =
  | 'square'
  | 'rounded'
  | 'diamond'
  | 'cross'
  | 'frame'
  | 'heart'
  | 'arch'
  | 'hourglass';

export interface LevelSpec {
  id: number;
  seed: string;
  label: string;
  isDaily: boolean;
  isMaster: boolean;
  width: number;
  height: number;
  mask: MaskShape;
  minLen: number;
  maxLen: number;
  turnChance: number;
  targetFill: number;
  attempts: number;
}

export interface LevelData {
  spec: LevelSpec;
  /** Active grid mask indexed as activeMask[y][x]. */
  activeMask: boolean[][];
  activeCellCount: number;
  arrows: ArrowData[];
  peelDepth: number;
  firstWaveCount: number;
  totalLockedInitially: number;
}

export interface ClearCheck {
  clear: boolean;
  blockerId: string | null;
  blockerCell: Cell | null;
  rayCells: Cell[];
}

export type GameMode = 'classic' | 'daily';

export type ScreenState = 'home' | 'playing';

export type ModalType =
  | 'none'
  | 'complete'
  | 'failed'
  | 'settings'
  | 'stats'
  | 'levels';

export type ThemeName = 'paper' | 'slate';

export interface GameSettings {
  sound: boolean;
  haptics: boolean;
  theme: ThemeName;
  aimGuide: boolean;
  colorblind: boolean;
}

export interface DailyRecord {
  dateKey: string;
  dayNumber: number;
  cleared: boolean;
  timeMs: number;
  heartsLeft: number;
  hintsUsed: number;
  maxCascade: number;
  arrowCount: number;
  history: Array<'ok' | 'cascade' | 'miss'>;
}

export interface PersistedProgress {
  currentLevel: number;
  highestUnlocked: number;
  totalClearedArrows: number;
  totalLevelsWon: number;
  totalScore: number;
  bestCascade: number;
  levelStars: Record<number, number>;
  dailyRecords: Record<string, DailyRecord>;
  currentStreak: number;
  bestStreak: number;
  lastDailyWon: string | null;
  settings: GameSettings;
  /** Best score and fastest clear per classic level. */
  levelBest: Record<number, LevelBest>;
}

export interface LevelBest {
  score: number;
  timeMs: number;
}

export interface WinSummary {
  arrowPoints: number;
  heartBonus: number;
  speedBonus: number;
  total: number;
  underPar: boolean;
  newBestScore: boolean;
  newBestTime: boolean;
  stars: number;
}

export interface MoveRecord {
  arrowId: string;
  scoreDelta: number;
  prevCombo: number;
}

export interface ActiveRun {
  mode: GameMode;
  level: LevelData;
  hearts: number;
  maxHearts: number;
  score: number;
  combo: number;
  maxCombo: number;
  hintsUsed: number;
  mistakes: number;
  startedAt: number;
  elapsedMs: number;
  /** Target clear time; finishing under it earns a speed bonus. */
  parMs: number;
  /** performance.now() of the last timer tick while running, or 0 when paused. */
  lastTickAt: number;
  win: WinSummary | null;
  lastClearAt: number;
  clearedIds: string[];
  hintArrowId: string | null;
  undoStack: MoveRecord[];
  tapHistory: Array<'ok' | 'cascade' | 'miss'>;
  revivedOnce: boolean;
}
