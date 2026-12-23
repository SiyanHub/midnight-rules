import type { AudioEngineLike } from '../core/types';
import { InputManager } from '../core/InputManager';
import { clamp, H, THEME, W } from '../data/theme';
import { createDeckleFrame } from '../ink/DeckleFrame';
import { createPaperTexture } from '../ink/PaperTexture';
import { drawCinematic, drawEndingBackdrop, type CinematicFrame } from './CinematicRenderer';
import { GlitchLayer } from './GlitchLayer';
import { MiniGameController } from './MiniGames';
import { writeRuleHorrorSave } from './RuleHorrorStorage';
import { getEnding, getRoute, routeOrder, routes } from './story';
import type {
  ChoiceEffect, EndingDef, EndingTone, GameStats, MiniGameResult, RouteId, RunState,
  RuleHorrorSave, SceneKind, StoryChoice, StoryNode,
} from './types';

type Phase = 'title' | 'route' | 'cinematic' | 'choice' | 'minigame' | 'mini-result' | 'transition' | 'ending';

const totalEndings = Object.values(routes).reduce((sum, route) => sum + Object.keys(route.endings).length, 0);
const clampStat = (value: number) => Math.round(clamp(value, 0, 100));

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const node = element('button', className, label);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

function formatTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(whole / 3600)).padStart(2, '0')}:${String(Math.floor(whole / 60) % 60).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

export class RuleHorrorGame {
  private readonly shell = element('div', 'rh-shell');
  private readonly stage = element('div', 'rh-stage');
  private readonly canvas = element('canvas', 'rh-canvas');
  private readonly ui = element('div', 'rh-ui');
  private readonly dynamic = element('div', 'rh-dynamic');
  private readonly topbar = element('div', 'rh-topbar');
  private readonly rec = element('span', 'rh-rec', '● REC');
  private readonly timecode = element('span', 'rh-timecode', '00:00:00');
  private readonly chapter = element('span', 'rh-chapter', 'SIGNAL / STANDBY');
  private readonly stats = element('div', 'rh-stats');
  private readonly rulePanel = element('aside', 'rh-rule-panel');
  private readonly ruleList = element('ol', 'rh-rule-list');
  private readonly subtitle = element('div', 'rh-subtitle');
  private readonly subtitleSpeaker = element('span', 'rh-subtitle-speaker');
  private readonly subtitleText = element('span', 'rh-subtitle-text');
  private readonly skip = button('跳过影像', 'rh-skip', () => this.skipCinematic());
  private readonly toast = element('div', 'rh-toast');
  private readonly ticker = element('div', 'rh-ticker');
  private readonly controls = element('div', 'rh-controls');
  private readonly sound = button('声音：开', 'rh-control', () => this.toggleSound());
  private readonly fullscreen = button('全屏', 'rh-control', () => void this.toggleFullscreen());
  private readonly restart = button('重开本线', 'rh-control', () => this.restartRun());
  private readonly home = button('标题', 'rh-control', () => this.showTitle());
  private readonly statNodes: Record<keyof GameStats, { value: HTMLElement; fill: HTMLElement }> = {
    nation: { value: element('span'), fill: element('i') },
    corruption: { value: element('span'), fill: element('i') },
    memory: { value: element('span'), fill: element('i') },
  };

  private readonly gfx: CanvasRenderingContext2D;
  private readonly input: InputManager;
  private readonly paper = createPaperTexture();
  private readonly frame = createDeckleFrame();
  private readonly glitch = new GlitchLayer();
  private readonly reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private save: RuleHorrorSave;
  private phase: Phase = 'title';
  private phaseTime = 0;
  private globalTime = 0;
  private lastTime = 0;
  private routeId: RouteId | null = null;
  private previewRoute: RouteId | null = null;
  private run: RunState | null = null;
  private node: StoryNode | null = null;
  private ending: EndingDef | null = null;
  private lineIndex = 0;
  private lineTime = 0;
  private typed = '';
  private mini: MiniGameController | null = null;
  private miniResult: MiniGameResult | null = null;
  private miniPrompt: HTMLElement | null = null;
  private miniDetail: HTMLElement | null = null;
  private miniBar: HTMLElement | null = null;
  private pendingAction: (() => void) | null = null;
  private toastTime = 0;
  private lastTensionPulse = 0;

  constructor(app: HTMLElement, private readonly audio: AudioEngineLike, saved: RuleHorrorSave) {
    this.save = saved;
    app.replaceChildren();
    this.canvas.setAttribute('aria-label', '零点国运规则怪谈互动影像');
    this.stage.append(this.canvas, this.ui);
    this.ui.append(this.topbar, this.stats, this.rulePanel, this.subtitle, this.skip, this.dynamic, this.toast);
    this.topbar.append(this.rec, this.timecode, this.chapter);
    this.rulePanel.append(element('div', 'rh-rule-title', '本地守则 / LOCAL RULES'), this.ruleList);
    this.subtitle.append(this.subtitleSpeaker, this.subtitleText);
    this.subtitle.setAttribute('aria-live', 'polite');
    this.buildStats();
    this.controls.append(this.sound, this.fullscreen, this.restart, this.home);
    this.shell.append(this.stage, this.controls, this.ticker);
    app.append(this.shell);

    const context = this.canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas 2D unavailable');
    this.gfx = context;
    this.input = new InputManager(this.canvas, () => this.audio.unlock());
    this.audio.setMuted(saved.muted);
    this.updateSoundButton();

    document.addEventListener('pointerdown', () => this.audio.unlock(), { passive: true });
    document.addEventListener('fullscreenchange', () => {
      this.fullscreen.textContent = document.fullscreenElement ? '退出全屏' : '全屏';
    });
    window.addEventListener('keydown', event => this.onKeyDown(event));
    window.addEventListener('blur', () => this.input.clear());
    new ResizeObserver(() => this.resize()).observe(this.stage);
    window.addEventListener('resize', () => this.resize());
    this.showTitle();
    this.resize();
    requestAnimationFrame(this.tick);
  }

  private buildStats(): void {
    const labels: Record<keyof GameStats, string> = { nation: '国运', corruption: '污染', memory: '记忆' };
    (Object.keys(this.statNodes) as (keyof GameStats)[]).forEach(key => {
      const row = element('div', `rh-stat rh-stat-${key}`);
      const label = element('span', 'rh-stat-label', labels[key]);
      const track = element('span', 'rh-stat-track');
      const nodes = this.statNodes[key];
      track.append(nodes.fill);
      row.append(label, track, nodes.value);
      this.stats.append(row);
    });
  }

  private showTitle(): void {
    this.phase = 'title';
    this.phaseTime = 0;
    this.routeId = null;
    this.previewRoute = null;
    this.run = null;
    this.node = null;
    this.ending = null;
    this.mini = null;
    this.pendingAction = null;
    this.dynamic.replaceChildren();
    this.setRunChromeVisible(false);
    this.audio.setActProfile(1);
    this.audio.setEndingActive?.(false);
    this.glitch.trigger(.25);
    this.setTicker('全国观测网 · 等待信号接入');

    const panel = element('section', 'rh-title-panel');
    const kicker = element('div', 'rh-kicker', 'NATIONAL FATE BROADCAST / 00:00');
    const title = element('h1', 'rh-title', '零点国运');
    const seal = element('div', 'rh-title-seal', '规则怪谈');
    const copy = element('p', 'rh-title-copy', '你看到的规则，未必是保护你的。\n每一次选择，都会同步到全国观测网。');
    const actions = element('div', 'rh-title-actions');
    const start = button('接入信号', 'rh-primary', () => this.showRoutes());
    const classic = button('经典水墨绘本', 'rh-text-button', () => {
      location.href = `${location.pathname}?mode=classic`;
    });
    actions.append(start, classic);
    const collection = element('div', 'rh-collection', `已解析 ${this.save.endings.length} / ${totalEndings} 条异常记录 · 已完成 ${this.save.runs} 次试炼`);
    panel.append(kicker, title, seal, copy, actions, collection);
    this.dynamic.append(panel);
  }

  private showRoutes(): void {
    this.phase = 'route';
    this.phaseTime = 0;
    this.routeId = null;
    this.previewRoute = null;
    this.run = null;
    this.node = null;
    this.ending = null;
    this.mini = null;
    this.dynamic.replaceChildren();
    this.setRunChromeVisible(false);
    this.audio.setActProfile(3);
    this.audio.setEndingActive?.(false);
    this.setTicker('请选择一条国运副本 · 每条线包含 3 个异常节点与 4 个结局');

    const panel = element('section', 'rh-route-panel');
    const heading = element('div', 'rh-route-heading');
    heading.append(element('div', 'rh-kicker', 'SELECT A BROADCAST'), element('h2', '', '选择国运副本'));
    const grid = element('div', 'rh-route-grid');
    routeOrder.forEach((id, index) => {
      const route = getRoute(id);
      const card = button('', 'rh-route-card', () => this.startRoute(id));
      card.dataset.route = id;
      card.style.setProperty('--route-index', String(index));
      const top = element('div', 'rh-route-card-top');
      top.append(element('span', 'rh-route-index', route.index), element('span', 'rh-route-danger', route.danger));
      const title = element('h3', '', route.title);
      const subtitle = element('div', 'rh-route-subtitle', route.subtitle);
      const hook = element('p', '', route.hook);
      const rules = element('div', 'rh-route-rules', `${route.rules.length} 条本地守则 · 4 个异常结局`);
      card.append(top, title, subtitle, hook, rules);
      card.addEventListener('mouseenter', () => { this.previewRoute = id; });
      card.addEventListener('focus', () => { this.previewRoute = id; });
      card.addEventListener('mouseleave', () => { this.previewRoute = null; });
      card.addEventListener('blur', () => { this.previewRoute = null; });
      grid.append(card);
    });
    panel.append(heading, grid);
    this.dynamic.append(panel);
  }

  private startRoute(id: RouteId): void {
    const route = getRoute(id);
    this.routeId = id;
    this.run = {
      route: id,
      nodeId: route.startNode,
      stats: { nation: 50, corruption: 12, memory: 75 },
      flags: new Set<string>(),
      history: [],
      startedAt: this.globalTime,
    };
    this.ending = null;
    this.enterNode(route.startNode);
  }

  private enterNode(nodeId: string): void {
    if (!this.run) return;
    const route = getRoute(this.run.route);
    const node = route.nodes[nodeId];
    if (!node) {
      const firstEnding = Object.values(route.endings)[0];
      if (firstEnding) this.showEnding(firstEnding.id);
      return;
    }
    this.node = node;
    this.run.nodeId = nodeId;
    this.toastTime = 0;
    this.toast.classList.remove('rh-toast-visible');
    this.phase = 'cinematic';
    this.phaseTime = 0;
    this.lineIndex = 0;
    this.lineTime = 0;
    this.typed = '';
    this.mini = null;
    this.miniResult = null;
    this.dynamic.replaceChildren();
    this.setRunChromeVisible(true);
    this.ruleList.replaceChildren(...node.rules.map((rule, index) => {
      const item = element('li', '', rule);
      item.style.setProperty('--rule-index', String(index));
      return item;
    }));
    this.chapter.textContent = `${route.index} / ${node.chapter}`;
    this.subtitle.hidden = false;
    this.skip.hidden = false;
    this.rulePanel.hidden = false;
    this.stats.hidden = false;
    this.setTicker(`${node.location} · ${node.time}`);
    this.updateStats();
    this.updateSubtitle(true);
    const profile = node.route === 'train' ? 2 : node.route === 'village' ? (node.scene === 'mirror' ? 4 : 3) : 4;
    this.audio.setActProfile(profile);
    this.audio.setUnderwaterCutoff(Math.max(320, 18000 - this.run.stats.corruption * 145), .5);
    this.glitch.trigger(.45);
  }

  private updateSubtitle(force = false): void {
    if (!this.node || this.phase !== 'cinematic') return;
    const line = this.node.lines[this.lineIndex];
    if (!line) return;
    const count = Math.min(line.text.length, Math.floor(this.lineTime * 30));
    const next = line.text.slice(0, count);
    if (force || next !== this.typed) {
      this.typed = next;
      this.subtitleText.textContent = next;
      this.subtitleSpeaker.textContent = line.speaker ? `${line.speaker} / ` : '';
      this.subtitle.classList.toggle('rh-glitch-text', Boolean(line.glitch));
    }
  }

  private skipCinematic(): void {
    if (this.phase !== 'cinematic' || !this.node) return;
    this.lineIndex = this.node.lines.length;
    this.finishCinematic();
  }

  private finishCinematic(): void {
    if (!this.node) return;
    this.subtitle.hidden = true;
    this.skip.hidden = true;
    if (this.node.minigame) this.startMiniGame(this.node.minigame);
    else this.showChoices();
  }

  private showChoices(): void {
    if (!this.run || !this.node) return;
    const run = this.run;
    const node = this.node;
    this.phase = 'choice';
    this.phaseTime = 0;
    this.rulePanel.hidden = false;
    this.stats.hidden = false;
    this.dynamic.replaceChildren();
    const panel = element('section', 'rh-choice-panel');
    const heading = element('div', 'rh-choice-heading');
    heading.append(element('div', 'rh-kicker', 'CHOICE WILL BE BROADCAST'), element('h2', '', '请做出选择'));
    const grid = element('div', 'rh-choice-grid');
    const choices = node.choices.filter(choice => !choice.secret || (choice.requiresFlag && run.flags.has(choice.requiresFlag)));
    choices.forEach((choice, index) => {
      const card = button('', `rh-choice rh-choice-${choice.tag}`, () => this.choose(choice));
      card.style.setProperty('--choice-index', String(index));
      const key = element('span', 'rh-choice-key', String(index + 1));
      const body = element('span', 'rh-choice-body');
      const tag = element('span', 'rh-choice-tag', choice.secret ? '隐藏规则' : choice.tag);
      const label = element('strong', '', choice.label);
      const detail = element('span', 'rh-choice-detail', choice.detail);
      body.append(tag, label, detail);
      card.append(key, body);
      grid.append(card);
    });
    const foot = element('div', 'rh-choice-foot', '按 1–4 快速选择 · 选择结果将立即改变国运、污染与记忆');
    panel.append(heading, grid, foot);
    this.dynamic.append(panel);
    this.setTicker('选择窗口已开启 · 全国观测网正在等待你的决定');
  }

  private choose(choice: StoryChoice): void {
    if (this.phase !== 'choice' || !this.run || !this.node) return;
    this.applyEffect(choice.effect);
    this.run.history.push({ nodeId: this.node.id, choiceId: choice.id, label: choice.label, at: this.globalTime });
    const delta = this.effectSummary(choice.effect);
    this.showToast(delta ? `选择已同步 · ${delta}` : '选择已同步');
    if (choice.effect.ticker) this.setTicker(choice.effect.ticker);
    this.audio.trigger(choice.tag === '异常' ? 'stampThud' : 'buttonCrack');
    this.glitch.trigger(choice.tag === '异常' ? 1 : .58);
    this.updateStats();
    this.phase = 'transition';
    this.phaseTime = 0;
    this.pendingAction = () => {
      if (choice.target.ending) this.showEnding(choice.target.ending);
      else if (choice.target.node) this.enterNode(choice.target.node);
    };
  }

  private applyEffect(effect: ChoiceEffect): void {
    if (!this.run) return;
    this.run.stats.nation = clampStat(this.run.stats.nation + (effect.nation ?? 0));
    this.run.stats.corruption = clampStat(this.run.stats.corruption + (effect.corruption ?? 0));
    this.run.stats.memory = clampStat(this.run.stats.memory + (effect.memory ?? 0));
    effect.flags?.forEach(flag => this.run?.flags.add(flag));
  }

  private effectSummary(effect: ChoiceEffect): string {
    const parts: string[] = [];
    if (effect.nation) parts.push(`国运 ${effect.nation > 0 ? '+' : ''}${effect.nation}`);
    if (effect.corruption) parts.push(`污染 ${effect.corruption > 0 ? '+' : ''}${effect.corruption}`);
    if (effect.memory) parts.push(`记忆 ${effect.memory > 0 ? '+' : ''}${effect.memory}`);
    return parts.join(' / ');
  }

  private startMiniGame(id: NonNullable<StoryNode['minigame']>): void {
    if (!this.node) return;
    this.phase = 'minigame';
    this.phaseTime = 0;
    this.toastTime = 0;
    this.toast.classList.remove('rh-toast-visible');
    this.rulePanel.hidden = true;
    this.stats.hidden = true;
    this.mini = new MiniGameController(id);
    this.miniResult = null;
    this.dynamic.replaceChildren();
    const panel = element('section', 'rh-mini-panel');
    const kicker = element('div', 'rh-kicker', 'ANOMALY VERIFICATION');
    const title = element('h2', '', '异常校验');
    this.miniPrompt = element('p', 'rh-mini-prompt', this.mini.prompt);
    this.miniDetail = element('p', 'rh-mini-detail', this.mini.detail);
    const track = element('div', 'rh-mini-track');
    this.miniBar = element('i');
    track.append(this.miniBar);
    const assist = button('请求辅助校验', 'rh-text-button', () => {
      this.finishMiniGame({ success: true, score: 1, message: '辅助校验完成。规则替你补上了最后一步。' });
    });
    panel.append(kicker, title, this.miniPrompt, this.miniDetail, track, assist);
    this.dynamic.append(panel);
    this.setTicker('异常校验中 · 使用鼠标、触屏或键盘完成交互');
    this.audio.trigger('inkDrop');
  }

  private updateMiniGame(dt: number, input: Parameters<MiniGameController['update']>[2]): void {
    if (!this.mini) return;
    this.audio.setFrictionIntensity(input.isDown && input.speed > 80 ? clamp(input.speed / 1800) : 0);
    const result = this.mini.update(dt, this.globalTime, input);
    if (this.miniPrompt) this.miniPrompt.textContent = this.mini.prompt;
    if (this.miniDetail) this.miniDetail.textContent = this.mini.detail;
    if (this.miniBar) this.miniBar.style.width = `${clamp(this.mini.progress) * 100}%`;
    if (result) this.finishMiniGame(result);
  }

  private finishMiniGame(result: MiniGameResult): void {
    if (this.phase !== 'minigame' || !this.run) return;
    this.phase = 'mini-result';
    this.phaseTime = 0;
    this.miniResult = result;
    this.audio.setFrictionIntensity(0);
    this.applyEffect(result.success
      ? { nation: 6, corruption: -3, ticker: '异常校验通过 · 国运同步率上升。' }
      : { corruption: 7, memory: -2, ticker: '异常校验失败 · 污染轻微扩散。' });
    this.updateStats();
    this.audio.trigger(result.success ? 'pentatonicNote' : 'stampThud', result.success ? 3 : undefined);
    this.glitch.trigger(result.success ? .25 : .85);
    this.showToast(result.message);
    if (this.miniPrompt) this.miniPrompt.textContent = result.message;
    if (this.miniDetail) this.miniDetail.textContent = result.success ? '校验通过，选择窗口即将开启。' : '校验失败，但试炼仍将继续。';
    if (this.miniBar) this.miniBar.style.width = '100%';
  }

  private showEnding(endingId: string): void {
    if (!this.run) return;
    const ending = getEnding(this.run.route, endingId) ?? Object.values(getRoute(this.run.route).endings)[0];
    if (!ending) return;
    this.ending = ending;
    this.phase = 'ending';
    this.phaseTime = 0;
    this.toastTime = 0;
    this.toast.classList.remove('rh-toast-visible');
    this.node = null;
    this.mini = null;
    this.pendingAction = null;
    this.dynamic.replaceChildren();
    this.setRunChromeVisible(false);
    this.audio.setActProfile(6);
    this.audio.setEndingActive?.(ending.tone === 'hope' || ending.tone === 'quiet');
    this.audio.trigger(ending.tone === 'dark' ? 'stampThud' : 'metroChime');
    this.glitch.trigger(ending.tone === 'dark' ? .9 : .35);

    if (!this.save.endings.includes(ending.id)) this.save.endings.push(ending.id);
    this.save.runs += 1;
    this.save.bestNation = Math.max(this.save.bestNation, this.run.stats.nation);
    this.save.muted = this.audio.isMuted();
    writeRuleHorrorSave(this.save);

    const panel = element('section', `rh-ending-panel rh-tone-${ending.tone}`);
    panel.dataset.ending = ending.code;
    const code = element('div', 'rh-ending-code', `ARCHIVE ${ending.code} / ${ending.route.toUpperCase()}`);
    const title = element('h2', '', ending.title);
    const subtitle = element('p', 'rh-ending-subtitle', ending.subtitle);
    const poem = element('div', 'rh-ending-poem');
    ending.poem.forEach((line, index) => {
      const p = element('p', '', line);
      p.style.setProperty('--verse-index', String(index));
      poem.append(p);
    });
    const summary = element('div', 'rh-ending-summary',
      `国运 ${this.run.stats.nation} · 污染 ${this.run.stats.corruption} · 记忆 ${this.run.stats.memory}`);
    const actions = element('div', 'rh-ending-actions');
    actions.append(
      button('重走本线', 'rh-primary', () => this.startRoute(this.run?.route ?? 'train')),
      button('再选一条线', 'rh-secondary', () => this.showRoutes()),
      button('回到标题', 'rh-text-button', () => this.showTitle()),
    );
    const collection = element('div', 'rh-collection', `异常记录 ${this.save.endings.length} / ${totalEndings}`);
    panel.append(code, title, subtitle, poem, summary, actions, collection);
    this.dynamic.append(panel);
    this.chapter.textContent = `ARCHIVE / ${ending.code}`;
    this.setTicker(ending.finalTicker);
  }

  private setRunChromeVisible(visible: boolean): void {
    this.topbar.hidden = !visible;
    this.stats.hidden = !visible;
    this.rulePanel.hidden = !visible;
    this.subtitle.hidden = !visible;
    this.skip.hidden = !visible;
  }

  private updateStats(): void {
    if (!this.run) return;
    (Object.keys(this.statNodes) as (keyof GameStats)[]).forEach(key => {
      const value = this.run?.stats[key] ?? 0;
      this.statNodes[key].value.textContent = String(value).padStart(2, '0');
      this.statNodes[key].fill.style.width = `${value}%`;
    });
  }

  private showToast(message: string): void {
    this.toast.textContent = message;
    this.toast.classList.add('rh-toast-visible');
    this.toastTime = 2.1;
  }

  private setTicker(message: string): void {
    this.ticker.textContent = message;
  }

  private toggleSound(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.save.muted = this.audio.isMuted();
    writeRuleHorrorSave(this.save);
    this.updateSoundButton();
  }

  private updateSoundButton(): void {
    this.sound.textContent = this.audio.isMuted() ? '声音：关' : '声音：开';
    this.sound.setAttribute('aria-pressed', String(!this.audio.isMuted()));
  }

  private restartRun(): void {
    if (this.routeId) this.startRoute(this.routeId);
    else this.showTitle();
  }

  private async toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen?.();
    } catch {
      // The broadcast remains playable in the current viewport.
    }
  }

  private onKeyDown(event: KeyboardEvent): void {
    this.audio.unlock();
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if ((event.key === ' ' || event.key === 'Enter') && event.target instanceof HTMLButtonElement) return;
    const key = event.key.toLowerCase();
    if (key === 'm') { this.toggleSound(); return; }
    if (key === 'f') { void this.toggleFullscreen(); return; }
    if (key === 'r') { this.restartRun(); return; }
    if (key === 'h') { this.showTitle(); return; }
    if (this.phase === 'title' && (key === 'enter' || key === ' ')) {
      event.preventDefault();
      this.showRoutes();
      return;
    }
    if (this.phase === 'route') {
      const index = Number(key) - 1;
      if (index >= 0 && index < routeOrder.length) this.startRoute(routeOrder[index]);
      return;
    }
    if (this.phase === 'cinematic' && (key === ' ' || key === 'enter')) {
      event.preventDefault();
      this.skipCinematic();
      return;
    }
    if (this.phase === 'choice') {
      const cards = [...this.dynamic.querySelectorAll<HTMLButtonElement>('.rh-choice')];
      const index = Number(key) - 1;
      if (index >= 0 && index < cards.length) {
        event.preventDefault();
        cards[index].click();
      }
      return;
    }
    if (this.phase === 'minigame' && this.mini) {
      const result = this.mini.onKeyDown(event.key);
      if (result) this.finishMiniGame(result);
      if (key === ' ' || key === 'enter') event.preventDefault();
    }
  }

  private resize(): void {
    const rect = this.stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }

  private readonly tick = (now: number): void => {
    const dt = this.lastTime ? Math.min((now - this.lastTime) / 1000, .05) : 0;
    this.lastTime = now;
    this.globalTime += dt;
    this.phaseTime += dt;
    this.glitch.update(dt);
    if (this.toastTime > 0) {
      this.toastTime -= dt;
      if (this.toastTime <= 0) this.toast.classList.remove('rh-toast-visible');
    }
    const input = this.input.consume(dt);
    this.update(dt, input);
    this.timecode.textContent = formatTime(this.globalTime);
    this.render();
    requestAnimationFrame(this.tick);
  };

  private update(dt: number, input: Parameters<MiniGameController['update']>[2]): void {
    if (this.phase === 'cinematic' && this.node) {
      this.lineTime += dt;
      this.updateSubtitle();
      const line = this.node.lines[this.lineIndex];
      if (!line) {
        this.finishCinematic();
      } else {
        const hold = line.hold ?? Math.max(2.25, line.text.length / 17);
        if (this.lineTime >= hold + .35) {
          this.lineIndex++;
          this.lineTime = 0;
          this.typed = '';
          if (this.lineIndex >= this.node.lines.length) this.finishCinematic();
          else this.updateSubtitle(true);
        }
      }
    } else if (this.phase === 'minigame') {
      this.updateMiniGame(dt, input);
    } else if (this.phase === 'mini-result' && this.phaseTime >= 1.65) {
      this.showChoices();
    } else if (this.phase === 'transition' && this.phaseTime >= .88) {
      const action = this.pendingAction;
      this.pendingAction = null;
      action?.();
    }

    if (this.run && !this.reduceMotion && this.run.stats.corruption > 42 && this.globalTime - this.lastTensionPulse > 5.5) {
      this.lastTensionPulse = this.globalTime;
      this.glitch.trigger(.18 + this.run.stats.corruption / 500);
    }
  }

  private render(): void {
    const ctx = this.gfx;
    ctx.setTransform(this.canvas.width / W, 0, 0, this.canvas.height / H, 0, 0);
    ctx.drawImage(this.paper, 0, 0);
    const boilTick = Math.floor(this.globalTime * THEME.boilFps);

    if (this.phase === 'ending' && this.ending) {
      drawEndingBackdrop(ctx, this.ending, this.globalTime, boilTick);
    } else {
      const scene: SceneKind = this.phase === 'title' ? 'title'
        : this.phase === 'route' ? 'briefing'
          : this.node?.scene ?? 'title';
      const route = this.phase === 'route' ? this.previewRoute ?? routeOrder[0] : this.routeId ?? undefined;
      const frame: CinematicFrame = {
        scene,
        elapsed: this.globalTime,
        boilTick,
        route,
        tension: this.run ? this.run.stats.corruption / 100 : .18,
        endingTone: this.ending?.tone,
      };
      drawCinematic(ctx, frame);
    }

    if ((this.phase === 'minigame' || this.phase === 'mini-result') && this.mini) {
      this.mini.render(ctx, this.globalTime, boilTick);
    }
    this.glitch.render(ctx, boilTick, this.reduceMotion);
    ctx.drawImage(this.frame, 0, 0);

    if (this.phase === 'transition') {
      const progress = clamp(this.phaseTime / .88);
      const alpha = Math.sin(progress * Math.PI) * .82;
      ctx.fillStyle = `rgba(8,9,10,${alpha})`;
      ctx.fillRect(0, 0, W, H);
      if (progress > .38 && progress < .62) {
        ctx.fillStyle = `rgba(200,52,42,${(1 - Math.abs(progress - .5) / .12) * .22})`;
        ctx.fillRect(0, 0, W, H);
      }
    }
  }
}
