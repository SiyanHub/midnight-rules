import type { InputState, IScene, SceneContext, SceneId, TransitionType } from './types';
import { TransitionManager } from './TransitionManager';

export class SceneManager {
  private scene!: IScene;
  private elapsed = 0;
  private readonly transition = new TransitionManager();

  constructor(private readonly createScene: (id: SceneId) => IScene, private readonly context: SceneContext,
    private readonly onEnter: (id: SceneId) => void) {}

  get id(): SceneId { return this.scene.id; }
  get locked(): boolean { return this.transition.locked; }

  start(): void { this.enter(1); }

  go(id: SceneId, type: TransitionType = 'fade-black', before?: () => void): boolean {
    return this.transition.start(type, () => { before?.(); this.enter(id); });
  }

  private enter(id: SceneId): void {
    this.scene?.exit();
    this.context.sceneUI.replaceChildren();
    this.context.audio.setFrictionIntensity(0);
    this.context.audio.setActProfile(id);
    this.scene = this.createScene(id);
    this.elapsed = 0;
    this.onEnter(id);
    this.context.setRightTag(this.scene.title);
    this.scene.enter(this.context);
  }

  update(dt: number, input: InputState): void {
    if (this.locked) { this.transition.update(dt); return; }
    this.elapsed += dt;
    this.scene.update(dt, this.elapsed, input, this.context);
  }

  render(ctx: CanvasRenderingContext2D, boilTick: number): void {
    this.scene.render(ctx, this.elapsed, boilTick, this.context);
    this.transition.render(ctx);
  }

  keyDown(key: string): void { if (!this.locked) this.scene.onKeyDown?.(key, this.context); }
  keyUp(key: string): void { if (!this.locked) this.scene.onKeyUp?.(key, this.context); }
}
