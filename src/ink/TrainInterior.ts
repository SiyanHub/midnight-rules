import { THEME } from '../data/theme';
import { drawDryBrush, drawInkCircle, drawInkLine, drawInkPolygon, drawInkRect } from './InkBrush';
import { makeLayer } from './PaperTexture';
import { hash2D, signedHash } from './SeededNoise';

export function text(ctx: CanvasRenderingContext2D, label: string, x: number, y: number, size: number,
  color: string = THEME.inkDeep, align: CanvasTextAlign = 'center', mono = false, weight: number | string = 400): void {
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.font = `${weight} ${size}px ${mono ? THEME.fontMono : THEME.fontSerif}`;
  ctx.fillText(label, x, y);
}

export function wash(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, color);
  gradient.addColorStop(0.54, color);
  gradient.addColorStop(1, 'transparent');
  ctx.fillStyle = gradient;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

export function createTrainInterior(): HTMLCanvasElement {
  const { canvas, ctx } = makeLayer();
  drawInkPolygon(ctx, [{x:34,y:96},{x:1406,y:93},{x:1406,y:30},{x:34,y:30}], { fillColor: '#d8d4c9', alpha: 0.63, width: 0 });
  drawInkPolygon(ctx, [{x:34,y:755},{x:1406,y:751},{x:1406,y:810},{x:34,y:810}], { fillColor: '#a7a39a', alpha: 0.4, width: 0 });
  wash(ctx, 720, 460, 625, 390, 'rgba(15,16,18,.2)');
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(720, 0);
    ctx.scale(side, 1);
    const edge = { width: 4, alpha: 0.55, wobble: 1.8 };
    drawInkLine(ctx, 254, 107, 710, 78, edge);
    drawInkLine(ctx, 249, 135, 716, 119, { ...edge, width: 1.4 });
    drawInkLine(ctx, 253, 728, 707, 773, edge);
    drawInkLine(ctx, 267, 692, 712, 720, { ...edge, width: 1.4 });
    drawInkRect(ctx, 315, 225, 336, 228, { width: 4, wobble: 5, fillColor: '#c1beb5', alpha: 0.58 });
    drawInkRect(ctx, 328, 238, 308, 201, { width: 1.2, wobble: 2.3, fillColor: '#dedacf', alpha: 0.72 });
    for (let i = 0; i < 23; i++) {
      const y = 255 + hash2D(i, side, 208) * 169;
      drawInkLine(ctx, 330 + hash2D(i, 11) * 69, y, 629 - hash2D(i, 12) * 112, y + signedHash(i, 13) * 7,
        { width: 0.8 + hash2D(i, 14) * 2.1, alpha: 0.04 + hash2D(i, 15) * 0.11, taper: true, seed: i });
    }
    for (let i = 0; i < 12; i++) {
      const py = 158 + i * 50;
      drawDryBrush(ctx, 246, 382 + (py - 382) * 0.54, 690, py, { color: THEME.inkMid,
        spread: 24 + hash2D(i, side) * 27, bristles: 11, baseAlpha: 0.12 + hash2D(i, 44) * 0.24, seed: i + side * 7 });
    }
    drawInkLine(ctx, 539, 121, 539, 744, { width: 3.1, alpha: 0.43 });
    drawInkLine(ctx, 546, 124, 548, 739, { width: 1, color: THEME.paperBase, alpha: 0.8 });
    ctx.restore();
  }
  drawInkRect(ctx, 1027, 164, 92, 51, { fillColor: THEME.paperWarm, width: 1.35, wobble: 1 });
  for (let i = 0; i < 4; i++) drawInkLine(ctx, 1035, 173 + i * 8, 1088 - i * 3, 173 + i * 8, { width: 1, alpha: 0.46 });
  drawInkCircle(ctx, 1106, 192, 5.5, { fillColor: THEME.vermilion, width: 0, wobble: 0.7 });
  return canvas;
}

export function drawDoorPanel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number,
  tick: number, side: -1 | 1): void {
  drawInkRect(ctx, x, y, w, h, { fillColor: '#1a1b1d', color: THEME.inkDeep, width: 5, wobble: 3, boilTick: tick, seed: side * 43 });
  drawInkRect(ctx, x + 11, y + 12, w - 22, h - 22, { color: '#878179', width: 1.4, wobble: 1.8, boilTick: tick, alpha: 0.47 });
  drawInkRect(ctx, x + 23, y + 77, w - 46, h * 0.53, { fillColor: '#313235', color: '#837c70', width: 1.1, alpha: 0.8, wobble: 3, boilTick: tick });
  for (let i = 0; i < 14; i++) {
    const gy = y + 87 + i * 16;
    drawInkLine(ctx, x + 29, gy, x + w - 29, gy + 34 + signedHash(i, side) * 10,
      { color: '#a3a198', width: 1 + hash2D(i, 90) * 5, alpha: 0.04 + hash2D(i, 25) * 0.055, taper: true, seed: i });
  }
  drawDryBrush(ctx, x + 11, y + h - 77, x + w - 15, y + h - 61, { color: '#bcb8ad', bristles: 9, spread: 21, baseAlpha: .15 });
}

export function drawTrainDoors(ctx: CanvasRenderingContext2D, tick: number, time: string, t: number, gap = 0): void {
  drawInkRect(ctx, 463, 149, 514, 613, { fillColor: '#77716b', width: 7, wobble: 3.4, boilTick: tick });
  drawDoorPanel(ctx, 473 - gap, 159, 244, 590, tick, -1);
  drawDoorPanel(ctx, 723 + gap, 159, 244, 590, tick, 1);
  if (!gap) drawInkLine(ctx, 720, 162, 720, 746, { color: THEME.paperBase, width: 2, alpha: 0.7, wobble: 0.6, boilTick: tick });
  drawInkRect(ctx, 588, 80, 264, 55, { fillColor: THEME.inkDeep, width: 3, wobble: 2.5, boilTick: tick });
  text(ctx, time, 720, 108, time.length > 5 ? 22 : 27, THEME.paperBase, 'center', time.length <= 5);
  for (const x of [400, 1041]) {
    ctx.save();
    ctx.translate(x, 80);
    ctx.rotate(Math.sin(t * 1.8 + x) * 0.06);
    drawInkLine(ctx, 0, 0, 0, 38, { width: 4, boilTick: tick });
    drawInkCircle(ctx, 0, 52, 17, { width: 4.5, wobble: 2, boilTick: tick });
    ctx.restore();
  }
}
