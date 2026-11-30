// Pure URL helpers. No chrome.* APIs here, so they can be unit tested in Node.

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

/** Normalized origin ("https://host[:port]"), or null if the value isn't a valid http(s) URL. */
export function normalizeOrigin(value) {
  try {
    const url = new URL(String(value ?? '').trim());
    return ALLOWED_PROTOCOLS.has(url.protocol) ? url.origin : null;
  } catch {
    return null;
  }
}

/** Swaps the origin of `currentUrl` for `targetOrigin`, keeping path, query and hash. */
export function rewriteUrl(currentUrl, targetOrigin) {
  const src = new URL(currentUrl);
  const origin = normalizeOrigin(targetOrigin);
  if (!origin) throw new Error(`Invalid target origin: ${targetOrigin}`);
  return origin + src.pathname + src.search + src.hash;
}

/** The group the URL belongs to and its matching environment, or null. First group wins. */
export function findGroup(groups, url) {
  const origin = normalizeOrigin(url);
  if (!origin) return null;
  for (const group of groups ?? []) {
    const current = group.envs?.find(env => normalizeOrigin(env.origin) === origin);
    if (current) return { group, current };
  }
  return null;
}

/** The environment after `current` in its group, wrapping around to the first one. */
export function nextEnv(group, current) {
  const index = group.envs.indexOf(current);
  return group.envs[(index + 1) % group.envs.length];
}

/** Case- and whitespace-insensitive key for comparing environment labels. */
export function labelKey(label) {
  return String(label ?? '').trim().toLowerCase();
}

export function findEnvByLabel(group, label) {
  const key = labelKey(label);
  return group.envs.find(env => labelKey(env.label) === key) ?? null;
}

/**
 * Match pattern for context menu filters. The port is left out on purpose: a pattern
 * without a port matches every port, and the exact origin is checked again on click.
 */
export function matchPattern(origin) {
  const url = new URL(origin);
  return `${url.protocol}//${url.hostname}/*`;
}
