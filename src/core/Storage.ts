import { endingIds, sceneIds, type EndingId, type SceneId } from './types';

const key = 'last_train_2359_save_v1';
export interface SaveData { unlockedEndings: EndingId[]; highestSceneReached: SceneId; muted: boolean }

export function readSave(): SaveData {
  const defaults: SaveData = { unlockedEndings: [], highestSceneReached: 1, muted: false };
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!value || typeof value !== 'object') return defaults;
    const data = value as Partial<SaveData>;
    const unlockedEndings = endingIds.filter(id => Array.isArray(data.unlockedEndings) && data.unlockedEndings.includes(id));
    const highest = sceneIds.find(id => id === data.highestSceneReached) ?? 1;
    return { unlockedEndings, highestSceneReached: unlockedEndings.length ? 6 : highest, muted: data.muted === true };
  } catch { return defaults; }
}

export function writeSave(data: SaveData): void {
  try { localStorage.setItem(key, JSON.stringify(data)); }
  catch { /* The current game remains playable in memory. */ }
}
