import type { InputState, SceneContext } from '../core/types';
import { fineReplies, messages } from '../data/copywriting';
import { clamp, H, THEME, W } from '../data/theme';
import { drawInkLine, drawInkRect } from '../ink/InkBrush';
import { InkTide } from '../ink/InkTide';
import { signedHash } from '../ink/SeededNoise';
import { createTrainInterior, drawTrainDoors, text } from '../ink/TrainInterior';
import { makeButton } from '../ui/HUDController';
import { BaseScene } from './BaseScene';

export class Act2InkTideScene extends BaseScene {
  readonly id = 2;
  readonly title = '潮涨';
  private readonly interior = createTrainInterior();
  private readonly tide = new InkTide();
  private wave = -1;
  private time = 0;
  private total = 0;
  private press = 0;
  private held = false;
  private pointer: number | null = null;
  private fine = 0;
  private lastRipple = 0;
  private lines!: [HTMLParagraphElement, HTMLParagraphElement];
  private reply!: HTMLButtonElement;
  private detail!: HTMLParagraphElement;
  private panel!: HTMLDivElement;

  enter(ctx: SceneContext): void {
    ctx.stats.iAmFineClicks = 0;
    this.panel = document.createElement('div');
    this.panel.className = 'message-panel';
    this.panel.hidden = true;
    this.lines = [document.createElement('p'), document.createElement('p')];
    const exchange = document.createElement('div');
    exchange.className = 'message-lines';
    exchange.append(...this.lines);
    this.reply = makeButton('', 'ink-action reply');
    this.detail = document.createElement('p');
    this.detail.className = 'reply-detail';
    this.reply.addEventListener('pointerdown', event => {
      if (this.wave !== 1 || this.pointer !== null || event.button !== 0) return;
      this.pointer = event.pointerId;
      this.held = true;
      this.reply.setPointerCapture(event.pointerId);
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      this.reply.addEventListener(name, event => {
        if (event.pointerId !== this.pointer) return;
        this.held = false;
        this.pointer = null;
      });
    }
    this.reply.addEventListener('keydown', event => {
      if (this.wave === 1 && (event.key === ' ' || event.key === 'Enter')) {
        event.preventDefault();
        if (event.key === 'Enter' && !event.repeat) this.activate(ctx);
        else if (event.key === ' ') this.held = true;
      }
    });
    this.reply.addEventListener('keyup', event => {
      if (this.wave === 1 && (event.key === ' ' || event.key === 'Enter')) {
        event.preventDefault();
        this.held = false;
      }
    });
    this.reply.addEventListener('blur', () => { this.held = false; });
    this.reply.addEventListener('click', event => {
      if (this.wave !== 1 || event.detail === 0) this.activate(ctx);
    });
    this.panel.append(exchange, this.reply, this.detail);
    ctx.sceneUI.append(this.panel);
    ctx.setHint('轻点那句回复，应下来');
  }

  private next(wave: number, ctx: SceneContext): void {
    this.wave = wave;
    this.time = 0;
    this.press = 0;
    this.held = false;
    this.pointer = null;
    this.reply.style.setProperty('--hold', '0deg');
    this.reply.style.setProperty('--rx', '0px');
    this.reply.style.setProperty('--ry', '0px');
    this.reply.dataset.cracked = '0';
    this.reply.dataset.hold = String(wave === 1);
    this.panel.hidden = wave >= 3;
    if (wave >= 3) { ctx.setHint('……'); return; }
    const message = messages[wave];
    this.lines.forEach((line, i) => { line.textContent = message.lines[i]; line.classList.remove('shown'); });
    this.reply.textContent = message.reply;
    this.reply.hidden = true;
    this.detail.textContent = wave === 2 ? fineReplies[0] : '';
    ctx.setHint(message.hint);
  }

  private activate(ctx: SceneContext): void {
    if (this.wave < 0 || this.wave > 2 || this.reply.hidden) return;
    if (this.wave === 0) {
      this.tide.target = .32;
      this.tide.ripple(720, this.total);
      ctx.audio.trigger('inkDrop');
      this.next(1, ctx);
    } else if (this.wave === 1) {
      this.tide.target = .64;
      this.tide.ripple(720, this.total);
      ctx.audio.setUnderwaterCutoff(950, 1.2);
      ctx.audio.trigger('inkDrop');
      this.next(2, ctx);
    } else {
      this.fine++;
      ctx.stats.iAmFineClicks = this.fine;
      ctx.audio.trigger('buttonCrack');
      this.tide.ripple(720, this.total, this.fine * 3);
      this.tide.target = .64 + .36 * this.fine / 5;
      if (this.fine < 5) {
        this.reply.dataset.cracked = String(this.fine);
        this.reply.style.setProperty('--rx', `${signedHash(this.fine, 14) * 35}px`);
        this.reply.style.setProperty('--ry', `${signedHash(this.fine, 15) * 25}px`);
        this.detail.textContent = fineReplies[this.fine];
        if (this.fine === 4) ctx.setHint('还差最后一下', true);
      } else {
        ctx.audio.setUnderwaterCutoff(260, .9);
        this.next(3, ctx);
      }
    }
  }

  onKeyDown(key: string, ctx: SceneContext): void {
    if (key !== ' ' && key !== 'Enter') return;
    if (this.wave === 1 && key === ' ' && !this.reply.hidden) this.held = true;
    else this.activate(ctx);
  }

  onKeyUp(key: string): void { if (key === ' ' || key === 'Enter') this.held = false; }

  update(dt: number, elapsed: number, input: InputState, ctx: SceneContext): void {
    this.total = elapsed;
    this.time += dt;
    this.tide.update(dt, elapsed);
    if (this.wave === -1 && this.time >= .7) this.next(0, ctx);
    if (this.wave >= 0 && this.wave < 3) {
      const delay = messages[this.wave].delay;
      if (this.time >= .12 && !this.lines[0].classList.contains('shown')) this.lines[0].classList.add('shown');
      if (this.time >= .12 + delay && !this.lines[1].classList.contains('shown')) this.lines[1].classList.add('shown');
      if (this.time >= .65 + delay && this.reply.hidden) this.reply.hidden = false;
      if (this.wave === 1 && !this.reply.hidden) {
        this.press = clamp(this.press + dt * (this.held ? 1 : -.6), 0, 1.4);
        this.reply.style.setProperty('--hold', `${this.press / 1.4 * 360}deg`);
        if (this.press >= 1.4) this.activate(ctx);
      }
    }
    if (this.tide.level > .1 && (input.justPressed || input.speed > 120) && elapsed - this.lastRipple > .12 &&
      Math.abs(input.y - this.tide.surface(input.x, elapsed)) < 46) {
      this.tide.ripple(input.x, elapsed, input.justPressed ? 16 : 7);
      this.lastRipple = elapsed;
    }
    if (this.wave === 3 && this.time >= 2.1) ctx.goToScene(3, 'ink-flood');
  }

  render(gfx: CanvasRenderingContext2D, elapsed: number, tick: number): void {
    gfx.drawImage(this.interior, 0, 0);
    const clock = this.wave < 3 ? '23:59' : (this.time > .55 || tick % 3 !== 0 ? '00:00' : '23:59');
    drawTrainDoors(gfx, tick, clock, elapsed);
    if (this.wave === 3 && this.time < .42) {
      drawInkRect(gfx, 701, 151, 38, 25, { color: THEME.vermilion, width: 2, boilTick: tick });
      text(gfx, '……', 720, 164, 14, THEME.vermilion);
    }
    this.tide.draw(gfx, elapsed);
    if (this.tide.level > .1 && this.tide.level < .99) {
      const y = this.tide.surface(720, elapsed);
      drawInkLine(gfx, 469, y + 19, 971, y + 25, { color: '#777473', width: .8, alpha: .42, taper: true, boilTick: tick });
    }
    if (this.wave === -1) {
      gfx.fillStyle = `rgba(255,253,248,${1 - this.time / .7})`;
      gfx.fillRect(0, 0, W, H);
    }
    if (this.wave === 3 && this.time >= 1.25) {
      gfx.fillStyle = THEME.inkDeep;
      gfx.fillRect(0, 0, W, H);
    }
  }
}
