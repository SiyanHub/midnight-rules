import type { Point } from '../core/types';
import { THEME } from '../data/theme';
import { fbm1D, hash2D, signedHash } from './SeededNoise';

interface Stroke {
  color?: string; width?: number; wobble?: number; boilTick?: number;
  seed?: number; alpha?: number; taper?: boolean; fillColor?: string;
}

export function inkPath(ctx: CanvasRenderingContext2D, points: readonly Point[], closed = false): void {
  const first = points[0];
  ctx.beginPath();
  if (!first) return;
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
  }
  if (points.length > 1) {
    const last = points[points.length - 1];
    ctx.lineTo(last.x, last.y);
  }
  if (closed) ctx.closePath();
}

function samples(x1: number, y1: number, x2: number, y2: number, seed: number, tick: number, wobble: number): Point[] {
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1, steps = Math.max(2, Math.ceil(len / 9));
  const result: Point[] = [{ x: x1, y: y1 }];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const n = (signedHash(i, seed, 777) * 0.72 + signedHash(i, seed + tick * 13, 307) * 0.28) * wobble;
    result.push({ x: x1 + dx * t - dy / len * n, y: y1 + dy * t + dx / len * n });
  }
  result.push({ x: x2, y: y2 });
  return result;
}

export function drawInkLine(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number,
  { color = THEME.inkDeep, width = 2.2, wobble = 2.4, boilTick = 0, seed = 1, alpha = 1, taper = false }: Stroke = {}): void {
  const points = samples(x1, y1, x2, y2, seed, boilTick, wobble);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (taper) {
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const nx = -(y2 - y1) / len, ny = (x2 - x1) / len;
    const side = (direction: number) => points.map((p, i) => {
      const offset = direction * width * 0.5 * Math.pow(Math.sin(i / (points.length - 1) * Math.PI), 0.65);
      return { x: p.x + nx * offset, y: p.y + ny * offset };
    });
    inkPath(ctx, [...side(1), ...side(-1).reverse()], true);
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    inkPath(ctx, points);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawInkPolygon(ctx: CanvasRenderingContext2D, vertices: readonly Point[],
  { color = THEME.inkDeep, width = 2, wobble = 1.7, boilTick = 0, seed = 1, alpha = 1, fillColor }: Stroke = {}): void {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.beginPath();
  vertices.forEach((p, i) => {
    const next = vertices[(i + 1) % vertices.length];
    const edge = samples(p.x, p.y, next.x, next.y, seed + i * 17, boilTick, wobble);
    if (i === 0) ctx.moveTo(p.x, p.y);
    for (let j = 1; j < edge.length - 1; j++) {
      const a = edge[j], b = edge[j + 1];
      ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
    ctx.lineTo(next.x, next.y);
  });
  ctx.closePath();
  if (fillColor) { ctx.fillStyle = fillColor; ctx.fill(); }
  if (width > 0) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

export function drawInkRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, opts?: Stroke): void {
  drawInkPolygon(ctx, [{x,y}, {x:x+w,y}, {x:x+w,y:y+h}, {x,y:y+h}], opts);
}

export function drawInkCircle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number,
  { color = THEME.inkDeep, width = 1.6, wobble = 2, boilTick = 0, seed = 1, alpha = 1, fillColor }: Stroke = {}): void {
  if (radius <= 0) return;
  const points = Array.from({ length: 37 }, (_, i) => {
    const a = i % 36 / 36 * Math.PI * 2;
    const r = Math.max(0.1, radius + fbm1D(a * 2.2 + boilTick * 0.37, seed) * wobble);
    return { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r };
  });
  ctx.save();
  ctx.globalAlpha *= alpha;
  inkPath(ctx, points, true);
  if (fillColor) { ctx.fillStyle = fillColor; ctx.fill(); }
  if (width > 0) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); }
  ctx.restore();
}

export function drawDryBrush(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number,
  { bristles = 10, spread = 24, color = THEME.inkDeep, boilTick = 0, seed = 5, baseAlpha = 0.72 }:
  { bristles?: number; spread?: number; color?: string; boilTick?: number; seed?: number; baseAlpha?: number } = {}): void {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
  for (let i = 0; i < bristles; i++) {
    const offset = (i / Math.max(1, bristles - 1) - 0.5) * spread;
    const px = x1 - dy / len * offset, py = y1 + dx / len * offset;
    const start = hash2D(i, 1, seed) * 0.22, end = 0.76 + hash2D(i, 2, seed) * 0.24;
    const gap = 0.27 + hash2D(i, 3, seed) * 0.36;
    const style = { color, boilTick, width: 0.8 + hash2D(i, 4, seed) * 2.7,
      alpha: baseAlpha * (0.24 + 0.76 * hash2D(i, 5, seed)), seed: seed + i, wobble: 2, taper: true };
    drawInkLine(ctx, px + dx * start, py + dy * start, px + dx * gap, py + dy * gap, style);
    drawInkLine(ctx, px + dx * (gap + 0.04), py + dy * (gap + 0.04), px + dx * end, py + dy * end, style);
  }
}

export function drawInkSplatter(ctx: CanvasRenderingContext2D, x: number, y: number, count: number,
  radius: number, seed: number, color: string = THEME.inkDeep): void {
  ctx.save();
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const a = hash2D(i, 0, seed) * Math.PI * 2, d = hash2D(i, 1, seed) * radius;
    const size = 0.6 + hash2D(i, 2, seed) * (i ? radius * 0.07 : radius * 0.14);
    ctx.beginPath();
    ctx.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d, size * 1.5, size, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawInkStamp(ctx: CanvasRenderingContext2D, x: number, y: number, text: string,
  size: number, angle = 0, tick = 0): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  drawInkRect(ctx, -size / 2, -size / 2, size, size,
    { color: THEME.vermilion, fillColor: THEME.vermilion, width: 2.5, boilTick: tick });
  drawInkRect(ctx, -size * 0.42, -size * 0.42, size * 0.84, size * 0.84,
    { color: THEME.paperBase, width: size * 0.018, wobble: 0.8, alpha: 0.7, boilTick: tick });
  ctx.fillStyle = THEME.paperBase;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${size * 0.33}px ${THEME.fontSerif}`;
  const glyphs = Array.from(text).slice(0, 4);
  glyphs.forEach((ch, i) => {
    const x = glyphs.length <= 2 ? 0 : i < 2 ? size * 0.19 : -size * 0.19;
    const y = glyphs.length === 1 ? 0 : i % 2 === 0 ? -size * 0.19 : size * 0.19;
    ctx.fillText(ch, x, y);
  });
  for (let i = 0; i < 6; i++) {
    const px = signedHash(i, 1, 99) * size * 0.47, py = signedHash(i, 2, 99) * size * 0.47;
    drawInkLine(ctx, px, py, px + size * 0.08, py + size * 0.03,
      { color: THEME.paperBase, width: 0.8, wobble: 1, alpha: 0.42 });
  }
  ctx.restore();
}
