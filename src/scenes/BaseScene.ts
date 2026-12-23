import type { InputState, IScene, SceneContext, SceneId } from '../core/types';

export abstract class BaseScene implements IScene {
  abstract readonly id: SceneId;
  abstract readonly title: string;
  abstract enter(ctx: SceneContext): void;
  abstract update(dt: number, elapsed: number, input: InputState, ctx: SceneContext): void;
  abstract render(gfx: CanvasRenderingContext2D, elapsed: number, boilTick: number, ctx: SceneContext): void;
  exit(): void { /* Scene DOM and input are reset by the scene manager. */ }
}
