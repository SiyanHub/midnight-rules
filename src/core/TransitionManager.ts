import { ease, H, THEME, W } from '../data/theme';
import { inkPath } from '../ink/InkBrush';
import type { TransitionType } from './types';

const durations = { 'fade-black': 0.84, 'white-bloom': 0.82, 'ink-flood': 0.95, 'door-open': 1.1 };

export class TransitionManager {
  private type: TransitionType = 'fade-black';
  private time = 0;
  private swap: (() => void) | null = null;
  private active = false;

  get locked(): boolean { return this.active; }

  start(type: TransitionType, swap: () => void): boolean {
    if (this.active) return false;
    this.type = type;
    this.time = 0;
    this.swap = swap;
    this.active = true;
    return true;
  }

  update(dt: number): void {
    if (!this.active) return;
    this.time += dt;
    if (this.time >= durations[this.type] * 0.5 && this.swap) {
      const swap = this.swap;
      this.swap = null;
      swap();
    }
    if (this.time >= durations[this.type]) this.active = false;
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (!this.active) return;
    const progress = this.time / durations[this.type];
    const cover = ease(1 - Math.abs(progress * 2 - 1));
    ctx.save();
    if (this.type === 'ink-flood' && progress < 0.5) {
      const y = H + 45 - (H + 90) * cover;
      const edge = Array.from({ length: 49 }, (_, i) => ({ x: i * W / 48,
        y: y + Math.sin(i * 0.36 + progress * 12) * 11 + Math.sin(i * 0.9) * 3 }));
      inkPath(ctx, [...edge, { x: W, y: H + 5 }, { x: 0, y: H + 5 }], true);
      ctx.fillStyle = THEME.inkDeep;
      ctx.fill();
    } else if (this.type === 'door-open') {
      ctx.fillStyle = THEME.inkDeep;
      ctx.fillRect(0, 0, W * 0.5 * cover, H);
      ctx.fillRect(W - W * 0.5 * cover, 0, W * 0.5 * cover, H);
    } else {
      ctx.globalAlpha = cover;
      ctx.fillStyle = this.type === 'white-bloom' ? '#fffdf8' : THEME.inkDeep;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }
}
