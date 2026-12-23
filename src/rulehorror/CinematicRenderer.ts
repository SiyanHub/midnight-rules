import { THEME, W, H, clamp } from '../data/theme';
import { drawEndingIllustration } from '../ink/EndingIllustrations';
import {
  drawDryBrush,
  drawInkCircle,
  drawInkLine,
  drawInkPolygon,
  drawInkRect,
  drawInkSplatter,
  drawInkStamp,
} from '../ink/InkBrush';
import { createPaperTexture } from '../ink/PaperTexture';
import { hash2D, signedHash } from '../ink/SeededNoise';
import { createTrainInterior, drawTrainDoors, text, wash } from '../ink/TrainInterior';
import type { EndingDef, EndingTone, RouteId, SceneKind } from './types';

export interface CinematicFrame {
  scene: SceneKind;
  elapsed: number;
  boilTick: number;
  route?: RouteId;
  tension: number;
  endingTone?: EndingTone;
}

type Pair = readonly [number, number];
interface BrushOptions {
  color?: string;
  width?: number;
  wobble?: number;
  boilTick?: number;
  seed?: number;
  alpha?: number;
  taper?: boolean;
  fillColor?: string;
}
type LineOptions = BrushOptions;
type PolygonOptions = BrushOptions;
type CircleOptions = BrushOptions;

let paperCache: HTMLCanvasElement | undefined;
let trainCache: HTMLCanvasElement | undefined;

const routeArt = {
  train: 'B',
  village: 'C',
  tower: 'A',
} as const;

const sceneCamera: Record<SceneKind, string> = {
  title: 'ARCHIVE / 00',
  briefing: 'ARCHIVE / 03',
  train: 'CAM 09 / CARRIAGE',
  village: 'CAM 17 / VILLAGE',
  redlist: 'CAM 17B / NAME BOARD',
  tower: 'CAM 13 / ELEVATOR',
  mirror: 'CAM 04 / OLD HOUSE',
  control: 'CAM 00 / CONTROL',
  ending: 'ARCHIVE / FINAL',
};

function paper(): HTMLCanvasElement {
  paperCache ??= createPaperTexture();
  return paperCache;
}

function trainInterior(): HTMLCanvasElement {
  trainCache ??= createTrainInterior();
  return trainCache;
}

function points(pairs: readonly Pair[]): { x: number; y: number }[] {
  return pairs.map(([x, y]) => ({ x, y }));
}

function line(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number,
  tick: number, options: LineOptions = {}): void {
  drawInkLine(ctx, x1, y1, x2, y2, { ...options, boilTick: tick });
}

function polygon(ctx: CanvasRenderingContext2D, pairs: readonly Pair[], tick: number,
  options: PolygonOptions = {}): void {
  drawInkPolygon(ctx, points(pairs), { ...options, boilTick: tick });
}

function rect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number,
  tick: number, options: PolygonOptions = {}): void {
  drawInkRect(ctx, x, y, width, height, { ...options, boilTick: tick });
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number,
  tick: number, options: CircleOptions = {}): void {
  drawInkCircle(ctx, x, y, radius, { ...options, boilTick: tick });
}

function shape(ctx: CanvasRenderingContext2D, pairs: readonly Pair[], fill: string, tick: number,
  seed: number, alpha = 1, width = 0, wobble = 2.2): void {
  polygon(ctx, pairs, tick, { fillColor: fill, width, color: THEME.inkDeep, seed, alpha, wobble });
}

function timecode(elapsed: number): string {
  const total = Math.max(0, Math.floor(elapsed));
  const minutes = String(Math.floor(total / 60)).padStart(2, '0');
  const seconds = String(total % 60).padStart(2, '0');
  const frames = String(Math.floor((elapsed % 1) * 24)).padStart(2, '0');
  return `00:${minutes}:${seconds}:${frames}`;
}

function drawPaper(ctx: CanvasRenderingContext2D, darkness = 0): void {
  ctx.drawImage(paper(), 0, 0);
  if (darkness > 0) {
    ctx.fillStyle = `rgba(15,16,18,${clamp(darkness)})`;
    ctx.fillRect(0, 0, W, H);
  }
}

function drawVignette(ctx: CanvasRenderingContext2D, strength: number): void {
  const gradient = ctx.createRadialGradient(W * 0.5, H * 0.47, H * 0.16, W * 0.5, H * 0.5, W * 0.67);
  gradient.addColorStop(0, 'rgba(8,9,10,0)');
  gradient.addColorStop(0.68, `rgba(8,9,10,${strength * 0.18})`);
  gradient.addColorStop(1, `rgba(8,9,10,${strength})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);
}

function drawScanlines(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number,
  tick: number, alpha: number, seed = 71): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  ctx.fillStyle = `rgba(15,16,18,${alpha})`;
  const offset = (tick * 3 + seed) % 7;
  for (let row = -offset; row < height; row += 7) ctx.fillRect(x, y + row, width, 1);
  ctx.fillStyle = `rgba(243,240,232,${alpha * 0.55})`;
  for (let row = 3 - offset; row < height; row += 11) ctx.fillRect(x, y + row, width, 1);
  ctx.restore();
}

function drawNoise(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number,
  tick: number, seed: number, count = 90): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  for (let i = 0; i < count; i++) {
    const px = x + hash2D(i, 1, seed + tick * 17) * width;
    const py = y + hash2D(i, 2, seed + tick * 17) * height;
    const light = hash2D(i, 3, seed) > 0.58;
    ctx.fillStyle = light ? 'rgba(243,240,232,.16)' : 'rgba(15,16,18,.2)';
    ctx.fillRect(px, py, 1 + hash2D(i, 4, seed) * 2.2, 1);
  }
  ctx.restore();
}

function drawMonitorFrame(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number,
  tick: number, label: string, seed: number): void {
  rect(ctx, x, y, width, height, tick, {
    fillColor: 'rgba(15,16,18,.9)', color: THEME.inkMid, width: 5, wobble: 3, seed,
  });
  rect(ctx, x + 9, y + 9, width - 18, height - 18, tick, {
    color: 'rgba(243,240,232,.34)', width: 1.1, wobble: 1.4, seed: seed + 1,
  });
  const arm = 24;
  for (const [cx, cy, sx, sy] of [
    [x - 8, y - 8, 1, 1], [x + width + 8, y - 8, -1, 1],
    [x - 8, y + height + 8, 1, -1], [x + width + 8, y + height + 8, -1, -1],
  ] as const) {
    line(ctx, cx, cy, cx + arm * sx, cy, tick, { color: THEME.vermilion, width: 2, alpha: 0.72, seed });
    line(ctx, cx, cy, cx, cy + arm * sy, tick, { color: THEME.vermilion, width: 2, alpha: 0.72, seed: seed + 2 });
  }
  text(ctx, label, x + 16, y + height - 20, 12, 'rgba(243,240,232,.62)', 'left', true);
}

function drawSurveillance(ctx: CanvasRenderingContext2D, elapsed: number, tick: number, tension: number,
  scene: SceneKind): void {
  const amount = clamp(tension);
  ctx.save();
  circle(ctx, 58, 48, 5.2, tick, { fillColor: THEME.vermilion, width: 0, wobble: 0.6, seed: 3 });
  text(ctx, `REC ${timecode(elapsed)}`, 76, 48, 13, 'rgba(243,240,232,.7)', 'left', true);
  text(ctx, sceneCamera[scene], W - 54, 48, 12, 'rgba(243,240,232,.52)', 'right', true);

  const inset = 28;
  const arm = 42;
  for (const [x, y, sx, sy] of [
    [inset, inset, 1, 1], [W - inset, inset, -1, 1],
    [inset, H - inset, 1, -1], [W - inset, H - inset, -1, -1],
  ] as const) {
    line(ctx, x, y, x + arm * sx, y, tick, { color: 'rgba(243,240,232,.34)', width: 1.2, wobble: 0.7, seed: 9 });
    line(ctx, x, y, x, y + arm * sy, tick, { color: 'rgba(243,240,232,.34)', width: 1.2, wobble: 0.7, seed: 11 });
  }

  drawScanlines(ctx, 0, 0, W, H, tick, 0.022 + amount * 0.026, 19);
  drawNoise(ctx, 0, 0, W, H, tick, 431, 80);

  if (amount > 0.48 && tick % 17 < 2) {
    const y = 80 + hash2D(tick, 7, 901) * (H - 160);
    const height = 2 + hash2D(tick, 9, 903) * 8;
    ctx.fillStyle = `rgba(200,52,42,${0.08 + amount * 0.12})`;
    ctx.fillRect(0, y, W, height);
    line(ctx, 0, y, W, y + signedHash(tick, 4, 905) * 3, tick, {
      color: THEME.vermilion, width: 1.2, alpha: 0.42, wobble: 1.4, seed: tick,
    });
  }

  text(ctx, `SIGNAL ${Math.round(96 - amount * 41)}%`, W - 54, H - 44, 11, 'rgba(243,240,232,.42)', 'right', true);
  ctx.restore();
}

function drawSilhouette(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, tick: number,
  seed: number, color: string = THEME.inkDeep, alpha = 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  circle(ctx, 0, -54, 10, tick, { fillColor: color, width: 0, wobble: 1.3, seed, alpha });
  shape(ctx, [[-15, -39], [-20, -8], [-13, 0], [13, 0], [20, -8], [15, -39], [7, -45], [-7, -45]],
    color, tick, seed + 1, alpha, 0, 1.4);
  line(ctx, -8, 0, -11, 32, tick, { color, width: 7, alpha, taper: true, seed: seed + 2, wobble: 1 });
  line(ctx, 8, 0, 11, 32, tick, { color, width: 7, alpha, taper: true, seed: seed + 3, wobble: 1 });
  ctx.restore();
}

function drawLantern(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, tick: number,
  seed: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  line(ctx, 0, -72, 0, -34, tick, { width: 2.2, alpha: 0.72, seed });
  circle(ctx, 0, 0, 24, tick, { fillColor: THEME.vermilion, color: THEME.inkDeep, width: 2, wobble: 2.4, seed });
  line(ctx, -17, -12, 17, -12, tick, { color: THEME.inkDeep, width: 2, alpha: 0.62, seed: seed + 1 });
  line(ctx, -17, 12, 17, 12, tick, { color: THEME.inkDeep, width: 2, alpha: 0.62, seed: seed + 2 });
  line(ctx, 0, 24, 0, 44, tick, { color: THEME.vermilion, width: 3, alpha: 0.74, seed: seed + 3 });
  ctx.restore();
}

function drawRoof(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number,
  tick: number, seed: number, alpha = 1): void {
  shape(ctx, [
    [x - width * 0.12, y], [x + width * 0.16, y - height * 0.18],
    [x + width * 0.5, y - height * 0.62], [x + width * 0.84, y - height * 0.18],
    [x + width * 1.12, y], [x + width * 0.92, y + height * 0.14],
    [x + width * 0.08, y + height * 0.14],
  ], THEME.inkDeep, tick, seed, alpha, 0, 3.4);
  rect(ctx, x + width * 0.12, y + height * 0.1, width * 0.76, height * 0.72, tick, {
    fillColor: THEME.inkMid, width: 1.4, color: THEME.inkDeep, alpha: alpha * 0.82, seed: seed + 1,
  });
}

function drawClock(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, tick: number): void {
  circle(ctx, x, y, radius, tick, { fillColor: 'rgba(243,240,232,.9)', width: 5, wobble: 3.2, seed: 51 });
  circle(ctx, x, y, radius * 0.82, tick, { width: 1.4, alpha: 0.48, wobble: 1.6, seed: 52 });
  for (let i = 0; i < 12; i++) {
    const angle = i / 12 * Math.PI * 2 - Math.PI / 2;
    const inner = radius * (i % 3 === 0 ? 0.68 : 0.75);
    line(ctx, x + Math.cos(angle) * inner, y + Math.sin(angle) * inner,
      x + Math.cos(angle) * radius * 0.88, y + Math.sin(angle) * radius * 0.88,
      tick, { width: i % 3 === 0 ? 3 : 1.4, alpha: 0.76, seed: 60 + i, wobble: 0.8 });
  }
  const minute = -Math.PI / 2 + (59 / 60) * Math.PI * 2;
  const hour = -Math.PI / 2 + (11.98 / 12) * Math.PI * 2;
  line(ctx, x, y, x + Math.cos(hour) * radius * 0.43, y + Math.sin(hour) * radius * 0.43,
    tick, { width: 6, taper: true, seed: 81, wobble: 1 });
  line(ctx, x, y, x + Math.cos(minute) * radius * 0.66, y + Math.sin(minute) * radius * 0.66,
    tick, { color: THEME.vermilion, width: 4, taper: true, seed: 82, wobble: 1 });
  circle(ctx, x, y, 7, tick, { fillColor: THEME.vermilion, width: 0, seed: 83 });
  text(ctx, '23:59', x, y + radius * 0.48, radius * 0.17, THEME.inkDeep, 'center', true, 700);
}

function drawTitle(ctx: CanvasRenderingContext2D, elapsed: number, tick: number, tension: number): void {
  drawPaper(ctx, 0.36);
  wash(ctx, 720, 410, 690, 430, 'rgba(243,240,232,.16)');
  wash(ctx, 240, 210, 330, 300, 'rgba(243,240,232,.12)');

  const vanishX = 900, vanishY = 388;
  for (let i = 0; i < 7; i++) {
    const bottomX = -160 + i * 290;
    line(ctx, bottomX, H + 30, vanishX + (i - 3) * 11, vanishY, tick, {
      color: i % 2 ? THEME.inkWash : THEME.inkMid, width: 1.2 + i * 0.28,
      alpha: 0.22 + i * 0.04, seed: 100 + i, wobble: 2.2,
    });
  }
  for (let i = 0; i < 8; i++) {
    const t = (i + 1) / 9;
    const y = vanishY + Math.pow(t, 1.8) * (H - vanishY);
    const spread = 40 + Math.pow(t, 1.4) * 760;
    line(ctx, vanishX - spread, y, vanishX + spread, y, tick, {
      color: THEME.inkWash, width: 1 + t * 2.6, alpha: 0.12 + t * 0.2, seed: 130 + i,
    });
  }

  drawClock(ctx, 282, 236, 126, tick);

  rect(ctx, 792, 208, 286, 382, tick, {
    fillColor: THEME.inkDeep, width: 7, wobble: 4.2, seed: 161,
  });
  rect(ctx, 816, 232, 238, 334, tick, {
    fillColor: 'rgba(243,240,232,.9)', color: THEME.inkMid, width: 2, wobble: 2.4, seed: 162,
  });
  wash(ctx, 935, 395, 118, 176, 'rgba(255,253,248,.72)');
  line(ctx, 935, 236, 935, 564, tick, { color: THEME.vermilion, width: 2.4, alpha: 0.74, seed: 163 });
  text(ctx, '末班进站', 935, 184, 24, THEME.paperBase, 'center', false, 700);
  circle(ctx, 1046, 398, 6, tick, { fillColor: THEME.vermilion, width: 0, seed: 164 });

  drawSilhouette(ctx, 698, 650, 0.9, tick, 171, THEME.inkDeep, 0.88);
  drawSilhouette(ctx, 1138, 622, 0.68, tick, 172, THEME.inkMid, 0.66);

  const threadY = 360 + Math.sin(elapsed * 0.7) * 8;
  line(ctx, 408, threadY, 792, 474, tick, { color: THEME.vermilion, width: 2.2, alpha: 0.68, seed: 181 });
  line(ctx, 792, 474, 1078, 590, tick, { color: THEME.vermilion, width: 1.6, alpha: 0.52, seed: 182 });

  drawDryBrush(ctx, 60, 726, 610, 704, { color: THEME.inkMid, bristles: 18, spread: 38, baseAlpha: 0.2, seed: 191, boilTick: tick });
  drawVignette(ctx, 0.56 + tension * 0.18);
  drawSurveillance(ctx, elapsed, tick, tension, 'title');
}

function drawMiniTrain(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number,
  tick: number): void {
  rect(ctx, x, y, width, height, tick, { fillColor: '#222326', width: 0, seed: 201 });
  const gap = width * 0.08;
  rect(ctx, x + gap, y + height * 0.12, width * 0.38, height * 0.7, tick, {
    fillColor: '#35363a', color: '#8f8a80', width: 1.4, seed: 202,
  });
  rect(ctx, x + width * 0.54, y + height * 0.12, width * 0.38, height * 0.7, tick, {
    fillColor: '#35363a', color: '#8f8a80', width: 1.4, seed: 203,
  });
  for (let i = 0; i < 4; i++) {
    const wy = y + height * (0.24 + i * 0.14);
    line(ctx, x + width * 0.1, wy, x + width * 0.9, wy, tick, {
      color: THEME.paperBase, width: 1, alpha: 0.16, seed: 204 + i,
    });
  }
  line(ctx, x + width * 0.5, y + height * 0.14, x + width * 0.5, y + height * 0.82,
    tick, { color: THEME.vermilion, width: 2, alpha: 0.76, seed: 209 });
}

function drawMiniVillage(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number,
  tick: number): void {
  rect(ctx, x, y, width, height, tick, { fillColor: '#d7d1c4', width: 0, seed: 221 });
  wash(ctx, x + width * 0.5, y + height * 0.62, width * 0.62, height * 0.52, 'rgba(15,16,18,.34)');
  drawRoof(ctx, x + width * 0.04, y + height * 0.66, width * 0.42, height * 0.42, tick, 222, 0.88);
  drawRoof(ctx, x + width * 0.52, y + height * 0.58, width * 0.44, height * 0.5, tick, 223, 0.94);
  rect(ctx, x + width * 0.67, y + height * 0.18, width * 0.23, height * 0.42, tick, {
    fillColor: '#6f201c', color: THEME.vermilion, width: 2, seed: 224,
  });
  for (let i = 0; i < 5; i++) {
    line(ctx, x + width * 0.7, y + height * (0.24 + i * 0.065),
      x + width * 0.87, y + height * (0.24 + i * 0.065), tick, {
        color: THEME.paperBase, width: 1, alpha: 0.52, seed: 225 + i,
      });
  }
}

function drawMiniTower(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number,
  tick: number): void {
  rect(ctx, x, y, width, height, tick, { fillColor: '#1d1e20', width: 0, seed: 241 });
  const cx = x + width * 0.5;
  for (let i = 0; i < 5; i++) {
    line(ctx, x + width * (0.08 + i * 0.21), y + height, cx, y + height * 0.18,
      tick, { color: THEME.inkWash, width: 1.2, alpha: 0.38, seed: 242 + i });
  }
  rect(ctx, cx - width * 0.18, y + height * 0.12, width * 0.36, height * 0.76, tick, {
    fillColor: '#2d2e31', color: '#8c877d', width: 2, seed: 248,
  });
  text(ctx, '13', cx, y + height * 0.3, height * 0.2, THEME.vermilion, 'center', true, 700);
  for (let i = 0; i < 6; i++) {
    circle(ctx, x + width * (0.12 + (i % 3) * 0.08), y + height * (0.62 + Math.floor(i / 3) * 0.11),
      3.2, tick, { fillColor: i === 4 ? THEME.vermilion : THEME.paperBase, width: 0, seed: 250 + i });
  }
}

function drawBriefing(ctx: CanvasRenderingContext2D, elapsed: number, tick: number, tension: number): void {
  drawPaper(ctx);
  wash(ctx, 720, 390, 650, 350, 'rgba(15,16,18,.08)');
  const panelY = 176, panelW = 318, panelH = 420, gap = 54;
  const startX = (W - (panelW * 3 + gap * 2)) / 2;
  const panels = [drawMiniTrain, drawMiniVillage, drawMiniTower];
  panels.forEach((paint, index) => {
    const x = startX + index * (panelW + gap);
    drawMonitorFrame(ctx, x, panelY, panelW, panelH, tick, `ROUTE 0${index + 1}`, 300 + index * 20);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 12, panelY + 12, panelW - 24, panelH - 48);
    ctx.clip();
    paint(ctx, x + 12, panelY + 12, panelW - 24, panelH - 48, tick);
    drawScanlines(ctx, x + 12, panelY + 12, panelW - 24, panelH - 48, tick, 0.05, 320 + index);
    drawNoise(ctx, x + 12, panelY + 12, panelW - 24, panelH - 48, tick, 340 + index, 36);
    ctx.restore();
    text(ctx, ['01', '02', '03'][index], x + panelW / 2, panelY + panelH + 42, 20,
      index === 1 ? THEME.vermilion : THEME.inkMid, 'center', true, 700);
  });

  const threadY = 116 + Math.sin(elapsed * 0.8) * 5;
  line(ctx, startX + panelW / 2, threadY, startX + (panelW + gap) * 2 + panelW / 2, threadY + 4,
    tick, { color: THEME.vermilion, width: 2.2, alpha: 0.58, seed: 381 });
  for (let i = 0; i < 3; i++) {
    const x = startX + i * (panelW + gap) + panelW / 2;
    line(ctx, x, threadY, x, panelY - 12, tick, { color: THEME.vermilion, width: 1.5, alpha: 0.48, seed: 382 + i });
    circle(ctx, x, threadY, 5, tick, { fillColor: THEME.vermilion, width: 0, seed: 385 + i });
  }

  drawInkStamp(ctx, 720, 682, '规则', 76, -0.045, tick);
  drawDryBrush(ctx, 150, 736, 1290, 728, { color: THEME.inkMid, bristles: 16, spread: 26, baseAlpha: 0.16, seed: 391, boilTick: tick });
  drawVignette(ctx, 0.18 + tension * 0.2);
  drawSurveillance(ctx, elapsed, tick, tension * 0.7, 'briefing');
}

function drawTrain(ctx: CanvasRenderingContext2D, elapsed: number, tick: number, tension: number): void {
  drawPaper(ctx, 0.12);
  ctx.drawImage(trainInterior(), 0, 0);
  wash(ctx, 720, 430, 590, 390, 'rgba(15,16,18,.36)');
  drawTrainDoors(ctx, tick, '00:00:17', elapsed);

  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = side < 0 ? 150 + i * 142 : 858 + i * 142;
      const y = 500 + (i % 2) * 8;
      const odd = i % 2 === 0;
      rect(ctx, x, y, 112, 116, tick, {
        fillColor: odd ? '#2a2b2e' : '#343236', color: odd ? '#77736b' : THEME.vermilion,
        width: odd ? 2 : 2.6, alpha: odd ? 0.86 : 0.62, wobble: 2.8, seed: 410 + i + side * 9,
      });
      rect(ctx, x + 12, y + 12, 88, 40, tick, {
        fillColor: odd ? '#3b3c3f' : '#262427', width: 1, alpha: 0.78, seed: 420 + i + side * 7,
      });
      text(ctx, String(i * 2 + (side < 0 ? 1 : 2)), x + 56, y + 82, 25,
        odd ? THEME.paperBase : THEME.vermilion, 'center', true, 700);
    }
  }

  drawSilhouette(ctx, 342, 478, 0.72, tick, 441, THEME.inkDeep, 0.9);
  drawSilhouette(ctx, 1096, 466, 0.76, tick, 442, THEME.inkDeep, 0.82);
  ctx.save();
  ctx.globalAlpha = 0.2 + tension * 0.16;
  drawSilhouette(ctx, 1198, 342, 1.08, tick, 443, THEME.vermilion, 0.8);
  ctx.restore();

  const waterY = 728 + Math.sin(elapsed * 1.6) * 5;
  shape(ctx, [[0, waterY], [180, waterY - 9], [390, waterY + 4], [610, waterY - 5],
    [860, waterY + 7], [1110, waterY - 4], [1440, waterY + 3], [1440, 810], [0, 810]],
  'rgba(15,16,18,.82)', tick, 451, 1, 0, 3.2);
  line(ctx, 40, waterY + 8, 1400, waterY + 4, tick, { color: THEME.vermilion, width: 1.8, alpha: 0.48, seed: 452 });

  if (tension > 0.56) {
    for (let i = 0; i < 5; i++) {
      const x = 190 + i * 250;
      line(ctx, x, 180, x + signedHash(i, tick, 455) * 22, 690, tick, {
        color: THEME.vermilion, width: 1, alpha: 0.1 + tension * 0.12, seed: 456 + i,
      });
    }
  }
  drawVignette(ctx, 0.48 + tension * 0.18);
  drawSurveillance(ctx, elapsed, tick, tension, 'train');
}

function drawVillage(ctx: CanvasRenderingContext2D, elapsed: number, tick: number, tension: number): void {
  drawPaper(ctx, 0.18);
  wash(ctx, 420, 250, 510, 310, 'rgba(243,240,232,.15)');
  wash(ctx, 1090, 520, 480, 300, 'rgba(15,16,18,.32)');

  for (let layer = 0; layer < 3; layer++) {
    const base = 570 + layer * 74;
    for (let i = 0; i < 5; i++) {
      const x = -80 + i * 330 + layer * 44;
      drawRoof(ctx, x, base, 260 - layer * 18, 150 + layer * 22, tick,
        500 + layer * 20 + i, 0.24 + layer * 0.2);
    }
  }

  shape(ctx, [[510, 810], [610, 560], [830, 560], [980, 810]], 'rgba(243,240,232,.2)', tick, 581, 0.8, 0, 4);
  for (let i = 0; i < 6; i++) {
    const t = i / 6;
    const y = 570 + Math.pow(t, 1.5) * 240;
    line(ctx, 620 - t * 110, y, 820 + t * 160, y, tick, {
      color: THEME.inkWash, width: 1 + t * 2, alpha: 0.18, seed: 582 + i,
    });
  }

  drawLantern(ctx, 250, 320, 1.05, tick, 601);
  drawLantern(ctx, 1190, 292, 0.9, tick, 602);
  drawSilhouette(ctx, 430, 650, 0.76, tick, 603, THEME.inkDeep, 0.74);
  drawSilhouette(ctx, 1040, 676, 0.66, tick, 604, THEME.inkDeep, 0.68);

  rect(ctx, 852, 164, 342, 430, tick, {
    fillColor: '#4a1917', color: THEME.vermilion, width: 6, wobble: 4, seed: 611,
  });
  rect(ctx, 872, 184, 302, 390, tick, {
    fillColor: '#261718', color: '#d26052', width: 1.6, alpha: 0.78, seed: 612,
  });
  text(ctx, '紅 榜', 1023, 222, 34, THEME.paperBase, 'center', false, 700);
  const names = ['林默', '陈禾', '白岚', '沈归', '顾遥', '无名', '周生', '许灯'];
  names.forEach((name, index) => {
    const y = 276 + index * 34;
    text(ctx, name, 916, y, 20, index === 4 ? THEME.vermilion : 'rgba(243,240,232,.76)', 'left');
    line(ctx, 982, y + 2, 1138 - hash2D(index, 2, 613) * 80, y + 2, tick, {
      color: 'rgba(243,240,232,.26)', width: 1, alpha: 0.66, seed: 620 + index,
    });
  });
  const bleed = 0.18 + tension * 0.42;
  wash(ctx, 948, 412, 78, 34, `rgba(15,16,18,${bleed})`);
  line(ctx, 900, 410, 1148, 406, tick, { color: THEME.vermilion, width: 2, alpha: 0.62, seed: 633 });

  const fog = wash(ctx, 700, 690 + Math.sin(elapsed * 0.6) * 8, 620, 92, 'rgba(243,240,232,.16)');
  void fog;
  drawVignette(ctx, 0.4 + tension * 0.22);
  drawSurveillance(ctx, elapsed, tick, tension, 'village');
}

function drawRedlist(ctx: CanvasRenderingContext2D, elapsed: number, tick: number, tension: number): void {
  drawPaper(ctx, 0.28);
  wash(ctx, 720, 390, 680, 430, 'rgba(243,240,232,.1)');
  ctx.save();
  ctx.translate(720, 405);
  ctx.rotate(-0.018);
  ctx.translate(-720, -405);

  rect(ctx, 208, 76, 1024, 658, tick, {
    fillColor: '#321718', color: THEME.vermilion, width: 8, wobble: 5, seed: 701,
  });
  rect(ctx, 232, 100, 976, 610, tick, {
    fillColor: '#1d1516', color: '#a94439', width: 2, alpha: 0.8, seed: 702,
  });
  text(ctx, '紅 榜 · 名 錄', 720, 142, 38, THEME.paperBase, 'center', false, 700);
  line(ctx, 286, 178, 1154, 178, tick, { color: THEME.vermilion, width: 2.4, alpha: 0.7, seed: 703 });

  const columns = [
    ['林默', '陈禾', '白岚', '沈归', '顾遥', '周生', '许灯', '江临'],
    ['春生', '阿榆', '谢安', '温言', '陆遥', '宋鱼', '方寸', '纪川'],
    ['无名', '失者', '旧名', '未录', '空', '余', '归', '寂'],
  ];
  columns.forEach((column, col) => {
    const x = 330 + col * 290;
    column.forEach((name, row) => {
      const y = 232 + row * 52;
      const erased = col === 0 && row === 4;
      text(ctx, name, x, y, erased ? 25 : 23,
        erased ? 'rgba(200,52,42,.62)' : 'rgba(243,240,232,.76)', 'center', false, erased ? 700 : 400);
      if (erased) {
        const progress = clamp(0.2 + elapsed * 0.035);
        wash(ctx, x, y, 78 * progress, 24, 'rgba(15,16,18,.92)');
        line(ctx, x - 66, y + 8, x + 70, y - 5, tick, {
          color: THEME.vermilion, width: 3, alpha: 0.72, seed: 710,
        });
      }
      circle(ctx, x + 92, y - 8, 3.4, tick, { fillColor: THEME.vermilion, width: 0, seed: 720 + col * 10 + row });
    });
    line(ctx, x + 92, 192, x + 92 + Math.sin(elapsed * 0.7 + col) * 8, 650, tick, {
      color: THEME.vermilion, width: 1.2, alpha: 0.36, seed: 750 + col,
    });
  });

  for (let i = 0; i < 14; i++) {
    const x = 260 + hash2D(i, 1, 761) * 920;
    const y = 200 + hash2D(i, 2, 761) * 470;
    drawInkSplatter(ctx, x, y, 3, 10 + hash2D(i, 3, 761) * 18, 770 + i,
      i % 3 === 0 ? THEME.vermilion : THEME.inkDeep);
  }
  ctx.restore();

  shape(ctx, [[0, 810], [0, 688], [92, 630], [184, 574], [252, 602], [206, 700], [320, 810]],
    THEME.inkDeep, tick, 791, 0.94, 0, 3.4);
  for (let i = 0; i < 4; i++) {
    line(ctx, 72 + i * 34, 690 - i * 12, 138 + i * 30, 626 - i * 8, tick, {
      color: THEME.inkWash, width: 8, alpha: 0.5, taper: true, seed: 792 + i,
    });
  }

  if (tension > 0.62 && tick % 19 < 3) {
    ctx.fillStyle = 'rgba(200,52,42,.13)';
    ctx.fillRect(0, 312 + hash2D(tick, 2, 799) * 180, W, 12);
  }
  drawVignette(ctx, 0.5 + tension * 0.22);
  drawSurveillance(ctx, elapsed, tick, tension, 'redlist');
}

function drawTower(ctx: CanvasRenderingContext2D, elapsed: number, tick: number, tension: number): void {
  drawPaper(ctx, 0.42);
  wash(ctx, 720, 380, 560, 410, 'rgba(243,240,232,.1)');
  const vanX = 720, vanY = 318;
  for (let i = 0; i < 7; i++) {
    const x = -120 + i * 280;
    line(ctx, x, 0, vanX + (i - 3) * 16, vanY, tick, {
      color: THEME.inkWash, width: 1.4, alpha: 0.32, seed: 820 + i,
    });
    line(ctx, x, H, vanX + (i - 3) * 16, vanY, tick, {
      color: THEME.inkWash, width: 1.4, alpha: 0.28, seed: 830 + i,
    });
  }
  for (let i = 0; i < 9; i++) {
    const t = (i + 1) / 10;
    const y = vanY + Math.pow(t, 1.7) * (H - vanY);
    line(ctx, 0, y, W, y, tick, { color: THEME.inkMid, width: 1 + t * 3, alpha: 0.2, seed: 840 + i });
  }

  rect(ctx, 462, 122, 516, 566, tick, {
    fillColor: '#252629', color: '#888279', width: 6, wobble: 4, seed: 861,
  });
  rect(ctx, 484, 144, 472, 522, tick, {
    fillColor: '#1b1c1e', color: '#5f5d58', width: 1.6, alpha: 0.82, seed: 862,
  });
  rect(ctx, 618, 166, 204, 76, tick, {
    fillColor: THEME.inkDeep, color: THEME.vermilion, width: 2.2, seed: 863,
  });
  const floor = tension > 0.58 && tick % 14 < 4 ? 'B1' : '13';
  text(ctx, floor, 720, 205, 46, THEME.vermilion, 'center', true, 700);
  text(ctx, '↑  ↑  ↓', 720, 472, 22, 'rgba(243,240,232,.54)', 'center', true);

  rect(ctx, 1044, 316, 142, 252, tick, {
    fillColor: '#333438', color: '#8e887e', width: 3, wobble: 2.6, seed: 871,
  });
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 3; col++) {
      const index = row * 3 + col;
      circle(ctx, 1074 + col * 40, 348 + row * 40, 10, tick, {
        fillColor: index === 7 ? THEME.vermilion : '#b7b1a5',
        color: THEME.inkDeep, width: 1.4, wobble: 1.2, seed: 880 + index,
      });
    }
  }

  drawSilhouette(ctx, 566, 574, 0.92, tick, 901, THEME.inkDeep, 0.96);
  drawSilhouette(ctx, 706, 588, 0.88, tick, 902, THEME.inkMid, 0.92);
  drawSilhouette(ctx, 844, 574, 0.9, tick, 903, THEME.inkDeep, 0.9);
  ctx.save();
  ctx.globalAlpha = 0.22 + tension * 0.24;
  drawSilhouette(ctx, 934, 520, 1.14, tick, 904, THEME.vermilion, 0.9);
  ctx.restore();
  circle(ctx, 584, 646, 8, tick, { fillColor: THEME.vermilion, width: 0, seed: 905 });
  circle(ctx, 922, 646, 8, tick, { fillColor: THEME.vermilion, width: 0, seed: 906 });

  line(ctx, 462, 688, 978, 688, tick, { color: THEME.vermilion, width: 2, alpha: 0.52, seed: 911 });
  drawVignette(ctx, 0.58 + tension * 0.2);
  drawSurveillance(ctx, elapsed, tick, tension, 'tower');
}

function drawMirror(ctx: CanvasRenderingContext2D, elapsed: number, tick: number, tension: number): void {
  drawPaper(ctx, 0.1);
  wash(ctx, 720, 390, 580, 420, 'rgba(15,16,18,.16)');
  rect(ctx, 154, 118, 1132, 578, tick, {
    fillColor: '#cfc9bd', color: THEME.inkMid, width: 3, alpha: 0.54, seed: 951,
  });
  for (let i = 0; i < 9; i++) {
    line(ctx, 176, 154 + i * 62, 1264, 150 + i * 62, tick, {
      color: THEME.inkWash, width: 1, alpha: 0.1, seed: 952 + i,
    });
  }

  rect(ctx, 420, 86, 600, 646, tick, {
    fillColor: THEME.inkDeep, color: '#6f675d', width: 9, wobble: 4.4, seed: 971,
  });
  rect(ctx, 444, 110, 552, 598, tick, {
    fillColor: '#232427', color: '#a39b8f', width: 2, alpha: 0.74, seed: 972,
  });
  wash(ctx, 720, 352, 240, 290, 'rgba(243,240,232,.09)');
  ctx.save();
  ctx.globalAlpha = 0.48 + tension * 0.18;
  drawSilhouette(ctx, 720, 512, 1.42, tick, 973, THEME.inkDeep, 0.96);
  ctx.restore();
  circle(ctx, 720, 424, 4.5, tick, { fillColor: THEME.vermilion, width: 0, seed: 974 });
  circle(ctx, 704, 424, 2.5, tick, { fillColor: THEME.vermilion, width: 0, seed: 975 });
  circle(ctx, 736, 424, 2.5, tick, { fillColor: THEME.vermilion, width: 0, seed: 976 });

  const cracks = [
    [[720, 110], [696, 238], [738, 314], [684, 430], [724, 552], [708, 708]],
    [[696, 238], [570, 202], [504, 258]],
    [[738, 314], [862, 268], [930, 330]],
    [[684, 430], [548, 474], [486, 570]],
    [[724, 552], [856, 596], [914, 676]],
  ];
  cracks.forEach((crack, index) => {
    for (let i = 0; i < crack.length - 1; i++) {
      line(ctx, crack[i][0], crack[i][1], crack[i + 1][0], crack[i + 1][1], tick, {
        color: index === 0 ? THEME.vermilion : 'rgba(243,240,232,.42)',
        width: index === 0 ? 2.2 : 1.2, alpha: index === 0 ? 0.64 : 0.44, seed: 980 + index * 10 + i,
      });
    }
  });

  const sway = Math.sin(elapsed * 1.1) * 7;
  shape(ctx, [[238, 96], [388, 82], [420 + sway, 330], [392, 704], [228, 716], [260, 410]],
    '#7e211d', tick, 1001, 0.92, 0, 4);
  for (let i = 0; i < 7; i++) {
    line(ctx, 264 + i * 18, 112, 286 + i * 17 + sway, 688, tick, {
      color: i % 2 ? '#b14a40' : '#4d1716', width: 2 + i % 3, alpha: 0.36, seed: 1002 + i,
    });
  }
  drawLantern(ctx, 1196, 230, 0.78, tick, 1021);
  drawVignette(ctx, 0.42 + tension * 0.24);
  drawSurveillance(ctx, elapsed, tick, tension, 'mirror');
}

function drawControlMonitor(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number,
  kind: 'train' | 'village' | 'tower' | 'redlist' | 'mirror', tick: number, seed: number): void {
  rect(ctx, x, y, width, height, tick, { fillColor: '#17181a', width: 0, seed });
  if (kind === 'train') drawMiniTrain(ctx, x, y, width, height, tick);
  else if (kind === 'village') drawMiniVillage(ctx, x, y, width, height, tick);
  else if (kind === 'tower') drawMiniTower(ctx, x, y, width, height, tick);
  else if (kind === 'redlist') {
    rect(ctx, x + width * 0.22, y + height * 0.08, width * 0.56, height * 0.84, tick, {
      fillColor: '#4a1917', color: THEME.vermilion, width: 2, seed: seed + 1,
    });
    for (let i = 0; i < 6; i++) {
      line(ctx, x + width * 0.3, y + height * (0.2 + i * 0.11),
        x + width * 0.7, y + height * (0.2 + i * 0.11), tick, {
          color: THEME.paperBase, width: 1.2, alpha: 0.44, seed: seed + 10 + i,
        });
    }
  } else {
    rect(ctx, x + width * 0.25, y + height * 0.06, width * 0.5, height * 0.88, tick, {
      fillColor: '#242529', color: '#a39b8f', width: 3, seed: seed + 1,
    });
    drawSilhouette(ctx, x + width * 0.5, y + height * 0.76, height / 410, tick, seed + 2, THEME.inkDeep, 0.9);
    line(ctx, x + width * 0.5, y + height * 0.08, x + width * 0.47, y + height * 0.9,
      tick, { color: THEME.vermilion, width: 1.4, alpha: 0.6, seed: seed + 3 });
  }
  drawScanlines(ctx, x, y, width, height, tick, 0.08, seed + 30);
  drawNoise(ctx, x, y, width, height, tick, seed + 40, 28);
}

function drawControl(ctx: CanvasRenderingContext2D, elapsed: number, tick: number, tension: number): void {
  drawPaper(ctx, 0.58);
  wash(ctx, 720, 300, 670, 330, 'rgba(243,240,232,.06)');
  const monitors: readonly { x: number; y: number; kind: 'train' | 'village' | 'tower' | 'redlist' | 'mirror' }[] = [
    { x: 92, y: 104, kind: 'train' }, { x: 454, y: 84, kind: 'village' }, { x: 816, y: 104, kind: 'tower' },
    { x: 178, y: 356, kind: 'redlist' }, { x: 872, y: 356, kind: 'mirror' },
  ];
  monitors.forEach((monitor, index) => {
    drawMonitorFrame(ctx, monitor.x, monitor.y, 300, 190, tick,
      ['09', '17', '13', '17B', '04'][index], 1200 + index * 10);
    ctx.save();
    ctx.beginPath();
    ctx.rect(monitor.x + 11, monitor.y + 11, 278, 146);
    ctx.clip();
    drawControlMonitor(ctx, monitor.x + 11, monitor.y + 11, 278, 146, monitor.kind, tick, 1100 + index * 50);
    ctx.restore();
  });

  rect(ctx, 520, 306, 400, 226, tick, {
    fillColor: '#202124', color: '#777168', width: 5, wobble: 3.6, seed: 1401,
  });
  rect(ctx, 542, 328, 356, 182, tick, {
    fillColor: '#111214', color: THEME.vermilion, width: 1.6, alpha: 0.72, seed: 1402,
  });
  text(ctx, 'NATIONAL SIGNAL', 720, 366, 19, 'rgba(243,240,232,.66)', 'center', true, 700);
  const bars = 18;
  for (let i = 0; i < bars; i++) {
    const level = 18 + hash2D(i, tick % 7, 1403) * (44 + tension * 54);
    rect(ctx, 570 + i * 16, 462 - level, 7, level, tick, {
      fillColor: i > bars - 4 ? THEME.vermilion : 'rgba(243,240,232,.54)', width: 0, seed: 1410 + i,
    });
  }

  shape(ctx, [[0, 810], [0, 684], [290, 622], [1150, 622], [1440, 684], [1440, 810]],
    '#111214', tick, 1451, 0.98, 0, 3.2);
  line(ctx, 80, 704, 1360, 698, tick, { color: '#6f6a62', width: 3, alpha: 0.52, seed: 1452 });
  for (let i = 0; i < 12; i++) {
    const x = 150 + i * 96;
    circle(ctx, x, 726 + (i % 2) * 18, 10, tick, {
      fillColor: i % 4 === 0 ? THEME.vermilion : '#3d3e41',
      color: '#8f897f', width: 1.4, seed: 1460 + i,
    });
  }
  for (let i = 0; i < 5; i++) {
    const x = 250 + i * 240;
    line(ctx, x, 622, x + 30, 682, tick, { color: THEME.inkMid, width: 5, alpha: 0.72, seed: 1480 + i });
    line(ctx, x + 30, 682, x + 90, 700, tick, { color: THEME.inkMid, width: 3, alpha: 0.58, seed: 1490 + i });
  }

  drawSilhouette(ctx, 720, 626, 0.82, tick, 1501, THEME.inkDeep, 0.94);
  drawVignette(ctx, 0.66 + tension * 0.18);
  drawSurveillance(ctx, elapsed, tick, tension, 'control');
}

function drawEndingMood(ctx: CanvasRenderingContext2D, tone: EndingTone, elapsed: number, tick: number,
  route: RouteId): void {
  if (tone === 'hope') {
    wash(ctx, route === 'tower' ? 1060 : 900, route === 'village' ? 420 : 330, 190, 150,
      'rgba(223,154,62,.2)');
    circle(ctx, route === 'tower' ? 1060 : 900, route === 'village' ? 420 : 330, 5.5, tick, {
      fillColor: THEME.amberWarm, width: 0, alpha: 0.72, seed: 1601,
    });
    drawVignette(ctx, 0.18);
  } else if (tone === 'quiet') {
    ctx.fillStyle = 'rgba(243,240,232,.1)';
    ctx.fillRect(0, 0, W, H);
    wash(ctx, 720, 520, 240, 120, 'rgba(223,154,62,.09)');
    drawVignette(ctx, 0.22);
  } else if (tone === 'uneasy') {
    wash(ctx, 720, 400, 680, 460, 'rgba(200,52,42,.08)');
    drawScanlines(ctx, 0, 0, W, H, tick, 0.045, 1602);
    if (tick % 23 < 3) {
      const y = 120 + hash2D(tick, 3, 1603) * 560;
      ctx.fillStyle = 'rgba(200,52,42,.13)';
      ctx.fillRect(0, y, W, 4);
    }
    drawVignette(ctx, 0.46);
  } else {
    wash(ctx, 720, 420, 690, 480, 'rgba(15,16,18,.36)');
    for (let i = 0; i < 9; i++) {
      const x = 80 + i * 170;
      const length = 40 + hash2D(i, 2, 1610) * 150;
      line(ctx, x, 0, x + signedHash(i, 4, 1611) * 12, length, tick, {
        color: THEME.inkDeep, width: 2 + hash2D(i, 5, 1612) * 5,
        alpha: 0.32, taper: true, seed: 1620 + i,
      });
    }
    drawVignette(ctx, 0.72);
  }

  const pulse = 0.42 + Math.sin(elapsed * 0.9) * 0.06;
  line(ctx, 74, 92, 74, 718, tick, { color: THEME.vermilion, width: 1.4, alpha: pulse, seed: 1650 });
  text(ctx, 'ARCHIVE VERIFIED', 96, 724, 11, 'rgba(243,240,232,.42)', 'left', true);
}

function drawGenericEnding(ctx: CanvasRenderingContext2D, route: RouteId, tone: EndingTone,
  elapsed: number, tick: number, tension: number): void {
  drawPaper(ctx);
  drawEndingIllustration(ctx, routeArt[route], elapsed, tick);
  drawEndingMood(ctx, tone, elapsed, tick, route);
  drawSurveillance(ctx, elapsed, tick, Math.max(0.18, tension * 0.55), 'ending');
}

function drawScene(ctx: CanvasRenderingContext2D, scene: SceneKind, elapsed: number, tick: number,
  route: RouteId, tension: number): void {
  switch (scene) {
    case 'title': drawTitle(ctx, elapsed, tick, tension); break;
    case 'briefing': drawBriefing(ctx, elapsed, tick, tension); break;
    case 'train': drawTrain(ctx, elapsed, tick, tension); break;
    case 'village': drawVillage(ctx, elapsed, tick, tension); break;
    case 'redlist': drawRedlist(ctx, elapsed, tick, tension); break;
    case 'tower': drawTower(ctx, elapsed, tick, tension); break;
    case 'mirror': drawMirror(ctx, elapsed, tick, tension); break;
    case 'control': drawControl(ctx, elapsed, tick, tension); break;
    case 'ending': drawGenericEnding(ctx, route, 'uneasy', elapsed, tick, tension); break;
  }
}

export function drawCinematic(ctx: CanvasRenderingContext2D, frame: CinematicFrame): void {
  const tick = Math.max(0, Math.floor(frame.boilTick));
  const elapsed = Math.max(0, frame.elapsed);
  const tension = clamp(frame.tension);
  const route = frame.route ?? (frame.scene === 'village' || frame.scene === 'redlist' || frame.scene === 'mirror'
    ? 'village' : frame.scene === 'tower' || frame.scene === 'control' ? 'tower' : 'train');

  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (frame.scene === 'ending') {
    drawGenericEnding(ctx, route, frame.endingTone ?? 'uneasy', elapsed, tick, tension);
  } else {
    drawScene(ctx, frame.scene, elapsed, tick, route, tension);
  }
  ctx.restore();
}

export function drawEndingBackdrop(ctx: CanvasRenderingContext2D, ending: EndingDef,
  elapsed: number, boilTick: number): void {
  const tick = Math.max(0, Math.floor(boilTick));
  const time = Math.max(0, elapsed);
  const tension = ending.tone === 'dark' ? 0.92 : ending.tone === 'uneasy' ? 0.68 : 0.24;

  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (ending.scene === 'ending') {
    drawPaper(ctx);
    drawEndingIllustration(ctx, routeArt[ending.route], time, tick);
  } else {
    drawScene(ctx, ending.scene, time, tick, ending.route, tension);
    ctx.fillStyle = ending.tone === 'hope' || ending.tone === 'quiet'
      ? 'rgba(243,240,232,.12)' : 'rgba(15,16,18,.12)';
    ctx.fillRect(0, 0, W, H);
  }

  drawEndingMood(ctx, ending.tone, time, tick, ending.route);
  text(ctx, ending.code, W - 74, 74, 15, 'rgba(243,240,232,.58)', 'right', true, 700);
  text(ctx, ending.finalTicker, 96, 752, 13, 'rgba(243,240,232,.5)', 'left');
  if (ending.tone === 'dark') drawInkStamp(ctx, W - 128, H - 126, '异常', 72, -0.06, tick);
  else if (ending.tone === 'hope') drawInkStamp(ctx, W - 128, H - 126, '已达', 64, 0.035, tick);
  ctx.restore();
}
