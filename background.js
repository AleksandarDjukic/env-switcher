import { loadConfig, onConfigChanged } from './lib/config.js';
import { findEnvByLabel, findGroup, labelKey, matchPattern, nextEnv, normalizeOrigin, rewriteUrl } from './lib/url.js';
import { openUrl } from './lib/navigate.js';

// MV3 service workers stop when idle, so nothing here keeps state in globals:
// every event reads the config from storage again.

// ---------------------------------------------------------------------------
// Keyboard shortcuts
// ---------------------------------------------------------------------------

const LABEL_COMMANDS = { 'open-local': 'Local', 'open-staging': 'Staging' };

chrome.commands.onCommand.addListener(async (command, tab) => {
  tab ??= (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
  if (!tab) return;

  const config = await loadConfig();
  const match = tab.url ? findGroup(config.groups, tab.url) : null;
  if (!match) return flashBadge(tab.id);

  const { group, current } = match;
  const target = command === 'toggle-env'
    ? nextEnv(group, current)
    : findEnvByLabel(group, LABEL_COMMANDS[command]);

  if (!target) return flashBadge(tab.id);
  if (target === current) return;
  await openUrl(tab, rewriteUrl(tab.url, target.origin), { newTab: config.openInNewTab });
});

// ---------------------------------------------------------------------------
// Context menu: "Open this page on X" and "Open link on X"
// ---------------------------------------------------------------------------

// Menus can't change per page without the `tabs` permission, so there is one item per
// environment label, shown only on pages/links whose host belongs to a group with that label.
async function buildMenus() {
  const config = await loadConfig();
  await new Promise(resolve => chrome.contextMenus.removeAll(resolve));

  const targets = new Map(); // label key -> { label, patterns }
  for (const group of config.groups) {
    for (const env of group.envs) {
      const key = labelKey(env.label);
      if (!key) continue;
      if (!targets.has(key)) targets.set(key, { label: env.label, patterns: new Set() });
      for (const other of group.envs) {
        const origin = other === env ? null : normalizeOrigin(other.origin);
        if (origin) targets.get(key).patterns.add(matchPattern(origin));
      }
    }
  }

  for (const [key, { label, patterns }] of targets) {
    if (patterns.size === 0) continue;
    const ignoreError = () => void chrome.runtime.lastError;
    chrome.contextMenus.create({
      id: `page:${key}`,
      title: `Open this page on ${label}`,
      contexts: ['page'],
      documentUrlPatterns: [...patterns],
    }, ignoreError);
    chrome.contextMenus.create({
      id: `link:${key}`,
      title: `Open link on ${label}`,
      contexts: ['link'],
      targetUrlPatterns: [...patterns],
    }, ignoreError);
  }
}

// Rebuilds run one after another, so a quick second save can't create duplicate ids.
let menuQueue = Promise.resolve();
function rebuildMenus() {
  menuQueue = menuQueue
    .then(buildMenus)
    .catch(error => console.error('Env Switcher: could not build context menus', error));
}

chrome.runtime.onInstalled.addListener(({ reason }) => {
  rebuildMenus();
  // Nothing works until the user adds environments, so show the settings on first install.
  if (reason === chrome.runtime.OnInstalledReason.INSTALL) chrome.runtime.openOptionsPage();
});
chrome.runtime.onStartup.addListener(rebuildMenus);
onConfigChanged(rebuildMenus);

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const id = String(info.menuItemId);
  const separator = id.indexOf(':');
  const kind = id.slice(0, separator);
  const key = id.slice(separator + 1);

  const sourceUrl = kind === 'link' ? info.linkUrl : (info.pageUrl ?? tab?.url);
  const config = await loadConfig();
  const match = sourceUrl ? findGroup(config.groups, sourceUrl) : null;
  const target = match ? findEnvByLabel(match.group, key) : null;

  // The menu filter ignores ports, so the link may still be outside the group.
  if (!target || target === match.current) return flashBadge(tab?.id);

  await openUrl(tab, rewriteUrl(sourceUrl, target.origin), {
    newTab: kind === 'link' || config.openInNewTab,
  });
});

// ---------------------------------------------------------------------------
// Feedback when there is nowhere to switch to
// ---------------------------------------------------------------------------

async function flashBadge(tabId) {
  if (tabId == null) return;
  await chrome.action.setBadgeBackgroundColor({ tabId, color: '#DC2626' });
  await chrome.action.setBadgeText({ tabId, text: '?' });
  setTimeout(() => chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {}), 1500);
}
