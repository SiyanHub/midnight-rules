import { sceneIds, type SceneId } from '../core/types';

const chapters = ['擦幕', '潮涨', '红线', '雾窗', '调频', '出站'];

export function makeButton(label: string, className = ''): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  return button;
}

export class HUDController {
  readonly stage = document.createElement('div');
  readonly canvas = document.createElement('canvas');
  readonly sceneUI = document.createElement('div');
  readonly sound = makeButton('声音：开');
  readonly fullscreen = makeButton('全屏');
  readonly replay = makeButton('重玩');
  private readonly hint = document.createElement('p');
  private readonly rightTag = document.createElement('span');
  private readonly chapterButtons: HTMLButtonElement[] = [];

  constructor(app: HTMLElement, jump: (id: SceneId) => void) {
    app.innerHTML = `<header class="masthead"><h1>23:59 末班 <span>· THE LAST TRAIN</span></h1><div class="subtitle">都市深夜水墨交互绘本</div></header>`;
    this.stage.className = 'stage';
    this.canvas.className = 'game-canvas';
    this.canvas.setAttribute('aria-label', '23:59 末班互动绘本画面');
    this.sceneUI.className = 'scene-ui';
    const nav = document.createElement('nav');
    nav.className = 'chapters';
    nav.setAttribute('aria-label', '章节');
    for (const id of sceneIds) {
      const label = chapters[id - 1];
      const button = makeButton(String(id), 'chapter');
      button.setAttribute('aria-label', `第 ${id} 幕 ${label}`);
      const tooltip = document.createElement('span');
      tooltip.textContent = label;
      tooltip.setAttribute('aria-hidden', 'true');
      button.append(tooltip);
      button.addEventListener('click', () => jump(id));
      this.chapterButtons.push(button);
      nav.append(button);
    }
    this.stage.append(this.canvas, this.sceneUI, nav);
    const footer = document.createElement('footer');
    footer.className = 'hud-footer';
    const controls = document.createElement('div');
    controls.className = 'controls';
    this.sound.title = 'M';
    this.fullscreen.title = 'F';
    this.replay.title = 'R';
    controls.append(this.sound, this.fullscreen, this.replay);
    this.hint.className = 'hint';
    this.hint.setAttribute('role', 'status');
    this.rightTag.className = 'right-tag';
    footer.append(controls, this.hint, this.rightTag);
    app.append(this.stage, footer);
  }

  setHint(text: string, emphasize = false): void {
    if (this.hint.textContent !== text) this.hint.textContent = text;
    this.hint.classList.toggle('emphasize', emphasize);
  }

  setRightTag(tag: string): void { this.rightTag.textContent = tag; }

  setScene(id: SceneId, highest: number): void {
    this.stage.dataset.scene = String(id);
    this.chapterButtons.forEach((button, index) => {
      const current = index + 1 === id;
      button.classList.toggle('visited', index + 1 <= highest);
      if (current) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
      button.disabled = index + 1 > highest;
    });
  }
}
