import { DIR_VEC } from './engine';
import type { ArrowData, Cell, LevelData } from './types';

const SVG_NS = 'http://www.w3.org/2000/svg';

interface Point {
  x: number;
  y: number;
}

interface ArrowDom {
  arrow: ArrowData;
  group: SVGGElement;
  shadow: SVGPathElement;
  side: SVGPathElement;
  body: SVGPathElement;
  accent: SVGPathElement;
  tailDot: SVGCircleElement;
  headGroup: SVGGElement;
  headPoly: SVGPolygonElement;
  hintHalo: SVGPathElement;
  isAnimating: boolean;
}

/** Offset of the darker "side" layer that gives arrows a raised, candy-tube look. */
const SIDE_DROP = 4.5;

interface PolylineMetrics {
  points: Point[];
  cumLen: number[];
  totalLen: number;
}

function createSvg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function buildMetrics(points: Point[]): PolylineMetrics {
  const cumLen = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    cumLen.push(total);
  }
  return { points, cumLen, totalLen: total };
}

function samplePointAt(
  m: PolylineMetrics,
  dist: number,
): { p: Point; angleDeg: number } {
  const clamped = Math.max(0, Math.min(m.totalLen, dist));
  for (let i = 1; i < m.cumLen.length; i++) {
    if (clamped <= m.cumLen[i] || i === m.cumLen.length - 1) {
      const segStart = m.cumLen[i - 1];
      const segLen = Math.max(1e-6, m.cumLen[i] - segStart);
      const t = (clamped - segStart) / segLen;
      const a = m.points[i - 1];
      const b = m.points[i];
      return {
        p: {
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
        },
        angleDeg: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
      };
    }
  }
  return { p: m.points[0], angleDeg: 0 };
}

function slicePolyline(
  m: PolylineMetrics,
  startDist: number,
  endDist: number,
): { points: Point[]; headAngleDeg: number } {
  const s = Math.max(0, Math.min(m.totalLen, startDist));
  const e = Math.max(s, Math.min(m.totalLen, endDist));
  const startSample = samplePointAt(m, s);
  const endSample = samplePointAt(m, e);

  const pts: Point[] = [startSample.p];
  for (let i = 1; i < m.points.length - 1; i++) {
    if (m.cumLen[i] > s + 0.001 && m.cumLen[i] < e - 0.001) {
      pts.push(m.points[i]);
    }
  }
  pts.push(endSample.p);
  return { points: pts, headAngleDeg: endSample.angleDeg };
}

/** Build a smooth rounded-corner SVG path string using quadratic curves at 90-deg turns. */
function pointsToRoundedPath(pts: Point[], radius: number): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  if (pts.length === 2 || radius <= 0.01) {
    return pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
      .join(' ');
  }

  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];

    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const l1 = Math.hypot(v1x, v1y);
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const l2 = Math.hypot(v2x, v2y);

    if (l1 < 0.01 || l2 < 0.01) {
      d += ` L ${curr.x.toFixed(2)} ${curr.y.toFixed(2)}`;
      continue;
    }

    const r = Math.min(radius, l1 * 0.45, l2 * 0.45);
    const pInX = curr.x - (v1x / l1) * r;
    const pInY = curr.y - (v1y / l1) * r;
    const pOutX = curr.x + (v2x / l2) * r;
    const pOutY = curr.y + (v2y / l2) * r;

    d += ` L ${pInX.toFixed(2)} ${pInY.toFixed(2)} Q ${curr.x.toFixed(2)} ${curr.y.toFixed(2)} ${pOutX.toFixed(2)} ${pOutY.toFixed(2)}`;
  }

  const last = pts[pts.length - 1];
  d += ` L ${last.x.toFixed(2)} ${last.y.toFixed(2)}`;
  return d;
}

const HEAD_ANGLE_MAP = {
  right: 0,
  down: 90,
  left: 180,
  up: -90,
} as const;

export interface BoardRendererOptions {
  onArrowTap: (arrowId: string) => void;
  onUnlockAudio: () => void;
}

export class BoardRenderer {
  private container: HTMLElement;
  private svg: SVGSVGElement;
  private cellsLayer: SVGGElement;
  private guideLayer: SVGGElement;
  private arrowsLayer: SVGGElement;
  private fxLayer: SVGGElement;

  private level: LevelData | null = null;
  private arrowDom = new Map<string, ArrowDom>();
  private cellSize = 64;
  private pad = 42;
  private colorblind = false;
  private aimGuide = false;
  private hoveredId: string | null = null;
  private hintId: string | null = null;
  private onArrowTap: (arrowId: string) => void;
  private onUnlockAudio: () => void;
  private animFrames = new Set<number>();
  private activeExits = 0;

  constructor(container: HTMLElement, options: BoardRendererOptions) {
    this.container = container;
    this.onArrowTap = options.onArrowTap;
    this.onUnlockAudio = options.onUnlockAudio;

    this.svg = createSvg('svg', {
      class: 'board-svg',
      role: 'application',
      'aria-label': 'Arrow Cascade puzzle board',
    });
    this.cellsLayer = createSvg('g', { class: 'layer-cells' });
    this.guideLayer = createSvg('g', { class: 'layer-guide' });
    this.arrowsLayer = createSvg('g', { class: 'layer-arrows' });
    this.fxLayer = createSvg('g', { class: 'layer-fx' });

    this.svg.append(
      this.cellsLayer,
      this.guideLayer,
      this.arrowsLayer,
      this.fxLayer,
    );
    this.container.innerHTML = '';
    this.container.appendChild(this.svg);

    this.svg.addEventListener('pointerdown', this.handlePointerDown);
    this.svg.addEventListener('pointermove', this.handlePointerMove);
    this.svg.addEventListener('pointerleave', this.handlePointerLeave);
  }

  public destroy(): void {
    for (const raf of this.animFrames) cancelAnimationFrame(raf);
    this.animFrames.clear();
    this.svg.removeEventListener('pointerdown', this.handlePointerDown);
    this.svg.removeEventListener('pointermove', this.handlePointerMove);
    this.svg.removeEventListener('pointerleave', this.handlePointerLeave);
  }

  public setPreferences(aimGuide: boolean, colorblind: boolean): void {
    this.aimGuide = aimGuide;
    this.colorblind = colorblind;
    this.svg.classList.toggle('mode-colorblind', colorblind);
    if (!aimGuide && !this.hintId) {
      this.guideLayer.innerHTML = '';
    }
    this.refreshGuide();
  }

  /** Number of arrows still flying off the board. */
  public get exitsInFlight(): number {
    return this.activeExits;
  }

  public renderLevel(level: LevelData): void {
    for (const raf of this.animFrames) cancelAnimationFrame(raf);
    this.animFrames.clear();
    this.activeExits = 0;

    this.level = level;
    this.hoveredId = null;
    this.hintId = null;
    this.arrowDom.clear();

    this.cellsLayer.innerHTML = '';
    this.guideLayer.innerHTML = '';
    this.arrowsLayer.innerHTML = '';
    this.fxLayer.innerHTML = '';

    const { width, height, activeMask } = level.spec
      ? {
          width: level.spec.width,
          height: level.spec.height,
          activeMask: level.activeMask,
        }
      : { width: 5, height: 5, activeMask: level.activeMask };

    // Choose virtual unit cell size scaled crisply inside viewBox.
    this.cellSize = 64;
    this.pad = 36;
    const vbW = width * this.cellSize + this.pad * 2;
    const vbH = height * this.cellSize + this.pad * 2;
    this.svg.setAttribute('viewBox', `0 0 ${vbW} ${vbH}`);

    // Subtle recessed architectural tile wells.
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!activeMask[y][x]) continue;
        const px = this.pad + x * this.cellSize;
        const py = this.pad + y * this.cellSize;
        const inset = 3;
        const rim = createSvg('rect', {
          x: px + inset,
          y: py + inset,
          width: this.cellSize - inset * 2,
          height: this.cellSize - inset * 2,
          rx: 13,
          class: 'board-cell-rim',
        });
        const tile = createSvg('rect', {
          x: px + inset,
          y: py + inset + 2,
          width: this.cellSize - inset * 2,
          height: this.cellSize - inset * 2 - 2,
          rx: 12,
          class: 'board-cell',
        });
        const dot = createSvg('circle', {
          cx: px + this.cellSize / 2,
          cy: py + this.cellSize / 2 + 1,
          r: 2.4,
          class: 'board-cell-dot',
        });
        this.cellsLayer.append(rim, tile, dot);
      }
    }

    // Create arrow vector ribbons with entrance stagger.
    level.arrows.forEach((arrow, index) => {
      if (arrow.cleared) return;
      const dom = this.createArrowDom(arrow, index);
      this.arrowDom.set(arrow.id, dom);
      this.arrowsLayer.appendChild(dom.group);
    });

    this.svg.classList.toggle('mode-colorblind', this.colorblind);
  }

  private cellCenter(c: Cell): Point {
    return {
      x: this.pad + (c.x + 0.5) * this.cellSize,
      y: this.pad + (c.y + 0.5) * this.cellSize,
    };
  }

  private createArrowDom(arrow: ArrowData, index: number): ArrowDom {
    const strokeW = Math.max(16, this.cellSize * 0.42);
    const pts = arrow.cells.map((c) => this.cellCenter(c));
    // Shorten head segment slightly so the ribbon joins neatly behind the triangular tip.
    const headBase = this.trimHeadEnd(pts, this.cellSize * 0.14);
    const accentBase = this.trimHeadEnd(pts, this.cellSize * 0.28);
    const pathStr = pointsToRoundedPath(headBase, this.cellSize * 0.24);
    const accentPathStr = pointsToRoundedPath(accentBase, this.cellSize * 0.24);
    const headPt = pts[pts.length - 1];
    const tailPt = pts[0];
    const angle = HEAD_ANGLE_MAP[arrow.dir];

    const group = createSvg('g', {
      class: `arrow-group tone-${arrow.tone} arrow-enter`,
      'data-arrow-id': arrow.id,
      style: `--enter-delay: ${Math.min(index * 10, 140)}ms`,
    });

    const hintHalo = createSvg('path', {
      d: pathStr,
      class: 'arrow-halo',
      'stroke-width': strokeW + 14,
    });

    const shadow = createSvg('path', {
      d: pathStr,
      class: 'arrow-shadow',
      'stroke-width': strokeW + 2,
      transform: `translate(0, ${SIDE_DROP + 5})`,
    });

    const side = createSvg('path', {
      d: pathStr,
      class: 'arrow-side',
      'stroke-width': strokeW,
      transform: `translate(0, ${SIDE_DROP})`,
    });

    const body = createSvg('path', {
      d: pathStr,
      class: 'arrow-body',
      'stroke-width': strokeW,
    });

    const accent = createSvg('path', {
      d: accentPathStr,
      class: `arrow-accent accent-pattern-${arrow.tone}`,
      'stroke-width': Math.max(4, strokeW * 0.26),
      transform: `translate(${(-strokeW * 0.06).toFixed(2)}, ${(-strokeW * 0.16).toFixed(2)})`,
    });

    const tailDot = createSvg('circle', {
      cx: tailPt.x,
      cy: tailPt.y,
      r: Math.max(4, strokeW * 0.24),
      class: 'arrow-tail-dot',
    });

    // Crisp balanced arrowhead pointing right at (0,0), rotated to arrow direction.
    const hs = this.cellSize * 0.34;
    const headPts = `${hs},0 ${-hs * 0.56},${-hs * 0.72} ${-hs * 0.28},0 ${-hs * 0.56},${hs * 0.72}`;
    const headPoly = createSvg('polygon', {
      points: headPts,
      class: 'arrow-head',
      'stroke-linejoin': 'round',
    });
    const headSide = createSvg('polygon', {
      points: headPts,
      class: 'arrow-head-side',
      'stroke-linejoin': 'round',
    });
    const headGroup = createSvg('g', {
      transform: `translate(${headPt.x.toFixed(2)}, ${headPt.y.toFixed(2)}) rotate(${angle})`,
    });
    // Side layer is offset in screen space (always downward), so it sits in its own wrapper.
    const headSideWrap = createSvg('g', { transform: `translate(0, ${SIDE_DROP})` });
    const headSideInner = createSvg('g', {
      transform: `translate(${headPt.x.toFixed(2)}, ${headPt.y.toFixed(2)}) rotate(${angle})`,
      class: 'head-side-inner',
    });
    headSideInner.appendChild(headSide);
    headSideWrap.appendChild(headSideInner);
    headGroup.appendChild(headPoly);

    group.append(hintHalo, shadow, side, headSideWrap, body, accent, tailDot, headGroup);

    return {
      arrow,
      group,
      shadow,
      side,
      body,
      accent,
      tailDot,
      headGroup,
      headPoly,
      hintHalo,
      isAnimating: false,
    };
  }

  private trimHeadEnd(pts: Point[], trim: number): Point[] {
    if (pts.length < 2) return pts;
    const out = pts.map((p) => ({ ...p }));
    const a = out[out.length - 2];
    const b = out[out.length - 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > trim + 2) {
      b.x -= ((b.x - a.x) / len) * trim;
      b.y -= ((b.y - a.y) / len) * trim;
    }
    return out;
  }

  public setHintArrow(arrowId: string | null): void {
    if (this.hintId && this.arrowDom.has(this.hintId)) {
      this.arrowDom.get(this.hintId)!.group.classList.remove('is-hint');
    }
    this.hintId = arrowId;
    if (arrowId && this.arrowDom.has(arrowId)) {
      this.arrowDom.get(arrowId)!.group.classList.add('is-hint');
    }
    this.refreshGuide();
  }

  public restoreArrow(arrow: ArrowData): void {
    if (this.arrowDom.has(arrow.id)) {
      this.arrowDom.get(arrow.id)!.group.remove();
      this.arrowDom.delete(arrow.id);
    }
    const dom = this.createArrowDom(arrow, 0);
    dom.group.style.setProperty('--enter-delay', '0ms');
    this.arrowDom.set(arrow.id, dom);
    this.arrowsLayer.appendChild(dom.group);
  }

  private refreshGuide(): void {
    this.guideLayer.innerHTML = '';
    if (!this.level) return;

    const targetId = this.hintId ?? (this.aimGuide ? this.hoveredId : null);
    if (!targetId) return;

    const dom = this.arrowDom.get(targetId);
    if (!dom || dom.arrow.cleared || dom.isAnimating) return;

    const head = dom.arrow.cells[dom.arrow.cells.length - 1];
    const start = this.cellCenter(head);
    const { dx, dy } = DIR_VEC[dom.arrow.dir];
    const dist = Math.max(this.level.spec.width, this.level.spec.height) * this.cellSize + this.pad * 2;
    const endX = start.x + dx * dist;
    const endY = start.y + dy * dist;

    const line = createSvg('line', {
      x1: start.x,
      y1: start.y,
      x2: endX,
      y2: endY,
      class: this.hintId === targetId ? 'guide-line is-hint-guide' : 'guide-line',
    });
    this.guideLayer.appendChild(line);
  }

  /** Smooth snake-slither exit animation along the arrow's exact bends and out off the board. */
  public animateClear(
    arrowId: string,
    combo: number,
    scoreDelta: number,
    unlockedIds: string[],
    onDone?: () => void,
  ): void {
    const dom = this.arrowDom.get(arrowId);
    if (!dom || !this.level) {
      onDone?.();
      return;
    }

    dom.isAnimating = true;
    this.activeExits++;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      this.activeExits = Math.max(0, this.activeExits - 1);
      dom.group.remove();
      // An undo may have rebuilt this arrow mid-flight; only drop the map entry if it is still ours.
      if (this.arrowDom.get(arrowId) === dom) this.arrowDom.delete(arrowId);
      onDone?.();
    };
    dom.group.classList.remove('is-hint', 'is-hovered', 'arrow-enter');
    if (this.hintId === arrowId) {
      this.hintId = null;
      this.refreshGuide();
    }
    this.arrowsLayer.appendChild(dom.group);

    const pts = dom.arrow.cells.map((c) => this.cellCenter(c));
    const headPt = pts[pts.length - 1];
    const { dx, dy } = DIR_VEC[dom.arrow.dir];
    const computedColor =
      getComputedStyle(dom.body).stroke || arrowToneColor(dom.arrow.tone);

    // Spawn burst & score pop right at release point.
    this.spawnReleaseBurst(headPt, computedColor, dx, dy, combo);
    this.spawnFloatLabel(
      headPt,
      combo >= 2 ? `+${scoreDelta} ×${combo}` : `+${scoreDelta}`,
      combo >= 2,
    );

    // Subtle celebration shimmer on newly unlocked arrows!
    unlockedIds.forEach((uid) => {
      const uDom = this.arrowDom.get(uid);
      if (uDom) {
        uDom.group.classList.remove('just-unlocked');
        void uDom.group.getBoundingClientRect();
        uDom.group.classList.add('just-unlocked');
      }
    });

    const boardSpan =
      Math.max(this.level.spec.width, this.level.spec.height) * this.cellSize +
      this.pad * 3;
    const baseMetrics = buildMetrics(pts);
    const arrowLen = baseMetrics.totalLen;
    const exitFar = {
      x: headPt.x + dx * (boardSpan + arrowLen + 80),
      y: headPt.y + dy * (boardSpan + arrowLen + 80),
    };
    const extended = buildMetrics([...pts, exitFar]);
    const travelDist = boardSpan + arrowLen * 0.6;
    const duration = 340;
    const startTime = performance.now();

    const step = (now: number) => {
      const rawT = Math.min(1, (now - startTime) / duration);
      // Slight elastic pullback (0..0.12) then accelerating zip exit!
      let progress: number;
      if (rawT < 0.14) {
        const p = rawT / 0.14;
        progress = -0.045 * Math.sin(p * Math.PI);
      } else {
        const p = (rawT - 0.14) / 0.86;
        progress = p * p * (2.1 - 1.1 * p);
      }

      const startDist = Math.max(0, progress * travelDist);
      const endDist = Math.max(arrowLen * 0.25, arrowLen + progress * travelDist);
      const { points: segPts, headAngleDeg } = slicePolyline(
        extended,
        startDist,
        endDist,
      );
      const trimmedPts = this.trimHeadEnd(segPts, this.cellSize * 0.12);
      const d = pointsToRoundedPath(trimmedPts, this.cellSize * 0.24);
      const tip = segPts[segPts.length - 1];
      const tail = segPts[0];

      dom.shadow.setAttribute('d', d);
      dom.side.setAttribute('d', d);
      dom.body.setAttribute('d', d);
      dom.accent.setAttribute('d', d);
      dom.hintHalo.setAttribute('d', d);
      const headTransform = `translate(${tip.x.toFixed(2)}, ${tip.y.toFixed(2)}) rotate(${headAngleDeg.toFixed(1)})`;
      const sideInner = dom.group.querySelector('.head-side-inner');
      if (sideInner) sideInner.setAttribute('transform', headTransform);
      dom.tailDot.setAttribute('cx', tail.x.toFixed(2));
      dom.tailDot.setAttribute('cy', tail.y.toFixed(2));
      dom.headGroup.setAttribute(
        'transform',
        `translate(${tip.x.toFixed(2)}, ${tip.y.toFixed(2)}) rotate(${headAngleDeg.toFixed(1)})`,
      );
      const opacity = rawT > 0.72 ? Math.max(0, 1 - (rawT - 0.72) / 0.28) : 1;
      dom.group.style.opacity = opacity.toFixed(3);

      if (rawT < 1 && dom.group.isConnected) {
        const raf = requestAnimationFrame(step);
        this.animFrames.add(raf);
      } else {
        finish();
      }
    };

    const raf = requestAnimationFrame(step);
    this.animFrames.add(raf);
  }

  /** Elastic lunge into blocker + vermilion ripple feedback on blocking cell. */
  public animateBlocked(
    arrowId: string,
    blockerId: string | null,
    blockerCell: Cell | null,
  ): void {
    const dom = this.arrowDom.get(arrowId);
    if (!dom) return;

    const { dx, dy } = DIR_VEC[dom.arrow.dir];
    dom.group.classList.add('is-error');
    const lungePx = this.cellSize * 0.26;
    const duration = 310;
    const startTime = performance.now();

    if (blockerCell) {
      this.spawnBlockerRipple(this.cellCenter(blockerCell));
    }
    if (blockerId && this.arrowDom.has(blockerId)) {
      const bDom = this.arrowDom.get(blockerId)!;
      bDom.group.classList.remove('is-blocker-bump');
      void bDom.group.getBoundingClientRect();
      bDom.group.classList.add('is-blocker-bump');
      window.setTimeout(() => bDom.group.classList.remove('is-blocker-bump'), 360);
    }

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      // Fast forward impact + damped bounce recoil.
      let shift: number;
      if (t < 0.26) {
        shift = (t / 0.26) * lungePx;
      } else {
        const p = (t - 0.26) / 0.74;
        shift = lungePx * Math.cos(p * Math.PI * 2.5) * (1 - p);
      }
      dom.group.setAttribute(
        'transform',
        `translate(${(dx * shift).toFixed(2)}, ${(dy * shift).toFixed(2)})`,
      );

      if (t < 1) {
        const raf = requestAnimationFrame(step);
        this.animFrames.add(raf);
      } else {
        dom.group.removeAttribute('transform');
        dom.group.classList.remove('is-error');
      }
    };

    const raf = requestAnimationFrame(step);
    this.animFrames.add(raf);
  }

  private spawnBlockerRipple(pt: Point): void {
    const ring = createSvg('circle', {
      cx: pt.x,
      cy: pt.y,
      r: this.cellSize * 0.22,
      class: 'fx-blocker-ring',
    });
    this.fxLayer.appendChild(ring);
    window.setTimeout(() => ring.remove(), 480);
  }

  private spawnReleaseBurst(
    pt: Point,
    color: string,
    dx: number,
    dy: number,
    combo: number,
  ): void {
    const count = combo >= 3 ? 10 : 6;
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.4;
      const baseAngle = Math.atan2(dy, dx) + spread;
      const dist = this.cellSize * (0.45 + Math.random() * 0.55);
      const r = 3 + Math.random() * 3.5;
      const dot = createSvg('circle', {
        cx: pt.x,
        cy: pt.y,
        r,
        fill: color,
        class: 'fx-spark',
      });
      dot.style.setProperty('--tx', `${Math.cos(baseAngle) * dist}px`);
      dot.style.setProperty('--ty', `${Math.sin(baseAngle) * dist}px`);
      this.fxLayer.appendChild(dot);
      window.setTimeout(() => dot.remove(), 460);
    }
  }

  private spawnFloatLabel(pt: Point, text: string, isCascade: boolean): void {
    const el = createSvg('text', {
      x: pt.x,
      y: pt.y - 12,
      class: isCascade ? 'fx-float is-cascade' : 'fx-float',
      'text-anchor': 'middle',
    });
    el.textContent = text;
    this.fxLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 680);
  }

  private hitTestArrow(clientX: number, clientY: number): string | null {
    if (!this.level) return null;
    const ctm = this.svg.getScreenCTM();
    if (!ctm) return null;

    const pt = this.svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const local = pt.matrixTransform(ctm.inverse());

    const gx = Math.floor((local.x - this.pad) / this.cellSize);
    const gy = Math.floor((local.y - this.pad) / this.cellSize);

    // 1. Exact cell hit check.
    for (const dom of this.arrowDom.values()) {
      if (dom.arrow.cleared || dom.isAnimating) continue;
      for (const c of dom.arrow.cells) {
        if (c.x === gx && c.y === gy) return dom.arrow.id;
      }
    }

    // 2. Forgiving proximity check (helps thumb taps near narrow edges).
    let bestId: string | null = null;
    let bestDist = this.cellSize * 0.56;
    for (const dom of this.arrowDom.values()) {
      if (dom.arrow.cleared || dom.isAnimating) continue;
      for (const c of dom.arrow.cells) {
        const cc = this.cellCenter(c);
        const d = Math.hypot(local.x - cc.x, local.y - cc.y);
        if (d < bestDist) {
          bestDist = d;
          bestId = dom.arrow.id;
        }
      }
    }
    return bestId;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.onUnlockAudio();
    const id = this.hitTestArrow(e.clientX, e.clientY);
    if (!id) return;
    e.preventDefault();
    this.onArrowTap(id);
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') return;
    const id = this.hitTestArrow(e.clientX, e.clientY);
    if (id === this.hoveredId) return;
    if (this.hoveredId && this.arrowDom.has(this.hoveredId)) {
      this.arrowDom.get(this.hoveredId)!.group.classList.remove('is-hovered');
    }
    this.hoveredId = id;
    if (id && this.arrowDom.has(id)) {
      this.arrowDom.get(id)!.group.classList.add('is-hovered');
      this.svg.style.cursor = 'pointer';
    } else {
      this.svg.style.cursor = 'default';
    }
    this.refreshGuide();
  };

  private handlePointerLeave = (): void => {
    if (this.hoveredId && this.arrowDom.has(this.hoveredId)) {
      this.arrowDom.get(this.hoveredId)!.group.classList.remove('is-hovered');
    }
    this.hoveredId = null;
    this.svg.style.cursor = 'default';
    this.refreshGuide();
  };
}

function arrowToneColor(tone: number): string {
  const colors = ['#1E2A38', '#147A7D', '#D26B32', '#2E5D8B', '#54734E'];
  return colors[tone % colors.length];
}
