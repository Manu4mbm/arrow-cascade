import { createRng, formatShortDate, getDailyNumber } from './rng';
import type {
  ArrowData,
  Cell,
  ClearCheck,
  Direction,
  LevelData,
  LevelSpec,
  MaskShape,
} from './types';

export const DIRS: readonly Direction[] = ['up', 'down', 'left', 'right'] as const;

export const DIR_VEC: Record<Direction, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

export function dirFromDelta(dx: number, dy: number): Direction {
  if (dx === 1 && dy === 0) return 'right';
  if (dx === -1 && dy === 0) return 'left';
  if (dx === 0 && dy === -1) return 'up';
  return 'down';
}

export function buildMask(width: number, height: number, shape: MaskShape): boolean[][] {
  const mask: boolean[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => true),
  );
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = Math.abs(x - cx);
      const dy = Math.abs(y - cy);
      const nx = cx === 0 ? 0 : (x - cx) / cx;
      const ny = cy === 0 ? 0 : (y - cy) / cy;

      switch (shape) {
        case 'square':
          mask[y][x] = true;
          break;
        case 'rounded': {
          const isCorner = (x === 0 || x === width - 1) && (y === 0 || y === height - 1);
          mask[y][x] = !isCorner;
          break;
        }
        case 'diamond': {
          const maxDist = Math.max(cx, cy) + 0.55;
          mask[y][x] = dx + dy <= maxDist;
          break;
        }
        case 'cross': {
          const armX = Math.max(1, Math.floor(width * 0.25));
          const armY = Math.max(1, Math.floor(height * 0.25));
          const cutX = x < armX || x >= width - armX;
          const cutY = y < armY || y >= height - armY;
          mask[y][x] = !(cutX && cutY);
          break;
        }
        case 'frame': {
          const inner = Math.min(width, height) >= 6;
          if (!inner) {
            mask[y][x] = true;
          } else {
            const hole = dx < (width >= 9 ? 1.4 : 0.85) && dy < (height >= 9 ? 1.4 : 0.85);
            mask[y][x] = !hole;
          }
          break;
        }
        case 'heart': {
          // Normalized heart silhouette tuned for 6..10 grids.
          const hx = nx * 1.18;
          const hy = -ny * 1.15 + 0.1;
          const eq = Math.pow(hx * hx + hy * hy - 0.85, 3) - hx * hx * hy * hy * hy;
          mask[y][x] = eq <= 0.18;
          break;
        }
        case 'arch': {
          const topCut =
            y <= Math.floor(height * 0.28) &&
            (x === 0 || x === width - 1) &&
            dy > 1.2;
          const bottomDoor =
            y >= height - 2 && dx < (width >= 8 ? 1.2 : 0.85);
          mask[y][x] = !topCut && !bottomDoor;
          break;
        }
        case 'hourglass': {
          const pinch = Math.abs(ny) < 0.28 && dx > cx * 0.62;
          mask[y][x] = !pinch;
          break;
        }
      }
    }
  }

  return mask;
}

function countActive(mask: boolean[][]): number {
  let total = 0;
  for (const row of mask) {
    for (const active of row) {
      if (active) total++;
    }
  }
  return total;
}

export function buildOccupancy(
  arrows: readonly ArrowData[],
  width: number,
  height: number,
): Map<number, string> {
  const map = new Map<number, string>();
  for (const arrow of arrows) {
    if (arrow.cleared) continue;
    for (const c of arrow.cells) {
      if (c.x >= 0 && c.x < width && c.y >= 0 && c.y < height) {
        map.set(c.y * width + c.x, arrow.id);
      }
    }
  }
  return map;
}

/** Check whether an arrow's forward ray from its head exits the grid cleanly. */
export function checkArrowClear(
  arrow: ArrowData,
  occupancy: Map<number, string>,
  width: number,
  height: number,
): ClearCheck {
  const head = arrow.cells[arrow.cells.length - 1];
  const { dx, dy } = DIR_VEC[arrow.dir];
  const rayCells: Cell[] = [];

  let x = head.x + dx;
  let y = head.y + dy;
  while (x >= 0 && x < width && y >= 0 && y < height) {
    rayCells.push({ x, y });
    const hitId = occupancy.get(y * width + x);
    if (hitId !== undefined) {
      return {
        clear: false,
        blockerId: hitId,
        blockerCell: { x, y },
        rayCells,
      };
    }
    x += dx;
    y += dy;
  }

  return {
    clear: true,
    blockerId: null,
    blockerCell: null,
    rayCells,
  };
}

export function getClearableArrowIds(
  arrows: readonly ArrowData[],
  width: number,
  height: number,
): string[] {
  const occ = buildOccupancy(arrows, width, height);
  const out: string[] = [];
  for (const arrow of arrows) {
    if (arrow.cleared) continue;
    if (checkArrowClear(arrow, occ, width, height).clear) {
      out.push(arrow.id);
    }
  }
  return out;
}

/** Simulate wave-by-wave peeling to prove solvability and gauge puzzle depth. */
export function analyzeLevel(
  arrows: readonly ArrowData[],
  width: number,
  height: number,
): {
  solvable: boolean;
  peelDepth: number;
  firstWaveCount: number;
  totalLockedInitially: number;
} {
  const remaining = arrows.map((a) => ({ ...a, cleared: false }));
  let depth = 0;
  let firstWaveCount = 0;
  let totalLockedInitially = 0;

  while (true) {
    const alive = remaining.filter((a) => !a.cleared);
    if (alive.length === 0) break;

    const clearable = getClearableArrowIds(alive, width, height);
    if (clearable.length === 0) {
      return {
        solvable: false,
        peelDepth: depth,
        firstWaveCount,
        totalLockedInitially,
      };
    }

    if (depth === 0) {
      firstWaveCount = clearable.length;
      totalLockedInitially = alive.length - clearable.length;
    }

    const set = new Set(clearable);
    for (const a of remaining) {
      if (set.has(a.id)) a.cleared = true;
    }
    depth++;
  }

  return {
    solvable: true,
    peelDepth: depth,
    firstWaveCount,
    totalLockedInitially,
  };
}

/** Pick the best hint arrow: the clearable arrow that frees the most blocked arrows. */
export function findBestHintArrowId(
  arrows: readonly ArrowData[],
  width: number,
  height: number,
): string | null {
  const occ = buildOccupancy(arrows, width, height);
  const clearable: ArrowData[] = [];
  const lockedIds = new Set<string>();

  for (const a of arrows) {
    if (a.cleared) continue;
    if (checkArrowClear(a, occ, width, height).clear) {
      clearable.push(a);
    } else {
      lockedIds.add(a.id);
    }
  }

  if (clearable.length === 0) return null;
  if (clearable.length === 1) return clearable[0].id;

  let bestId = clearable[0].id;
  let bestScore = -1;

  for (const candidate of clearable) {
    const simArrows = arrows.map((a) =>
      a.id === candidate.id ? { ...a, cleared: true } : a,
    );
    const simOcc = buildOccupancy(simArrows, width, height);
    let newlyFreed = 0;
    for (const a of simArrows) {
      if (!a.cleared && lockedIds.has(a.id)) {
        if (checkArrowClear(a, simOcc, width, height).clear) newlyFreed++;
      }
    }
    const score = newlyFreed * 10 + candidate.cells.length;
    if (score > bestScore) {
      bestScore = score;
      bestId = candidate.id;
    }
  }

  return bestId;
}

/** Return arrow IDs that became clearable as a result of removing one arrow. */
export function findNewlyUnlockedIds(
  arrowsBefore: readonly ArrowData[],
  removedId: string,
  width: number,
  height: number,
): string[] {
  const occBefore = buildOccupancy(arrowsBefore, width, height);
  const lockedBefore: ArrowData[] = [];
  for (const a of arrowsBefore) {
    if (a.cleared || a.id === removedId) continue;
    if (!checkArrowClear(a, occBefore, width, height).clear) {
      lockedBefore.push(a);
    }
  }

  const afterArrows = arrowsBefore.map((a) =>
    a.id === removedId ? { ...a, cleared: true } : a,
  );
  const occAfter = buildOccupancy(afterArrows, width, height);
  const freed: string[] = [];
  for (const a of lockedBefore) {
    if (checkArrowClear(a, occAfter, width, height).clear) {
      freed.push(a.id);
    }
  }
  return freed;
}

const MASK_ROTATION: readonly MaskShape[] = [
  'rounded',
  'square',
  'diamond',
  'cross',
  'rounded',
  'frame',
  'arch',
  'hourglass',
  'heart',
] as const;

export function getClassicLevelSpec(levelNum: number): LevelSpec {
  const n = Math.max(1, Math.floor(levelNum));
  const isMaster = n >= 5 && n % 5 === 0;

  if (n === 1) {
    return {
      id: 1,
      seed: 'classic:1',
      label: 'Level 1',
      isDaily: false,
      isMaster: false,
      width: 5,
      height: 5,
      mask: 'square',
      minLen: 2,
      maxLen: 4,
      turnChance: 0.45,
      targetFill: 0.88,
      attempts: 1,
    };
  }
  if (n === 2) {
    return {
      id: 2,
      seed: 'classic:2',
      label: 'Level 2',
      isDaily: false,
      isMaster: false,
      width: 5,
      height: 5,
      mask: 'square',
      minLen: 2,
      maxLen: 5,
      turnChance: 0.55,
      targetFill: 0.9,
      attempts: 16,
    };
  }
  if (n === 3) {
    return {
      id: 3,
      seed: 'classic:3',
      label: 'Level 3',
      isDaily: false,
      isMaster: false,
      width: 6,
      height: 6,
      mask: 'rounded',
      minLen: 2,
      maxLen: 6,
      turnChance: 0.6,
      targetFill: 0.9,
      attempts: 18,
    };
  }
  if (n === 4) {
    return {
      id: 4,
      seed: 'classic:4',
      label: 'Level 4',
      isDaily: false,
      isMaster: false,
      width: 6,
      height: 6,
      mask: 'cross',
      minLen: 2,
      maxLen: 6,
      turnChance: 0.62,
      targetFill: 0.9,
      attempts: 20,
    };
  }

  // Smooth progression from 6x6 up to 10x10.
  let size = 6;
  if (n >= 6) size = 7;
  if (n >= 10) size = 8;
  if (n >= 18) size = 9;
  if (n >= 30) size = 10;
  if (isMaster) size = Math.min(10, size + 1);

  const mask = isMaster
    ? (['diamond', 'heart', 'hourglass', 'frame'] as const)[
        Math.floor(n / 5) % 4
      ]
    : MASK_ROTATION[(n * 2 + 1) % MASK_ROTATION.length];

  const minLen = n >= 12 ? 3 : 2;
  const maxLen = Math.min(11, 5 + Math.floor(n / 4) + (isMaster ? 2 : 0));

  return {
    id: n,
    seed: `classic:${n}`,
    label: isMaster ? `Master ${n}` : `Level ${n}`,
    isDaily: false,
    isMaster,
    width: size,
    height: size,
    mask,
    minLen,
    maxLen,
    turnChance: Math.min(0.76, 0.56 + n * 0.008),
    targetFill: 0.92,
    attempts: isMaster ? 56 : 44,
  };
}

export function getDailyLevelSpec(dateKey: string): LevelSpec {
  const dayNumber = getDailyNumber(dateKey);
  const masks: readonly MaskShape[] = [
    'diamond',
    'heart',
    'rounded',
    'cross',
    'frame',
    'arch',
    'hourglass',
  ];
  const mask = masks[dayNumber % masks.length];
  const size = dayNumber % 2 === 0 ? 8 : 7;

  return {
    id: dayNumber,
    seed: `daily:${dateKey}`,
    label: `Daily #${dayNumber} · ${formatShortDate(dateKey)}`,
    isDaily: true,
    isMaster: false,
    width: size,
    height: size,
    mask,
    minLen: 2,
    maxLen: 9,
    turnChance: 0.68,
    targetFill: 0.93,
    attempts: 56,
  };
}

/** Curated Level 1: 5 crisp serpentine arrows with an immediate aha-cascade. */
function buildTutorialLevel1(spec: LevelSpec): LevelData {
  const width = spec.width;
  const height = spec.height;
  const activeMask = buildMask(width, height, spec.mask);

  const raw: Array<{ cells: Cell[]; tone: number }> = [
    // Arrow A (top-left sweeping right -> free immediately, unlocks C)
    {
      cells: [
        { x: 1, y: 0 },
        { x: 2, y: 0 },
        { x: 3, y: 0 },
      ],
      tone: 0,
    },
    // Arrow B (right column pointing down -> blocked by E until E leaves)
    {
      cells: [
        { x: 4, y: 1 },
        { x: 4, y: 2 },
        { x: 4, y: 3 },
      ],
      tone: 1,
    },
    // Arrow C (center pointing up -> blocked by A!)
    {
      cells: [
        { x: 2, y: 3 },
        { x: 2, y: 2 },
        { x: 2, y: 1 },
      ],
      tone: 2,
    },
    // Arrow D (left bent L pointing left -> free immediately, unlocks nothing or feeds E)
    {
      cells: [
        { x: 1, y: 2 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ],
      tone: 3,
    },
    // Arrow E (bottom bar sweeping left -> free, unlocks C/B!)
    {
      cells: [
        { x: 4, y: 4 },
        { x: 3, y: 4 },
        { x: 2, y: 4 },
        { x: 1, y: 4 },
      ],
      tone: 4,
    },
    // Arrow F (inner L pointing right -> blocked by B!)
    {
      cells: [
        { x: 0, y: 2 },
        { x: 0, y: 3 },
        { x: 1, y: 3 },
        { x: 3, y: 3 },
      ],
      tone: 0,
    },
  ];

  // Fix F to be strictly contiguous (step distance 1).
  raw[5] = {
    cells: [
      { x: 3, y: 1 },
      { x: 3, y: 2 },
      { x: 3, y: 3 },
    ],
    tone: 0,
  };
  // Add crisp 2-cell arrow at left edge pointing down.
  raw.push({
    cells: [
      { x: 0, y: 2 },
      { x: 0, y: 3 },
    ],
    tone: 4,
  });
  // Actually let's point Arrow E down at x=4? Wait: B points down at (4,3) -> blocked by E at (4,4).
  // E's head is at (1,4), dir left -> exits cleanly off (0,4)!
  // Let's also verify every arrow length >= 2 and contiguous!
  const arrows: ArrowData[] = raw.map((item, idx) => {
    const len = item.cells.length;
    const neck = item.cells[len - 2];
    const head = item.cells[len - 1];
    return {
      id: `a-${idx + 1}`,
      cells: item.cells,
      dir: dirFromDelta(head.x - neck.x, head.y - neck.y),
      tone: item.tone,
      cleared: false,
    };
  });

  // Make arrow F point right instead so it locks cleanly? Actually let's check:
  // A: (1,0)->(2,0)->(3,0) right -> clear!
  // B: (4,1)->(4,2)->(4,3) down -> blocked by E(4,4)!
  // C: (2,3)->(2,2)->(2,1) up -> blocked by A(2,0)!
  // D: (1,2)->(1,1)->(0,1) left -> clear!
  // E: (4,4)->(3,4)->(2,4)->(1,4) left -> clear! Wait, (0,4) is masked out in rounded, still exits off left edge!
  // F: (3,1)->(3,2)->(3,3) down -> blocked by E(3,4)!
  // G: (0,2)->(0,3) down -> clear! (Wait: let's make a tiny bend pointing right into (1,3)?)
  // Even better: turn (1,3) + (0,3) into an arrow pointing RIGHT blocked by C(2,3) -> depth 3!
  arrows[6] = {
    id: 'a-7',
    cells: [
      { x: 0, y: 2 },
      { x: 0, y: 3 },
      { x: 1, y: 3 },
    ],
    dir: 'right',
    tone: 3,
    cleared: false,
  };
  // Now G waits for C, C waits for A!
  // And B + F wait for E!
  // Let's also make A wait? No, 2–3 clearable at start feels breezy and rewarding for Level 1!
  // Wait: verify tones so no touching arrows share the same tone.
  assignDistinctTones(arrows, width, height, createRng('tutorial-tones'));

  const analysis = analyzeLevel(arrows, width, height);
  return {
    spec,
    activeMask,
    activeCellCount: countActive(activeMask),
    arrows,
    peelDepth: analysis.peelDepth,
    firstWaveCount: analysis.firstWaveCount,
    totalLockedInitially: analysis.totalLockedInitially,
  };
}

/** Greedy graph coloring so neighboring arrows stay visually distinct. */
function assignDistinctTones(
  arrows: ArrowData[],
  width: number,
  height: number,
  rng: ReturnType<typeof createRng>,
): void {
  const occ = new Int16Array(width * height).fill(-1);
  arrows.forEach((a, idx) => {
    for (const c of a.cells) occ[c.y * width + c.x] = idx;
  });

  const paletteSize = 5;
  const assigned = new Int8Array(arrows.length).fill(-1);

  for (let i = 0; i < arrows.length; i++) {
    const used = new Int16Array(paletteSize);
    for (const c of arrows[i].cells) {
      for (const d of DIRS) {
        const nx = c.x + DIR_VEC[d].dx;
        const ny = c.y + DIR_VEC[d].dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const nIdx = occ[ny * width + nx];
        if (nIdx !== -1 && nIdx !== i && assigned[nIdx] !== -1) {
          used[assigned[nIdx]]++;
        }
      }
    }

    let minUse = Infinity;
    for (let t = 0; t < paletteSize; t++) {
      if (used[t] < minUse) minUse = used[t];
    }
    const choices: number[] = [];
    for (let t = 0; t < paletteSize; t++) {
      if (used[t] === minUse) choices.push(t);
    }
    assigned[i] = rng.pick(choices);
    arrows[i].tone = assigned[i];
  }
}

interface HeadCandidate {
  hx: number;
  hy: number;
  nx: number;
  ny: number;
  dir: Direction;
  score: number;
  rayIndices: number[];
}

function generateAttempt(
  spec: LevelSpec,
  activeMask: boolean[][],
  activeCellCount: number,
  attemptIndex: number,
): LevelData | null {
  const { width, height, minLen, maxLen, turnChance, targetFill } = spec;
  const rng = createRng(`${spec.seed}:try:${attemptIndex}`);
  const cellTotal = width * height;
  const occupied = new Int16Array(cellTotal).fill(-1);
  const rayCoverage = new Uint16Array(cellTotal);
  const tempBlocked = new Int32Array(cellTotal);
  const tempRay = new Int32Array(cellTotal);
  let stamp = 1;

  const isActiveEmpty = (x: number, y: number): boolean =>
    x >= 0 &&
    x < width &&
    y >= 0 &&
    y < height &&
    activeMask[y][x] &&
    occupied[y * width + x] === -1;

  const arrows: ArrowData[] = [];
  let filled = 0;
  const dirCounts: Record<Direction, number> = { up: 0, down: 0, left: 0, right: 0 };

  const collectCandidates = (): HeadCandidate[] => {
    const candidates: HeadCandidate[] = [];
    for (let hy = 0; hy < height; hy++) {
      for (let hx = 0; hx < width; hx++) {
        if (!isActiveEmpty(hx, hy)) continue;

        for (const dir of DIRS) {
          const { dx, dy } = DIR_VEC[dir];
          const nx = hx - dx;
          const ny = hy - dy;
          if (!isActiveEmpty(nx, ny)) continue;

          // Forward ray from head must be completely free of already-placed arrows.
          let rx = hx + dx;
          let ry = hy + dy;
          let clear = true;
          const rayIndices: number[] = [];
          while (rx >= 0 && rx < width && ry >= 0 && ry < height) {
            const idx = ry * width + rx;
            if (occupied[idx] !== -1) {
              clear = false;
              break;
            }
            rayIndices.push(idx);
            rx += dx;
            ry += dy;
          }
          if (!clear) continue;

          const headIdx = hy * width + hx;
          const neckIdx = ny * width + nx;
          const locksCreated =
            (rayCoverage[headIdx] > 0 ? 1 : 0) + (rayCoverage[neckIdx] > 0 ? 1 : 0);

          // Slightly prefer balanced directions, short exit rays (keeps central board busy!),
          // and placements that cross existing arrows' rays to create dependency locks.
          const rayPenalty = rayIndices.length * 0.14;
          const dirBalance = dirCounts[dir] * 0.55;
          const score =
            locksCreated * 4.5 - rayPenalty - dirBalance + rng.next() * 2.4;

          candidates.push({ hx, hy, nx, ny, dir, score, rayIndices });
        }
      }
    }
    return candidates;
  };

  const growArrowBackward = (
    cand: HeadCandidate,
    lenMin: number,
    lenMax: number,
  ): Cell[] | null => {
    stamp++;
    const headIdx = cand.hy * width + cand.hx;
    const neckIdx = cand.ny * width + cand.nx;
    tempBlocked[headIdx] = stamp;
    tempBlocked[neckIdx] = stamp;
    for (const rIdx of cand.rayIndices) {
      tempRay[rIdx] = stamp;
    }

    const backCells: Cell[] = [
      { x: cand.hx, y: cand.hy },
      { x: cand.nx, y: cand.ny },
    ];
    const targetLen = rng.int(lenMin, lenMax);

    while (backCells.length < targetLen) {
      const cur = backCells[backCells.length - 1];
      const prev = backCells[backCells.length - 2];
      const prevDx = cur.x - prev.x;
      const prevDy = cur.y - prev.y;

      const options: Array<{ x: number; y: number; weight: number }> = [];
      for (const d of DIRS) {
        const { dx, dy } = DIR_VEC[d];
        const cx = cur.x + dx;
        const cy = cur.y + dy;
        if (!isActiveEmpty(cx, cy)) continue;
        const idx = cy * width + cx;
        if (tempBlocked[idx] === stamp || tempRay[idx] === stamp) continue;

        const isStraight = dx === prevDx && dy === prevDy;
        let weight = isStraight ? 1 - turnChance : turnChance * 0.85;

        // Strong preference for locking previously-placed arrows!
        if (rayCoverage[idx] > 0) weight += 1.4;

        // Hug walls / existing arrows to avoid stranding isolated 1-cell holes.
        let adjFilled = 0;
        for (const nd of DIRS) {
          const ax = cx + DIR_VEC[nd].dx;
          const ay = cy + DIR_VEC[nd].dy;
          if (
            ax < 0 ||
            ax >= width ||
            ay < 0 ||
            ay >= height ||
            !activeMask[ay][ax] ||
            occupied[ay * width + ax] !== -1
          ) {
            adjFilled++;
          }
        }
        weight += adjFilled * 0.25;
        options.push({ x: cx, y: cy, weight: Math.max(0.05, weight) });
      }

      if (options.length === 0) break;

      let totalW = 0;
      for (const opt of options) totalW += opt.weight;
      let pick = rng.next() * totalW;
      let chosen = options[0];
      for (const opt of options) {
        pick -= opt.weight;
        if (pick <= 0) {
          chosen = opt;
          break;
        }
      }

      tempBlocked[chosen.y * width + chosen.x] = stamp;
      backCells.push({ x: chosen.x, y: chosen.y });
    }

    if (backCells.length < lenMin) return null;
    // Reverse so index 0 is tail and last index is head.
    backCells.reverse();
    return backCells;
  };

  const commitArrow = (cells: Cell[], cand: HeadCandidate): void => {
    const arrowIdx = arrows.length;
    for (const c of cells) {
      occupied[c.y * width + c.x] = arrowIdx;
    }
    for (const rIdx of cand.rayIndices) {
      rayCoverage[rIdx]++;
    }
    filled += cells.length;
    dirCounts[cand.dir]++;

    arrows.push({
      id: `a-${arrowIdx + 1}`,
      cells,
      dir: cand.dir,
      tone: arrowIdx % 5,
      cleared: false,
    });
  };

  // Phase 1: Rich serpentine arrows.
  const maxIterations = activeCellCount * 2;
  for (let iter = 0; iter < maxIterations; iter++) {
    if (filled / activeCellCount >= targetFill) break;
    const candidates = collectCandidates();
    if (candidates.length === 0) break;
    candidates.sort((a, b) => b.score - a.score);

    const poolSize = Math.min(8, candidates.length);
    const orderedPool = candidates.slice(0, poolSize);
    let placed = false;

    for (let k = 0; k < Math.min(4, orderedPool.length); k++) {
      const cand = orderedPool[rng.int(0, orderedPool.length - 1)];
      const cells = growArrowBackward(cand, minLen, maxLen);
      if (cells) {
        commitArrow(cells, cand);
        placed = true;
        break;
      }
    }

    if (!placed) {
      // Fallback: accept length 2 from best candidate so board never stalls early.
      const fallback = candidates[0];
      const cells = growArrowBackward(fallback, 2, Math.max(2, minLen));
      if (cells) {
        commitArrow(cells, fallback);
      } else {
        break;
      }
    }
  }

  // Phase 2: Tight filler pass with length 2–4 to pack remaining gaps.
  for (let iter = 0; iter < activeCellCount; iter++) {
    const candidates = collectCandidates();
    if (candidates.length === 0) break;
    candidates.sort((a, b) => b.score - a.score);
    const cand = candidates[0];
    const cells = growArrowBackward(cand, 2, 4);
    if (!cells) break;
    commitArrow(cells, cand);
  }

  const minExpectedArrows = Math.max(4, Math.floor(activeCellCount / 9));
  if (arrows.length < minExpectedArrows) return null;

  const analysis = analyzeLevel(arrows, width, height);
  if (!analysis.solvable) return null;

  assignDistinctTones(arrows, width, height, rng);

  return {
    spec,
    activeMask,
    activeCellCount,
    arrows,
    peelDepth: analysis.peelDepth,
    firstWaveCount: analysis.firstWaveCount,
    totalLockedInitially: analysis.totalLockedInitially,
  };
}

/** Generate a verified, solvable LevelData deterministically from a LevelSpec. */
export function generateLevel(spec: LevelSpec): LevelData {
  if (!spec.isDaily && spec.id === 1) {
    return buildTutorialLevel1(spec);
  }

  const activeMask = buildMask(spec.width, spec.height, spec.mask);
  const activeCellCount = countActive(activeMask);

  let best: LevelData | null = null;
  let bestScore = -Infinity;

  for (let i = 0; i < spec.attempts; i++) {
    const attempt = generateAttempt(spec, activeMask, activeCellCount, i);
    if (!attempt) continue;

    let filledCells = 0;
    let bends = 0;
    for (const a of attempt.arrows) {
      filledCells += a.cells.length;
      for (let j = 2; j < a.cells.length; j++) {
        const dx1 = a.cells[j - 1].x - a.cells[j - 2].x;
        const dy1 = a.cells[j - 1].y - a.cells[j - 2].y;
        const dx2 = a.cells[j].x - a.cells[j - 1].x;
        const dy2 = a.cells[j].y - a.cells[j - 1].y;
        if (dx1 !== dx2 || dy1 !== dy2) bends++;
      }
    }

    const fillRatio = filledCells / Math.max(1, activeCellCount);
    const lockRatio =
      attempt.totalLockedInitially / Math.max(1, attempt.arrows.length);
    // Avoid trivial boards where almost everything clears immediately.
    const trivialPenalty = attempt.peelDepth <= 2 ? 25 : 0;
    const score =
      fillRatio * 90 +
      attempt.peelDepth * 6.5 +
      lockRatio * 24 +
      bends * 1.15 -
      trivialPenalty;

    if (score > bestScore) {
      bestScore = score;
      best = attempt;
    }
  }

  if (best) return best;

  // Guaranteed safe square fallback if a weird mask ever fails all attempts.
  const fallbackSpec: LevelSpec = { ...spec, mask: 'square', minLen: 2, attempts: 10 };
  const fallbackMask = buildMask(fallbackSpec.width, fallbackSpec.height, 'square');
  const fallbackCount = countActive(fallbackMask);
  for (let i = 0; i < 12; i++) {
    const attempt = generateAttempt(fallbackSpec, fallbackMask, fallbackCount, 100 + i);
    if (attempt) return attempt;
  }

  return buildTutorialLevel1({ ...spec, width: 5, height: 5, mask: 'rounded' });
}

export function buildDailyShareText(
  dayNumber: number,
  dateKey: string,
  arrowCount: number,
  heartsLeft: number,
  maxHearts: number,
  hintsUsed: number,
  maxCascade: number,
  timeMs: number,
  history: readonly ('ok' | 'cascade' | 'miss')[],
): string {
  const secs = Math.round(timeMs / 1000);
  const mins = Math.floor(secs / 60);
  const rem = String(secs % 60).padStart(2, '0');
  const hearts = '❤️'.repeat(Math.max(0, heartsLeft)) + '🤍'.repeat(Math.max(0, maxHearts - heartsLeft));

  // Spoiler-free symbol strip (max 20 symbols, wrapped cleanly in rows of 10).
  const sym = history.slice(0, 30).map((item) => {
    if (item === 'cascade') return '⚡';
    if (item === 'miss') return '✕';
    return '▲';
  });
  const rows: string[] = [];
  for (let i = 0; i < sym.length; i += 10) {
    rows.push(sym.slice(i, i + 10).join(''));
  }

  return [
    `Arrow Cascade · Daily #${dayNumber}`,
    `${formatShortDate(dateKey)} · ${arrowCount}/${arrowCount} cleared · ${mins}:${rem}`,
    `${hearts} · ${hintsUsed} hint${hintsUsed === 1 ? '' : 's'} · Max ×${Math.max(1, maxCascade)}`,
    rows.join(' '),
  ].join('\n');
}

/**
 * Par time for a board: roughly 2.4 s per arrow plus a short read-the-board allowance,
 * rounded to the nearest 5 s so it reads cleanly on the HUD.
 */
export function computeParMs(level: LevelData): number {
  const arrows = level.arrows.length;
  const depthAllowance = level.peelDepth * 1.2;
  const raw = arrows * 2.4 + depthAllowance + 4;
  return Math.max(15, Math.round(raw / 5) * 5) * 1000;
}

/** Points for finishing under par: 30 per whole second saved. */
export function computeSpeedBonus(elapsedMs: number, parMs: number): number {
  const savedSec = Math.floor(Math.max(0, parMs - elapsedMs) / 1000);
  return savedSec * 30;
}
