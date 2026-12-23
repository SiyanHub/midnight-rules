import { H, THEME, W } from '../data/theme';
import { hash2D } from '../ink/SeededNoise';

/** CRT scanlines, deterministic tape tears and ink-black redaction bands. */
export class GlitchLayer {
  private intensity = 0;
  private readonly slice = document.createElement('canvas');

  trigger(amount = 1): void {
    this.intensity = Math.max(this.intensity, Math.min(1, amount));
  }

  update(dt: number): void {
    this.intensity = Math.max(0, this.intensity - dt * 1.45);
  }

  render(ctx: CanvasRenderingContext2D, boilTick: number, reducedMotion = false): void {
    ctx.save();
    ctx.fillStyle = 'rgba(15,16,18,.055)';
    for (let y = 0; y < H; y += 5) ctx.fillRect(0, y, W, 1);

    const vignette = ctx.createRadialGradient(W / 2, H / 2, H * 0.2, W / 2, H / 2, W * 0.67);
    vignette.addColorStop(0, 'rgba(8,9,10,0)');
    vignette.addColorStop(0.72, 'rgba(8,9,10,.08)');
    vignette.addColorStop(1, 'rgba(8,9,10,.58)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);

    if (reducedMotion) this.intensity = Math.min(this.intensity, 0.18);
    if (this.intensity > 0.04) this.tear(ctx, boilTick);
    ctx.restore();
  }

  private tear(ctx: CanvasRenderingContext2D, tick: number): void {
    const source = ctx.canvas;
    if (this.slice.width !== source.width || this.slice.height !== source.height) {
      this.slice.width = source.width;
      this.slice.height = source.height;
    }
    const copy = this.slice.getContext('2d', { alpha: false });
    if (!copy) return;
    copy.drawImage(source, 0, 0);
    const scaleX = source.width / W;
    const scaleY = source.height / H;
    const strength = this.intensity;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const slices = 3 + Math.floor(strength * 7);
    for (let i = 0; i < slices; i++) {
      const seed = tick * 31 + i * 17;
      const y = Math.floor(hash2D(i, 3, seed) * source.height);
      const h = Math.max(2, Math.floor((2 + hash2D(i, 7, seed) * 20) * scaleY));
      const shift = (hash2D(i, 11, seed) * 2 - 1) * 42 * strength * scaleX;
      ctx.drawImage(this.slice, 0, y, source.width, h, shift, y, source.width, h);
      if (i % 3 === 0) {
        ctx.fillStyle = `rgba(200,52,42,${0.05 + strength * 0.13})`;
        ctx.fillRect(0, y, source.width, Math.max(1, h * 0.18));
      }
    }
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.18 + strength * 0.42;
    ctx.fillStyle = THEME.inkDeep;
    const bandY = (hash2D(tick, 19, 515) * 0.72 + 0.08) * H;
    ctx.fillRect(0, bandY, W, 3 + strength * 10);
    ctx.fillStyle = THEME.vermilion;
    ctx.fillRect(W * 0.66, bandY + 4, W * 0.19, 2);
    ctx.restore();
  }
}
