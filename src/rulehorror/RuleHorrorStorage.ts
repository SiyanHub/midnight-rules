import type { RuleHorrorSave } from './types';

const key = 'zero_point_fate_2359_save_v1';

const defaults = (): RuleHorrorSave => ({ endings: [], runs: 0, bestNation: 0, muted: false });

export function readRuleHorrorSave(): RuleHorrorSave {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!raw || typeof raw !== 'object') return defaults();
    const value = raw as Partial<RuleHorrorSave>;
    return {
      endings: Array.isArray(value.endings) ? value.endings.filter((id): id is string => typeof id === 'string') : [],
      runs: typeof value.runs === 'number' && Number.isFinite(value.runs) ? Math.max(0, Math.floor(value.runs)) : 0,
      bestNation: typeof value.bestNation === 'number' && Number.isFinite(value.bestNation) ? Math.max(0, Math.min(100, value.bestNation)) : 0,
      muted: value.muted === true,
    };
  } catch {
    return defaults();
  }
}

export function writeRuleHorrorSave(value: RuleHorrorSave): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The run remains fully playable when storage is unavailable.
  }
}
