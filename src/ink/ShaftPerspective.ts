import type { Point } from '../core/types';
import { clamp, ease, H, lerp, THEME, W } from '../data/theme';
import { drawDryBrush, drawInkCircle, drawInkLine, drawInkPolygon, drawInkRect } from './InkBrush';
import { makeLayer } from './PaperTexture';
import { hash2D, signedHash } from './SeededNoise';
import { text, wash } from './TrainInterior';

const vanishing = { x: 720, y: 145 };
const nearY = 746;
const wallBleed = 56;
const tracks = [322, 520, 720, 920, 1118];
const floors = ['99F', '70F', '45F', '25F', '10F', 'B1F'];
const floorDepths = floors.map((_, i) => .08 + .92 * (i / (floors.length - 1)) ** 1.8);
const stories = [
  ['28F · 已上岸', '「其实不敢停下来」'],
  ['45F · 年薪百万', '「胃药一直在包里」'],
  ['68F · 早早买房', '「我也怕掉下去」'],
  ['82F · 家庭圆满', '「多久没睡过整觉了」'],
  ['99F · 头等舱', '「贷款还有二十六年」'],
] as const;
const getDepth = (point: { y: number }) => (nearY - point.y) / (nearY - vanishing.y);
const project = (x: number, depth: number): Point => ({
  x: lerp(vanishing.x, x, depth), y: lerp(vanishing.y, nearY, depth),
});
const stroke = (ctx: CanvasRenderingContext2D, a: Point, b: Point, style: Parameters<typeof drawInkLine>[5]) =>
  drawInkLine(ctx, a.x, a.y, b.x, b.y, style);

let shaftCache: HTMLCanvasElement | undefined;
let glassCache: HTMLCanvasElement | undefined;

function paintWalls(): HTMLCanvasElement {
  const { canvas, ctx } = makeLayer(W + wallBleed * 2, H + wallBleed * 2);
  ctx.translate(wallBleed, wallBleed);
  wash(ctx, 720, 460, 1000, 680, 'rgba(15,16,18,.18)');
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(vanishing.x, 0);
    ctx.scale(side, 1);
    ctx.translate(-vanishing.x, 0);
    const pillars = [1160, 1264, 1435, 1700];
    // The inner walls recede to a pale opening, with three overlapping concrete planes.
    for (let i = 0; i < pillars.length - 1; i++) {
      const a = pillars[i], b = pillars[i + 1];
      const face = [project(a, .04), { x: 1500 + 200 * i, y: -150 },
        { x: b + 90, y: H + 128 }, { x: a + 95, y: H + 128 }];
      drawInkPolygon(ctx, face, { fillColor: i % 2 ? '#282928' : '#444543', width: 0, alpha: .62, wobble: 4, seed: i + 9 });
      const washTop = project(a, .07), foot = project(a + 36, 1);
      drawInkLine(ctx, washTop.x, washTop.y, foot.x, foot.y, { width: 31 + i * 14, wobble: 7, taper: true, alpha: .33, seed: 81 + i });
      drawDryBrush(ctx, washTop.x, washTop.y + 7, foot.x, foot.y + 55, { spread: 58 + i * 12, bristles: 22, baseAlpha: .68, seed: 119 + i });
    }
    // Flaking wash, slit windows and the narrow faces of the service platforms.
    for (let i = 0; i < 72; i++) {
      const x = 848 + hash2D(i, side, 661) ** .6 * 605;
      const y = 46 + hash2D(i, 2, 662) * 757;
      drawDryBrush(ctx, x - 18, y + 31, x + 115, y + signedHash(i, 3, 662) * 157,
        { color: i % 4 ? THEME.inkDeep : THEME.paperBase, baseAlpha: i % 4 ? .18 : .42, bristles: 5,
          spread: 11 + hash2D(i, 7) * 32, seed: 971 + i });
    }
    for (let i = 1; i <= 16; i++) {
      const z = .06 + 1.01 * (i / 16) ** 1.8;
      const inner = project(1158, z);
      const outer = { x: inner.x + 250 * z + 41, y: inner.y - 189 * z };
      stroke(ctx, inner, outer, { width: 4 + 8 * z, wobble: 2.6, alpha: .54, seed: i + 216 });
      stroke(ctx, { x: inner.x + 2, y: inner.y - 3 }, { x: outer.x, y: outer.y - 5 },
        { color: THEME.paperBase, width: 1 + 2 * z, wobble: 1.8, alpha: .55, seed: i + 311 });
      for (let j = 0; j < 5; j++) {
        if (hash2D(i, j, 19 + side) < .25) continue;
        const t = (j + 1) / 6;
        const x = lerp(inner.x, outer.x, t), y = lerp(inner.y, outer.y, t);
        drawInkPolygon(ctx, [{ x, y: y - 7 * z }, { x: x + 25 * z, y: y - 23 * z },
          { x: x + 25 * z, y: y - 49 * z }, { x, y: y - 34 * z }], {
          fillColor: (i + j) % 4 === 0 ? THEME.paperWarm : THEME.inkDeep, width: 0, wobble: z * 1.8,
          alpha: .21 + z * .36, seed: i * 32 + j,
        });
      }
    }
    ctx.restore();
  }
  // A pale wash eats into the lines at the top, as if the shaft went on beyond sight.
  wash(ctx, 720, 152, 203, 137, 'rgba(243,240,232,.73)');
  wash(ctx, 726, 214, 143, 290, 'rgba(243,240,232,.25)');
  for (const [i, depth] of floorDepths.entries()) {
    const left = project(276, depth), right = project(1164, depth);
    stroke(ctx, left, right, { width: 1 + depth * 8, wobble: 1.4, seed: i + 501, alpha: .24 + depth * .41 });
    drawInkLine(ctx, left.x, left.y - 3 * depth, right.x, right.y - 3 * depth,
      { color: THEME.paperBase, width: 1 + depth * 2, alpha: .88, seed: i + 702 });
  }
  for (const [i, x] of tracks.entries()) {
    for (const offset of [-21, 21]) {
      stroke(ctx, project(x + offset, .08), project(x + offset, 1),
        { width: 2.7, alpha: .68, wobble: 2.1, seed: i * 13 + offset });
      stroke(ctx, project(x + offset + 3, .1), project(x + offset + 3, 1),
        { color: THEME.paperBase, width: 1.7, alpha: .79, wobble: 1.1, seed: i + 88 });
    }
    for (let j = 2; j < 28; j++) {
      const z = (j / 27) ** 1.72;
      stroke(ctx, project(x - 25, z), project(x + 25, z), { width: 1.2, alpha: .2 + z * .53, wobble: z, seed: j + x });
    }
  }
  return canvas;
}

function paintGlassFrame(): HTMLCanvasElement {
  const { canvas, ctx } = makeLayer();
  const sill = [{ x: 0, y: 743 }, { x: 312, y: 728 }, { x: 762, y: 748 }, { x: 1270, y: 730 },
    { x: W, y: 744 }, { x: W, y: H }, { x: 0, y: H }];
  drawInkPolygon(ctx, sill, { fillColor: THEME.inkDeep, width: 0, wobble: 6.3, seed: 76 });
  drawDryBrush(ctx, 0, 748, W, 753, { spread: 38, bristles: 34, baseAlpha: .71, seed: 744 });
  drawDryBrush(ctx, 260, 761, 1220, 769, { color: THEME.paperBase, spread: 21, bristles: 20, baseAlpha: .29, seed: 441 });
  drawDryBrush(ctx, 0, 39, W, 23, { spread: 45, bristles: 29, baseAlpha: .58, seed: 381 });
  for (let i = 0; i < 26; i++) {
    const x = hash2D(i, 2, 871) * W, y = H - 42 + hash2D(i, 3, 871) * 36;
    drawInkLine(ctx, x - 16, y, x + 46, y + signedHash(i, 4) * 3, { color: THEME.paperBase, width: 1.3, taper: true, alpha: .19, seed: i });
  }
  text(ctx, '你 · B1F', W / 2, 773, 24, THEME.paperBase, 'center', false, 700);
  text(ctx, '你 · B1F', W / 2 + 2, 794, 16, '#77766f');
  return canvas;
}

interface Cab {
  lane: number;
  speed: number;
  depth: number;
  pass: number;
  story: number;
  inspected: boolean;
  slowed: number;
}

export class ShaftPerspective {
  private aim: Point = { ...vanishing };
  private readonly cabs: Cab[] = [ .94, .68, .84, .49, .9, .25, .36 ].map((depth, i) => ({
    lane: i % tracks.length, depth, speed: [.24, .27, .23, .28, .25, .3, .21][i],
    story: i % stories.length, pass: i, inspected: false, slowed: 0,
  }));
  private nextPass = this.cabs.length;

  update(dt: number, nx: number, ny: number, onWhoosh: () => void): void {
    const smoothing = 1 - Math.exp(-dt * 5.8);
    this.aim.x = lerp(this.aim.x, vanishing.x + (nx - .5) * 90, smoothing);
    this.aim.y = lerp(this.aim.y, vanishing.y + (ny - .5) * 45, smoothing);
    for (const cab of this.cabs) {
      const old = cab.depth;
      const slowedTime = Math.min(dt, cab.slowed);
      cab.depth -= (dt - slowedTime * .6) * cab.speed;
      cab.slowed -= slowedTime;
      if (old > .53 && cab.depth <= .53) onWhoosh();
      if (cab.depth <= .06) {
        cab.depth += 1.04;
        cab.pass = this.nextPass++;
        cab.story = (cab.story + 1) % stories.length;
        cab.inspected = false;
        cab.slowed = 0;
      }
    }
  }

  private toScreen(point: Point): Point {
    const depthFromNear = getDepth(point);
    return { x: point.x + (this.aim.x - vanishing.x) * depthFromNear,
      y: point.y + (this.aim.y - vanishing.y) * depthFromNear };
  }

  private center(cab: Cab): Point {
    return project(tracks[cab.lane], cab.depth);
  }

  inspect(point?: Point, allowRepeat = false) {
    let target: Cab | undefined;
    // Prefer visual stacking order for pointer hits and the clearest near cab for keyboard input.
    for (const cab of this.cabs) {
      if ((!point && cab.inspected) || cab.depth < .14 || cab.depth > .965 || (target && cab.depth <= target.depth)) continue;
      const pos = this.toScreen(this.center(cab));
      if (point && (Math.abs(point.x - pos.x) > 58 * cab.depth + 13 || Math.abs(point.y - pos.y) > 26 * cab.depth + 12)) continue;
      target = cab;
    }
    if (!target && !point) {
      target = this.cabs.reduce((best, cab) =>
        Math.abs(cab.depth - .7) < Math.abs(best.depth - .7) ? cab : best);
    }
    if (!target || (target.inspected && point && !allowRepeat)) return;
    const fresh = !target.inspected;
    target.inspected = true;
    target.slowed = 1.8;
    const [label, line] = stories[target.story];
    return { pass: target.pass, label, line, fresh, anchor: this.toScreen(this.center(target)) };
  }

  render(ctx: CanvasRenderingContext2D, tick: number, readingPass?: number): void {
    ctx.save();
    const sx = (this.aim.x - vanishing.x) / (nearY - vanishing.y);
    const sy = (this.aim.y - vanishing.y) / (nearY - vanishing.y);
    ctx.transform(1, 0, -sx, 1 - sy, sx * nearY, sy * nearY);
    ctx.drawImage(shaftCache ??= paintWalls(), -wallBleed, -wallBleed);
    for (const [i, depth] of floorDepths.entries()) {
      const y = project(276, depth).y - (i === 5 ? 25 : 0);
      const x = i === 5 ? 253 : 100 + i * 9;
      drawInkLine(ctx, x, y, x + 30 + depth * 16, y, { color: THEME.paperBase, width: 1.5, alpha: .95, boilTick: tick, seed: i });
      ctx.save();
      ctx.globalAlpha = .88;
      text(ctx, floors[i], x - 10, y, 15 + 4 * depth, THEME.paperBase, 'right', true, 700);
      ctx.restore();
    }
    for (const cab of [...this.cabs].sort((a, b) => a.depth - b.depth)) this.paintCab(ctx, cab, tick, cab.pass === readingPass);
    ctx.restore();
  }

  renderGlassFrame(ctx: CanvasRenderingContext2D): void {
    ctx.drawImage(glassCache ??= paintGlassFrame(), 0, 0);
  }

  private paintCab(ctx: CanvasRenderingContext2D, cab: Cab, tick: number, selected: boolean): void {
    const z = cab.depth, { x, y } = this.center(cab);
    const width = 126 * z, height = 58 * z;
    ctx.save();
    ctx.globalAlpha *= ease((z - .06) / .12) * (1 - ease((z - .98) / .12));
    for (let i = 0; i < 7; i++) {
      const tail = (34 + cab.speed * 325) * (z + .18) * (.45 + hash2D(cab.pass, i, 181));
      const offset = (i - 3) * width / 8;
      drawInkLine(ctx, x + offset, y + 13 * z, x + offset * 1.16 + (tracks[cab.lane] - vanishing.x) * tail / 730,
        y + tail, { width: (1.7 + hash2D(i, 15) * 5) * z, taper: true, wobble: 2.3 * z,
          alpha: (i === 3 ? .86 : .5) * (cab.slowed > 0 ? .65 : 1), boilTick: tick, seed: cab.lane * 19 + i });
    }
    const dx = (tracks[cab.lane] - vanishing.x) * .031 * z;
    drawInkPolygon(ctx, [{ x: x - width / 2 + dx, y: y - height * .63 }, { x: x + width / 2 + dx, y: y - height * .63 },
      { x: x + width / 2, y: y + height * .46 }, { x: x - width / 2, y: y + height * .54 }], {
      fillColor: THEME.inkMid, width: 1.7 * z, wobble: z * 2.7, boilTick: tick, seed: cab.pass,
    });
    drawInkRect(ctx, x - width / 2 + 1, y - height * .36, width - 2, height * .81,
      { fillColor: THEME.inkDeep, width: 0, wobble: 1.5 * z, boilTick: tick, seed: cab.pass });
    drawInkLine(ctx, x - width * .43, y - height * .39, x + width * .44, y - height * .40,
      { color: selected ? THEME.vermilion : THEME.paperBase, width: Math.max(.8, 3.6 * z), alpha: .85, boilTick: tick, wobble: z });
    if (z > .29) text(ctx, stories[cab.story][0], x, y + z * 2, 18.7 * z, THEME.paperBase, 'center', false, 700);
    drawInkCircle(ctx, x - width * .4, y + height * .29, 1.9 * z,
      { fillColor: THEME.vermilion, width: 0, boilTick: tick, wobble: z * .4 });
    ctx.restore();
  }
}
