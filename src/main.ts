import './style.css';
import { sound } from './audio';
import {
  buildDailyShareText,
  buildOccupancy,
  checkArrowClear,
  findBestHintArrowId,
  findNewlyUnlockedIds,
  generateLevel,
  getClassicLevelSpec,
  getDailyLevelSpec,
} from './engine';
import {
  applyNativeTheme,
  hapticError,
  hapticLight,
  hapticMedium,
  hapticSuccess,
  initNativeShell,
  setHapticsEnabled,
  shareScoreText,
  showRewardedAd,
} from './native';
import { BoardRenderer } from './renderer';
import { formatShortDate, getDailyNumber, getTodayUtcKey } from './rng';
import {
  getActiveStreak,
  loadProgress,
  recordClassicWin,
  recordDailyWin,
  saveProgress,
} from './storage';
import type {
  ActiveRun,
  DailyRecord,
  GameMode,
  ModalType,
  PersistedProgress,
  ScreenState,
} from './types';

const MAX_HEARTS = 3;
const CASCADE_WINDOW_MS = 2800;

const ICONS = {
  flame: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.5 2.4c.3 2.5-.6 4.7-2.2 6.3-.3-.9-.5-1.8-.3-2.9C7.6 7.4 6 10.1 6 13.1 6 16.9 8.7 20 12.2 20c3.6 0 6.3-2.9 6.3-6.7 0-4.3-2.6-8.4-6-10.9Zm-.3 15.1c-1.8 0-3.1-1.3-3.1-3.1 0-1.1.5-2.1 1.4-2.8.1.9.4 1.5 1 2 .5-1.4 1.2-2.6 1.5-4.1 1.3 1.4 2.3 3.2 2.3 5 0 1.7-1.3 3-3.1 3Z"/></svg>`,
  home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4.5v-6h3v6H18a1 1 0 0 0 1-1V9.5"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>`,
  calendar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="m9 15 2 2 4-4"/></svg>`,
  grid: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></svg>`,
  chart: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M18 20V10M12 20V4M6 20v-6"/></svg>`,
  undo: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>`,
  hint: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.7.6 1 1.4 1 2.3h6c0-.9.3-1.7 1-2.3A7 7 0 0 0 12 2Z"/></svg>`,
  restart: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>`,
  heart: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35 10.55 20C5.4 15.36 2 12.27 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.77-3.4 6.86-8.55 11.54L12 21.35Z"/></svg>`,
  star: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 2.4 2.9 6.1 6.7.8-4.9 4.7 1.2 6.7-5.9-3.2-5.9 3.2 1.2-6.7-4.9-4.7 6.7-.8L12 2.4Z"/></svg>`,
  share: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>`,
  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`,
  play: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2Z"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5L20 7"/></svg>`,
  emblem: `<svg viewBox="0 0 128 128" fill="none">
    <path d="M24 88 L24 46 Q24 32 38 32 L78 32" stroke="var(--tone-1)" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>
    <polygon points="108,32 76,14 84,32 76,50" fill="var(--tone-1)"/>
    <path d="M46 96 L84 96 Q98 96 98 82 L98 72" stroke="var(--tone-2)" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
    <polygon points="98,46 80,76 98,68 116,76" fill="var(--tone-2)"/>
  </svg>`,
  theme: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>`,
} as const;

let progress: PersistedProgress = loadProgress();
let screen: ScreenState = 'home';
let modal: ModalType = 'none';
let run: ActiveRun | null = null;
let renderer: BoardRenderer | null = null;
let timerInterval: number | null = null;
let toastTimer: number | null = null;
let lastLostHeartIndex: number | null = null;

const appEl = document.getElementById('app')!;
let toastEl: HTMLElement | null = null;

function applyTheme(): void {
  const theme = progress.settings.theme;
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.getElementById('meta-theme-color');
  if (meta) meta.setAttribute('content', theme === 'slate' ? '#14191F' : '#F4F0E8');
  sound.enabled = progress.settings.sound;
  setHapticsEnabled(progress.settings.haptics);
  void applyNativeTheme(theme);
  renderer?.setPreferences(progress.settings.aimGuide, progress.settings.colorblind);
}

function showToast(msg: string): void {
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = msg;
  toastEl.classList.add('is-visible');
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl?.classList.remove('is-visible');
  }, 2100);
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = String(totalSec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function startTimer(): void {
  stopTimer();
  timerInterval = window.setInterval(() => {
    if (!run || screen !== 'playing' || modal !== 'none') return;
    run.elapsedMs += 1000;
    const el = document.getElementById('hud-timer');
    if (el) el.textContent = formatClock(run.elapsedMs);
  }, 1000);
}

function stopTimer(): void {
  if (timerInterval !== null) {
    window.clearInterval(timerInterval);
    timerInterval = null;
  }
}

function startLevel(mode: GameMode, levelId?: number): void {
  sound.unlock();
  const todayKey = getTodayUtcKey();
  const spec =
    mode === 'daily'
      ? getDailyLevelSpec(todayKey)
      : getClassicLevelSpec(levelId ?? progress.currentLevel);

  const levelData = generateLevel(spec);
  run = {
    mode,
    level: levelData,
    hearts: MAX_HEARTS,
    maxHearts: MAX_HEARTS,
    score: 0,
    combo: 0,
    maxCombo: 1,
    hintsUsed: 0,
    mistakes: 0,
    startedAt: Date.now(),
    elapsedMs: 0,
    lastClearAt: 0,
    clearedIds: [],
    hintArrowId: null,
    undoStack: [],
    tapHistory: [],
    revivedOnce: false,
  };

  modal = 'none';
  screen = 'playing';
  lastLostHeartIndex = null;
  renderScreen();
  startTimer();
}

function goHome(): void {
  stopTimer();
  renderer?.destroy();
  renderer = null;
  modal = 'none';
  screen = 'home';
  renderScreen();
}

function remainingArrowsCount(): number {
  if (!run) return 0;
  return run.level.arrows.filter((a) => !a.cleared).length;
}

function updateHud(): void {
  if (!run) return;
  const total = run.level.arrows.length;
  const cleared = run.clearedIds.length;
  const pct = total > 0 ? Math.round((cleared / total) * 100) : 0;

  const progressText = document.getElementById('hud-progress');
  if (progressText) progressText.textContent = `${cleared}/${total}`;

  const scoreText = document.getElementById('hud-score');
  if (scoreText) scoreText.textContent = String(run.score);

  const timerText = document.getElementById('hud-timer');
  if (timerText) timerText.textContent = formatClock(run.elapsedMs);

  const fill = document.getElementById('progress-fill');
  if (fill) fill.style.width = `${pct}%`;

  const comboEl = document.getElementById('combo-pill');
  if (comboEl) {
    if (run.combo >= 2) {
      comboEl.textContent = `×${run.combo} Cascade`;
      comboEl.classList.add('is-active');
      comboEl.classList.remove('pulse');
      void comboEl.offsetWidth;
      comboEl.classList.add('pulse');
    } else {
      comboEl.classList.remove('is-active', 'pulse');
    }
  }

  const heartsWrap = document.getElementById('hearts-row');
  if (heartsWrap) {
    heartsWrap.innerHTML = Array.from({ length: run.maxHearts }, (_, i) => {
      const filled = i < run!.hearts;
      const lostClass = lastLostHeartIndex === i ? ' is-lost' : '';
      return `<span class="heart-icon${filled ? '' : ' is-empty'}${lostClass}" aria-hidden="true">${ICONS.heart}</span>`;
    }).join('');
    heartsWrap.setAttribute(
      'aria-label',
      `${run.hearts} of ${run.maxHearts} hearts remaining`,
    );
  }
  lastLostHeartIndex = null;

  const undoBtn = document.getElementById('btn-undo') as HTMLButtonElement | null;
  if (undoBtn) undoBtn.disabled = run.undoStack.length === 0;

  const tipEl = document.getElementById('hint-caption');
  if (tipEl) {
    if (!run.level.spec.isDaily && run.level.spec.id === 1 && cleared === 0) {
      tipEl.textContent = 'Tap an arrow with a clear path to launch it';
    } else if (!run.level.spec.isDaily && run.level.spec.id === 1 && cleared < total) {
      tipEl.textContent = 'Chain clears quickly to build a Cascade bonus';
    } else {
      tipEl.textContent = '';
    }
  }
}

function handleArrowTap(arrowId: string): void {
  if (!run || modal !== 'none' || !renderer) return;
  const arrow = run.level.arrows.find((a) => a.id === arrowId);
  if (!arrow || arrow.cleared) return;

  const { width, height } = run.level.spec;
  const occ = buildOccupancy(run.level.arrows, width, height);
  const check = checkArrowClear(arrow, occ, width, height);

  if (check.clear) {
    const unlockedIds = findNewlyUnlockedIds(run.level.arrows, arrowId, width, height);
    const now = performance.now();
    const isFastChain = run.lastClearAt > 0 && now - run.lastClearAt <= CASCADE_WINDOW_MS;
    const prevCombo = run.combo;

    if (prevCombo === 0) {
      run.combo = unlockedIds.length > 0 ? 1 : 1;
    } else if (isFastChain || unlockedIds.length > 0) {
      run.combo = prevCombo + 1;
    } else {
      run.combo = 1;
    }

    run.maxCombo = Math.max(run.maxCombo, run.combo);
    run.lastClearAt = now;

    const scoreDelta = (100 + arrow.cells.length * 15) * run.combo + unlockedIds.length * 40;
    run.score += scoreDelta;
    arrow.cleared = true;
    run.clearedIds.push(arrowId);
    run.undoStack.push({ arrowId, scoreDelta, prevCombo });
    run.tapHistory.push(run.combo >= 2 || unlockedIds.length > 0 ? 'cascade' : 'ok');

    if (run.hintArrowId === arrowId) run.hintArrowId = null;

    sound.playClear(run.combo, unlockedIds.length);
    if (run.combo >= 2 || unlockedIds.length > 0) {
      hapticMedium();
    } else {
      hapticLight();
    }

    const doneNow = remainingArrowsCount() === 0;
    renderer.animateClear(arrowId, run.combo, scoreDelta, unlockedIds, () => {
      if (doneNow && run && modal === 'none') {
        handleWin();
      }
    });
    updateHud();
  } else {
    // Blocked move!
    lastLostHeartIndex = Math.max(0, run.hearts - 1);
    run.hearts = Math.max(0, run.hearts - 1);
    run.mistakes++;
    run.combo = 0;
    run.lastClearAt = 0;
    run.tapHistory.push('miss');

    sound.playBlocked();
    hapticError();
    renderer.animateBlocked(arrowId, check.blockerId, check.blockerCell);

    const boardCard = document.getElementById('board-card');
    if (boardCard) {
      boardCard.classList.remove('shake');
      void boardCard.offsetWidth;
      boardCard.classList.add('shake');
    }
    updateHud();

    if (run.hearts <= 0) {
      stopTimer();
      window.setTimeout(() => {
        if (!run || run.hearts > 0) return;
        sound.playFail();
        modal = 'failed';
        renderModal();
      }, 360);
    }
  }
}

function handleWin(): void {
  if (!run) return;
  stopTimer();
  sound.playWin();
  hapticSuccess();

  const stars = run.hearts >= 3 ? 3 : run.hearts === 2 ? 2 : 1;
  const heartBonus = run.hearts * 150;
  run.score += heartBonus;

  if (run.mode === 'daily') {
    const todayKey = getTodayUtcKey();
    const record: DailyRecord = {
      dateKey: todayKey,
      dayNumber: getDailyNumber(todayKey),
      cleared: true,
      timeMs: run.elapsedMs,
      heartsLeft: run.hearts,
      hintsUsed: run.hintsUsed,
      maxCascade: run.maxCombo,
      arrowCount: run.level.arrows.length,
      history: [...run.tapHistory],
    };
    progress = recordDailyWin(progress, record, run.score);
  } else {
    progress = recordClassicWin(
      progress,
      run.level.spec.id,
      stars,
      run.score,
      run.level.arrows.length,
      run.maxCombo,
    );
  }
  saveProgress(progress);
  modal = 'complete';
  renderModal();
}

function handleUndo(): void {
  if (!run || !renderer || run.undoStack.length === 0 || modal !== 'none') return;
  sound.unlock();
  const last = run.undoStack.pop()!;
  const arrow = run.level.arrows.find((a) => a.id === last.arrowId);
  if (!arrow) return;

  arrow.cleared = false;
  run.clearedIds = run.clearedIds.filter((id) => id !== last.arrowId);
  run.score = Math.max(0, run.score - last.scoreDelta);
  run.combo = last.prevCombo;
  run.lastClearAt = 0;
  run.hintArrowId = null;
  renderer.setHintArrow(null);
  renderer.restoreArrow(arrow);
  sound.playTap();
  hapticLight();
  updateHud();
}

async function handleHint(): Promise<void> {
  if (!run || !renderer || modal !== 'none') return;
  sound.unlock();
  const targetId = findBestHintArrowId(
    run.level.arrows,
    run.level.spec.width,
    run.level.spec.height,
  );
  if (!targetId) return;

  // First hint per puzzle is always free; subsequent hints route cleanly through the ad seam.
  if (run.hintsUsed >= 1) {
    const ok = await showRewardedAd('hint');
    if (!ok) {
      showToast('Hint unavailable right now');
      return;
    }
  }

  run.hintsUsed++;
  run.hintArrowId = targetId;
  renderer.setHintArrow(targetId);
  sound.playHint();
  hapticLight();
  showToast('Golden arrow is clear to exit');
}

async function handleRevive(): Promise<void> {
  if (!run || run.revivedOnce) return;
  const ok = await showRewardedAd('revive');
  if (!ok) {
    showToast('Could not restore heart');
    return;
  }
  run.revivedOnce = true;
  run.hearts = 1;
  modal = 'none';
  renderModal();
  updateHud();
  startTimer();
  hapticSuccess();
  sound.playHint();
  showToast('Heart restored — keep going!');
}

function renderScreen(): void {
  if (screen === 'home') {
    const todayKey = getTodayUtcKey();
    const dayNum = getDailyNumber(todayKey);
    const dailyDone = progress.dailyRecords[todayKey]?.cleared === true;
    const streak = getActiveStreak(progress, todayKey);
    const nextSpec = getClassicLevelSpec(progress.currentLevel);

    appEl.innerHTML = `
      <main class="home-screen">
        <header class="home-top">
          <div class="streak-chip" aria-label="Daily streak ${streak}">
            ${ICONS.flame}
            <span class="mono">${streak}</span>
            <span>streak</span>
          </div>
          <div class="home-top-actions">
            <button id="btn-home-theme" class="icon-btn" aria-label="Toggle theme">
              ${ICONS.theme}
            </button>
            <button id="btn-home-settings" class="icon-btn" aria-label="Settings">
              ${ICONS.gear}
            </button>
          </div>
        </header>

        <section class="home-hero">
          <div class="hero-emblem" aria-hidden="true">
            ${ICONS.emblem}
          </div>
          <h1 class="home-title">Arrow Cascade</h1>
          <p class="home-tagline">Tap arrows with a clear lane. Chain combos without a mistake.</p>
        </section>

        <section class="home-actions">
          <button id="btn-play-classic" class="btn-primary">
            ${ICONS.play}
            <span>Play ${nextSpec.label}</span>
            <span class="play-cta-meta mono">${nextSpec.width}×${nextSpec.height}</span>
          </button>

          <button id="btn-play-daily" class="daily-card${dailyDone ? ' is-done' : ''}">
            <div class="daily-card-left">
              <div class="daily-badge-icon">
                ${dailyDone ? ICONS.check : ICONS.calendar}
              </div>
              <div>
                <div class="daily-card-title">Daily Cascade #${dayNum}</div>
                <div class="daily-card-sub">${formatShortDate(todayKey)} · Global seed</div>
              </div>
            </div>
            <span class="daily-card-pill">${dailyDone ? 'Done' : 'Play'}</span>
          </button>

          <nav class="home-nav-row" aria-label="Game menu">
            <button id="btn-open-levels" class="mini-nav-btn">
              ${ICONS.grid}
              <span>Levels</span>
            </button>
            <button id="btn-open-stats" class="mini-nav-btn">
              ${ICONS.chart}
              <span>Stats</span>
            </button>
            <button id="btn-open-settings" class="mini-nav-btn">
              ${ICONS.gear}
              <span>Settings</span>
            </button>
          </nav>
        </section>
      </main>
    `;

    document.getElementById('btn-play-classic')?.addEventListener('click', () => {
      hapticLight();
      startLevel('classic', progress.currentLevel);
    });
    document.getElementById('btn-play-daily')?.addEventListener('click', () => {
      hapticLight();
      startLevel('daily');
    });
    document.getElementById('btn-home-theme')?.addEventListener('click', () => {
      progress.settings.theme = progress.settings.theme === 'paper' ? 'slate' : 'paper';
      saveProgress(progress);
      applyTheme();
      hapticLight();
    });
    document.getElementById('btn-home-settings')?.addEventListener('click', () => openModal('settings'));
    document.getElementById('btn-open-settings')?.addEventListener('click', () => openModal('settings'));
    document.getElementById('btn-open-levels')?.addEventListener('click', () => openModal('levels'));
    document.getElementById('btn-open-stats')?.addEventListener('click', () => openModal('stats'));
  } else if (run) {
    const spec = run.level.spec;
    appEl.innerHTML = `
      <main class="play-screen">
        <header class="hud-top">
          <button id="btn-hud-home" class="icon-btn" aria-label="Back to home">
            ${ICONS.home}
          </button>

          <div class="hud-center">
            <div class="hud-level-title">
              <span>${spec.isDaily ? `Daily #${spec.id}` : spec.label}</span>
              ${spec.isMaster ? '<span class="master-tag">Master</span>' : ''}
            </div>
            <div class="hud-metrics mono">
              <span id="hud-progress">0/${run.level.arrows.length}</span>
              <span>·</span>
              <span id="hud-timer">0:00</span>
              <span>·</span>
              <span id="hud-score">0</span>
            </div>
          </div>

          <div class="hud-right">
            <div id="hearts-row" class="hearts-row" aria-label="${run.hearts} hearts remaining"></div>
            <button id="btn-hud-settings" class="icon-btn" aria-label="Settings">
              ${ICONS.gear}
            </button>
          </div>
        </header>

        <section class="board-stage">
          <div class="progress-strip">
            <div class="progress-track">
              <div id="progress-fill" class="progress-fill"></div>
            </div>
            <div id="combo-pill" class="combo-pill mono">×2 Cascade</div>
          </div>

          <div id="board-card" class="board-card"></div>

          <div id="hint-caption" class="hint-caption"></div>
        </section>

        <footer class="hud-bottom">
          <button id="btn-undo" class="tool-btn" disabled aria-label="Undo last move">
            ${ICONS.undo}
            <span>Undo</span>
          </button>
          <button id="btn-hint" class="tool-btn is-hint-btn" aria-label="Show a hint">
            ${ICONS.hint}
            <span>Hint</span>
          </button>
          <button id="btn-restart" class="tool-btn" aria-label="Restart level">
            ${ICONS.restart}
            <span>Reset</span>
          </button>
        </footer>
      </main>
    `;

    const boardCard = document.getElementById('board-card')!;
    renderer?.destroy();
    renderer = new BoardRenderer(boardCard, {
      onArrowTap: handleArrowTap,
      onUnlockAudio: () => sound.unlock(),
    });
    renderer.setPreferences(progress.settings.aimGuide, progress.settings.colorblind);
    renderer.renderLevel(run.level);

    document.getElementById('btn-hud-home')?.addEventListener('click', () => {
      sound.playTap();
      hapticLight();
      goHome();
    });
    document.getElementById('btn-hud-settings')?.addEventListener('click', () => openModal('settings'));
    document.getElementById('btn-undo')?.addEventListener('click', handleUndo);
    document.getElementById('btn-hint')?.addEventListener('click', () => void handleHint());
    document.getElementById('btn-restart')?.addEventListener('click', () => {
      if (!run) return;
      sound.playTap();
      hapticLight();
      startLevel(run.mode, run.level.spec.id);
    });

    updateHud();
  }

  renderModal();
}

function openModal(next: ModalType): void {
  sound.unlock();
  sound.playTap();
  hapticLight();
  modal = next;
  renderModal();
}

function closeModal(): void {
  sound.playTap();
  modal = 'none';
  renderModal();
}

function renderModal(): void {
  const existing = document.getElementById('active-modal');
  if (existing) existing.remove();
  if (modal === 'none') return;

  const backdrop = document.createElement('div');
  backdrop.id = 'active-modal';
  backdrop.className = 'modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  if (modal === 'complete' && run) {
    const stars = run.hearts >= 3 ? 3 : run.hearts === 2 ? 2 : 1;
    const isDaily = run.mode === 'daily';
    const todayKey = getTodayUtcKey();
    const shareText = isDaily
      ? buildDailyShareText(
          run.level.spec.id,
          todayKey,
          run.level.arrows.length,
          run.hearts,
          run.maxHearts,
          run.hintsUsed,
          run.maxCombo,
          run.elapsedMs,
          run.tapHistory,
        )
      : '';

    backdrop.innerHTML = `
      <div class="modal-sheet">
        <div class="modal-head">
          <h2 class="modal-title">${isDaily ? `Daily #${run.level.spec.id} Cleared` : `${run.level.spec.label} Cleared`}</h2>
        </div>

        <div class="stars-row" aria-label="${stars} out of 3 stars">
          ${[0, 1, 2]
            .map(
              (i) =>
                `<span class="star-svg${i < stars ? ' is-earned' : ''}" style="animation-delay:${i * 90}ms">${ICONS.star}</span>`,
            )
            .join('')}
        </div>

        <div class="stat-grid">
          <div class="stat-box">
            <div class="stat-val mono">${run.score}</div>
            <div class="stat-label">Score</div>
          </div>
          <div class="stat-box">
            <div class="stat-val mono">${formatClock(run.elapsedMs)}</div>
            <div class="stat-label">Time</div>
          </div>
          <div class="stat-box">
            <div class="stat-val mono">×${Math.max(1, run.maxCombo)}</div>
            <div class="stat-label">Max Cascade</div>
          </div>
          <div class="stat-box">
            <div class="stat-val mono">${isDaily ? `${getActiveStreak(progress, todayKey)}🔥` : `${run.hearts}/${run.maxHearts}`}</div>
            <div class="stat-label">${isDaily ? 'Daily Streak' : 'Hearts Left'}</div>
          </div>
        </div>

        ${isDaily ? `<pre class="share-preview mono">${shareText}</pre>` : ''}

        <div class="modal-stack">
          ${
            isDaily
              ? `<button id="btn-share-daily" class="btn-primary">${ICONS.share}<span>Share Result</span></button>
                 <button id="btn-win-classic" class="btn-secondary">Play Classic Level ${progress.currentLevel}</button>`
              : `<button id="btn-next-level" class="btn-primary">${ICONS.play}<span>Next Level (${run.level.spec.id + 1})</span></button>
                 <button id="btn-replay-level" class="btn-secondary">Replay</button>`
          }
          <button id="btn-win-home" class="btn-secondary">Back to Home</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    document.getElementById('btn-share-daily')?.addEventListener('click', async () => {
      const result = await shareScoreText('Arrow Cascade Daily', shareText);
      if (result === 'copied') showToast('Score card copied to clipboard!');
      else if (result === 'shared') showToast('Shared!');
      else showToast('Copy failed — screenshot to share');
    });
    document.getElementById('btn-next-level')?.addEventListener('click', () => {
      hapticLight();
      startLevel('classic', run!.level.spec.id + 1);
    });
    document.getElementById('btn-win-classic')?.addEventListener('click', () => {
      hapticLight();
      startLevel('classic', progress.currentLevel);
    });
    document.getElementById('btn-replay-level')?.addEventListener('click', () => {
      hapticLight();
      startLevel(run!.mode, run!.level.spec.id);
    });
    document.getElementById('btn-win-home')?.addEventListener('click', goHome);
    return;
  }

  if (modal === 'failed' && run) {
    backdrop.innerHTML = `
      <div class="modal-sheet">
        <div class="modal-head">
          <h2 class="modal-title">Out of Hearts</h2>
        </div>
        <p style="margin:0 0 18px;color:var(--text-muted);font-size:0.95rem;line-height:1.45;">
          You cleared <strong class="mono">${run.clearedIds.length}/${run.level.arrows.length}</strong> arrows. Restore one heart to finish this board, or restart cleanly.
        </p>
        <div class="modal-stack">
          ${
            !run.revivedOnce
              ? `<button id="btn-revive" class="btn-primary">${ICONS.heart}<span>Continue (+1 Heart)</span></button>`
              : ''
          }
          <button id="btn-fail-retry" class="btn-secondary">${ICONS.restart}<span>Retry Level</span></button>
          <button id="btn-fail-home" class="btn-secondary">Back to Home</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    document.getElementById('btn-revive')?.addEventListener('click', () => void handleRevive());
    document.getElementById('btn-fail-retry')?.addEventListener('click', () => {
      startLevel(run!.mode, run!.level.spec.id);
    });
    document.getElementById('btn-fail-home')?.addEventListener('click', goHome);
    return;
  }

  if (modal === 'settings') {
    const s = progress.settings;
    backdrop.innerHTML = `
      <div class="modal-sheet">
        <div class="modal-head">
          <h2 class="modal-title">Settings</h2>
          <button id="btn-close-modal" class="icon-btn" aria-label="Close settings">${ICONS.close}</button>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-label">Sound Effects</div>
            <div class="setting-sub">Pentatonic chimes & knocks</div>
          </div>
          <button id="toggle-sound" class="toggle-switch" role="switch" aria-checked="${s.sound}"></button>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-label">Haptics</div>
            <div class="setting-sub">Tactile vibration on tap & clear</div>
          </div>
          <button id="toggle-haptics" class="toggle-switch" role="switch" aria-checked="${s.haptics}"></button>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-label">Midnight Slate Theme</div>
            <div class="setting-sub">Dark mode for low-light play</div>
          </div>
          <button id="toggle-theme" class="toggle-switch" role="switch" aria-checked="${s.theme === 'slate'}"></button>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-label">Aim Guide Line</div>
            <div class="setting-sub">Neutral dotted sightline on hover</div>
          </div>
          <button id="toggle-guide" class="toggle-switch" role="switch" aria-checked="${s.aimGuide}"></button>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-label">Colorblind Patterns</div>
            <div class="setting-sub">Distinct dashed markings per color</div>
          </div>
          <button id="toggle-cb" class="toggle-switch" role="switch" aria-checked="${s.colorblind}"></button>
        </div>

        <div class="version-foot mono">Arrow Cascade v1.0.0 · Offline-first</div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const bindToggle = (id: string, onFlip: () => void) => {
      document.getElementById(id)?.addEventListener('click', (e) => {
        const el = e.currentTarget as HTMLButtonElement;
        onFlip();
        saveProgress(progress);
        applyTheme();
        sound.playTap();
        hapticLight();
        el.setAttribute('aria-checked', String(el.getAttribute('aria-checked') !== 'true'));
      });
    };

    bindToggle('toggle-sound', () => {
      progress.settings.sound = !progress.settings.sound;
    });
    bindToggle('toggle-haptics', () => {
      progress.settings.haptics = !progress.settings.haptics;
    });
    bindToggle('toggle-theme', () => {
      progress.settings.theme = progress.settings.theme === 'paper' ? 'slate' : 'paper';
    });
    bindToggle('toggle-guide', () => {
      progress.settings.aimGuide = !progress.settings.aimGuide;
    });
    bindToggle('toggle-cb', () => {
      progress.settings.colorblind = !progress.settings.colorblind;
    });

    document.getElementById('btn-close-modal')?.addEventListener('click', closeModal);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });
    return;
  }

  if (modal === 'stats') {
    const todayKey = getTodayUtcKey();
    const streak = getActiveStreak(progress, todayKey);
    const dailiesWon = Object.values(progress.dailyRecords).filter((r) => r.cleared).length;

    backdrop.innerHTML = `
      <div class="modal-sheet">
        <div class="modal-head">
          <h2 class="modal-title">Your Stats</h2>
          <button id="btn-close-modal" class="icon-btn" aria-label="Close stats">${ICONS.close}</button>
        </div>

        <div class="stat-grid">
          <div class="stat-box">
            <div class="stat-val mono">${progress.totalLevelsWon}</div>
            <div class="stat-label">Boards Cleared</div>
          </div>
          <div class="stat-box">
            <div class="stat-val mono">${progress.totalClearedArrows}</div>
            <div class="stat-label">Arrows Freed</div>
          </div>
          <div class="stat-box">
            <div class="stat-val mono">${streak}</div>
            <div class="stat-label">Current Streak</div>
          </div>
          <div class="stat-box">
            <div class="stat-val mono">${progress.bestStreak}</div>
            <div class="stat-label">Best Streak</div>
          </div>
          <div class="stat-box">
            <div class="stat-val mono">×${progress.bestCascade}</div>
            <div class="stat-label">Best Cascade</div>
          </div>
          <div class="stat-box">
            <div class="stat-val mono">${dailiesWon}</div>
            <div class="stat-label">Dailies Won</div>
          </div>
        </div>

        <button id="btn-stats-done" class="btn-primary">Done</button>
      </div>
    `;
    document.body.appendChild(backdrop);
    document.getElementById('btn-close-modal')?.addEventListener('click', closeModal);
    document.getElementById('btn-stats-done')?.addEventListener('click', closeModal);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });
    return;
  }

  if (modal === 'levels') {
    const count = Math.max(20, Math.ceil((progress.highestUnlocked + 4) / 4) * 4);
    const tiles = Array.from({ length: count }, (_, idx) => {
      const lvl = idx + 1;
      const unlocked = lvl <= progress.highestUnlocked;
      const isCurrent = lvl === progress.currentLevel;
      const isMaster = lvl >= 5 && lvl % 5 === 0;
      const stars = progress.levelStars[lvl] ?? 0;
      const starStr = stars > 0 ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : isMaster ? 'M' : '';
      return `
        <button
          class="level-tile${isCurrent ? ' is-current' : ''}${isMaster ? ' is-master' : ''}"
          data-level="${lvl}"
          ${unlocked ? '' : 'disabled'}
          aria-label="Level ${lvl}${unlocked ? '' : ' locked'}"
        >
          <span class="mono">${lvl}</span>
          ${starStr ? `<span class="tile-stars">${starStr}</span>` : ''}
        </button>
      `;
    }).join('');

    backdrop.innerHTML = `
      <div class="modal-sheet">
        <div class="modal-head">
          <h2 class="modal-title">Classic Levels</h2>
          <button id="btn-close-modal" class="icon-btn" aria-label="Close levels">${ICONS.close}</button>
        </div>
        <div class="levels-grid">${tiles}</div>
      </div>
    `;
    document.body.appendChild(backdrop);

    backdrop.querySelectorAll<HTMLButtonElement>('.level-tile[data-level]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lvl = Number(btn.dataset.level);
        hapticLight();
        startLevel('classic', lvl);
      });
    });
    document.getElementById('btn-close-modal')?.addEventListener('click', closeModal);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });
  }
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modal !== 'none' && modal !== 'complete' && modal !== 'failed') {
    closeModal();
    return;
  }
  if (modal === 'complete' && run && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    if (run.mode === 'classic') startLevel('classic', run.level.spec.id + 1);
    else startLevel('classic', progress.currentLevel);
    return;
  }
  if (screen !== 'playing' || modal !== 'none') return;
  const k = e.key.toLowerCase();
  if (k === 'h') void handleHint();
  else if (k === 'z' || k === 'u') handleUndo();
  else if (k === 'r' && run) startLevel(run.mode, run.level.spec.id);
});

// Boot application
applyTheme();
void initNativeShell(progress.settings.theme);
renderScreen();
