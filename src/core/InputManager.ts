import { clamp, H, W } from '../data/theme';
import type { InputState, Point } from './types';

export class InputManager {
  private active: number | null = null;
  private x: number = W / 2;
  private y: number = H / 2;
  private previous = { x: this.x, y: this.y };
  private path: Point[] = [];
  private presses: Point[] = [];
  private distance = 0;
  private wheel = 0;
  private swipe = 0;
  private released = false;
  private downAt = 0;
  private pointerType = matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse';

  constructor(private readonly canvas: HTMLCanvasElement, unlock: () => void) {
    canvas.addEventListener('pointerdown', event => {
      if (this.active !== null || event.button !== 0) return;
      unlock();
      this.active = event.pointerId;
      this.pointerType = event.pointerType;
      this.downAt = performance.now();
      const point = this.map(event);
      this.x = point.x;
      this.y = point.y;
      this.presses.push(point);
      this.path = [point];
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', event => {
      if (this.active !== null && event.pointerId !== this.active) return;
      this.pointerType = event.pointerType;
      const samples = event.getCoalescedEvents?.() ?? [];
      for (const sample of samples.length ? samples : [event]) this.move(sample);
    });
    const release = (event: PointerEvent) => {
      if (event.pointerId !== this.active) return;
      if (event.type === 'pointerup') this.move(event);
      this.active = null;
      this.released = true;
    };
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      canvas.addEventListener(name, release);
    }
    canvas.addEventListener('wheel', event => {
      event.preventDefault();
      unlock();
      this.wheel += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1);
    }, { passive: false });
    window.addEventListener('blur', () => this.clear());
  }

  private map(event: PointerEvent): Point {
    const rect = this.canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width * W, y: (event.clientY - rect.top) / rect.height * H };
  }

  private move(event: PointerEvent): void {
    const point = this.map(event);
    this.distance += Math.hypot(point.x - this.x, point.y - this.y);
    if (this.active !== null) {
      if (!this.path.length) this.path.push({ x: this.x, y: this.y });
      this.path.push(point);
      if (this.pointerType === 'touch') this.swipe += this.y - point.y;
    }
    this.x = point.x;
    this.y = point.y;
  }

  consume(dt: number): InputState {
    const isDown = this.active !== null;
    const state: InputState = {
      x: this.x, y: this.y, prevX: this.previous.x, prevY: this.previous.y,
      nx: clamp(this.x / W), ny: clamp(this.y / H), speed: this.distance / Math.max(dt, 0.001),
      isDown, justPressed: this.presses.length > 0, justReleased: this.released,
      holdDuration: isDown ? (performance.now() - this.downAt) / 1000 : 0,
      wheelDeltaY: this.wheel, touchSwipeUpDelta: this.swipe,
      pointerType: this.pointerType, path: this.path, presses: this.presses,
    };
    this.previous = { x: this.x, y: this.y };
    this.resetFrame();
    return state;
  }

  clear(): void {
    const pointer = this.active;
    this.active = null;
    if (pointer !== null && this.canvas.hasPointerCapture(pointer)) this.canvas.releasePointerCapture(pointer);
    this.resetFrame();
  }

  private resetFrame(): void {
    this.path = [];
    this.presses = [];
    this.distance = this.wheel = this.swipe = 0;
    this.released = false;
  }
}
