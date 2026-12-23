import { H, THEME, W } from '../data/theme';
import { inkPath } from './InkBrush';

export class InkTide {
  level = 0;
  target = 0;
  private ripples: { x: number; start: number; amplitude: number }[] = [];

  update(dt: number, time: number): void {
    this.level += (this.target - this.level) * (1 - Math.exp(-dt * 3.7));
    if (Math.abs(this.level - this.target) < 0.002) this.level = this.target;
    this.ripples = this.ripples.filter(r => time - r.start < 1.1);
  }

  surface(x: number, time: number): number {
    const ripple = this.ripples.reduce((y, r) => {
      const d = Math.abs(r.x - x), age = time - r.start;
      return y + r.amplitude * Math.exp(-d * 0.015 - age * 3.2) * Math.cos(d * 0.08 - age * 12);
    }, 0);
    return H * (1 - this.level) + Math.sin(x * 0.008 + time * 1.9) * 7 + Math.sin(x * 0.021 - time * 2.8) * 3.5 + ripple;
  }

  ripple(x: number, time: number, amplitude = 9): void {
    if (this.ripples.length >= 14) this.ripples.shift();
    this.ripples.push({ x, start: time, amplitude });
  }

  draw(ctx: CanvasRenderingContext2D, time: number): void {
    if (this.level <= 0.002) return;
    for (const back of [true, false]) {
      const points = Array.from({ length: 101 }, (_, i) => {
        const x = i / 100 * W;
        return { x, y: this.surface(x, time + (back ? 0.74 : 0)) - (back ? 14 : 0) };
      });
      inkPath(ctx, [...points, { x: W, y: H + 20 }, { x: 0, y: H + 20 }], true);
      ctx.fillStyle = back ? 'rgba(15,16,18,.35)' : THEME.inkDeep;
      ctx.fill();
    }
  }
}
