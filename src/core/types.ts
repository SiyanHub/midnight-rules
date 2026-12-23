export type SceneId = 1 | 2 | 3 | 4 | 5 | 6;
export const sceneIds = [1, 2, 3, 4, 5, 6] as const;
export type EndingId = 'A' | 'B' | 'C' | 'D';
export const endingIds = ['A', 'B', 'C', 'D'] as const;
export type TransitionType = 'fade-black' | 'white-bloom' | 'ink-flood' | 'door-open';

export interface Point { x: number; y: number }
export interface PlaythroughStats {
  fogClearedPct: number;
  iAmFineClicks: number;
  cardsShattered: number;
  windowWipedPct: number;
  elevatorsInspected: number;
  breathsCompleted: number;
  chosenEnding: EndingId | null;
  ticketSerial: string;
}

export interface InputState extends Point {
  prevX: number; prevY: number; nx: number; ny: number; speed: number;
  isDown: boolean; justPressed: boolean; justReleased: boolean;
  holdDuration: number; wheelDeltaY: number; touchSwipeUpDelta: number;
  pointerType: string; path: readonly Point[]; presses: readonly Point[];
}

export interface SceneContext {
  width: number;
  height: number;
  audio: AudioEngineLike;
  stats: PlaythroughStats;
  unlockedEndings: Set<EndingId>;
  setHint(text: string, emphasize?: boolean): void;
  setRightTag(tag: string): void;
  goToScene(target: SceneId, transition?: TransitionType): void;
  unlockEnding(ending: EndingId): void;
  openTicketModal(ending: EndingId): void;
  restartGame(): void;
  sceneUI: HTMLDivElement;
}

export interface IScene {
  readonly id: SceneId;
  readonly title: string;
  enter(ctx: SceneContext): void;
  update(dt: number, elapsed: number, input: InputState, ctx: SceneContext): void;
  render(gfx: CanvasRenderingContext2D, elapsed: number, boilTick: number, ctx: SceneContext): void;
  exit(): void;
  onKeyDown?(key: string, ctx: SceneContext): void;
  onKeyUp?(key: string, ctx: SceneContext): void;
}

export interface AudioEngineLike {
  unlock(): void;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  setActProfile(act: SceneId): void;
  setEndingActive?(active: boolean): void;
  setUnderwaterCutoff(hz: number, rampSeconds?: number): void;
  setFrictionIntensity(intensity01: number): void;
  trigger(sfx: SfxName, param?: number): void;
}

export type SfxName = 'inkDrop' | 'buttonCrack' | 'cardTear' | 'stampThud' | 'shaftWhoosh' |
  'breathInhale' | 'breathExhale' | 'metroChime' | 'doorSlide' | 'ticketStamp' | 'pentatonicNote';
