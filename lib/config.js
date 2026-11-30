// Starts empty on purpose: the user adds their own environments in Settings.
export const DEFAULT_CONFIG = {
  groups: [],
  openInNewTab: false,
};

const KEY = 'config';

const defaults = () => structuredClone(DEFAULT_CONFIG);

export async function loadConfig() {
  const stored = await chrome.storage.sync.get(KEY);
  return stored[KEY] ?? defaults();
}

export function saveConfig(config) {
  return chrome.storage.sync.set({ [KEY]: config });
}

export function onConfigChanged(callback) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && KEY in changes) callback(changes[KEY].newValue ?? defaults());
  });
}
