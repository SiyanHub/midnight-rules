import { H, THEME, W } from '../data/theme';
import { createDeckleFrame } from '../ink/DeckleFrame';
import { createPaperTexture } from '../ink/PaperTexture';
import { HUDController } from '../ui/HUDController';
import { InputManager } from './InputManager';
import { SceneManager } from './SceneManager';
import { writeSave, type SaveData } from './Storage';
import type { AudioEngineLike, EndingId, IScene, PlaythroughStats, SceneContext, SceneId } from './types';

function createStats(): PlaythroughStats {
  const date = new Date();
  const suffix = `${String(date.getFullYear()).slice(-2)}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
  const number = crypto.getRandomValues(new Uint16Array(1))[0] % 10000;
  return { fogClearedPct: 0, iAmFineClicks: 0, cardsShattered: 0, windowWipedPct: 0,
    elevatorsInspected: 0, breathsCompleted: 0, chosenEnding: null,
    ticketSerial: `NO.2359-${String(number).padStart(4, '0')}-${suffix}` };
}

export class GameApp {
  private readonly hud: HUDController;
  private readonly input: InputManager;
  private readonly manager: SceneManager;
  private readonly context: SceneContext;
  private readonly gfx: CanvasRenderingContext2D;
  private readonly paper = createPaperTexture();
  private readonly frame = createDeckleFrame();
  private highest: SceneId = 1;
  private lastTime = 0;
  private elapsed = 0;

  constructor(app: HTMLElement, createScene: (id: SceneId) => IScene, private readonly audio: AudioEngineLike,
    openTicket: (ending: EndingId, stats: PlaythroughStats) => void, saved: SaveData) {
    this.highest = saved.highestSceneReached;
    this.hud = new HUDController(app, id => {
      if (id <= this.highest) this.manager.go(id);
    });
    const gfx = this.hud.canvas.getContext('2d', { alpha: false });
    if (!gfx) throw new Error('Canvas 2D unavailable');
    this.gfx = gfx;
    this.input = new InputManager(this.hud.canvas, () => audio.unlock());
    this.context = {
      width: W, height: H, stats: createStats(), audio, unlockedEndings: new Set(saved.unlockedEndings),
      sceneUI: this.hud.sceneUI,
      setHint: (text, emphasis) => this.hud.setHint(text, emphasis),
      setRightTag: tag => this.hud.setRightTag(tag),
      goToScene: (id, transition) => { this.manager.go(id, transition); },
      unlockEnding: ending => {
        if (this.context.unlockedEndings.has(ending)) return;
        this.context.unlockedEndings.add(ending);
        this.save();
      },
      openTicketModal: ending => openTicket(ending, this.context.stats),
      restartGame: () => this.restart(),
    };
    this.manager = new SceneManager(createScene, this.context, id => {
      if (id > this.highest) {
        this.highest = id;
        this.save();
      }
      this.input.clear();
      this.hud.setScene(id, this.highest);
    });
    this.updateSoundButton();
    this.hud.sound.addEventListener('click', () => this.toggleSound());
    this.hud.fullscreen.addEventListener('click', () => void this.toggleFullscreen());
    this.hud.replay.addEventListener('click', () => this.restart());
    document.addEventListener('fullscreenchange', () => {
      this.hud.fullscreen.textContent = document.fullscreenElement ? '退出全屏' : '全屏';
    });
    document.addEventListener('pointerdown', () => audio.unlock());
    window.addEventListener('keydown', event => this.keyDown(event));
    window.addEventListener('keyup', event => this.manager.keyUp(event.key));
    window.addEventListener('blur', () => this.manager.keyUp(' '));
    new ResizeObserver(() => this.resize()).observe(this.hud.stage);
    window.addEventListener('resize', () => this.resize());
    this.manager.start();
    this.resize();
    requestAnimationFrame(this.tick);
  }

  private resize(): void {
    const { width, height } = this.hud.stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(width * dpr)), h = Math.max(1, Math.round(height * dpr));
    if (this.hud.canvas.width !== w || this.hud.canvas.height !== h) {
      this.hud.canvas.width = w;
      this.hud.canvas.height = h;
    }
  }

  private restart(): void {
    this.manager.go(1, 'fade-black', () => { this.context.stats = createStats(); });
  }

  private toggleSound(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.updateSoundButton();
    this.save();
  }

  private updateSoundButton(): void {
    const muted = this.audio.isMuted();
    this.hud.sound.textContent = muted ? '声音：关' : '声音：开';
    this.hud.sound.setAttribute('aria-pressed', String(!muted));
  }

  private save(): void {
    writeSave({ unlockedEndings: [...this.context.unlockedEndings], highestSceneReached: this.highest, muted: this.audio.isMuted() });
  }

  private async toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen?.();
    } catch { /* The game remains playable in the current viewport. */ }
  }

  private keyDown(event: KeyboardEvent): void {
    this.audio.unlock();
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return;
    if ((event.key === ' ' || event.key === 'Enter') && event.target instanceof HTMLButtonElement) return;
    switch (event.key.toLowerCase()) {
      case 'm': this.toggleSound(); return;
      case 'f': void this.toggleFullscreen(); return;
      case 'r': this.restart(); return;
      case ' ': event.preventDefault(); break;
    }
    this.manager.keyDown(event.key);
  }

  private readonly tick = (now: number): void => {
    const dt = this.lastTime ? Math.min((now - this.lastTime) / 1000, 0.05) : 0;
    this.lastTime = now;
    this.elapsed += dt;
    this.manager.update(dt, this.input.consume(dt));
    if (this.hud.sceneUI.inert !== this.manager.locked) this.hud.sceneUI.inert = this.manager.locked;
    const ctx = this.gfx;
    ctx.setTransform(this.hud.canvas.width / W, 0, 0, this.hud.canvas.height / H, 0, 0);
    ctx.drawImage(this.paper, 0, 0);
    ctx.save();
    this.manager.render(ctx, Math.floor(this.elapsed * THEME.boilFps));
    ctx.restore();
    ctx.drawImage(this.frame, 0, 0);
    requestAnimationFrame(this.tick);
  };
}
