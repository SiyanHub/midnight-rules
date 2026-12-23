export const THEME = {
  paperBase: '#F3F0E8', paperWarm: '#EDE8DC', outerVoid: '#08090A',
  inkDeep: '#0F1012', inkMid: '#2B2D30', inkWash: '#6E7175',
  inkGhost: 'rgba(15, 16, 18, 0.14)', vermilion: '#C8342A',
  vermilionGlow: 'rgba(200, 52, 42, 0.28)', amberWarm: '#DF9A3E',
  amberSoft: 'rgba(223, 154, 62, 0.24)',
  logicalWidth: 1440, logicalHeight: 810, boilFps: 7,
  fontSerif: '"Noto Serif SC", "Songti SC", "STSong", "Source Han Serif SC", "SimSun", Georgia, serif',
  fontMono: '"JetBrains Mono", "SFMono-Regular", Consolas, monospace',
} as const;

export const W = THEME.logicalWidth;
export const H = THEME.logicalHeight;
export const clamp = (n: number, min = 0, max = 1) => Math.max(min, Math.min(max, n));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
