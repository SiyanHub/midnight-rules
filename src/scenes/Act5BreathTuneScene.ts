import type { InputState, SceneContext } from '../core/types';
import { breathCopy } from '../data/copywriting';
import { clamp, ease, H, lerp, THEME, W } from '../data/theme';
import { drawInkCircle, drawInkLine, drawInkPolygon, drawInkRect } from '../ink/InkBrush';
import { signedHash } from '../ink/SeededNoise';
import { createTrainInterior, text, wash } from '../ink/TrainInterior';
import { makeButton } from '../ui/HUDController';
import { BaseScene } from './BaseScene';

const inhaleSeconds = 2.2;
const exhaleSeconds = 1.6;
type Phase = 'BREATH_IDLE' | 'INHALING' | 'EXHALING' | 'TUNED_CALM';

export class Act5BreathTuneScene extends BaseScene {
  readonly id = 5;
  readonly title = '调频';
  private readonly interior = createTrainInterior();
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private phase: Phase = 'BREATH_IDLE';
  private inhale = 0;
  private exhale = 0;
  private calm = 0;
  private count = 0;
  private guided = false;
  private holdAfterFill = 0;
  private time = 0;
  private keyHeld = false;
  private waitForRelease = false;
  private assist!: HTMLButtonElement;

  enter(ctx: SceneContext): void {
    ctx.stats.breathsCompleted = 0;
    ctx.setHint(breathCopy.start);
    this.assist = makeButton('跟随光圈', 'breath-assist');
    this.assist.hidden = true;
    this.assist.addEventListener('click', () => this.enableGuide(ctx));
    ctx.sceneUI.append(this.assist);
  }

  private begin(ctx: SceneContext): void {
    this.phase = 'INHALING';
    ctx.audio.trigger('breathInhale');
    ctx.setHint(breathCopy.inhale(this.count + 1));
  }

  private finishInhale(ctx: SceneContext): void {
    this.phase = 'EXHALING';
    this.exhale = 0;
    this.holdAfterFill = 0;
    ctx.audio.trigger('breathExhale');
    ctx.setHint(breathCopy.exhale);
  }

  private enableGuide(ctx: SceneContext): void {
    if (this.phase === 'TUNED_CALM') return;
    this.guided = true;
    this.assist.hidden = true;
    if (this.phase === 'BREATH_IDLE') this.begin(ctx);
  }

  onKeyDown(key: string, ctx: SceneContext): void {
    if (key === ' ') this.keyHeld = true;
    if (key === 'Enter') {
      if (this.phase === 'TUNED_CALM') ctx.goToScene(6, 'fade-black');
      else this.enableGuide(ctx);
    }
  }

  onKeyUp(key: string): void { if (key === ' ') this.keyHeld = false; }

  update(dt: number, _elapsed: number, input: InputState, ctx: SceneContext): void {
    this.time += dt;
    const held = this.keyHeld || input.isDown;
    if (!this.guided && this.time > 8 && this.phase === 'BREATH_IDLE') this.assist.hidden = false;
    if (this.phase === 'TUNED_CALM') {
      if (input.justPressed || this.time >= 2) ctx.goToScene(6, 'fade-black');
      return;
    }
    if (!held) this.waitForRelease = false;
    if (this.phase === 'BREATH_IDLE' && (this.guided || held && !this.waitForRelease)) this.begin(ctx);
    if (this.phase === 'INHALING') {
      if (held || this.guided) {
        this.inhale = Math.min(inhaleSeconds, this.inhale + dt);
        if (this.inhale >= inhaleSeconds) {
          ctx.setHint(breathCopy.release, true);
          this.holdAfterFill += dt;
          if (this.guided || this.holdAfterFill >= 2.5) {
            this.waitForRelease = held;
            this.finishInhale(ctx);
          }
        }
      } else if (this.inhale >= inhaleSeconds - .035) this.finishInhale(ctx);
      else {
        this.phase = 'BREATH_IDLE';
        ctx.setHint(breathCopy.holdMore);
      }
    } else if (this.phase === 'EXHALING') {
      this.exhale += dt;
      if (this.exhale >= exhaleSeconds) {
        this.count++;
        ctx.stats.breathsCompleted = this.count;
        ctx.audio.trigger('pentatonicNote', this.count - 1);
        this.inhale = 0;
        this.phase = 'BREATH_IDLE';
        if (this.count === 3) {
          this.phase = 'TUNED_CALM';
          this.time = 0;
          this.assist.hidden = true;
          ctx.setHint(breathCopy.calm, true);
        } else ctx.setHint(breathCopy.start);
      }
    }
    const progress = (this.count + (this.phase === 'EXHALING' ? ease(this.exhale / exhaleSeconds) * .96 : 0)) / 3;
    this.calm = lerp(this.calm, progress, 1 - Math.exp(-dt * 8));
  }

  render(ctx: CanvasRenderingContext2D, elapsed: number, tick: number): void {
    ctx.save();
    ctx.globalAlpha = .36 - .19 * this.calm;
    ctx.drawImage(this.interior, 0, 0);
    ctx.restore();
    wash(ctx, 720, 412, 606, 335, `rgba(255,253,248,${.46 + .2 * this.calm})`);
    drawInkRect(ctx, 557, 76, 326, 45, { fillColor: THEME.inkDeep, width: 0, wobble: 2, alpha: .85, boilTick: tick });
    text(ctx, '00:00 · 终点站前', 720, 99, 21, THEME.paperBase);
    ctx.save();
    ctx.translate(720, 121);
    ctx.rotate(this.reduced ? 0 : Math.sin(elapsed * 1.65) * (.075 - .045 * this.calm));
    drawInkLine(ctx, 0, 0, 0, 62, { width: 2.6, boilTick: tick });
    drawInkPolygon(ctx, [{x:-32,y:81},{x:-20,y:64},{x:20,y:65},{x:32,y:81}], { fillColor: THEME.inkDeep, width: 0, boilTick: tick });
    drawInkCircle(ctx, 0, 84, 7, { fillColor: THEME.paperBase, width: 0, boilTick: tick });
    ctx.restore();
    const inhale = ease(this.inhale / inhaleSeconds);
    const exhale = ease(this.exhale / exhaleSeconds);
    const isExhaling = this.phase === 'EXHALING';
    const r = isExhaling ? lerp(220, 80, exhale) : lerp(80, 220, inhale);
    if (this.phase !== 'TUNED_CALM') {
      wash(ctx, 720, 405, r * 1.35, r * 1.35, `rgba(255,255,251,${.24 + .36 * inhale})`);
      drawInkCircle(ctx, 720, 405, r, { width: 1.7, wobble: 3.5, alpha: .24 + .19 * inhale, boilTick: tick });
      drawInkCircle(ctx, 720, 405, r + 8, { width: .85, wobble: 2.5, alpha: .22, boilTick: tick, seed: 9 });
      if (isExhaling) drawInkCircle(ctx, 720, 405, 215 + exhale * 146, { color: THEME.inkWash, width: 1.8, wobble: 4, alpha: 1 - exhale, boilTick: tick });
    }
    this.renderThread(ctx, tick, inhale);
    if (this.phase === 'TUNED_CALM') {
      const warmth = ease(this.time / 1.15);
      wash(ctx, 720, 406, 147, 90, `rgba(223,154,62,${.24 * warmth})`);
      drawInkCircle(ctx, 720, 405, 13, { fillColor: THEME.amberWarm, width: 0, wobble: 2.4, alpha: warmth, boilTick: tick });
    }
    for (let i = 0; i < 3; i++) {
      const complete = i < this.count;
      drawInkCircle(ctx, 692 + i * 28, 662, 4.6, { alpha: complete ? .96 : .38,
        width: 1, fillColor: complete ? THEME.inkDeep : undefined, wobble: .65, boilTick: tick });
    }
  }

  private renderThread(ctx: CanvasRenderingContext2D, tick: number, inhale: number): void {
    const flatten = ease(this.calm), chaos = 1 - flatten;
    for (let i = 0; i < 14; i++) {
      const j = this.reduced ? 0 : signedHash(i, tick) * 7 * chaos;
      const a = (87 + 53 * signedHash(i, 14)) * (1 - .12 * inhale);
      const b = (80 + signedHash(i, 61) * 47) * (1 - .18 * inhale);
      const y = 405 + signedHash(i, 54) * 3;
      const base = i / 13;
      ctx.beginPath();
      ctx.moveTo(lerp(720 + signedHash(i, 3) * 86, 454 + base * 90, flatten), y + signedHash(i, 4) * a * chaos);
      ctx.bezierCurveTo(lerp(720 + signedHash(i, 9) * 270, 591, flatten), y + (signedHash(i, 15) * b * 3 + j) * chaos,
        lerp(720 + signedHash(i, 8) * 265, 844, flatten), y + (signedHash(i, 18) * a * 3 - j) * chaos,
        lerp(720 + signedHash(i, 6) * 96, 907 + base * 80, flatten), y + signedHash(i, 7) * a * chaos);
      ctx.lineWidth = (1.15 + 1.25 * (1 + signedHash(i, 10))) * (1 - .29 * flatten);
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(15,16,18,${.39 + .23 * chaos})`;
      ctx.stroke();
    }
    if (flatten > .8) drawInkLine(ctx, W * .25, H / 2, W * .75, H / 2, { width: 1, alpha: .29 * flatten, taper: true, boilTick: tick });
  }
}
