// Saves the constructor level in this browser (localStorage), per user, as
// the level-file JSON. Cloud saves come later; files can be exported and
// imported meanwhile. Kept free of engine imports so the engine stays
// code-split.

const key = (uid: string) => `worlds-online:constructor:v1:${uid}`;

/** The saved level file, still unvalidated, or null. */
export function loadLocalLevel(uid: string): unknown {
  try {
    const raw = localStorage.getItem(key(uid));
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    console.warn('Ignoring the saved constructor level:', e);
    return null;
  }
}

/** Throws if storage is full or unavailable. */
export function saveLocalLevel(uid: string, levelFile: unknown): void {
  localStorage.setItem(key(uid), JSON.stringify(levelFile));
}
