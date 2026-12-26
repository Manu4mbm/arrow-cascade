/**
 * Lightweight canvas confetti for level wins. No assets, no dependencies.
 * Respects prefers-reduced-motion.
 */
const COLORS = ['--tone-0', '--tone-1', '--tone-2', '--tone-3', '--tone-4', '--gold'];

interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  rot: number;
  vr: number;
  color: string;
  shape: 0 | 1;
}

export function launchConfetti(intensity = 3): void {
  if (typeof window === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = document.createElement('canvas');
  canvas.className = 'confetti-canvas';
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = window.innerWidth;
  const H = window.innerHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return;
  }
  ctx.scale(dpr, dpr);

  const css = getComputedStyle(document.documentElement);
  const palette = COLORS.map((v) => css.getPropertyValue(v).trim() || '#f59e0b');
  const count = 60 + intensity * 30;
  const pieces: Piece[] = [];
  for (let i = 0; i < count; i++) {
    const fromLeft = i % 2 === 0;
    const angle = fromLeft
      ? -Math.PI / 2 + 0.25 + Math.random() * 0.55
      : -Math.PI / 2 - 0.25 - Math.random() * 0.55;
    const speed = 9 + Math.random() * 9;
    pieces.push({
      x: fromLeft ? W * 0.08 : W * 0.92,
      y: H * 0.72,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      w: 6 + Math.random() * 6,
      h: 9 + Math.random() * 8,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.35,
      color: palette[i % palette.length],
      shape: Math.random() < 0.3 ? 1 : 0,
    });
  }

  const start = performance.now();
  const DURATION = 2400;
  const frame = (now: number) => {
    const t = now - start;
    ctx.clearRect(0, 0, W, H);
    const fade = t > DURATION - 600 ? Math.max(0, (DURATION - t) / 600) : 1;
    for (const p of pieces) {
      p.vy += 0.32;
      p.vx *= 0.985;
      p.vy *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 1) {
        ctx.beginPath();
        ctx.arc(0, 0, p.w * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Flutter by squashing one axis over time.
        const squash = Math.abs(Math.cos(p.rot * 2));
        ctx.fillRect(-p.w / 2, (-p.h / 2) * squash, p.w, p.h * squash);
      }
      ctx.restore();
    }
    if (t < DURATION) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}
