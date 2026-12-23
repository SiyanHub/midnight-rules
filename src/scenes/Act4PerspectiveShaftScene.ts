import type { InputState, Point, SceneContext } from '../core/types';
import { clamp, ease, THEME, W, H } from '../data/theme';
import { drawInkLine } from '../ink/InkBrush';
import { RevealMask } from '../ink/RevealMask';
import { ShaftPerspective } from '../ink/ShaftPerspective';
import { text } from '../ink/TrainInterior';
import { makeButton } from '../ui/HUDController';
import { BaseScene } from './BaseScene';
import './shaft.css';

const hints = {
  wipe: '划动玻璃，擦去上面的水雾',
  observe: '移动视线看看上方，或轻点那些上升的灯箱',
  exit: '下一站就要到了 · 点击继续 →',
};
const wipeRadius = 62;
const continueAfter = 4.5;
const autoAfter = 14;
const readGrace = 2.8;

type Phase = 'WIPING' | 'OBSERVING' | 'EXIT_READY' | 'LEAVING';

export class Act4PerspectiveShaftScene extends BaseScene {
  readonly id = 4;
  readonly title = '雾窗';
  private readonly mask = new RevealMask(true);
  private readonly shaft = new ShaftPerspective();
  private readonly reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private phase: Phase = 'WIPING';
  private sceneTime = 0;
  private observedAt = 0;
  private assistAt = 14;
  private readAt = -Infinity;
  private reading?: NonNullable<ReturnType<ShaftPerspective['inspect']>>;
  private ui!: HTMLDivElement;
  private wipeButton!: HTMLButtonElement;
  private inspectButton!: HTMLButtonElement;
  private continueButton!: HTMLButtonElement;
  private reader!: HTMLParagraphElement;
  private source!: HTMLSpanElement;
  private line!: HTMLSpanElement;
  private audio!: SceneContext['audio'];
  private canvas?: HTMLCanvasElement;
  private hovering = false;
  private readonly stopHover = () => { this.hovering = false; };

  enter(ctx: SceneContext): void {
    this.audio = ctx.audio;
    ctx.stats.windowWipedPct = 0;
    ctx.setHint(hints.wipe);
    this.ui = document.createElement('div');
    this.ui.className = 'shaft-ui';
    this.wipeButton = makeButton('擦去水雾', 'shaft-tool shaft-wipe');
    this.wipeButton.setAttribute('aria-keyshortcuts', 'Space Enter');
    this.wipeButton.addEventListener('click', () => this.assistWipe(ctx));
    this.inspectButton = makeButton('看一盏灯', 'shaft-tool shaft-inspect');
    this.inspectButton.setAttribute('aria-keyshortcuts', 'I');
    let touchActivation = -Infinity;
    this.inspectButton.addEventListener('pointerup', event => {
      if (event.pointerType !== 'touch') return;
      touchActivation = performance.now();
      this.inspectCab(ctx);
    });
    this.inspectButton.addEventListener('click', event => {
      if (event.detail === 0 || performance.now() - touchActivation > 600) this.inspectCab(ctx);
    });
    this.inspectButton.hidden = true;
    this.continueButton = makeButton('下一站 →', 'ink-action shaft-continue');
    this.continueButton.addEventListener('click', () => this.leave(ctx));
    this.continueButton.hidden = true;
    this.reader = document.createElement('p');
    this.reader.className = 'shaft-reading';
    this.reader.setAttribute('role', 'status');
    this.reader.setAttribute('aria-atomic', 'true');
    this.source = document.createElement('span');
    this.source.className = 'shaft-reading-source';
    this.line = document.createElement('span');
    this.reader.append(this.source, this.line);
    this.ui.append(this.wipeButton, this.inspectButton, this.continueButton, this.reader);
    ctx.sceneUI.append(this.ui);
    this.canvas = ctx.sceneUI.parentElement?.querySelector('canvas') ?? undefined;
    this.canvas?.addEventListener('pointerleave', this.stopHover);
  }

  update(dt: number, elapsed: number, input: InputState, ctx: SceneContext): void {
    this.sceneTime = elapsed;
    const nx = this.reduceMotion ? .5 : input.nx;
    const ny = this.reduceMotion ? .5 : input.ny;
    this.shaft.update(dt, nx, ny, () => {
      if (this.phase === 'OBSERVING' || this.phase === 'EXIT_READY') ctx.audio.trigger('shaftWhoosh', .38);
    });
    if (this.phase === 'WIPING') {
      for (const point of input.presses) this.mask.erase(point, wipeRadius);
      for (let i = 1; i < input.path.length; i++) this.mask.eraseAlong(input.path[i - 1], input.path[i], wipeRadius);
      ctx.audio.setFrictionIntensity(input.path.length > 1 ? clamp(input.speed / 1850) : 0);
      if (elapsed >= this.assistAt) {
        this.assistAt += .55;
        this.mask.assistErase();
      }
      this.trackWipe(ctx);
      return;
    }
    if (this.phase === 'LEAVING') return;
    if (this.phase === 'OBSERVING' && this.observeTime >= continueAfter) {
      this.phase = 'EXIT_READY';
      this.continueButton.hidden = false;
      ctx.setHint(hints.exit, true);
    }
    if (this.observeTime >= autoAfter && this.sceneTime - this.readAt >= readGrace) {
      this.leave(ctx);
      return;
    }
    for (const point of input.presses) this.inspectCab(ctx, point, true);
    if (input.pointerType === 'mouse' && (input.speed > 0 || input.justPressed)) {
      this.hovering = input.x >= 0 && input.x <= W && input.y >= 0 && input.y <= H;
    }
    if (input.pointerType === 'mouse' && this.hovering && !input.justPressed) this.inspectCab(ctx, input);
  }

  onKeyDown(key: string, ctx: SceneContext): void {
    if (key.toLowerCase() === 'i') this.inspectCab(ctx);
    if (key !== ' ' && key !== 'Enter') return;
    if (this.phase === 'WIPING') this.assistWipe(ctx);
    else if (this.phase === 'EXIT_READY') this.leave(ctx);
    else this.inspectCab(ctx);
  }

  render(ctx: CanvasRenderingContext2D, elapsed: number, tick: number): void {
    const readingTime = this.sceneTime - this.readAt;
    this.shaft.render(ctx, tick, readingTime < 1.8 ? this.reading?.pass : undefined);
    this.shaft.renderGlassFrame(ctx);
    const fog = this.phase === 'WIPING' ? 1 : 1 - ease(this.observeTime);
    this.mask.draw(ctx, fog);
    if (fog > 0) {
      ctx.save();
      ctx.globalAlpha *= fog * (.23 + .09 * Math.sin(elapsed * 1.25)) * (1 - this.mask.revealedRatio);
      text(ctx, '呼一口气，窗就花了', W / 2, H * .47, 37, THEME.inkDeep, 'center', false, 600);
      ctx.restore();
    }
    if (this.reading && readingTime < 1.8) {
      const { anchor } = this.reading;
      const direction = anchor.x < W * .55 ? 1 : -1;
      for (let i = 0; i < 5; i++) {
        drawInkLine(ctx, anchor.x + (19 + i * 11) * direction, anchor.y - i * 3,
          anchor.x + (24 + i * 11) * direction, anchor.y - i * 3 - 2,
          { color: THEME.paperBase, width: 2, alpha: .75 * (1 - readingTime / 1.8), wobble: 1, boilTick: tick });
      }
    }
  }

  override exit(): void {
    this.audio.setFrictionIntensity(0);
    this.canvas?.removeEventListener('pointerleave', this.stopHover);
    this.ui.remove();
  }

  private get observeTime(): number { return this.sceneTime - this.observedAt; }

  private assistWipe(ctx: SceneContext): void {
    if (this.phase !== 'WIPING') return;
    this.mask.assistErase();
    this.trackWipe(ctx);
  }

  private trackWipe(ctx: SceneContext): void {
    const revealed = this.mask.revealedRatio;
    ctx.stats.windowWipedPct = Math.round(revealed * 100);
    if (revealed < .65) return;
    this.observedAt = this.sceneTime;
    this.phase = 'OBSERVING';
    ctx.audio.setFrictionIntensity(0);
    const hadFocus = document.activeElement === this.wipeButton;
    this.wipeButton.hidden = true;
    this.inspectButton.hidden = false;
    if (hadFocus) this.inspectButton.focus();
    ctx.setHint(hints.observe);
  }

  private inspectCab(ctx: SceneContext, point?: Point, allowRepeat = false): void {
    if ((this.phase !== 'OBSERVING' && this.phase !== 'EXIT_READY') || this.observeTime >= autoAfter) return;
    // Keep incidental pointer motion from replacing a line mid-read.
    if (point && !allowRepeat && this.sceneTime - this.readAt < 1.8) return;
    const reading = this.shaft.inspect(point, allowRepeat);
    if (!reading) return;
    this.reading = reading;
    this.readAt = this.sceneTime;
    if (reading.fresh) ctx.stats.elevatorsInspected++;
    this.reader.style.setProperty('--shaft-reader-x', `${clamp(reading.anchor.x + (reading.anchor.x < W * .55 ? 195 : -195), W * .22, W * .78) / W * 100}%`);
    this.reader.style.setProperty('--shaft-reader-y', `${clamp(reading.anchor.y - 27, H * .24, H * .72) / H * 100}%`);
    this.source.textContent = reading.label;
    this.line.textContent = reading.line;
    this.reader.classList.add('shaft-reading-visible');
  }

  private leave(ctx: SceneContext): void {
    if (this.phase !== 'EXIT_READY') return;
    this.phase = 'LEAVING';
    this.inspectButton.disabled = true;
    this.continueButton.disabled = true;
    ctx.audio.trigger('doorSlide');
    ctx.goToScene(5, 'fade-black');
  }
}
