export type RouteId = 'train' | 'village' | 'tower';
export type SceneKind = 'title' | 'briefing' | 'train' | 'village' | 'redlist' | 'tower' | 'mirror' | 'control' | 'ending';
export type EndingTone = 'hope' | 'quiet' | 'uneasy' | 'dark';
export type MiniGameId = 'odd-seat' | 'trace-seal' | 'cover-mirror' | 'all-buttons';

export interface GameStats {
  nation: number;
  corruption: number;
  memory: number;
}

export interface ChoiceEffect {
  nation?: number;
  corruption?: number;
  memory?: number;
  flags?: readonly string[];
  ticker?: string;
}

export interface StoryChoice {
  id: string;
  label: string;
  detail: string;
  tag: '稳妥' | '冒险' | '异常' | '未知';
  effect: ChoiceEffect;
  target: { node?: string; ending?: string };
  minigame?: MiniGameId;
  requiresFlag?: string;
  secret?: boolean;
}

export interface StoryLine {
  speaker?: string;
  text: string;
  glitch?: boolean;
  hold?: number;
}

export interface StoryNode {
  id: string;
  route: RouteId;
  chapter: string;
  title: string;
  location: string;
  time: string;
  scene: SceneKind;
  rules: readonly string[];
  lines: readonly StoryLine[];
  minigame?: MiniGameId;
  choices: readonly StoryChoice[];
}

export interface EndingDef {
  id: string;
  route: RouteId;
  code: string;
  title: string;
  subtitle: string;
  tone: EndingTone;
  scene: SceneKind;
  poem: readonly string[];
  finalTicker: string;
}

export interface RouteDef {
  id: RouteId;
  index: string;
  title: string;
  subtitle: string;
  hook: string;
  danger: string;
  scene: SceneKind;
  rules: readonly string[];
  startNode: string;
  nodes: Readonly<Record<string, StoryNode>>;
  endings: Readonly<Record<string, EndingDef>>;
}

export interface ChoiceRecord {
  nodeId: string;
  choiceId: string;
  label: string;
  at: number;
}

export interface RunState {
  route: RouteId;
  nodeId: string;
  stats: GameStats;
  flags: Set<string>;
  history: ChoiceRecord[];
  startedAt: number;
}

export interface RuleHorrorSave {
  endings: string[];
  runs: number;
  bestNation: number;
  muted: boolean;
}

export interface MiniGameResult {
  success: boolean;
  score: number;
  message: string;
}
