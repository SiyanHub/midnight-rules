import type { InputState, Point } from '../core/types';
import { THEME, W, H, clamp, lerp, ease } from '../data/theme';
import {
  drawDryBrush,
  drawInkCircle,
  drawInkLine,
  drawInkPolygon,
  drawInkRect,
  drawInkSplatter,
  drawInkStamp,
} from '../ink/InkBrush';
import type { MiniGameId, MiniGameResult } from './types';

const ODD_TIMEOUT = 12;
const TRACE_TIMEOUT = 16;
const MIRROR_TIMEOUT = 9;
const BUTTON_TIMEOUT = 5;
const MIRROR_HOLD_SECONDS = 2.2;

const SEAT_X = [340, 520, 700, 880, 1060] as const;
const SEAT_Y = 438;
const BUTTON_X = [400, 560, 720, 880, 1040] as const;
const BUTTON_Y = 470;
const MIRROR_CX = 720;
const MIRROR_CY = 405;
const MIRROR_RX = 184;
const MIRROR_RY = 224;

const TRACE_NODES: readonly Point[] = Array.from({ length: 8 }, (_, index) => {
  const angle = -Math.PI / 2 + index * Math.PI * 2 / 8;
  return { x: MIRROR_CX + Math.cos(angle) * 258, y: 405 + Math.sin(angle) * 214 };
});

const META: Readonly<Record<MiniGameId, { title: string; code: string; prompt: string; timeout: number }>> = {
  'odd-seat': {
    title: '奇数座位',
    code: 'ODD SEAT / 07',
    prompt: '点下所有奇数座位',
    timeout: ODD_TIMEOUT,
  },
  'trace-seal': {
    title: '八印封印',
    code: 'EIGHT SEALS / 红榜',
    prompt: '按住并依次拖过八枚封印',
    timeout: TRACE_TIMEOUT,
  },
  'cover-mirror': {
    title: '覆镜',
    code: 'COVER THE MIRROR / 无名',
    prompt: '按住镜面，直到水雾散尽',
    timeout: MIRROR_TIMEOUT,
  },
  'all-buttons': {
    title: '全部按钮',
    code: 'ALL BUTTONS / 13F',
    prompt: '五秒内点亮全部电梯按钮',
    timeout: BUTTON_TIMEOUT,
  },
};

function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string = THEME.inkDeep,
  align: CanvasTextAlign = 'center',
  font: string = THEME.fontSerif,
  weight = '400',
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  color: string,
  size: number,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `400 ${size}px ${THEME.fontSerif}`;
  let line = '';
  let lineY = y;
  for (const char of Array.from(text)) {
    const candidate = line + char;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      ctx.fillText(line, x, lineY);
      line = char;
      lineY += lineHeight;
    } else {
      line = candidate;
    }
  }
  if (line) ctx.fillText(line, x, lineY);
  ctx.restore();
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function pointSegmentDistance(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared <= 0.0001) return distance(point, a);
  const t = clamp(((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared);
  return Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t));
}

function insideMirror(point: Point): boolean {
  const nx = (point.x - MIRROR_CX) / MIRROR_RX;
  const ny = (point.y - MIRROR_CY) / MIRROR_RY;
  return nx * nx + ny * ny <= 1;
}

function normalizeKey(key: string): string {
  return key.toLowerCase();
}

function isConfirmKey(key: string): boolean {
  return key === ' ' || key === 'enter' || key === 'spacebar';
}

export class MiniGameController {
  public readonly id: MiniGameId;

  private finished: MiniGameResult | null = null;
  private age = 0;

  private oddCollected = new Set<number>();
  private oddOrder = [2, 5, 1, 4, 3];
  private oddFrom = [0, 1, 2, 3, 4];
  private oddMoveRemaining = 0;

  private traceNext = 0;
  private traceDragging = false;
  private traceLast: Point | null = null;
  private traceHead: Point | null = null;

  private mirrorProgress = 0;
  private mirrorHolding = false;
  private mirrorKeyHold = 0;

  private pressedButtons = new Set<number>();

  constructor(id: MiniGameId) {
    this.id = id;
  }

  update(dt: number, elapsed: number, input: InputState): MiniGameResult | null {
    if (this.finished) return this.finished;
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    this.age += step;
    this.oddMoveRemaining = Math.max(0, this.oddMoveRemaining - step);
    void elapsed;

    switch (this.id) {
      case 'odd-seat':
        this.updateOddSeat(step, input);
        break;
      case 'trace-seal':
        this.updateTraceSeal(input);
        break;
      case 'cover-mirror':
        this.updateCoverMirror(step, input);
        break;
      case 'all-buttons':
        this.updateAllButtons(input);
        break;
    }

    return this.finished;
  }

  render(ctx: CanvasRenderingContext2D, elapsed: number, boilTick: number): void {
    ctx.save();
    ctx.fillStyle = THEME.paperBase;
    ctx.fillRect(0, 0, W, H);
    this.drawPaperWash(ctx, boilTick);
    this.drawHeader(ctx, boilTick);

    switch (this.id) {
      case 'odd-seat':
        this.renderOddSeat(ctx, elapsed, boilTick);
        break;
      case 'trace-seal':
        this.renderTraceSeal(ctx, elapsed, boilTick);
        break;
      case 'cover-mirror':
        this.renderCoverMirror(ctx, elapsed, boilTick);
        break;
      case 'all-buttons':
        this.renderAllButtons(ctx, elapsed, boilTick);
        break;
    }

    this.drawFooter(ctx, boilTick);
    if (this.finished) this.drawResult(ctx, boilTick);
    ctx.restore();
  }

  onKeyDown(key: string): MiniGameResult | null {
    if (this.finished) return this.finished;
    const normalized = normalizeKey(key);

    if (isConfirmKey(normalized)) {
      switch (this.id) {
        case 'odd-seat':
          this.pressOddNumber(this.firstAvailableOdd());
          break;
        case 'trace-seal':
          this.traceNode(this.traceNext);
          break;
        case 'cover-mirror':
          this.mirrorKeyHold = MIRROR_HOLD_SECONDS;
          break;
        case 'all-buttons':
          this.pressButton(this.firstAvailableButton());
          break;
      }
      return this.finished;
    }

    if (/^[1-5]$/.test(normalized)) {
      const number = Number(normalized);
      switch (this.id) {
        case 'odd-seat':
          this.pressOddNumber(number);
          break;
        case 'trace-seal':
          this.traceNode(number - 1);
          break;
        case 'cover-mirror':
          this.mirrorProgress = clamp(this.mirrorProgress + 0.2);
          if (this.mirrorProgress >= 1) {
            this.finish(true, 110 + Math.round((MIRROR_TIMEOUT - this.age) * 5), '水雾散尽，镜中只剩你一个人。');
          }
          break;
        case 'all-buttons':
          this.pressButton(number - 1);
          break;
      }
    }

    return this.finished;
  }

  get progress(): number {
    if (this.finished?.success) return 1;
    return this.rawProgress();
  }

  get prompt(): string {
    if (this.finished) return this.finished.success ? '仪式完成' : '仪式中断';
    return META[this.id].prompt;
  }

  get detail(): string {
    if (this.finished) return this.finished.message;
    switch (this.id) {
      case 'odd-seat':
        return `奇数座位 ${this.oddCollected.size} / 3 · 落座后编号会重排`;
      case 'trace-seal':
        return `封印 ${this.traceNext} / 8 · 下一枚 ${Math.min(8, this.traceNext + 1)}`;
      case 'cover-mirror':
        return `镜面稳定度 ${Math.round(this.mirrorProgress * 100)}% · 松开会缓慢回落`;
      case 'all-buttons':
        return `已点亮 ${this.pressedButtons.size} / 5 · 剩余 ${Math.max(0, BUTTON_TIMEOUT - this.age).toFixed(1)} 秒`;
    }
  }

  private rawProgress(): number {
    switch (this.id) {
      case 'odd-seat':
        return this.oddCollected.size / 3;
      case 'trace-seal':
        return this.traceNext / 8;
      case 'cover-mirror':
        return this.mirrorProgress;
      case 'all-buttons':
        return this.pressedButtons.size / 5;
    }
  }

  private finish(success: boolean, score: number, message: string): MiniGameResult {
    if (!this.finished) {
      this.finished = { success, score: Math.max(0, Math.round(score)), message };
    }
    return this.finished;
  }

  private updateOddSeat(_step: number, input: InputState): void {
    for (const press of input.presses) {
      const seatIndex = this.seatIndexAt(press);
      if (seatIndex >= 0) this.pressOddNumber(this.oddOrder[seatIndex]);
      if (this.finished) return;
    }
    if (this.age >= ODD_TIMEOUT) {
      this.finish(false, this.oddCollected.size * 20, '报站声结束了，你仍未坐稳。列车替你选了座位。');
    }
  }

  private seatIndexAt(point: Point): number {
    const move = ease(1 - this.oddMoveRemaining / 0.34);
    for (let index = 0; index < this.oddOrder.length; index++) {
      const from = this.oddFrom[index] ?? index;
      const x = lerp(SEAT_X[from], SEAT_X[index], move);
      if (Math.abs(point.x - x) <= 78 && Math.abs(point.y - SEAT_Y) <= 122) return index;
    }
    return -1;
  }

  private pressOddNumber(number: number): void {
    if (this.finished || this.oddCollected.has(number)) return;
    if (number % 2 === 0) {
      this.finish(false, this.oddCollected.size * 20, '你按下了偶数座位。车厢里所有编号同时翻转。');
      return;
    }

    this.oddCollected.add(number);
    if (this.oddCollected.size === 3) {
      this.finish(true, 100 + Math.round((ODD_TIMEOUT - this.age) * 8), '三处奇数座位依次落定，车厢里的编号安静下来。');
      return;
    }
    this.shuffleOddSeats();
  }

  private shuffleOddSeats(): void {
    const previous = [...this.oddOrder];
    const shift = 1 + (this.oddCollected.size % 4);
    let next = [...previous.slice(shift), ...previous.slice(0, shift)];
    if (this.oddCollected.size === 1) {
      [next[0], next[4]] = [next[4], next[0]];
    } else if (this.oddCollected.size === 2) {
      [next[1], next[3]] = [next[3], next[1]];
    }
    this.oddFrom = next.map(number => previous.indexOf(number));
    this.oddOrder = next;
    this.oddMoveRemaining = 0.34;
  }

  private firstAvailableOdd(): number {
    return [1, 3, 5].find(number => !this.oddCollected.has(number)) ?? 1;
  }

  private updateTraceSeal(input: InputState): void {
    if (input.justPressed) {
      this.traceDragging = true;
      this.traceLast = { x: input.x, y: input.y };
      this.traceHead = { x: input.x, y: input.y };
      this.processTracePoint(this.traceLast);
    }

    if (input.isDown) {
      if (!this.traceDragging || !this.traceLast) {
        this.traceDragging = true;
        this.traceLast = { x: input.x, y: input.y };
        this.traceHead = { x: input.x, y: input.y };
        this.processTracePoint(this.traceLast);
      }
      const path = input.path.length ? input.path : [{ x: input.x, y: input.y }];
      for (const point of path) {
        if (this.finished) break;
        if (this.traceLast) this.processTraceSegment(this.traceLast, point);
        this.traceLast = point;
        this.traceHead = point;
      }
    }

    if (input.justReleased) {
      this.traceDragging = false;
      this.traceLast = null;
    }

    if (!this.finished && this.age >= TRACE_TIMEOUT) {
      this.finish(false, this.traceNext * 12, '天亮了，未完成的封印重新渗入泥土。');
    }
  }

  private processTraceSegment(from: Point, to: Point): void {
    const length = distance(from, to);
    const steps = Math.max(1, Math.ceil(length / 9));
    for (let index = 0; index <= steps; index++) {
      if (this.finished) return;
      const t = index / steps;
      this.processTracePoint({ x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t) });
    }
  }

  private processTracePoint(point: Point): void {
    for (let index = this.traceNext; index < TRACE_NODES.length; index++) {
      if (distance(point, TRACE_NODES[index]) <= 39) {
        if (index === this.traceNext) {
          this.traceNext++;
          if (this.traceNext === TRACE_NODES.length) {
            this.finish(true, 120 + Math.round((TRACE_TIMEOUT - this.age) * 6), '八枚封印连成一线，红榜上的名字重新完整。');
          }
        } else {
          this.finish(false, this.traceNext * 12, '封印顺序错了，朱砂从指缝里倒流回去。');
        }
        return;
      }
    }
  }

  private traceNode(index: number): void {
    if (this.finished || index < this.traceNext || index >= TRACE_NODES.length) return;
    if (index > this.traceNext) {
      this.finish(false, this.traceNext * 12, '封印顺序错了，朱砂从指缝里倒流回去。');
      return;
    }
    this.traceNext++;
    if (this.traceNext === TRACE_NODES.length) {
      this.finish(true, 120 + Math.round((TRACE_TIMEOUT - this.age) * 6), '八枚封印连成一线，红榜上的名字重新完整。');
    }
  }

  private updateCoverMirror(step: number, input: InputState): void {
    const pointerHolding = input.isDown && insideMirror({ x: input.x, y: input.y });
    const keyboardHolding = this.mirrorKeyHold > 0;
    this.mirrorKeyHold = Math.max(0, this.mirrorKeyHold - step);
    this.mirrorHolding = pointerHolding || keyboardHolding;

    if (this.mirrorHolding) {
      this.mirrorProgress = clamp(this.mirrorProgress + step / MIRROR_HOLD_SECONDS);
    } else {
      this.mirrorProgress = clamp(this.mirrorProgress - step * 0.22);
    }

    if (this.mirrorProgress >= 1) {
      this.finish(true, 110 + Math.round((MIRROR_TIMEOUT - this.age) * 5), '水雾散尽，镜中只剩你一个人。');
    } else if (this.age >= MIRROR_TIMEOUT) {
      this.finish(false, Math.round(this.mirrorProgress * 60), '镜面先一步记住了你的脸。');
    }
  }

  private updateAllButtons(input: InputState): void {
    for (const press of input.presses) {
      for (let index = 0; index < BUTTON_X.length; index++) {
        if (distance(press, { x: BUTTON_X[index], y: BUTTON_Y }) <= 68) {
          this.pressButton(index);
          break;
        }
      }
      if (this.finished) return;
    }

    if (this.age >= BUTTON_TIMEOUT) {
      this.finish(false, this.pressedButtons.size * 12, '楼层数字熄灭，电梯停在十二与十三之间。');
    }
  }

  private pressButton(index: number): void {
    if (this.finished || index < 0 || index >= BUTTON_X.length || this.pressedButtons.has(index)) return;
    this.pressedButtons.add(index);
    if (this.pressedButtons.size === BUTTON_X.length) {
      this.finish(true, 100 + Math.round(Math.max(0, BUTTON_TIMEOUT - this.age) * 30), '五枚按钮同时亮起，不存在的十三楼被关在门外。');
    }
  }

  private firstAvailableButton(): number {
    for (let index = 0; index < BUTTON_X.length; index++) {
      if (!this.pressedButtons.has(index)) return index;
    }
    return 0;
  }

  private drawPaperWash(ctx: CanvasRenderingContext2D, boilTick: number): void {
    drawDryBrush(ctx, 70, 118, 420, 88, { bristles: 7, spread: 22, color: THEME.inkMid, boilTick, seed: 31, baseAlpha: 0.1 });
    drawDryBrush(ctx, 1030, 92, 1370, 128, { bristles: 6, spread: 18, color: THEME.inkMid, boilTick, seed: 32, baseAlpha: 0.08 });
    drawDryBrush(ctx, 80, 670, 330, 704, { bristles: 5, spread: 16, color: THEME.inkWash, boilTick, seed: 33, baseAlpha: 0.07 });
  }

  private drawHeader(ctx: CanvasRenderingContext2D, boilTick: number): void {
    const meta = META[this.id];
    drawText(ctx, meta.title, 92, 72, 34, THEME.inkDeep, 'left', THEME.fontSerif, '700');
    drawText(ctx, meta.code, 94, 108, 13, THEME.inkWash, 'left', THEME.fontMono);
    drawInkLine(ctx, 92, 128, 350, 128, { color: THEME.inkDeep, width: 1.2, wobble: 1.4, boilTick, seed: 40, alpha: 0.45 });

    const remaining = Math.max(0, meta.timeout - this.age);
    drawText(ctx, '剩余', 1338, 62, 13, THEME.inkWash, 'right');
    drawText(ctx, `${remaining.toFixed(1)}s`, 1338, 94, 30, remaining < 2 ? THEME.vermilion : THEME.inkDeep, 'right', THEME.fontMono, '700');
  }

  private drawFooter(ctx: CanvasRenderingContext2D, boilTick: number): void {
    const x = 360;
    const y = 686;
    const width = 720;
    const height = 14;
    drawInkRect(ctx, x, y, width, height, {
      color: THEME.inkMid,
      fillColor: THEME.paperWarm,
      width: 1.4,
      wobble: 1.2,
      boilTick,
      seed: 50,
      alpha: 0.9,
    });
    const progress = clamp(this.progress);
    if (progress > 0) {
      drawInkRect(ctx, x + 3, y + 3, (width - 6) * progress, height - 6, {
        color: THEME.vermilion,
        fillColor: THEME.vermilion,
        width: 0,
        wobble: 0.8,
        boilTick,
        seed: 51,
      });
    }
    drawText(ctx, this.prompt, 720, 732, 24, THEME.inkDeep, 'center', THEME.fontSerif, '600');
    drawText(ctx, this.detail, 720, 768, 15, THEME.inkWash);
  }

  private renderOddSeat(ctx: CanvasRenderingContext2D, _elapsed: number, boilTick: number): void {
    drawText(ctx, '7 号座位区 · 编号正在变化', 720, 194, 17, THEME.inkWash);
    drawInkLine(ctx, 250, 590, 1190, 590, { color: THEME.inkMid, width: 5, wobble: 3.2, boilTick, seed: 60, alpha: 0.45 });
    drawDryBrush(ctx, 268, 606, 1172, 606, { bristles: 12, spread: 20, color: THEME.inkDeep, boilTick, seed: 61, baseAlpha: 0.28 });

    const move = ease(1 - this.oddMoveRemaining / 0.34);
    for (let index = 0; index < this.oddOrder.length; index++) {
      const number = this.oddOrder[index];
      const from = this.oddFrom[index] ?? index;
      const x = lerp(SEAT_X[from], SEAT_X[index], move);
      const collected = this.oddCollected.has(number);

      drawInkPolygon(ctx, [
        { x: x - 82, y: 548 },
        { x: x + 82, y: 548 },
        { x: x + 70, y: 585 },
        { x: x - 70, y: 585 },
      ], {
        color: THEME.inkMid,
        fillColor: collected ? THEME.vermilionGlow : THEME.paperWarm,
        width: 1.5,
        wobble: 2.2,
        boilTick,
        seed: 70 + index,
        alpha: 0.95,
      });
      drawInkRect(ctx, x - 68, 296, 136, 224, {
        color: collected ? THEME.vermilion : THEME.inkDeep,
        fillColor: collected ? THEME.vermilionGlow : THEME.paperBase,
        width: collected ? 3 : 2.2,
        wobble: 2.8,
        boilTick,
        seed: 80 + index,
      });
      drawInkLine(ctx, x - 78, 410, x - 78, 526, { color: THEME.inkMid, width: 4, wobble: 2, boilTick, seed: 90 + index });
      drawInkLine(ctx, x + 78, 410, x + 78, 526, { color: THEME.inkMid, width: 4, wobble: 2, boilTick, seed: 100 + index });
      drawText(ctx, String(number), x, 394, 66, collected ? THEME.vermilion : THEME.inkDeep, 'center', THEME.fontMono, '700');
      drawText(ctx, collected ? '已落座' : '座位', x, 486, 15, collected ? THEME.vermilion : THEME.inkWash);
      if (collected) {
        drawInkCircle(ctx, x, 446, 7, { color: THEME.vermilion, fillColor: THEME.vermilion, width: 0, boilTick, seed: 110 + index });
      }
    }
  }

  private renderTraceSeal(ctx: CanvasRenderingContext2D, elapsed: number, boilTick: number): void {
    drawText(ctx, '按笔顺补全名单', 720, 166, 17, THEME.inkWash);

    for (let index = 0; index < TRACE_NODES.length - 1; index++) {
      const a = TRACE_NODES[index];
      const b = TRACE_NODES[index + 1];
      drawInkLine(ctx, a.x, a.y, b.x, b.y, {
        color: index < this.traceNext - 1 ? THEME.vermilion : THEME.inkMid,
        width: index < this.traceNext - 1 ? 5 : 1.2,
        wobble: 2.4,
        boilTick,
        seed: 120 + index,
        alpha: index < this.traceNext - 1 ? 0.82 : 0.18,
      });
    }

    drawInkCircle(ctx, 720, 405, 118, { color: THEME.inkMid, width: 1.4, wobble: 3.4, boilTick, seed: 130, alpha: 0.36 });
    drawInkCircle(ctx, 720, 405, 92, { color: THEME.vermilion, width: 1.2, wobble: 2.6, boilTick, seed: 131, alpha: 0.28 });
    drawText(ctx, '封', 720, 405, 54, THEME.inkMid, 'center', THEME.fontSerif, '700');

    for (let index = 0; index < TRACE_NODES.length; index++) {
      const node = TRACE_NODES[index];
      const completed = index < this.traceNext;
      const current = index === this.traceNext;
      if (current) {
        const pulse = 43 + Math.sin(elapsed * 4.2) * 4;
        drawInkCircle(ctx, node.x, node.y, pulse, {
          color: THEME.vermilion,
          width: 2,
          wobble: 3,
          boilTick,
          seed: 140 + index,
          alpha: 0.55,
        });
      }
      drawInkCircle(ctx, node.x, node.y, 31, {
        color: completed || current ? THEME.vermilion : THEME.inkDeep,
        fillColor: completed ? THEME.vermilion : current ? THEME.paperBase : THEME.paperWarm,
        width: completed ? 2.4 : 2,
        wobble: 2.4,
        boilTick,
        seed: 150 + index,
      });
      drawText(ctx, String(index + 1), node.x, node.y + 1, 22, completed ? THEME.paperBase : THEME.inkDeep, 'center', THEME.fontMono, '700');
    }

    if (this.traceHead) {
      drawInkCircle(ctx, this.traceHead.x, this.traceHead.y, 5, {
        color: THEME.vermilion,
        fillColor: THEME.vermilion,
        width: 0,
        boilTick,
        seed: 160,
        alpha: 0.8,
      });
    }
  }

  private renderCoverMirror(ctx: CanvasRenderingContext2D, elapsed: number, boilTick: number): void {
    drawText(ctx, '红布落下之前，不要与镜中对视', 720, 166, 17, THEME.inkWash);

    ctx.save();
    ctx.translate(MIRROR_CX, MIRROR_CY);
    ctx.scale(1, MIRROR_RY / MIRROR_RX);
    drawInkCircle(ctx, 0, 0, 205, {
      color: THEME.inkDeep,
      fillColor: THEME.inkMid,
      width: 5,
      wobble: 4.2,
      boilTick,
      seed: 170,
    });
    drawInkCircle(ctx, 0, 0, MIRROR_RX, {
      color: THEME.vermilion,
      fillColor: THEME.inkGhost,
      width: 2.2,
      wobble: 3,
      boilTick,
      seed: 171,
      alpha: 0.9,
    });
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(MIRROR_CX, MIRROR_CY, MIRROR_RX - 4, MIRROR_RY - 4, 0, 0, Math.PI * 2);
    ctx.clip();

    drawInkCircle(ctx, 720, 356, 43, { color: THEME.inkWash, fillColor: THEME.inkGhost, width: 0, boilTick, seed: 172, alpha: 0.7 });
    drawInkPolygon(ctx, [
      { x: 638, y: 526 },
      { x: 674, y: 446 },
      { x: 766, y: 446 },
      { x: 802, y: 526 },
    ], { color: THEME.inkWash, fillColor: THEME.inkGhost, width: 0, wobble: 4, boilTick, seed: 173, alpha: 0.62 });

    const fogAlpha = 0.86 * (1 - this.mirrorProgress);
    ctx.fillStyle = `rgba(243, 240, 232, ${fogAlpha})`;
    ctx.fillRect(MIRROR_CX - MIRROR_RX, MIRROR_CY - MIRROR_RY, MIRROR_RX * 2, MIRROR_RY * 2);
    for (let index = 0; index < 13; index++) {
      const y = 220 + index * 31;
      const drift = Math.sin(elapsed * 0.7 + index * 1.9) * 16;
      drawInkLine(ctx, 500 + drift, y, 930 + drift, y + 8, {
        color: index % 3 === 0 ? THEME.inkWash : THEME.paperBase,
        width: index % 3 === 0 ? 1.2 : 4.5,
        wobble: 5,
        boilTick,
        seed: 180 + index,
        alpha: fogAlpha * (index % 3 === 0 ? 0.32 : 0.72),
      });
    }
    ctx.restore();

    const segments = 32;
    for (let index = 0; index < segments; index++) {
      const a0 = index / segments * Math.PI * 2;
      const a1 = (index + 0.62) / segments * Math.PI * 2;
      const filled = index / segments < this.mirrorProgress;
      const p0 = { x: MIRROR_CX + Math.cos(a0) * 220, y: MIRROR_CY + Math.sin(a0) * 266 };
      const p1 = { x: MIRROR_CX + Math.cos(a1) * 220, y: MIRROR_CY + Math.sin(a1) * 266 };
      drawInkLine(ctx, p0.x, p0.y, p1.x, p1.y, {
        color: filled ? THEME.vermilion : THEME.inkGhost,
        width: filled ? 5 : 3,
        wobble: 1.2,
        boilTick,
        seed: 220 + index,
        alpha: filled ? 0.92 : 0.75,
      });
    }

    if (this.mirrorHolding) {
      drawInkCircle(ctx, MIRROR_CX, MIRROR_CY, 238 + Math.sin(elapsed * 5) * 3, {
        color: THEME.vermilion,
        width: 1.2,
        wobble: 4,
        boilTick,
        seed: 260,
        alpha: 0.22,
      });
    }
    drawText(ctx, this.mirrorHolding ? '保持按住' : '按住镜面', 720, 674, 16, this.mirrorHolding ? THEME.vermilion : THEME.inkWash);
  }

  private renderAllButtons(ctx: CanvasRenderingContext2D, elapsed: number, boilTick: number): void {
    drawText(ctx, '电梯停在十二与十三之间', 720, 166, 17, THEME.inkWash);
    drawInkRect(ctx, 250, 210, 940, 392, {
      color: THEME.inkDeep,
      fillColor: THEME.paperWarm,
      width: 3,
      wobble: 3.4,
      boilTick,
      seed: 270,
    });
    drawInkLine(ctx, 720, 218, 720, 594, { color: THEME.inkMid, width: 2, wobble: 2.4, boilTick, seed: 271, alpha: 0.5 });
    drawInkRect(ctx, 632, 236, 176, 66, {
      color: THEME.inkDeep,
      fillColor: THEME.inkDeep,
      width: 2,
      wobble: 2,
      boilTick,
      seed: 272,
    });
    const flicker = Math.floor(elapsed * 7) % 5 === 0 ? 0.55 : 1;
    drawText(ctx, '13', 720, 270, 38, THEME.vermilion, 'center', THEME.fontMono, '700');
    ctx.save();
    ctx.globalAlpha = flicker;
    drawText(ctx, 'F', 784, 270, 15, THEME.vermilion, 'center', THEME.fontMono, '700');
    ctx.restore();

    drawInkRect(ctx, 300, 356, 840, 228, {
      color: THEME.inkMid,
      fillColor: THEME.paperBase,
      width: 1.8,
      wobble: 2.4,
      boilTick,
      seed: 273,
    });

    for (let index = 0; index < BUTTON_X.length; index++) {
      const x = BUTTON_X[index];
      const pressed = this.pressedButtons.has(index);
      if (pressed) {
        drawInkCircle(ctx, x, BUTTON_Y, 62, {
          color: THEME.vermilion,
          fillColor: THEME.vermilionGlow,
          width: 0,
          wobble: 3,
          boilTick,
          seed: 280 + index,
          alpha: 0.55,
        });
      }
      drawInkCircle(ctx, x, BUTTON_Y, 47, {
        color: pressed ? THEME.vermilion : THEME.inkDeep,
        fillColor: pressed ? THEME.vermilion : THEME.paperWarm,
        width: pressed ? 3 : 2.2,
        wobble: 2.6,
        boilTick,
        seed: 290 + index,
      });
      drawText(ctx, String(index + 1), x, BUTTON_Y + 1, 30, pressed ? THEME.paperBase : THEME.inkDeep, 'center', THEME.fontMono, '700');
      drawText(ctx, pressed ? '已按下' : `${index + 1}F`, x, 548, 13, pressed ? THEME.vermilion : THEME.inkWash);
    }
  }

  private drawResult(ctx: CanvasRenderingContext2D, boilTick: number): void {
    if (!this.finished) return;
    ctx.save();
    ctx.fillStyle = 'rgba(8, 9, 10, 0.62)';
    ctx.fillRect(0, 0, W, H);
    drawInkRect(ctx, 360, 226, 720, 356, {
      color: THEME.inkDeep,
      fillColor: THEME.paperBase,
      width: 3,
      wobble: 3.4,
      boilTick,
      seed: 310,
    });
    drawInkStamp(ctx, 720, 326, this.finished.success ? '通过' : '失效', 92, this.finished.success ? -0.045 : 0.04, boilTick);
    drawText(ctx, this.finished.success ? '仪式完成' : '仪式中断', 720, 414, 30, THEME.inkDeep, 'center', THEME.fontSerif, '700');
    drawWrappedText(ctx, this.finished.message, 720, 472, 570, 34, THEME.inkMid, 20);
    drawText(ctx, `校准值 ${this.finished.score}`, 720, 548, 15, THEME.vermilion, 'center', THEME.fontMono, '700');
    ctx.restore();
  }
}
