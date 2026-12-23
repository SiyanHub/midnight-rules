import type { InputState, Point, SceneContext } from '../core/types';
import { milestones, obstacles, redLineHints } from '../data/copywriting';
import { clamp, H, lerp, THEME, W } from '../data/theme';
import { drawDryBrush, drawInkLine, drawInkPolygon, drawInkSplatter } from '../ink/InkBrush';
import { makeLayer } from '../ink/PaperTexture';
import { hash2D, signedHash } from '../ink/SeededNoise';
import { text } from '../ink/TrainInterior';
import { ShatterPhysics } from '../physics/ShatterPhysics';
import { BaseScene } from './BaseScene';

const stages = [
  { red: 430, interval: 1.35, cap: 5, ratio: 0, speed: 26 },
  { red: 305, interval: .95, cap: 8, ratio: .20, speed: 24 },
  { red: 185, interval: .65, cap: 13, ratio: .45, speed: 22 },
  { red: 125, interval: .11, cap: 48, ratio: .85, speed: 0 },
];
const ticks = [650, 520, 390, 260, 145];
const pileX = [380, 568, 758, 948, 1140, 1314];

export class Act3RedLineScene extends BaseScene {
  readonly id = 3;
  readonly title = '红线';
  private readonly physics = new ShatterPhysics();
  private readonly background = makeLayer();
  private stage = 0;
  private stageTime = 0;
  private nextSpawn = .4;
  private serial = 0;
  private tip = 810;
  private redY = 430;
  private shock = 0;
  private idle = 0;
  private buried = false;
  private dust = 0;
  private avalancheAt = 0;

  enter(ctx: SceneContext): void {
    ctx.stats.cardsShattered = 0;
    ctx.setHint(redLineHints[0]);
    const { ctx: gfx } = this.background;
    for (const y of ticks) {
      drawInkLine(gfx, 226, y, 1368, y, { width: .8, alpha: .12, wobble: 1.25, seed: y });
      drawInkLine(gfx, 241, y, 268, y, { width: 2.4, alpha: .66, wobble: 1.2 });
    }
    drawDryBrush(gfx, 258, 714, 258, 113, { bristles: 9, spread: 13, baseAlpha: .24 });
    drawInkLine(gfx, 256, 717, 256, 104, { width: 2, alpha: .67, taper: true });
    drawInkLine(gfx, 255, 712, 1382, 712, { width: 2, taper: true, alpha: .25 });
    milestones.forEach((label, i) => text(gfx, label, 229, ticks[i] - 1, 22,
      i === 4 ? THEME.vermilion : THEME.inkDeep, 'right', false, i === 4 ? 700 : 400));
    text(gfx, '03 · 红线', 94, 90, 19, THEME.inkWash, 'left');
    text(gfx, '已加班', 1340, 69, 18, THEME.inkWash, 'right');
  }

  private breakAt(from: Point, to: Point, ctx: SceneContext): void {
    const card = this.physics.hit(from, to);
    if (!card) return;
    this.tip = Math.max(stages[this.stage].red - 15, this.tip - 8);
    ctx.stats.cardsShattered++;
    ctx.audio.trigger('cardTear');
    if (card.isRedStamped) ctx.audio.trigger('stampThud');
  }

  onKeyDown(key: string, ctx: SceneContext): void {
    if ((key !== ' ' && key !== 'Enter') || this.buried) return;
    const card = [...this.physics.cards].reverse().find(c => c.y > 120 && c.y < 680);
    if (card) this.breakAt(card, card, ctx);
  }

  private spawn(): void {
    const stage = stages[this.stage];
    if (this.physics.cards.length >= stage.cap) return;
    const id = this.serial++;
    const avalanche = this.stage === 3;
    const red = hash2D(id, 17, 84) < stage.ratio;
    const pool = avalanche || red && this.stage === 2 ? obstacles[2] : obstacles[Math.min(this.stage, 1)];
    const word = pool[Math.floor(hash2D(id, 31, 9) * pool.length) % pool.length];
    const w = 170 + hash2D(id, 19) * 86 + (avalanche ? 37 : 0);
    const h = 54 + hash2D(id, 53) * 14 + (avalanche ? 32 : 0);
    const x = avalanche ? pileX[((id * 5) % pileX.length)] + signedHash(id, 3) * 84 : 365 + hash2D(id, 32) * 865;
    this.physics.cards.push({ id, text: word, isRedStamped: red, w, h, x, y: -62,
      vx: signedHash(id, 33) * (avalanche ? 75 : 31), vy: avalanche ? 500 + hash2D(id, 8) * 340 : 94 + hash2D(id, 8) * 74 + 16 * this.stage,
      angle: signedHash(id, 65) * .27, angVel: signedHash(id, 3) * .23, seed: id + 71 });
  }

  update(dt: number, elapsed: number, input: InputState, ctx: SceneContext): void {
    const stage = stages[this.stage];
    this.stageTime += dt;
    this.redY = lerp(this.redY, stage.red, 1 - Math.exp(-dt * 16));
    this.shock = Math.max(0, this.shock - dt * 1.6);
    this.physics.update(dt, this.buried);
    if (this.buried) {
      this.dust = clamp(this.stageTime / .9);
      if (this.stageTime >= .9) ctx.goToScene(4, 'fade-black');
      return;
    }
    if (input.speed > 45 || input.justPressed) this.idle = 0;
    else this.idle += dt;
    if (this.stage < 3) this.tip -= stage.speed * dt * (this.idle > 1.7 ? .5 : 1);
    for (const point of input.presses) this.breakAt(point, point, ctx);
    for (let i = 1; i < input.path.length; i++) this.breakAt(input.path[i - 1], input.path[i], ctx);
    for (let i = this.physics.cards.length - 1; i >= 0; i--) {
      const card = this.physics.cards[i];
      if (this.stage === 3) {
        const floor = 770 - (card.id % 8) * 79 + signedHash(card.id, 18) * 27;
        if (card.y >= floor) {
          card.y = floor;
          card.vx = card.vy = card.angVel = 0;
        }
      } else if (card.y > 875) this.physics.cards.splice(i, 1);
    }
    if (elapsed >= this.nextSpawn) {
      this.spawn();
      this.nextSpawn = elapsed + stage.interval;
    }
    if (this.stage < 3 && (this.tip <= stage.red + 26 || this.stageTime >= 14)) {
      this.tip = Math.min(this.tip, stage.red + 26);
      this.stage++;
      if (this.stage === 3) this.avalancheAt = elapsed;
      this.stageTime = 0;
      this.shock = 1;
      this.nextSpawn = elapsed + .11;
      ctx.audio.trigger('stampThud');
      ctx.setHint(redLineHints[this.stage], true);
    }
    if (this.stage === 3 && this.stageTime >= .8) ctx.setHint('太多了……', true);
    if (this.stage === 3 && (this.stageTime >= 4.8 || this.covered())) {
      this.buried = true;
      this.stageTime = 0;
      ctx.audio.trigger('stampThud');
    }
  }

  private covered(): boolean {
    const cards = this.physics.cards;
    if (cards.length < 28) return false;
    let covered = 0;
    for (let y = 233; y <= 700; y += 35) {
      for (let x = 420; x <= 1050; x += 45) {
        if (cards.some(card => Math.abs(card.x - x) < card.w / 2 && Math.abs(card.y - y) < card.h / 2)) covered++;
      }
    }
    return covered >= 164;
  }

  render(ctx: CanvasRenderingContext2D, elapsed: number, tick: number): void {
    ctx.drawImage(this.background.canvas, 0, 0);
    const overtime = this.stage === 3
      ? lerp(Math.min(.96, this.avalancheAt / 42), 1, clamp((elapsed - this.avalancheAt) / 3))
      : Math.min(.96, elapsed / 42);
    const hours = Math.round(1420 + overtime * 1560);
    text(ctx, `${hours.toLocaleString('en-US')}h${hours >= 2980 ? '+' : ''}`, 1342, 104, 32, THEME.inkDeep, 'right', true, 700);
    const tip = this.tip + signedHash(tick, 8) * 2;
    drawInkPolygon(ctx, [{ x: 703, y: H }, { x: 713, y: lerp(H, tip, .63) }, { x: 719, y: tip },
      { x: 723, y: tip + 3 }, { x: 728, y: lerp(H, tip, .56) }, { x: 739, y: H }],
    { fillColor: THEME.inkDeep, width: 0, wobble: 2.2, boilTick: tick });
    drawInkLine(ctx, 714, H, 719, tip + 10, { color: THEME.inkMid, width: 7, taper: true, boilTick: tick });
    drawDryBrush(ctx, 300, this.redY + 1, 1360, this.redY, { color: THEME.vermilion, bristles: 9, spread: 14 + this.shock * 10, baseAlpha: .40, boilTick: tick, seed: 54 });
    drawInkLine(ctx, 300, this.redY, 1360, this.redY - 1, { color: THEME.vermilion, width: 4 + this.shock * 2, wobble: 4, taper: true, boilTick: tick, seed: 31 });
    if (this.shock > .15) {
      ctx.save();
      ctx.globalAlpha = this.shock * .41;
      drawInkSplatter(ctx, 724, this.redY + 7, 22, 185, 38 + this.stage, THEME.vermilion);
      ctx.restore();
    }
    this.physics.render(ctx, tick);
    if (this.dust > 0) {
      ctx.fillStyle = `rgba(15,16,18,${this.dust * .33})`;
      ctx.fillRect(0, 0, W, H);
    }
  }
}
