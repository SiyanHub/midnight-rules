import { fogCopy } from '../data/copywriting';
import { clamp, ease, H, THEME, W } from '../data/theme';
import type { InputState, Point, SceneContext } from '../core/types';
import { drawDryBrush, drawInkCircle, drawInkLine, drawInkPolygon, drawInkRect, drawInkSplatter } from '../ink/InkBrush';
import { makeLayer } from '../ink/PaperTexture';
import { RevealMask } from '../ink/RevealMask';
import { hash2D, signedHash } from '../ink/SeededNoise';
import { text, wash } from '../ink/TrainInterior';
import { makeButton } from '../ui/HUDController';
import { BaseScene } from './BaseScene';

function station() {
  const { canvas, ctx } = makeLayer();
  wash(ctx, 745, 266, 740, 395, 'rgba(20,20,22,.19)');
  for (let i = 0; i < 58; i++) {
    const x = hash2D(i, 13) * W, y = hash2D(i, 25) * 480;
    drawDryBrush(ctx, x - 450, y - 245, x + 412, y + 178, { spread: 54, bristles: 10, baseAlpha: 0.12 + hash2D(i, 9) * .23, seed: i });
  }
  for (let i = 0; i < 24; i++) {
    const x = 30 + i * 61, y = 340 + signedHash(i, 8) * 95;
    const height = 565 - y, width = 43 + hash2D(i, 98) * 39;
    drawInkRect(ctx, x, y, width, height, { fillColor: THEME.inkMid, width: 1, alpha: .12 + hash2D(i, 82) * .3, wobble: 5 });
    for (let j = 0; j < 5; j++) {
      drawInkLine(ctx, x + 9, y + 14 + j * 18, x + width - 12, y + 16 + j * 18,
        { color: THEME.paperBase, width: 1.4, alpha: hash2D(i, j) * .46, seed: j });
    }
  }
  drawInkPolygon(ctx, [{ x: 38, y: 547 }, { x: 715, y: 535 }, { x: 1404, y: 564 }, { x: 1409, y: 785 }, { x: 40, y: 785 }],
    { fillColor: '#a7a49c', alpha: .55, width: 0, wobble: 5 });
  for (let i = 0; i < 77; i++) {
    const x = hash2D(i, 71) * W, y = 543 + hash2D(i, 45) * 240;
    drawInkLine(ctx, x - 70, y, x + 125 * hash2D(i, 12), y + signedHash(i, 5) * 4,
      { color: i % 3 === 0 ? THEME.paperBase : THEME.inkMid, width: .7 + hash2D(i, 43) * 3, alpha: .12 + hash2D(i, 31) * .29, taper: true, seed: i });
  }
  const reflection = [{x:870,y:538},{x:964,y:542},{x:896,y:595},{x:838,y:631},{x:666,y:677},{x:593,y:741},{x:347,y:783},{x:542,y:728},{x:597,y:671},{x:764,y:603}];
  drawInkPolygon(ctx, reflection, { fillColor: '#fffdf8', width: 0, alpha: .62, wobble: 9 });
  for (let i = 0; i < 40; i++) {
    const t = hash2D(i, 38), x = 919 - t * 420 + signedHash(i, 49) * (19 + t * 85), y = 550 + t * 237;
    drawInkLine(ctx, x - 39, y, x + 48, y + 2, { color: '#fffdf8', width: 1 + hash2D(i, 9) * 3, alpha: .7, taper: true, seed: i });
  }
  drawInkPolygon(ctx, [{x:791,y:237},{x:1054,y:234},{x:1100,y:286},{x:1106,y:552},{x:1033,y:559},{x:1034,y:286},{x:807,y:287},{x:805,y:553},{x:758,y:547},{x:761,y:273}],
    { fillColor: '#252629', color: THEME.inkDeep, width: 5, wobble: 4.7 });
  drawInkRect(ctx, 815, 277, 210, 272, { fillColor: '#fffdf8', color: THEME.inkDeep, width: 5, wobble: 2.2 });
  drawDryBrush(ctx, 780, 253, 1059, 248, { color: '#b4b0a8', spread: 21, baseAlpha: .42, bristles: 19 });
  drawInkRect(ctx, 845, 246, 150, 37, { fillColor: THEME.inkDeep, width: 0, wobble: 1 });
  text(ctx, '末班进站', 920, 266, 17, THEME.paperBase, 'center', false, 700);
  return canvas;
}

export class Act1FogWindowScene extends BaseScene {
  readonly id = 1;
  readonly title = '擦幕';
  private readonly picture = station();
  private readonly mask = new RevealMask();
  private phase: 'SCRATCHING' | 'REVEALED_READY' | 'DOLLY_ZOOM' = 'SCRATCHING';
  private phaseTime = 0;
  private zoom = 0;
  private idle = 0;
  private dom!: HTMLButtonElement;
  private marks: { point: Point; time: number }[] = [];

  enter(ctx: SceneContext): void {
    ctx.stats.fogClearedPct = 0;
    ctx.setHint(fogCopy.start);
    this.dom = makeButton('进站', 'ink-action enter-station');
    this.dom.hidden = true;
    this.dom.addEventListener('click', () => this.enterDoor(ctx));
    ctx.sceneUI.append(this.dom);
  }

  private enterDoor(ctx: SceneContext): void {
    if (this.phase !== 'REVEALED_READY') return;
    this.phase = 'DOLLY_ZOOM';
    this.phaseTime = 0;
    this.dom.hidden = true;
    ctx.audio.trigger('metroChime');
  }

  onKeyDown(key: string, ctx: SceneContext): void {
    if (key !== ' ' && key !== 'Enter') return;
    if (this.phase === 'SCRATCHING') this.mask.assistErase();
    else this.enterDoor(ctx);
  }

  update(dt: number, elapsed: number, input: InputState, ctx: SceneContext): void {
    this.phaseTime += dt;
    if (this.phase === 'SCRATCHING') {
      for (const point of input.presses) {
        this.mask.erase(point, 72);
        this.marks.push({ point, time: elapsed });
      }
      for (let i = 1; i < input.path.length; i++) this.mask.eraseAlong(input.path[i - 1], input.path[i], 54);
      this.marks = this.marks.filter(mark => elapsed - mark.time < .6);
      const moved = input.isDown && input.speed > 0;
      ctx.audio.setFrictionIntensity(moved ? clamp(input.speed / 1700) : 0);
      this.idle += dt;
      if (this.idle >= 24 && Math.floor((this.idle - dt) * 2) !== Math.floor(this.idle * 2)) this.mask.assistErase();
      const ratio = this.mask.revealedRatio;
      ctx.stats.fogClearedPct = Math.round(ratio * 100);
      if (ratio >= .55) {
        this.phase = 'REVEALED_READY';
        this.phaseTime = 0;
        ctx.audio.setFrictionIntensity(0);
      } else if (ratio >= .25) ctx.setHint(fogCopy.progress);
    } else if (this.phase === 'REVEALED_READY') {
      ctx.setHint(input.pointerType === 'touch' ? fogCopy.swipe : fogCopy.wheel, true);
      this.dom.hidden = this.phaseTime < 2;
      this.zoom = clamp(this.zoom + input.wheelDeltaY * .0014 + input.touchSwipeUpDelta * .0025);
      if (this.zoom >= .85) this.enterDoor(ctx);
    } else if (this.phaseTime >= 1.1) ctx.goToScene(2, 'white-bloom');
  }

  render(ctx: CanvasRenderingContext2D, elapsed: number, tick: number): void {
    ctx.save();
    const doorT = this.phase === 'DOLLY_ZOOM' ? clamp(this.phaseTime / 1.1) : 0;
    const scale = 1 + this.zoom * .17 * (1 - doorT) + doorT * 2.4;
    ctx.translate(920, 410);
    ctx.scale(scale, scale);
    ctx.translate(-920, -410);
    ctx.drawImage(this.picture, 0, 0);
    const glow = .22 + .08 * Math.sin(elapsed * 2.4);
    wash(ctx, 920, 426, 227, 335, `rgba(255,253,248,${glow})`);
    drawInkCircle(ctx, 1085, 395, 7, { fillColor: THEME.vermilion, width: 0, boilTick: tick });
    for (const [i, x, y, size] of [[0, 775, 517, 1], [1, 864, 495, .77]]) {
      const step = Math.sin(elapsed * 2.6 + i * 3) * 9;
      drawInkCircle(ctx, x, y - 48 * size, 7 * size, { fillColor: THEME.inkDeep, width: 0, alpha: .68, boilTick: tick });
      drawInkLine(ctx, x - 3, y - 40 * size, x + 2, y - 14 * size, { width: 18 * size, taper: true, alpha: .7, boilTick: tick });
      drawInkLine(ctx, x, y - 19 * size, x + step, y, { width: 4 * size, alpha: .72, boilTick: tick });
      drawInkLine(ctx, x, y - 19 * size, x - step, y - 1, { width: 4 * size, alpha: .55, boilTick: tick });
    }
    ctx.save();
    ctx.translate(509, 240);
    ctx.transform(1, -.085, -.12, 1, 0, 0);
    text(ctx, '23:59', 0, 0, 155, THEME.inkDeep, 'center', false, 900);
    for (let i = 0; i < 34; i++) {
      const x = signedHash(i, 3) * 183, y = signedHash(i, 4) * 53;
      drawInkLine(ctx, x, y, x + 14 + hash2D(i, 9) * 22, y - 3, { color: THEME.paperBase, width: .8, alpha: .42, taper: true, seed: i });
    }
    ctx.restore();
    drawInkRect(ctx, 684, 224, 59, 31, { fillColor: THEME.vermilion, width: 0, wobble: 2, boilTick: tick });
    text(ctx, '末班', 714, 240, 18, THEME.paperBase, 'center', false, 700);
    for (let i = 0; i < 24; i++) {
      const y = (hash2D(i, 86) * H + elapsed * (230 + 70 * hash2D(i, 39))) % H;
      const x = (hash2D(i, 61) * W + y * .38) % W;
      drawInkLine(ctx, x, y, x + 18, y + 44, { color: i % 2 ? '#fffdf8' : THEME.inkDeep, width: 1.2, alpha: .22, taper: true, boilTick: tick, seed: i });
    }
    this.card(ctx, tick, .96);
    ctx.restore();
    const fog = this.phase === 'SCRATCHING' ? 1 : this.phase === 'REVEALED_READY' ? 1 - ease(this.phaseTime / .9) : 0;
    this.mask.draw(ctx, fog);
    if (fog > 0) {
      ctx.save();
      ctx.globalAlpha = fog;
      this.card(ctx, tick, .3);
      wash(ctx, 720, 625, 93, 47, 'rgba(200,52,42,.05)');
      text(ctx, '23:58', 720, 625, 33, THEME.vermilion, 'center', true, 700);
      if (Math.sin(elapsed * 3) > -.15) drawInkCircle(ctx, 720, 658, 2.4, { fillColor: THEME.vermilion, width: 0 });
      ctx.restore();
      for (const mark of this.marks) {
        ctx.save();
        ctx.globalAlpha = .28 * (1 - (elapsed - mark.time) / .6) * fog;
        drawInkSplatter(ctx, mark.point.x, mark.point.y, 8, 54, Math.round(mark.time * 100));
        ctx.restore();
      }
    }
    if (doorT > 0) {
      ctx.fillStyle = `rgba(255,253,248,${ease(doorT)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  private card(ctx: CanvasRenderingContext2D, tick: number, alpha: number): void {
    ctx.save();
    ctx.translate(323, 687);
    ctx.rotate(-.15);
    ctx.globalAlpha *= alpha;
    drawInkRect(ctx, 0, 0, 206, 81, { fillColor: THEME.paperWarm, width: 2.4, boilTick: tick });
    drawDryBrush(ctx, 9, 58, 195, 57, { baseAlpha: .31, spread: 12 });
    drawInkLine(ctx, 201, 60, 290, 121, { color: THEME.vermilion, width: 4, boilTick: tick, taper: true });
    text(ctx, '城市一卡通 · 余额 2.4 元', 103, 31, 16, THEME.inkDeep);
    ctx.restore();
  }
}
