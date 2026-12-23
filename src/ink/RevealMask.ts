import type { Point } from '../core/types';
import { H, THEME, W } from '../data/theme';
import { drawInkLine } from './InkBrush';
import { createPaperTexture, makeLayer } from './PaperTexture';
import { hash2D } from './SeededNoise';

const columns = 32, rows = 18;
const core = { left: 4, right: 27, top: 2, bottom: 15 };
const cells = (core.right - core.left + 1) * (core.bottom - core.top + 1);

export class RevealMask {
  private readonly layer = makeLayer();
  private readonly grid = new Uint8Array(columns * rows);
  private readonly brushes = new Map<number, HTMLCanvasElement>();
  private cleared = 0;
  private assist = 0;

  constructor(glass = false) {
    const { ctx } = this.layer;
    if (!glass) {
      ctx.drawImage(createPaperTexture(), 0, 0);
      return;
    }
    ctx.fillStyle = 'rgba(243, 240, 232, 0.88)';
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 190; i++) {
      const x = hash2D(i, 1, 47) * W, y = hash2D(i, 2, 47) * H;
      const length = 1 + hash2D(i, 3, 47) ** 4 * 42;
      drawInkLine(ctx, x, y, x + 1, y + length, { alpha: 0.04 + hash2D(i, 4, 47) * 0.12, width: 1.2, taper: length > 4 });
      drawInkLine(ctx, x + 1.4, y - 1, x + 2.2, y + length - 1, { color: '#fffdf8', alpha: 0.6, width: 0.8 });
    }
  }

  get revealedRatio(): number { return this.cleared / cells; }

  eraseAlong(a: Point, b: Point, radius: number): void {
    const distance = Math.hypot(b.x - a.x, b.y - a.y);
    if (distance < 0.01) return;
    const steps = Math.ceil(distance / 8);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      this.erase({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, radius);
    }
  }

  erase(point: Point, radius: number): void {
    const { ctx } = this.layer;
    const brush = this.brush(radius);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(brush, point.x - brush.width / 2, point.y - brush.height / 2);
    ctx.globalCompositeOperation = 'source-over';
    const cw = W / columns, ch = H / rows;
    const left = Math.max(core.left, Math.floor((point.x - radius) / cw));
    const right = Math.min(core.right, Math.floor((point.x + radius) / cw));
    const top = Math.max(core.top, Math.floor((point.y - radius) / ch));
    const bottom = Math.min(core.bottom, Math.floor((point.y + radius) / ch));
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const index = y * columns + x;
        if (!this.grid[index] && Math.hypot((x + 0.5) * cw - point.x, (y + 0.5) * ch - point.y) <= radius * 0.88) {
          this.grid[index] = 1;
          this.cleared++;
        }
      }
    }
  }

  assistErase(): void {
    const width = core.right - core.left + 1, height = core.bottom - core.top + 1;
    for (let tries = 0; tries < cells; tries++) {
      const next = this.assist++ * 131 % cells;
      const x = core.left + next % width, y = core.top + Math.floor(next / width) % height;
      if (this.grid[y * columns + x]) continue;
      this.erase({ x: (x + 0.5) * W / columns, y: (y + 0.5) * H / rows }, 128);
      break;
    }
  }

  draw(ctx: CanvasRenderingContext2D, alpha = 1): void {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.drawImage(this.layer.canvas, 0, 0);
    ctx.restore();
  }

  private brush(radius: number): HTMLCanvasElement {
    const saved = this.brushes.get(radius);
    if (saved) return saved;
    const size = Math.ceil(radius * 2.8), center = size / 2;
    const { canvas, ctx } = makeLayer(size, size);
    for (const [ox, oy, scale] of [[0, 0, 1], [-0.36, 0.21, 0.62], [0.26, -0.39, 0.55], [0.34, 0.29, 0.54]]) {
      const x = center + ox * radius, y = center + oy * radius;
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius * scale);
      gradient.addColorStop(0, '#000');
      gradient.addColorStop(0.67, '#000');
      gradient.addColorStop(0.86, 'rgba(0,0,0,.65)');
      gradient.addColorStop(1, 'transparent');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, size, size);
    }
    this.brushes.set(radius, canvas);
    return canvas;
  }
}
