import type { Point } from '../core/types';
import { THEME } from '../data/theme';
import { drawInkLine, drawInkPolygon, drawInkRect, drawInkStamp } from '../ink/InkBrush';
import { hash2D, signedHash } from '../ink/SeededNoise';
import { text } from '../ink/TrainInterior';

export interface IntactCard extends Point {
  id: number; text: string; isRedStamped: boolean;
  w: number; h: number; vx: number; vy: number; angle: number; angVel: number; seed: number;
}

interface Fragment extends Point {
  outline: Point[]; art: HTMLCanvasElement; w: number; h: number;
  vx: number; vy: number; angle: number; angVel: number; red: boolean;
}
interface Drop extends Point { vx: number; vy: number; life: number; color: string }

function local(card: IntactCard, point: Point): Point {
  const x = point.x - card.x, y = point.y - card.y;
  const cos = Math.cos(card.angle), sin = Math.sin(card.angle);
  return { x: x * cos + y * sin, y: -x * sin + y * cos };
}

function intersects(card: IntactCard, start: Point, end: Point): boolean {
  const a = local(card, start), b = local(card, end);
  let near = 0, far = 1;
  for (const axis of ['x', 'y'] as const) {
    const bound = (axis === 'x' ? card.w : card.h) / 2 + 4;
    const delta = b[axis] - a[axis];
    if (Math.abs(delta) < .0001) {
      if (Math.abs(a[axis]) > bound) return false;
      continue;
    }
    const p = (-bound - a[axis]) / delta, q = (bound - a[axis]) / delta;
    near = Math.max(near, Math.min(p, q));
    far = Math.min(far, Math.max(p, q));
    if (near > far) return false;
  }
  return true;
}

function drawFace(ctx: CanvasRenderingContext2D, card: IntactCard, tick: number): void {
  const { w, h, isRedStamped } = card;
  const color = isRedStamped ? THEME.vermilion : THEME.inkDeep;
  drawInkRect(ctx, -w / 2 + 5, -h / 2 + 6, w, h, { fillColor: '#191a1b', width: 0, wobble: 2, alpha: .19 });
  drawInkRect(ctx, -w / 2, -h / 2, w, h, { color, fillColor: isRedStamped ? '#eee1d3' : '#f3efe2', width: isRedStamped ? 3 : 2.5, wobble: 2.3, seed: card.seed, boilTick: tick });
  drawInkLine(ctx, -w / 2 + 9, h / 2 - 8, w / 2 - 11, h / 2 - 9, { color, width: .75, alpha: .22, taper: true, boilTick: tick });
  text(ctx, card.text, isRedStamped ? -11 : 0, 0, w > 205 ? 23 : 21, color, 'center', false, 700);
  if (isRedStamped) drawInkStamp(ctx, w / 2 - 20, h / 2 - 17, '末班', 19, -.1, tick);
}

export class ShatterPhysics {
  readonly cards: IntactCard[] = [];
  private fragments: Fragment[] = [];
  private drops: Drop[] = [];

  hit(start: Point, end: Point): IntactCard | undefined {
    for (let i = this.cards.length - 1; i >= 0; i--) {
      const card = this.cards[i];
      if (!intersects(card, start, end)) continue;
      this.cards.splice(i, 1);
      this.shatterCard(card, end.x, end.y);
      return card;
    }
  }

  shatterCard(card: IntactCard, hitX: number, hitY: number): void {
    const x = card.w / 2, y = card.h / 2;
    const angle = signedHash(card.id, 3) * .65;
    const cut = Array.from({ length: 5 }, (_, i) => {
      const py = -y + i / 4 * card.h;
      return { x: py * Math.tan(angle) + (i === 0 || i === 4 ? 0 : signedHash(card.id, i + 16) * 5), y: py };
    });
    const outlines = [[{ x: -x, y: -y }, ...cut, { x: -x, y }],
      [cut[0], { x, y: -y }, { x, y }, ...cut.slice(1).reverse()]];
    const art = document.createElement('canvas');
    art.width = Math.ceil(card.w + 16);
    art.height = Math.ceil(card.h + 16);
    const artContext = art.getContext('2d');
    if (artContext) {
      artContext.translate(art.width / 2, art.height / 2);
      drawFace(artContext, card, 0);
    }
    outlines.forEach((outline, i) => {
      const sign = i ? 1 : -1;
      this.fragments.push({ outline, art, w: art.width, h: art.height, x: card.x, y: card.y, angle: card.angle,
        vx: sign * (110 + hash2D(card.id, i + 36) * 90) + card.vx * .35,
        vy: -(90 + hash2D(card.id, i + 26) * 60), angVel: sign * (2.2 + hash2D(card.id, i + 20) * 2), red: card.isRedStamped });
    });
    for (let i = 0; i < 10; i++) this.drops.push({ x: hitX, y: hitY,
      vx: signedHash(card.id, i + 50) * 200, vy: -30 - hash2D(card.id, i + 70) * 140,
      life: .22 + hash2D(card.id, i + 80) * .42, color: card.isRedStamped ? THEME.vermilion : THEME.inkDeep });
  }

  update(dt: number, frozen = false): void {
    if (!frozen) for (const card of this.cards) {
      card.x += card.vx * dt;
      card.y += card.vy * dt;
      card.angle += card.angVel * dt;
    }
    for (const piece of this.fragments) {
      piece.vy += 1150 * dt;
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
      piece.angle += piece.angVel * dt;
    }
    this.fragments = this.fragments.filter(piece => piece.y <= 925);
    for (const drop of this.drops) {
      drop.life -= dt;
      drop.x += drop.vx * dt;
      drop.y += drop.vy * dt;
      drop.vy += 580 * dt;
    }
    this.drops = this.drops.filter(drop => drop.life > 0);
  }

  render(ctx: CanvasRenderingContext2D, tick: number): void {
    for (const card of this.cards) {
      ctx.save();
      ctx.translate(card.x, card.y);
      ctx.rotate(card.angle);
      drawFace(ctx, card, tick);
      ctx.restore();
    }
    for (const piece of this.fragments) {
      ctx.save();
      ctx.translate(piece.x, piece.y);
      ctx.rotate(piece.angle);
      ctx.beginPath();
      ctx.moveTo(piece.outline[0].x, piece.outline[0].y);
      for (const point of piece.outline.slice(1)) ctx.lineTo(point.x, point.y);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(piece.art, -piece.w / 2, -piece.h / 2);
      drawInkPolygon(ctx, piece.outline, { width: 2, wobble: 1.3, color: piece.red ? THEME.vermilion : THEME.inkDeep, boilTick: tick });
      ctx.restore();
    }
    for (const drop of this.drops) drawInkLine(ctx, drop.x, drop.y, drop.x - drop.vx * .025, drop.y - drop.vy * .025,
      { width: 3.4, color: drop.color, alpha: Math.min(1, drop.life * 2), taper: true });
  }
}
