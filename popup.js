import { loadConfig } from './lib/config.js';
import { findGroup, normalizeOrigin, rewriteUrl } from './lib/url.js';
import { openUrl } from './lib/navigate.js';
import { el } from './lib/dom.js';

const app = document.getElementById('app');
const IS_MAC = /Mac/i.test(navigator.userAgent);

async function main() {
  const [[tab], config] = await Promise.all([
    chrome.tabs.query({ active: true, currentWindow: true }),
    loadConfig(),
  ]);

  const match = tab?.url ? findGroup(config.groups, tab.url) : null;
  if (match) renderGroup(tab, config, match);
  else if (config.groups.length === 0) renderNotSetUp();
  else renderEmpty(tab);
}

function renderGroup(tab, config, { group, current }) {
  const page = new URL(tab.url);

  const go = async (env, event) => {
    const newTab = config.openInNewTab || event.metaKey || event.ctrlKey || event.button === 1;
    await openUrl(tab, rewriteUrl(tab.url, env.origin), { newTab });
    window.close();
  };

  const rows = group.envs.map((env, index) => {
    const isCurrent = env === current;
    return el('li', {},
      el('button', {
        class: 'env',
        disabled: isCurrent,
        title: isCurrent ? 'You are here' : rewriteUrl(tab.url, env.origin),
        onclick: event => go(env, event),
        onauxclick: event => { if (event.button === 1) go(env, event); },
      },
        el('span', { class: 'key' }, index < 9 ? String(index + 1) : ''),
        el('span', { class: 'label' }, env.label),
        el('span', { class: 'host' }, new URL(env.origin).host),
        isCurrent ? el('span', { class: 'note' }, 'current') : null,
      ),
    );
  });

  // Number keys pick an environment, so the popup works without the mouse.
  document.addEventListener('keydown', event => {
    if (!/^[1-9]$/.test(event.key)) return;
    const env = group.envs[Number(event.key) - 1];
    if (env && env !== current) go(env, event);
  });

  app.replaceChildren(
    el('div', { class: 'head' },
      el('span', { class: 'group-name' }, group.name),
      el('span', { class: 'tag', title: current.label }, current.short || current.label),
    ),
    el('div', { class: 'path', title: page.pathname + page.search + page.hash },
      page.pathname + page.search + page.hash),
    el('ul', { class: 'envs' }, rows),
    footer(`${IS_MAC ? '⌘' : 'Ctrl'}-click: new tab`),
  );

  app.querySelector('.env:not(:disabled)')?.focus();
}

function renderEmpty(tab) {
  const origin = normalizeOrigin(tab?.url);
  const host = origin ? new URL(origin).host : null;

  app.replaceChildren(
    el('p', { class: 'empty-title' },
      host ? `${host} isn't in any environment group.` : "This page can't be switched."),
    el('p', { class: 'empty-hint' },
      host ? 'Add it as an environment in the settings.' : 'Only http and https pages are supported.'),
    footer(),
  );
}

function renderNotSetUp() {
  app.replaceChildren(
    el('p', { class: 'empty-title' }, 'No environments set up yet.'),
    el('p', { class: 'empty-hint' }, 'Open Settings and add a group with the URLs of your environments.'),
    footer(),
  );
}

function footer(hint = '') {
  return el('div', { class: 'foot' },
    el('span', {}, hint),
    el('button', { class: 'link', onclick: () => chrome.runtime.openOptionsPage() }, 'Settings'),
  );
}

main().catch(error => {
  console.error(error);
  app.replaceChildren(el('p', { class: 'empty-title' }, `Something went wrong: ${error.message}`));
});
