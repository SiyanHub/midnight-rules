import type { EndingId, Point } from '../core/types';
import { H, THEME, W } from '../data/theme';
import { drawDryBrush, drawInkCircle, drawInkLine, drawInkPolygon, drawInkRect, inkPath } from './InkBrush';
import { createPaperTexture, makeLayer } from './PaperTexture';
import { fbm1D, hash2D, signedHash, smoothValueNoise2D } from './SeededNoise';
import { wash } from './TrainInterior';

type Pair = readonly [number, number];
type Stroke = NonNullable<Parameters<typeof drawInkLine>[5]>;
const { inkDeep, inkMid, paperBase, amberWarm, vermilion, boilFps } = THEME;
const riceLight = '#fff8e8';
const charcoal = '#242526';
const smoke = '#666968';
const cache = new Map<EndingId, HTMLCanvasElement>();
let paper: HTMLCanvasElement | undefined;
let grain: HTMLCanvasElement | undefined;

const points = (pairs: readonly Pair[]): Point[] => pairs.map(([x, y]) => ({ x, y }));

function shape(ctx: CanvasRenderingContext2D, contour: readonly Pair[], color: string, seed: number, alpha = 1, wobble = 2): void {
  drawInkPolygon(ctx, points(contour), { fillColor: color, width: 0, seed, alpha, wobble });
}

function cut(ctx: CanvasRenderingContext2D, contour: readonly Pair[]): void {
  inkPath(ctx, points(contour.flatMap((p) => [p, p])), true);
  ctx.clip();
}

function pen(ctx: CanvasRenderingContext2D, a: Pair, b: Pair, style: Stroke): void {
  drawInkLine(ctx, a[0], a[1], b[0], b[1], style);
}

function curve(ctx: CanvasRenderingContext2D, contour: readonly Pair[], color: string, width: number, alpha = 1): void {
  inkPath(ctx, points(contour));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.stroke();
  ctx.restore();
}

function verticalWash(ctx: CanvasRenderingContext2D, top: number, bottom: number, stops: readonly (readonly [number, string])[]): void {
  const gradient = ctx.createLinearGradient(0, top, 0, bottom);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, top, W, bottom - top);
}

// Dark pigment settles along the edges of the wash. Finer speckles carry across both paper and ink.
function pigmentGrain(): HTMLCanvasElement {
  const { canvas, ctx } = makeLayer();
  const data = ctx.createImageData(W, H);
  const pixels = data.data;
  // Interpolate the larger pigment clouds on a coarser grid. Tooth and specks stay at full resolution.
  const step = 6;
  const columns = Math.ceil(W / step) + 1;
  const rows = Math.ceil(H / step) + 1;
  const clouds = new Float32Array(columns * rows);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      clouds[row * columns + col] = smoothValueNoise2D(col * step / 53, row * step / 38, 731);
    }
  }
  for (let y = 0; y < H; y++) {
    const row = Math.floor(y / step) * columns;
    const v = (y % step) / step;
    for (let x = 0; x < W; x++) {
      const index = (y * W + x) * 4;
      const col = Math.floor(x / step);
      const u = (x % step) / step;
      const near = clouds[row + col] * (1 - u) + clouds[row + col + 1] * u;
      const far = clouds[row + columns + col] * (1 - u) + clouds[row + columns + col + 1] * u;
      const cloud = near * (1 - v) + far * v;
      const tooth = smoothValueNoise2D(x / 5, y / 3, 118);
      const speck = hash2D(x, y, 406);
      const value = cloud * 0.47 + tooth * 0.31 + speck * 0.22;
      const light = value > 0.5;
      pixels[index] = light ? 248 : 25;
      pixels[index + 1] = light ? 245 : 25;
      pixels[index + 2] = light ? 233 : 24;
      pixels[index + 3] = Math.min(36, Math.abs(value - 0.5) * (light ? 109 : 75));
    }
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

function mist(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, seed: number, strength: number): void {
  wash(ctx, x, y, rx, ry, `rgba(63,65,65,${strength * 0.45})`);
  for (let i = 0; i < 13; i++) {
    const px = x + signedHash(i, 1, seed) * rx * 0.72;
    const py = y + signedHash(i, 2, seed) * ry * 0.42;
    wash(ctx, px, py, rx * (0.16 + hash2D(i, 3, seed) * 0.47), ry * (0.18 + hash2D(i, 4, seed) * 0.46),
      `rgba(88,90,88,${strength * (0.1 + hash2D(i, 5, seed) * 0.23)})`);
  }
}

function flecks(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, count: number,
  seed: number, color: string, alpha: number): void {
  for (let i = 0; i < count; i++) {
    const px = x + hash2D(i, 1, seed) * w;
    const py = y + hash2D(i, 2, seed) * h;
    const length = 3 + hash2D(i, 3, seed) ** 3 * 51;
    pen(ctx, [px, py], [px + length, py + signedHash(i, 4, seed) * 2], {
      color, width: 0.7 + hash2D(i, 5, seed) * 2.2, alpha: alpha * (0.25 + hash2D(i, 6, seed) * 0.75),
      taper: true, seed: seed + i, wobble: 1.5,
    });
  }
}

function reflection(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, seed: number,
  color: string, opacity: number): void {
  for (let i = 0; i < 85; i++) {
    const d = hash2D(i, 1, seed);
    const spread = width * (0.36 + d * 0.64);
    const py = y + d * height;
    const px = x + d * height * 0.2 + signedHash(i, 2, seed) * spread;
    const length = (3 + hash2D(i, 3, seed) ** 2 * 63) * (0.32 + d);
    pen(ctx, [px - length, py], [px + length, py + signedHash(i, 4, seed) * 3], {
      color, width: 0.8 + 6 * hash2D(i, 5, seed) ** 2, alpha: opacity * (1 - d * 0.7) * hash2D(i, 6, seed),
      seed: seed + i, wobble: 1.5, taper: true,
    });
  }
}

function person(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, seed: number, coat = inkDeep): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  drawInkCircle(ctx, 3.9, -40, 5.6, { fillColor: coat, seed, width: 0, wobble: 1.1 });
  shape(ctx, [[-6, -4], [-7, -18], [-7, -29], [-3, -34], [5, -35], [11, -26], [12, -13], [8, -6]], coat, seed, 1, 0.9);
  for (const side of [-1, 1]) {
    pen(ctx, [side * 3, -10], [side * 5 + 1, -1], { width: 3.1, wobble: 0.55, color: coat, seed });
    pen(ctx, [side * 5, -29], [side * 9 + 1, -13], { width: 2.5, wobble: 0.7, color: coat, seed });
  }
  pen(ctx, [0, -33], [6, -32], { color: '#aaa69c', width: 1, alpha: 0.73, wobble: 0.6, seed });
  ctx.restore();
}

const officeLight = { x: 1078, y: 250 };

function tower(ctx: CanvasRenderingContext2D, center: number, base: number, height: number, width: number,
  phase: number, seed: number, dark: boolean): void {
  function row(t: number) {
    const angle = t * 6.6 + phase;
    const projectedWidth = width * (0.91 - t * 0.23) * (0.83 + Math.cos(angle * 1.45) * 0.17);
    const x = center + Math.sin(angle) * width * 0.29 + t * width * 0.36;
    const bevel = 0.53 + Math.sin(angle + 0.4) * 0.19;
    const y = base - t * height;
    return [[x - projectedWidth * 0.5, y + Math.cos(angle) * 13],
      [x + projectedWidth * (bevel - 0.5), y + 9], [x + projectedWidth * 0.5, y - 11]] as const;
  }
  const rows = Array.from({ length: 38 }, (_, i) => row(i / 37));
  const main = dark ? '#323437' : '#8a8c89';
  const shade = dark ? '#191b1d' : '#666966';
  shape(ctx, [...rows.map((r) => r[0]), ...rows.map((r) => r[1]).reverse()], main, seed, 1, 3.1);
  shape(ctx, [...rows.map((r) => r[1]), ...rows.map((r) => r[2]).reverse()], shade, seed + 7, 1, 2.5);
  const crest = rows[rows.length - 1];
  shape(ctx, [crest[0], [crest[0][0] + 24, crest[0][1] - 15], [crest[2][0] - 12, crest[2][1] - 15], crest[2], crest[1]],
    dark ? '#494b4b' : '#aaaba4', seed + 19);
  pen(ctx, [crest[1][0], crest[1][1] - 9], [crest[1][0] + 8, crest[1][1] - 64], {
    color: shade, alpha: 0.64, width: 1.7, taper: true, seed,
  });
  const glass = dark ? '#c0c1b6' : '#e7e6dd';
  rows.forEach((r, i) => {
    pen(ctx, r[0], r[1], { color: glass, alpha: 0.18 + hash2D(i, 4, seed) * 0.25, width: 1.1, seed: seed + i, wobble: 1.1 });
    pen(ctx, r[1], r[2], { color: glass, alpha: 0.19, width: 0.9, seed: seed + i + 55, wobble: 1.3 });
    if (i >= rows.length - 1) return;
    for (let j = 1; j < 13; j++) {
      const face = j <= 7 ? 0 : 1;
      const t = face === 0 ? j / 8 : (j - 7) / 6;
      const s = rows[i + 1];
      const px = r[face][0] + (r[face + 1][0] - r[face][0]) * t;
      const py = r[face][1] + (r[face + 1][1] - r[face][1]) * t;
      const qx = s[face][0] + (s[face + 1][0] - s[face][0]) * t;
      const qy = s[face][1] + (s[face + 1][1] - s[face][1]) * t;
      const glint = hash2D(i, j, seed);
      pen(ctx, [px, py], [qx, qy], { color: glint > 0.83 ? glass : inkDeep,
        alpha: glint > 0.83 ? 0.37 : 0.32, width: 0.65 + glint * 1.1, wobble: 0.9, seed: seed + i * 17 + j });
    }
    if (i % 5 === 1) drawDryBrush(ctx, ...r[0], ...r[1], { color: glass, seed: i + seed, spread: 8, bristles: 5, baseAlpha: 0.27 });
  });
}

function city(ctx: CanvasRenderingContext2D): void {
  mist(ctx, 1110, 213, 580, 400, 11, 0.42);
  mist(ctx, 1180, 436, 440, 155, 21, 0.45);
  mist(ctx, 180, 44, 480, 135, 31, 0.18);
  for (let i = 0; i < 27; i++) {
    const x = 676 + i * 32 + signedHash(i, 4, 971) * 16;
    const y = 418 + signedHash(i, 3, 971) * 84;
    const w = 20 + hash2D(i, 2, 971) * 47;
    const top = [[x, 624], [x, y + 21], [x + w * 0.19, y + 16], [x + w * 0.19, y], [x + w, y + 1], [x + w, 624]] as const;
    shape(ctx, top, i % 2 ? '#717673' : '#929590', i + 181, 0.28 + hash2D(i, 9, 971) * 0.43);
    for (let j = 0; j < 5; j++) {
      const px = x + j * w / 5;
      pen(ctx, [px, y + 30], [px + 2, 610], { color: riceLight, width: 1.1, alpha: 0.28, seed: i * 5 + j, taper: true });
    }
  }
  tower(ctx, 1250, 627, 490, 189, 2.9, 180, false);
  tower(ctx, 920, 623, 433, 139, 1.4, 200, false);
  tower(ctx, 1065, 648, 612, 231, -0.3, 214, true);
  for (const [x, y, rx, ry] of [[1035, 111, 244, 49], [1255, 160, 229, 44], [1035, 476, 338, 64], [1330, 334, 164, 43]]) {
    wash(ctx, x, y, rx, ry, 'rgba(237,237,225,0.37)');
  }
  verticalWash(ctx, 579, 810, [[0, 'transparent'], [0.41, 'rgba(83,86,85,.42)'], [1, 'rgba(38,41,41,.86)']]);
  reflection(ctx, 1104, 641, 270, 165, 400, '#c6c9c0', 0.52);
  reflection(ctx, 972, 660, 213, 146, 406, inkDeep, 0.69);
  reflection(ctx, 1085, 658, 22, 100, 402, amberWarm, 0.22);
  const deck = [[-20, 638], [248, 634], [477, 621], [670, 597], [855, 556], [1034, 513], [1241, 488], [1459, 486]] as const;
  const skirt = deck.map(([x, y], i) => [x, y + 23 + i * 1.8] as const);
  const abutments = [[263, 633, 19, 699], [579, 610, 20, 682], [841, 555, 31, 662], [1226, 487, 52, 652]] as const;
  for (const [x, y, w, bottom] of abutments) {
    shape(ctx, [[x - w, y], [x + w, y - 3], [x + w * 0.55, bottom], [x - w * 0.6, bottom + 7]], charcoal, x, 0.94);
    pen(ctx, [x - w * 0.36, y + 24], [x - w * 0.4, bottom - 5], { color: '#aaa99d', alpha: 0.42, width: 2.4, seed: x });
  }
  inkPath(ctx, [...points(deck), ...points([...skirt].reverse())], true);
  ctx.fillStyle = charcoal;
  ctx.fill();
  curve(ctx, deck, '#727873', 2.8, 0.77);
  curve(ctx, deck.map(([x, y]) => [x, y - 9]), charcoal, 2.7, 0.74);
  curve(ctx, skirt.map(([x, y]) => [x, y - 5]), '#a2a19a', 1.8, 0.59);
  for (let i = 0; i < deck.length - 1; i++) {
    const [x, y] = deck[i];
    const [nx, ny] = deck[i + 1];
    for (let j = 1; j < 8; j++) {
      const t = j / 8;
      const px = x + (nx - x) * t;
      const py = y + (ny - y) * t;
      pen(ctx, [px, py - 8], [px + 1, py + 1], { color: charcoal, width: 1.7, wobble: 0.55, seed: i * 8 + j });
    }
  }
  flecks(ctx, 0, 672, W, 136, 250, 71, paperBase, 0.43);
  for (const [x, y, w] of [[31, 766, 286], [396, 714, 166], [789, 776, 268], [1150, 717, 255]]) {
    drawDryBrush(ctx, x, y, x + w, y - 7, { color: '#c9c9be', baseAlpha: 0.38, spread: 12, bristles: 16, seed: x });
  }
  wash(ctx, 944, 685, 112, 25, 'rgba(239,238,221,.38)');
  person(ctx, 943, 699, 0.85, 7);
  pen(ctx, [937, 702], [915, 728], { color: charcoal, alpha: 0.55, width: 5, taper: true });
  drawInkRect(ctx, officeLight.x - 9, officeLight.y - 12, 18, 24, { fillColor: inkDeep, width: 0, wobble: 1.2, seed: 34 });
}

const shopGlass = [[760, 300], [1339, 241], [1341, 572], [760, 552]] as const;

function shop(ctx: CanvasRenderingContext2D): void {
  mist(ctx, 1140, 113, 447, 236, 332, 0.46);
  mist(ctx, 77, 493, 240, 207, 339, 0.20);
  verticalWash(ctx, 560, H, [[0, 'transparent'], [0.27, 'rgba(97,101,102,.41)'], [1, 'rgba(29,34,36,.93)']]);
  shape(ctx, [[-30, 613], [501, 604], [702, 580], [1387, 577], [1456, 609], [1458, 635], [733, 605], [497, 621], [-30, 643]], '#414648', 43, 0.42);
  reflection(ctx, 1007, 585, 207, 225, 92, amberWarm, 0.83);
  reflection(ctx, 1091, 617, 249, 199, 95, '#f4d29d', 0.51);
  reflection(ctx, 933, 640, 154, 143, 89, '#271e18', 0.58);
  reflection(ctx, 577, 637, 261, 161, 96, '#aeb5ae', 0.41);
  flecks(ctx, 0, 633, W, 177, 305, 122, paperBase, 0.4);
  curve(ctx, [[-26, 671], [384, 648], [675, 618], [869, 600], [1185, 606], [1464, 639]], '#363b3b', 5, 0.64);
  curve(ctx, [[-30, 690], [383, 666], [690, 631], [865, 611], [1184, 617], [1460, 657]], '#b1ada0', 1.8, 0.68);
  const wall = [[719, 223], [1321, 139], [1460, 176], [1460, 610], [1359, 615], [721, 567]] as const;
  shape(ctx, wall, '#282a2b', 60, 1, 4.7);
  const side = [[1348, 238], [1456, 280], [1457, 595], [1354, 572]] as const;
  shape(ctx, side, '#555954', 61);
  ctx.save();
  cut(ctx, side);
  for (let i = 0; i < 27; i++) {
    const y = 259 + i * 13;
    drawDryBrush(ctx, 1343, y, 1474, y + 27, { color: i % 3 ? '#acac9c' : '#252928', spread: 8, bristles: 7, baseAlpha: 0.35, seed: 25 + i });
  }
  ctx.restore();
  shape(ctx, shopGlass, '#d9c196', 62, 1, 2.2);
  ctx.save();
  cut(ctx, shopGlass);
  verticalWash(ctx, 235, 577, [[0, '#6b5b49'], [0.36, '#a69476'], [0.84, '#d9c5a1'], [1, '#a89472']]);
  wash(ctx, 853, 381, 154, 121, 'rgba(223,154,62,.49)');
  wash(ctx, 1105, 405, 320, 162, 'rgba(255,230,172,.46)');
  wash(ctx, 1187, 485, 180, 89, 'rgba(247,208,144,.37)');
  for (let row = 0; row < 4; row++) {
    const y = 359 + row * 31;
    pen(ctx, [780, y + 12], [1313, y - 34], { color: '#4a4236', width: 4.4, alpha: 0.48, seed: row });
    for (let i = 0; i < 50; i++) {
      const x = 778 + i * 11 + signedHash(i, row, 107) * 3;
      const py = y + 14 - (x - 779) * 0.087;
      const h = 6 + hash2D(i, row, 72) * 18;
      const tone = ['#e4d7b7', '#807569', '#4f4d3f', '#ae9976'][Math.floor(hash2D(i, row, 79) * 4)];
      drawInkRect(ctx, x, py - h, 4 + hash2D(i, row, 80) * 6, h, { fillColor: tone, alpha: 0.47, width: 0, wobble: 0.7, seed: row * 50 + i });
    }
  }
  for (const [x, y] of [[875, 324], [1081, 299], [1274, 280]]) {
    wash(ctx, x, y + 26, 91, 88, 'rgba(241,175,83,.34)');
    pen(ctx, [x, y - 40], [x, y - 5], { color: '#403626', width: 2.3, alpha: 0.8, seed: x });
    shape(ctx, [[x - 20, y + 5], [x - 5, y - 5], [x + 5, y - 5], [x + 23, y + 6]], '#3c3531', x);
    pen(ctx, [x - 20, y + 7], [x + 21, y + 7], { color: riceLight, alpha: 0.93, width: 3.2, wobble: 0.8, seed: x });
  }
  // The clerk, serving ledge, bowl and lidded broth pot share the low foreground plane.
  drawInkCircle(ctx, 1207, 423, 22, { fillColor: '#36352c', width: 0, wobble: 2.5, seed: 31 });
  shape(ctx, [[1174, 508], [1174, 474], [1184, 451], [1204, 446], [1229, 453], [1245, 477], [1253, 510]], '#3a3b32', 92);
  shape(ctx, [[1194, 459], [1218, 454], [1229, 502], [1189, 504]], '#888471', 93);
  pen(ctx, [1186, 472], [1156, 496], { color: '#615747', width: 10, taper: true, seed: 9 });
  shape(ctx, [[750, 519], [1324, 510], [1347, 539], [749, 553]], '#6a533c', 93);
  pen(ctx, [759, 520], [1332, 513], { color: '#f5d39a', width: 4, alpha: 0.71, seed: 9 });
  for (const [x, y, w] of [[929, 513, 41], [1081, 514, 53]]) {
    shape(ctx, [[x - w, y - 33], [x + w, y - 34], [x + w * 0.74, y - 13], [x + w * 0.46, y], [x - w * 0.54, y], [x - w * 0.84, y - 13]], '#282822', x, 1, 1.5);
    curve(ctx, [[x - w, y - 33], [x - w * 0.63, y - 40], [x + w * 0.6, y - 41], [x + w, y - 34], [x + w * 0.65, y - 28], [x - w * 0.54, y - 28], [x - w, y - 33]], '#cbaa73', 3.4, 0.91);
    curve(ctx, [[x - w * 0.8, y - 19], [x - w * 0.48, y - 12], [x + w * 0.4, y - 13], [x + w * 0.75, y - 21]], '#8f7959', 2, 0.78);
  }
  pen(ctx, [914, 476], [957, 444], { color: '#282822', width: 2.3, wobble: 0.56, seed: 2 });
  pen(ctx, [925, 477], [974, 451], { color: '#282822', width: 2.3, wobble: 0.62, seed: 4 });
  for (let i = 0; i < 5; i++) {
    pen(ctx, [1052 + i * 12, 479], [1050 + i * 14, 456 + (i % 3) * 6], { color: '#403427', width: 2, wobble: 0.65, seed: i });
    drawInkCircle(ctx, 1053 + i * 12, 474, 4, { fillColor: '#d2b57f', width: 0, wobble: 1.7, seed: i });
  }
  for (let i = 0; i < 36; i++) {
    const x = 761 + hash2D(i, 5, 39) * 578;
    const y = 247 + hash2D(i, 8, 39) * 331;
    pen(ctx, [x, y], [x - 14, y + 67], { color: riceLight, width: 0.9 + hash2D(i, 9, 39) * 2, alpha: 0.16, taper: true, seed: i });
  }
  ctx.restore();
  for (const [x, y, base] of [[760, 290, 556], [821, 293, 550], [1013, 270, 558], [1151, 256, 566], [1341, 237, 576]]) {
    pen(ctx, [x, y], [x + 1, base], { color: '#292c2c', width: x === 1341 ? 13 : 7, wobble: 1.35, seed: x });
    pen(ctx, [x + 4, y + 5], [x + 4, base - 4], { color: '#c2a37a', width: 1.5, alpha: 0.68, seed: x });
  }
  shape(ctx, [[719, 225], [1322, 143], [1458, 181], [1458, 237], [1340, 213], [712, 280]], '#313433', 192, 1, 4.3);
  shape(ctx, [[713, 279], [1339, 213], [1457, 239], [1457, 260], [1347, 236], [705, 305]], '#1d2221', 122);
  drawDryBrush(ctx, 717, 247, 1318, 167, { color: '#8e8f83', spread: 26, bristles: 15, baseAlpha: 0.57, seed: 109 });
  pen(ctx, [736, 264], [1336, 200], { color: '#c4b08d', width: 2, alpha: 0.74, seed: 9, taper: true });
  pen(ctx, [728, 274], [1329, 210], { color: '#9a6150', width: 4, alpha: 0.67, seed: 77 });
  pen(ctx, [812, 299], [1313, 246], { color: '#f5cf91', width: 2.2, alpha: 0.62, seed: 78, taper: true });
  shape(ctx, [[720, 548], [1344, 566], [1460, 601], [1460, 620], [1350, 592], [714, 569]], '#303331', 93);
  pen(ctx, [738, 561], [1340, 581], { color: '#9e9782', width: 2.2, alpha: 0.68, seed: 9 });
  for (let i = 0; i < 212; i++) {
    const x = hash2D(i, 1, 781) * W;
    const y = hash2D(i, 2, 781) * H;
    const dark = x < 660 && y < 626;
    const len = 4 + hash2D(i, 3, 781) ** 2 * 31;
    pen(ctx, [x, y], [x - len * 0.48, y + len], { color: dark ? smoke : riceLight, width: dark ? 0.75 : 1.05,
      alpha: dark ? 0.11 : 0.39, seed: i, wobble: 0.6, taper: true });
  }
}

const seaHorizon = 474;
const sunX = 1014;

function sea(ctx: CanvasRenderingContext2D): void {
  mist(ctx, 254, 139, 437, 283, 546, 0.37);
  mist(ctx, 1105, 436, 516, 81, 547, 0.24);
  wash(ctx, sunX, seaHorizon - 21, 244, 104, 'rgba(223,154,62,.13)');
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, seaHorizon + 1);
  ctx.clip();
  const sunY = seaHorizon + 7;
  drawInkCircle(ctx, sunX, sunY, 69, { fillColor: vermilion, width: 0, seed: 167, wobble: 2.7 });
  const sunDisc: Pair[] = Array.from({ length: 58 }, (_, i) => {
    const a = i / 58 * Math.PI * 2;
    return [sunX + Math.cos(a) * 67.3, sunY + Math.sin(a) * 67.3];
  });
  cut(ctx, sunDisc);
  verticalWash(ctx, sunY - 70, sunY, [[0, 'rgba(112,30,24,.02)'], [0.62, 'rgba(223,154,62,.32)'], [1, amberWarm]]);
  flecks(ctx, sunX - 79, sunY - 70, 152, 73, 129, 81, '#fff3c8', 0.24);
  for (let i = 0; i < 10; i++) {
    const y = sunY - 16 - i * 3.3;
    drawDryBrush(ctx, sunX - 85, y, sunX + 85, y - 1.2, { color: paperBase, spread: 2.7, baseAlpha: 0.21, bristles: 4, seed: 150 + i });
  }
  ctx.restore();
  verticalWash(ctx, seaHorizon, H, [[0, 'rgba(100,109,105,.4)'], [0.19, 'rgba(152,156,148,.25)'], [0.6, 'rgba(193,194,179,.07)'], [1, 'rgba(73,82,79,.52)']]);
  for (let i = 0; i < 130; i++) {
    const x = 315 + hash2D(i, 2, 24) * 1140;
    const d = hash2D(i, 4, 24) ** 1.3;
    const y = seaHorizon + d * 340;
    const w = 8 + hash2D(i, 6, 24) ** 2 * (75 + d * 240);
    pen(ctx, [x, y], [x + w, y + signedHash(i, 7, 24) * 4], { color: i % 5 === 0 ? riceLight : '#5e6866',
      alpha: 0.14 + d * 0.13, width: 0.6 + d * 3.7, seed: i, wobble: 0.65 + d * 1.4, taper: true });
  }
  reflection(ctx, sunX - 6, seaHorizon + 3, 67, 224, 44, amberWarm, 0.72);
  reflection(ctx, sunX - 19, seaHorizon + 1, 37, 115, 54, '#c84f32', 0.44);
  for (const [x, y, w] of [[512, 476, 414], [1081, 474, 379], [686, 486, 247], [1127, 483, 263], [482, 585, 222]]) {
    drawDryBrush(ctx, x, y, x + w, y + 1, { color: smoke, spread: 6, bristles: 6, baseAlpha: 0.29, seed: x });
  }
  const slope = [[-22, 270], [34, 269], [57, 291], [87, 292], [141, 343], [175, 353], [194, 391], [235, 391],
    [263, 418], [306, 432], [315, 466], [348, 474], [369, 498], [408, 510], [405, 548], [459, 557], [464, 576],
    [446, 605], [483, 630], [477, 665], [537, 704], [555, 730], [531, 775], [600, 818], [-22, 831]] as const;
  const distant = slope.map(([x, y]) => [x + 108, y * 0.74 + 95] as const);
  shape(ctx, distant, '#767d76', 553, 0.52, 5.3);
  shape(ctx, slope, '#1d2220', 554, 1, 6.4);
  ctx.save();
  cut(ctx, slope);
  wash(ctx, 173, 486, 343, 271, 'rgba(111,115,102,.38)');
  for (const [x, y, w, h] of [[-86, 285, 226, 161], [106, 382, 219, 167], [240, 449, 185, 154], [271, 557, 250, 198], [392, 685, 218, 175]]) {
    for (let i = 0; i < 28; i++) {
      const px = x + hash2D(i, 1, y) * w;
      const py = y + hash2D(i, 2, y) * h;
      const len = 19 + hash2D(i, 3, y) ** 2 * 127;
      drawDryBrush(ctx, px, py, px + len * 0.79, py + len * 0.61, {
        color: i % 3 ? '#b3b3a3' : '#101513', spread: 3 + hash2D(i, 4, y) * 18,
        bristles: 5, baseAlpha: 0.13 + hash2D(i, 5, y) * 0.35, seed: y + i,
      });
    }
  }
  const seams = [
    [[-9, 328], [66, 323], [128, 362], [206, 383], [266, 429]],
    [[48, 420], [134, 416], [180, 440], [260, 447], [346, 490]],
    [[89, 499], [154, 486], [221, 506], [282, 508], [421, 559]],
    [[125, 591], [198, 577], [279, 604], [349, 637], [462, 639]],
    [[202, 695], [278, 665], [333, 695], [426, 715], [533, 767]],
  ] as const;
  for (const seam of seams) {
    curve(ctx, seam, '#0c100f', 3.7, 0.58);
    for (let i = 0; i < seam.length - 1; i++) {
      const [x, y] = seam[i];
      const [nextX, nextY] = seam[i + 1];
      drawDryBrush(ctx, x, y - 3, nextX, nextY - 3, {
        seed: x + i, color: '#bdbeac', spread: 5, bristles: 5, baseAlpha: 0.45,
      });
    }
  }
  ctx.restore();
  for (const [x, y] of [[357, 527], [408, 604], [472, 695], [546, 778]]) {
    flecks(ctx, x, y, 115, 29, 28, x, paperBase, 0.58);
    drawDryBrush(ctx, x - 14, y + 7, x + 164, y + 11, { seed: x, color: riceLight, spread: 14, bristles: 11, baseAlpha: 0.49 });
  }
  for (const [x, y, s] of [[542, 312, 1], [585, 297, 0.72], [611, 325, 0.58]]) {
    curve(ctx, [[x - 15 * s, y + 1], [x - 8 * s, y - 5 * s], [x, y + 1], [x + 9 * s, y - 7 * s], [x + 17 * s, y - 5 * s]], '#454c49', 1.5 * s, 0.62);
  }
}

function boat(ctx: CanvasRenderingContext2D, time: number, tick: number): void {
  const x = 858 + Math.sin(time * 0.81) * 3;
  const y = 608 + Math.sin(time * 1.16) * 2;
  ctx.save();
  ctx.translate(x, y);
  for (let i = 0; i < 5; i++) {
    const stretch = Math.sin(time * 1.15 + i) * 6;
    pen(ctx, [-114 + i * 9, 5 + i * 4], [37 + stretch - i * 9, 6 + i * 4], {
      color: i % 2 ? riceLight : '#596763', alpha: 0.46, width: 1.2 + i * 0.15, taper: true, seed: i, boilTick: tick,
    });
  }
  ctx.rotate(Math.sin(time * 1.14) * 0.021);
  shape(ctx, [[-49, -9], [-14, -6], [-4, -32], [18, -9], [56, -20], [25, -1], [-35, 2]], '#babaae', 71, 1, 1.3);
  shape(ctx, [[-15, -6], [-4, -32], [18, -9], [5, -3]], '#eae6d8', 72, 1, 0.9);
  person(ctx, 14, -6, 0.55, 47);
  shape(ctx, [[-48, -10], [-9, -5], [26, -10], [56, -20], [33, 7], [-28, 10]], '#e5e1d1', 73, 1, 0.9);
  shape(ctx, [[-48, -10], [-9, -5], [33, 7], [-28, 10]], '#797e75', 74, 1, 0.85);
  pen(ctx, [-28, 10], [33, 7], { color: charcoal, width: 1.45, wobble: 0.75, seed: 5 });
  pen(ctx, [-45, -9], [-9, -5], { color: riceLight, alpha: 0.85, width: 1.8, seed: 49 });
  ctx.restore();
}

function station(ctx: CanvasRenderingContext2D): void {
  mist(ctx, 208, 174, 477, 237, 91, 0.31);
  wash(ctx, 341, 158, 131, 121, 'rgba(114,118,113,.15)');
  drawInkCircle(ctx, 344, 158, 67, { fillColor: '#e8e7dd', color: '#a9aca4', width: 2.4, alpha: 0.74, wobble: 3, seed: 92 });
  for (const [x, y, rx, ry] of [[321, 131, 30, 23], [361, 165, 41, 19], [339, 194, 38, 23], [373, 132, 22, 18]]) {
    wash(ctx, x, y, rx, ry, 'rgba(103,109,104,.12)');
  }
  for (let i = 0; i < 3; i++) {
    const ridge: Pair[] = [[-15, 589]];
    for (let x = 0; x <= 1460; x += 27) {
      const y = 528 + i * 18 - (x < 708 ? 51 * (1 - x / 710) : 0) + fbm1D(x / 220, 151 + i) * (12 + 17 * (1 - x / 1460));
      ridge.push([x, y]);
    }
    ridge.push([1460, 624], [-15, 622]);
    shape(ctx, ridge, ['#a5a9a1', '#8e948c', '#757c74'][i], 144 + i, 0.33 + i * 0.08, 2.8);
  }
  mist(ctx, 1030, 537, 548, 37, 141, 0.14);
  verticalWash(ctx, 528, 810, [[0, 'transparent'], [0.26, 'rgba(110,112,103,.48)'], [1, 'rgba(57,60,56,.88)']]);
  const track = (t: number, rail: number): Pair => [1237 - (1490 - rail * 220) * t + 118 * Math.sin(t * Math.PI), 546 + (284 + rail * 20) * t ** 1.84];
  for (let i = 0; i < 28; i++) {
    const t = (i + 1) / 27;
    const [x0, y0] = track(t, 0);
    const [x1, y1] = track(t, 1);
    pen(ctx, [x0 - 30 * t, y0 - 2], [x1 + 51 * t, y1 + 3], { color: '#30342f', width: 1 + t * 13, alpha: 0.7, seed: i, wobble: 2.4 });
    pen(ctx, [x0 - 22 * t, y0 + 2], [x1 + 43 * t, y1 + 7], { color: '#b6b4a5', width: 0.4 + t * 2.9, alpha: 0.59, seed: i, wobble: 1.4, taper: true });
  }
  for (const rail of [0, 1]) {
    const rails = Array.from({ length: 47 }, (_, i) => track(i / 43, rail));
    curve(ctx, rails, '#242922', 5.6, 0.92);
    curve(ctx, rails.map(([x, y], i) => [x, y - i * 0.073 - 1]), '#cccbc0', 2.5, 0.87);
  }
  flecks(ctx, 29, 577, W, 235, 300, 77, '#d4d0bf', 0.58);
  flecks(ctx, 481, 570, 870, 235, 180, 79, '#262924', 0.46);
  shape(ctx, [[-18, 696], [-13, 575], [54, 547], [368, 535], [527, 564], [748, 578], [564, 608], [376, 669], [210, 694]], '#777c70', 31);
  curve(ctx, [[-28, 704], [214, 688], [371, 661], [545, 611], [709, 581], [748, 577]], '#31352f', 7, 0.92);
  curve(ctx, [[-28, 694], [211, 678], [370, 653], [545, 604], [709, 579]], '#c9c4ad', 3, 0.77);
  const wall = [[54, 301], [414, 344], [493, 399], [487, 541], [60, 600]] as const;
  shape(ctx, wall, '#565750', 321, 1, 3);
  ctx.save();
  cut(ctx, wall);
  for (let i = 0; i < 175; i++) {
    const x = 52 + hash2D(i, 3, 901) * 449;
    const y = 315 + hash2D(i, 4, 901) * 268;
    const len = 22 + hash2D(i, 5, 901) * 115;
    pen(ctx, [x, y], [x + len, y - len * 0.04 + signedHash(i, 6, 901) * 2], { color: i % 3 ? '#b5b0a0' : '#171b18',
      width: 0.8 + hash2D(i, 7, 901) * 2.3, alpha: 0.16 + hash2D(i, 8, 901) * 0.34, taper: true, seed: i });
  }
  ctx.restore();
  shape(ctx, [[59, 596], [493, 541], [503, 557], [51, 620]], '#2c302a', 49);
  shape(ctx, [[130, 376], [273, 379], [271, 532], [132, 548]], '#242923', 42);
  shape(ctx, [[143, 388], [262, 392], [260, 516], [144, 527]], '#bb8d57', 43);
  wash(ctx, 200, 448, 90, 109, 'rgba(223,154,62,.38)');
  shape(ctx, [[150, 401], [251, 403], [250, 505], [151, 516]], '#ead4a7', 44);
  wash(ctx, 195, 449, 53, 53, 'rgba(255,245,202,.72)');
  const muntin = { color: '#38372b', width: 5, wobble: 1.1, seed: 84 };
  pen(ctx, [143, 471], [260, 466], muntin);
  pen(ctx, [206, 393], [204, 521], muntin);
  shape(ctx, [[126, 530], [269, 518], [285, 524], [276, 534], [123, 550]], charcoal, 131);
  drawInkRect(ctx, 308, 418, 66, 39, { fillColor: '#8a8b7d', width: 2, color: '#35382f', seed: 83 });
  flecks(ctx, 315, 427, 31, 19, 6, 78, inkDeep, 0.47);
  const roof = [[-29, 347], [62, 312], [136, 230], [196, 271], [412, 324], [481, 366], [541, 380], [501, 400], [364, 376], [82, 337], [-28, 380]] as const;
  shape(ctx, roof, '#232824', 91, 1, 3.8);
  ctx.save();
  cut(ctx, roof);
  for (let i = 0; i < 16; i++) {
    drawDryBrush(ctx, 25, 320 + i * 5, 535, 407 + i * 5, { spread: 12, bristles: 8, baseAlpha: 0.40, color: '#b9baaa', seed: 42 + i });
    pen(ctx, [128 + i * 17, 239 + i * 5], [100 + i * 28, 343 + i * 3.7], { color: '#9a9e91', width: 2.4, alpha: 0.46, taper: true, seed: 217 + i });
  }
  ctx.restore();
  for (const [x, y, h] of [[62, 342, 282], [404, 381, 207], [515, 398, 169]]) {
    pen(ctx, [x, y], [x - 5, y + h], { color: '#292b26', width: x < 100 ? 21 : 12, wobble: 2.2, seed: x });
    drawDryBrush(ctx, x + 2, y + 10, x - 3, y + h - 4, { color: '#b7b5a5', spread: 7, bristles: 5, baseAlpha: 0.46, seed: x });
  }
  curve(ctx, [[-20, 355], [63, 324], [137, 248], [196, 283], [413, 336], [488, 376], [533, 385]], '#c5c6b5', 2.4, 0.6);
  wash(ctx, 444, 439, 71, 96, 'rgba(223,154,62,.25)');
  pen(ctx, [444, 389], [444, 426], { width: 2.2, alpha: 0.84, seed: 2 });
  shape(ctx, [[434, 426], [451, 425], [458, 438], [452, 453], [434, 454], [429, 439]], inkDeep, 98);
  shape(ctx, [[436, 430], [450, 430], [453, 441], [449, 450], [437, 450], [433, 439]], amberWarm, 98, 1, 1.3);
  pen(ctx, [443, 433], [443, 446], { color: riceLight, width: 3.1, alpha: 0.85, taper: true });
  reflection(ctx, 217, 568, 94, 96, 143, amberWarm, 0.33);
  person(ctx, 360, 607, 1.14, 41);
  drawInkRect(ctx, 374, 587, 13, 17, { color: '#302b24', fillColor: '#54503d', width: 1.7, wobble: 0.8, seed: 58 });
  pen(ctx, [377, 588], [379, 582], { width: 1.4, wobble: 0.55 });
  for (let i = 0; i < 39; i++) {
    const x = hash2D(i, 3, 13) * 330;
    const y = 700 + hash2D(i, 4, 13) * 111;
    pen(ctx, [x, y], [x + signedHash(i, 5, 13) * 9, y - 5 - hash2D(i, 6, 13) * 24], { width: 1.4, alpha: 0.69, color: charcoal, taper: true, seed: i });
  }
}

function steam(ctx: CanvasRenderingContext2D, x: number, y: number, height: number, phase: number, time: number, tick: number,
  opacity: number, seed: number): void {
  const pts: Pair[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const drift = Math.sin(t * 7.1 + time * 2 + phase) * t * 18;
    const boil = fbm1D(t * 5 + tick * 0.17, seed) * t * 2.4;
    pts.push([x + t * t * height * 0.20 + drift + boil, y - t * height]);
  }
  const gradient = ctx.createLinearGradient(x, y, x, y - height);
  gradient.addColorStop(0, 'rgba(255,252,230,.2)');
  gradient.addColorStop(0.24, 'rgba(255,252,234,.95)');
  gradient.addColorStop(0.72, 'rgba(249,249,235,.45)');
  gradient.addColorStop(1, 'rgba(249,249,235,0)');
  inkPath(ctx, points(pts));
  ctx.strokeStyle = gradient;
  ctx.lineCap = 'round';
  ctx.save();
  ctx.globalAlpha *= opacity;
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.globalAlpha *= 0.57;
  ctx.lineWidth = 14;
  ctx.stroke();
  ctx.restore();
}

function animate(ctx: CanvasRenderingContext2D, ending: EndingId, time: number, tick: number): void {
  switch (ending) {
    case 'A': {
      const { x, y } = officeLight;
      const glow = 0.57 + 0.12 * Math.sin(time * 1.73);
      wash(ctx, x, y, 31, 33, `rgba(223,154,62,${glow * 0.45})`);
      drawInkRect(ctx, x - 6, y - 9, 12, 18, { fillColor: amberWarm, width: 0, wobble: 1.1, seed: 64, boilTick: tick });
      pen(ctx, [x - 3, y - 7], [x - 2, y + 5], { color: riceLight, width: 2.5, alpha: glow, seed: 5, boilTick: tick });
      for (let i = 0; i < 3; i++) {
        const px = 824 + i * 102;
        const py = 734 + i * 15;
        pen(ctx, [px, py], [px + 24 + Math.sin(time * 1.5 + i) * 8, py], {
          color: paperBase, width: 1.5, alpha: 0.22 + 0.11 * Math.sin(time * 1.4 + i), taper: true, seed: 831 + i, boilTick: tick,
        });
      }
      break;
    }
    case 'B':
      wash(ctx, 444, 438, 35, 42, `rgba(255,204,116,${0.20 + Math.sin(time * 1.28) * 0.07})`);
      for (let i = 0; i < 4; i++) {
        steam(ctx, 545 + i * 31, 566 + i * 3, 71 + i * 8, i * 1.9, time, tick, 0.42, 77 + i);
      }
      break;
    case 'C':
      boat(ctx, time, tick);
      for (let i = 0; i < 8; i++) {
        const y = seaHorizon + 14 + i * 14;
        const x = sunX + signedHash(i, 1, 44) * (12 + i * 6);
        const width = 6 + hash2D(i, 2, 44) * 24;
        pen(ctx, [x - width, y], [x + width, y], { color: '#fff5d5', width: 1.7, alpha: 0.36 + Math.sin(time * 1.3 - i * 0.48) * 0.19,
          taper: true, wobble: 1.1, seed: 500 + i, boilTick: tick });
      }
      break;
    case 'D':
      for (let i = 0; i < 3; i++) {
        steam(ctx, [910, 935, 1091][i], [472, 469, 466][i], [88, 107, 127][i], i * 1.8, time, tick, 0.72, 440 + i);
      }
      for (let i = 0; i < 6; i++) {
        const x = 760 + hash2D(i, 1, 57) * 630;
        const y = 584 + (hash2D(i, 2, 57) * 220 + time * 17) % 220;
        const length = 8 + (y - 583) * 0.035;
        pen(ctx, [x - length, y], [x + length, y], { color: riceLight, width: 1.1, alpha: 0.24, wobble: 0.8, taper: true, seed: i, boilTick: tick });
      }
      break;
  }
}

const paint: Record<EndingId, (ctx: CanvasRenderingContext2D) => void> = { A: city, B: station, C: sea, D: shop };

function illustration(ending: EndingId): HTMLCanvasElement {
  const cached = cache.get(ending);
  if (cached) return cached;
  const { canvas, ctx } = makeLayer();
  paper ??= createPaperTexture();
  grain ??= pigmentGrain();
  ctx.drawImage(paper, 0, 0);
  paint[ending](ctx);
  ctx.drawImage(grain, 0, 0);
  cache.set(ending, canvas);
  return canvas;
}

/** Draws the full 1440 × 810 artwork using the caller's existing transform and clip. */
export function drawEndingIllustration(ctx: CanvasRenderingContext2D, ending: EndingId, elapsed = 0, boilTick = 0): void {
  ctx.save();
  ctx.drawImage(illustration(ending), 0, 0);
  animate(ctx, ending, Math.floor(elapsed * boilFps) / boilFps, boilTick);
  ctx.restore();
}

