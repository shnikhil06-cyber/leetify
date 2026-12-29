/**
 * Chrome storage wrapper with local-storage fallback for tests/non-extension contexts.
 */

export const DEFAULT_SETTINGS = {
  enabled: true,
  theme: 'dark', // 'dark' | 'light'
  defaultLanguage: 'cpp20',
  runnerMode: 'auto', // 'auto' | 'local' | 'cf_customtest' | 'judge0' | 'wandbox' | 'godbolt' | 'browser_js'
  localRunnerUrl: 'http://127.0.0.1:27121',
  fontSize: 13,
  tabSize: 4,
  autoSplitExamples: true,
  prependTestCountOnSingleRun: true,
  batchRemoteMultiCases: true,
  showTagsByDefault: false,
  splitRatioX: 46, // left pane %
  splitRatioY: 64, // editor height %
  customTemplates: {}
};

function hasChromeStorage() {
  return typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
}

export async function storageGet(keys) {
  if (hasChromeStorage()) {
    return chrome.storage.local.get(keys);
  }
  const out = {};
  const list = Array.isArray(keys) ? keys : typeof keys === 'string' ? [keys] : Object.keys(keys);
  for (const k of list) {
    try {
      const raw = globalThis.localStorage?.getItem(`leetify:${k}`);
      if (raw !== null && raw !== undefined) {
        out[k] = JSON.parse(raw);
      } else if (keys && !Array.isArray(keys) && typeof keys === 'object' && k in keys) {
        out[k] = keys[k];
      }
    } catch {
      // ignore parse errors
    }
  }
  return out;
}

export async function storageSet(items) {
  if (hasChromeStorage()) {
    return chrome.storage.local.set(items);
  }
  for (const [k, v] of Object.entries(items)) {
    try {
      globalThis.localStorage?.setItem(`leetify:${k}`, JSON.stringify(v));
    } catch {
      // ignore quota errors
    }
  }
}

export async function getSettings() {
  const res = await storageGet({ settings: DEFAULT_SETTINGS });
  return { ...DEFAULT_SETTINGS, ...(res.settings || {}) };
}

export async function saveSettings(patch) {
  const current = await getSettings();
  const next = { ...current, ...patch };
  await storageSet({ settings: next });
  return next;
}

export function getProblemStorageKey(problemKey) {
  return `problem:${problemKey}`;
}

export async function getProblemState(problemKey) {
  const key = getProblemStorageKey(problemKey);
  const res = await storageGet({ [key]: null });
  return res[key] || null;
}

export async function saveProblemState(problemKey, patch) {
  const key = getProblemStorageKey(problemKey);
  const existing = (await getProblemState(problemKey)) || {};
  const next = {
    ...existing,
    ...patch,
    updatedAt: Date.now()
  };
  await storageSet({ [key]: next });
  return next;
}
