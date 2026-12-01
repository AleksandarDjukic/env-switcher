import { DEFAULT_CONFIG, loadConfig, onConfigChanged, saveConfig } from './lib/config.js';
import { coerceConfig, parseConfigJson, validateConfig } from './lib/validate.js';
import { el } from './lib/dom.js';

const $ = id => document.getElementById(id);
const groupsRoot = $('groups');
const statusBox = $('status');
const newTabBox = $('open-in-new-tab');

let state;       // working copy of the config, edited in place by the form
let dirty = false;

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function render() {
  newTabBox.checked = state.openInNewTab;
  groupsRoot.replaceChildren(...(state.groups.length
    ? state.groups.map(renderGroup)
    : [el('p', { class: 'hint' }, 'No groups yet. Click "Add group" and enter the URLs of your environments, e.g. your local and staging origins.')]));
}

function renderGroup(group, gi) {
  return el('div', { class: 'group' },
    el('div', { class: 'group-head' },
      el('input', {
        class: 'input group-name',
        value: group.name,
        placeholder: 'Group name',
        'aria-label': 'Group name',
        oninput: event => { group.name = event.target.value; markDirty(); },
      }),
      el('button', {
        class: 'btn ghost danger',
        type: 'button',
        onclick: () => {
          if (!confirm(`Remove the group "${group.name || 'unnamed'}"?`)) return;
          state.groups.splice(gi, 1);
          change();
        },
      }, 'Remove group'),
    ),
    el('div', { class: 'env-grid' },
      el('span', { class: 'col-head' }, 'Label'),
      el('span', { class: 'col-head' }, 'Origin'),
      el('span', { class: 'col-head' }, 'Tag'),
      el('span', { class: 'col-head' }),
      group.envs.map((env, ei) => renderEnv(group, env, ei)),
    ),
    el('button', {
      class: 'btn ghost',
      type: 'button',
      onclick: () => {
        group.envs.push({ label: '', origin: '', short: '' });
        change();
        focusLast(`.group:nth-child(${gi + 1}) .env-label`);
      },
    }, '+ Add environment'),
  );
}

function renderEnv(group, env, ei) {
  const field = (key, props) => el('input', {
    value: env[key],
    oninput: event => { env[key] = event.target.value; markDirty(); },
    ...props,
  });
  return [
    field('label', { class: 'input env-label', placeholder: 'Local', 'aria-label': 'Label' }),
    field('origin', { class: 'input mono origin', placeholder: 'http://localhost:3000', 'aria-label': 'Origin', spellcheck: 'false' }),
    field('short', { class: 'input mono', placeholder: 'LOC', maxlength: '4', 'aria-label': 'Tag' }),
    el('div', { class: 'env-actions' },
      el('button', {
        class: 'btn ghost danger icon-btn', type: 'button', title: 'Remove', 'aria-label': 'Remove environment',
        onclick: () => { group.envs.splice(ei, 1); change(); },
      }, '✕'),
    ),
  ];
}

async function renderShortcuts() {
  const commands = await chrome.commands.getAll();
  $('shortcuts').replaceChildren(...commands.map(command => el('li', {},
    // Chrome returns no description for the built-in popup command.
    el('span', {}, command.name === '_execute_action' ? 'Open the popup' : command.description || command.name),
    command.shortcut ? el('kbd', {}, command.shortcut) : el('span', { class: 'unset' }, 'not set'),
  )));
}

// ---------------------------------------------------------------------------
// State & status
// ---------------------------------------------------------------------------

function markDirty() {
  dirty = true;
  showStatus('Unsaved changes.', 'info');
}

/** For structural edits (add, remove) that need a re-render. */
function change() {
  markDirty();
  render();
}

function focusLast(selector) {
  const inputs = groupsRoot.querySelectorAll(selector);
  inputs[inputs.length - 1]?.focus();
}

function showStatus(message, kind) {
  statusBox.className = `status ${kind}`;
  if (Array.isArray(message)) {
    const [title, ...items] = message;
    statusBox.replaceChildren(el('div', {}, title), el('ul', {}, items.map(item => el('li', {}, item))));
  } else {
    statusBox.replaceChildren(message);
  }
}

async function save() {
  const { config, errors, warnings } = validateConfig(state);
  if (errors.length) return showStatus(['Not saved. Fix these first:', ...errors], 'error');

  await saveConfig(config);
  state = structuredClone(config);
  dirty = false;
  render();
  if (warnings.length) showStatus(['Saved, with warnings:', ...warnings], 'warn');
  else showStatus('Saved.', 'ok');
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

$('add-group').addEventListener('click', () => {
  state.groups.push({ name: '', envs: [{ label: '', origin: '', short: '' }, { label: '', origin: '', short: '' }] });
  change();
  focusLast('.group-name');
});

newTabBox.addEventListener('change', () => {
  state.openInNewTab = newTabBox.checked;
  markDirty();
});

$('save').addEventListener('click', save);

document.addEventListener('keydown', event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
    event.preventDefault();
    save();
  }
});

$('edit-shortcuts').addEventListener('click', () => {
  chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
});
// Shortcuts are edited on another page; refresh the list when the user comes back.
window.addEventListener('focus', renderShortcuts);

const configJson = () => JSON.stringify(state, null, 2) + '\n';

/**
 * Loads settings from JSON text into the form. "replace" swaps out all groups
 * (and the new-tab setting, if the JSON has one); "add" appends the groups.
 * Returns false when the text can't be read.
 */
function loadJson(text, mode) {
  let imported;
  try {
    imported = parseConfigJson(text);
  } catch (error) {
    showStatus(`Import failed: ${error.message}`, 'error');
    return false;
  }

  if (mode === 'replace') {
    state.groups = imported.groups;
    if (imported.openInNewTab !== undefined) state.openInNewTab = imported.openInNewTab;
  } else {
    state.groups.push(...imported.groups);
  }
  dirty = true;
  render();

  const count = imported.groups.length;
  const done = `${mode === 'replace' ? 'Loaded' : 'Added'} ${count} group${count === 1 ? '' : 's'}.`;
  const { errors, warnings } = validateConfig(state);
  if (errors.length) showStatus([`${done} Fix these before saving:`, ...errors], 'error');
  else if (warnings.length) showStatus([`${done} Review and click Save. Warnings:`, ...warnings], 'warn');
  else showStatus(`${done} Review and click Save.`, 'info');
  return true;
}

$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(configJson());
    showStatus(dirty
      ? 'Copied, including unsaved changes.'
      : 'Copied. Send it to a teammate, who adds it with Paste JSON.', 'ok');
  } catch (error) {
    showStatus(`Couldn't copy: ${error.message}`, 'error');
  }
});

const pastePanel = $('paste-panel');
const pasteText = $('paste-text');

function closePaste() {
  pastePanel.hidden = true;
  pasteText.value = '';
}

function applyPaste(mode) {
  if (!pasteText.value.trim()) {
    showStatus('Paste the JSON into the box first.', 'error');
    pasteText.focus();
    return;
  }
  if (mode === 'replace' && state.groups.length
    && !confirm('Replace all groups in the form with the pasted ones?')) return;
  if (loadJson(pasteText.value, mode)) closePaste();
}

$('paste').addEventListener('click', () => {
  pastePanel.hidden = false;
  pasteText.focus();
});
$('paste-add').addEventListener('click', () => applyPaste('add'));
$('paste-replace').addEventListener('click', () => applyPaste('replace'));
$('paste-cancel').addEventListener('click', closePaste);
pasteText.addEventListener('keydown', event => {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') applyPaste('add');
  if (event.key === 'Escape') closePaste();
});

$('export').addEventListener('click', () => {
  const blob = new Blob([configJson()], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  el('a', { href: url, download: 'env-switcher-config.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

$('import').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', async event => {
  const [file] = event.target.files;
  event.target.value = '';
  if (file) loadJson(await file.text(), 'replace');
});

$('reset').addEventListener('click', () => {
  if (!confirm('Remove all groups from the form? Nothing is stored until you click Save.')) return;
  state = structuredClone(DEFAULT_CONFIG);
  change();
});

window.addEventListener('beforeunload', event => {
  if (!dirty) return;
  event.preventDefault();
  event.returnValue = '';
});

// Settings can change elsewhere (another window, or sync from another device).
onConfigChanged(config => {
  if (dirty) return;
  state = coerceConfig(config);
  render();
});

state = coerceConfig(await loadConfig());
render();
renderShortcuts();
