import { endingIds, type EndingId, type InputState, type SceneContext } from '../core/types';
import { endings } from '../data/copywriting';
import { ease, THEME } from '../data/theme';
import { drawEndingIllustration } from '../ink/EndingIllustrations';
import { drawInkLine, drawInkRect } from '../ink/InkBrush';
import { createTrainInterior, drawDoorPanel, drawTrainDoors, wash } from '../ink/TrainInterior';
import { makeButton } from '../ui/HUDController';
import { BaseScene } from './BaseScene';

type Phase = 'CHOOSING_EXIT' | 'DOOR_OPENING' | 'ENDING_VIEW';

export class Act6ExitDoorsScene extends BaseScene {
  readonly id = 6;
  readonly title = '出站';
  private readonly interior = createTrainInterior();
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private phase: Phase = 'CHOOSING_EXIT';
  private time = 0;
  private ending: EndingId | null = null;
  private preview: EndingId | null = null;
  private shell!: HTMLDivElement;
  private choice!: HTMLElement;
  private result!: HTMLElement;
  private poem!: HTMLElement;
  private actions!: HTMLDivElement;
  private titleElement!: HTMLHeadingElement;
  private progress!: HTMLParagraphElement;
  private verses: HTMLParagraphElement[] = [];
  private options = new Map<EndingId, HTMLButtonElement>();
  private context!: SceneContext;

  enter(ctx: SceneContext): void {
    this.context = ctx;
    this.shell = document.createElement('div');
    this.shell.className = 'exit-scene';
    this.choice = document.createElement('section');
    this.choice.className = 'exit-choice';
    const boardTitle = document.createElement('h2');
    boardTitle.textContent = '选择你要走出的出口';
    this.choice.append(boardTitle);
    for (const [index, ending] of endingIds.entries()) {
      const entry = endings[ending];
      const button = makeButton('', 'exit-choice-button');
      button.setAttribute('aria-label', `${entry.exit}，${entry.choice}`);
      button.setAttribute('aria-keyshortcuts', String(index + 1));
      const sign = document.createElement('strong');
      sign.textContent = entry.exit;
      const label = document.createElement('span');
      label.textContent = entry.choice;
      const check = document.createElement('span');
      check.className = 'exit-check';
      check.setAttribute('aria-hidden', 'true');
      button.append(sign, label, check);
      const showPreview = () => {
        if (this.phase !== 'CHOOSING_EXIT' || this.preview === ending) return;
        this.preview = ending;
        ctx.audio.trigger('pentatonicNote', index);
        ctx.setHint(entry.preview);
      };
      const resetPreview = () => {
        if (this.phase !== 'CHOOSING_EXIT' || this.preview !== ending) return;
        this.preview = null;
        ctx.setHint('选择你要走出的出口');
      };
      button.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') showPreview(); });
      button.addEventListener('focus', showPreview);
      button.addEventListener('pointerleave', resetPreview);
      button.addEventListener('blur', resetPreview);
      button.addEventListener('click', () => this.choose(ending));
      this.options.set(ending, button);
      this.choice.append(button);
    }

    this.result = document.createElement('section');
    this.result.className = 'ending-view';
    this.poem = document.createElement('article');
    this.poem.className = 'ending-poem';
    this.titleElement = document.createElement('h2');
    this.titleElement.tabIndex = -1;
    this.poem.append(this.titleElement);
    for (let i = 0; i < 4; i++) {
      const verse = document.createElement('p');
      verse.style.setProperty('--verse-delay', `${.17 * (i + 1)}s`);
      this.poem.append(verse);
      this.verses.push(verse);
    }
    this.actions = document.createElement('div');
    this.actions.className = 'ending-actions';
    const ticket = makeButton('生成我的末班车票', 'ink-action');
    ticket.addEventListener('click', () => { if (this.ending) ctx.openTicketModal(this.ending); });
    const another = makeButton('换个出口试试', 'ending-another');
    another.addEventListener('click', () => this.resetChoice(true));
    this.actions.append(ticket, another);
    this.progress = document.createElement('p');
    this.progress.className = 'ending-progress';
    this.result.append(this.poem, this.actions, this.progress);
    this.shell.append(this.choice, this.result);
    ctx.sceneUI.append(this.shell);
    this.resetChoice();
  }

  private resetChoice(focus = false): void {
    const previous = this.ending;
    this.phase = 'CHOOSING_EXIT';
    this.ending = this.preview = null;
    this.time = 0;
    this.context.audio.setEndingActive?.(false);
    this.result.hidden = true;
    this.poem.hidden = this.actions.hidden = this.progress.hidden = true;
    this.shell.dataset.phase = 'choice';
    this.choice.hidden = false;
    for (const [ending, button] of this.options) {
      const visited = this.context.unlockedEndings.has(ending);
      const entry = endings[ending];
      button.setAttribute('aria-label', `${entry.exit}，${entry.choice}${visited ? '，已走过' : ''}`);
      button.querySelector('.exit-check')!.textContent = visited ? '✓' : '';
    }
    this.context.setHint('选择你要走出的出口');
    if (focus && previous) this.options.get(previous)?.focus({ preventScroll: true });
  }

  private choose(ending: EndingId): void {
    if (this.phase !== 'CHOOSING_EXIT') return;
    this.phase = 'DOOR_OPENING';
    this.shell.dataset.phase = 'opening';
    this.time = 0;
    this.ending = ending;
    this.choice.hidden = true;
    this.context.setHint('车门正在打开');
    this.context.audio.trigger('metroChime');
    this.context.audio.trigger('doorSlide');
  }

  private showEnding(ending: EndingId): void {
    const data = endings[ending];
    this.phase = 'ENDING_VIEW';
    this.time = 0;
    this.shell.dataset.phase = 'ending';
    this.result.dataset.ending = ending;
    this.titleElement.textContent = data.title;
    this.verses.forEach((verse, i) => { verse.textContent = data.poem[i]; });
    this.context.stats.chosenEnding = ending;
    this.context.unlockEnding(ending);
    this.context.audio.setEndingActive?.(true);
    this.progress.textContent = `已走过 ${this.context.unlockedEndings.size} / 4 个出口`;
    this.context.setHint('生成车票，或换个出口');
    this.result.hidden = false;
  }

  update(dt: number, _elapsed: number, _input: InputState): void {
    this.time += dt;
    if (this.phase === 'DOOR_OPENING' && this.time >= (this.reduced ? .25 : 1.2) && this.ending) this.showEnding(this.ending);
    if (this.phase === 'ENDING_VIEW') {
      if (this.time >= .8 && this.poem.hidden) {
        this.poem.hidden = false;
        this.titleElement.focus({ preventScroll: true });
      }
      if (this.time >= 1.75 && this.actions.hidden) this.actions.hidden = this.progress.hidden = false;
    }
  }

  onKeyDown(key: string): void {
    if (!/^[1-4]$/.test(key) || this.phase === 'DOOR_OPENING') return;
    if (this.phase === 'ENDING_VIEW') this.resetChoice();
    this.choose(endingIds[Number(key) - 1]);
  }

  override exit(): void { this.context.audio.setEndingActive?.(false); }

  render(ctx: CanvasRenderingContext2D, elapsed: number, tick: number): void {
    if (this.phase === 'ENDING_VIEW' && this.ending) {
      drawEndingIllustration(ctx, this.ending, this.reduced ? 0 : this.time, this.reduced ? 0 : tick);
      return;
    }
    ctx.drawImage(this.interior, 0, 0);
    drawTrainDoors(ctx, tick, '00:08 · 本站到达', elapsed);
    if (this.phase === 'DOOR_OPENING' && this.ending) {
      this.drawOpening(ctx, this.ending, elapsed, tick);
    } else if (this.preview) {
      const luminance = { A: .34, B: .56, C: .77, D: .65 }[this.preview];
      wash(ctx, 720, 446, 29, 211, `rgba(243,240,232,${luminance * .54})`);
      drawInkLine(ctx, 720, 222, 721, 678, { width: 2.7, color: '#fffdf8', alpha: luminance, boilTick: tick });
    }
  }

  private drawOpening(ctx: CanvasRenderingContext2D, ending: EndingId, elapsed: number, tick: number): void {
    const p = ease(this.time / (this.reduced ? .25 : 1.2));
    const spread = p * 248;
    drawInkRect(ctx, 473, 157, 494, 592, { fillColor: THEME.inkDeep, width: 0, wobble: 1, boilTick: tick });
    ctx.save();
    ctx.beginPath();
    ctx.rect(720 - spread, 157, spread * 2, 592);
    ctx.clip();
    drawEndingIllustration(ctx, ending, elapsed, tick);
    wash(ctx, 720, 406, 135 + spread, 350, `rgba(255,253,248,${(1 - p) * .58})`);
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(473, 157, 494, 592);
    ctx.clip();
    drawDoorPanel(ctx, 473 - spread, 159, 244, 590, tick, -1);
    drawDoorPanel(ctx, 723 + spread, 159, 244, 590, tick, 1);
    ctx.restore();
    if (p > .6) {
      ctx.save();
      ctx.globalAlpha = ease((p - .6) / .4);
      drawEndingIllustration(ctx, ending, elapsed, tick);
      ctx.restore();
    }
  }
}
