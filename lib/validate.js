import { labelKey, normalizeOrigin } from './url.js';

const MAX_SHORT_LENGTH = 4;

/** Forces any parsed JSON into the config shape, with every field a string or boolean. */
export function coerceConfig(input) {
  const groups = Array.isArray(input?.groups) ? input.groups : [];
  return {
    groups: groups.map(group => ({
      name: String(group?.name ?? ''),
      envs: (Array.isArray(group?.envs) ? group.envs : []).map(env => ({
        label: String(env?.label ?? ''),
        origin: String(env?.origin ?? ''),
        short: String(env?.short ?? ''),
      })),
    })),
    openInNewTab: Boolean(input?.openInNewTab),
  };
}

/**
 * Reads settings from pasted or imported JSON. Accepts a full export
 * ({ "groups": [...] }), a bare list of groups, or a single group
 * ({ "name": ..., "envs": [...] }). openInNewTab is undefined when the JSON
 * doesn't set it, so the caller can keep the current value.
 */
export function parseConfigJson(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`this isn't valid JSON (${error.message}).`);
  }
  if (Array.isArray(data)) data = { groups: data };
  else if (Array.isArray(data?.envs)) data = { groups: [data] };
  if (!Array.isArray(data?.groups)) throw new Error('expected a "groups" list.');

  return {
    groups: coerceConfig(data).groups,
    openInNewTab: typeof data.openInNewTab === 'boolean' ? data.openInNewTab : undefined,
  };
}

/**
 * Checks a config before saving. Returns the cleaned config (trimmed values,
 * normalized origins) plus blocking errors and non-blocking warnings.
 */
export function validateConfig(input) {
  const errors = [];
  const warnings = [];
  const originOwner = new Map(); // origin -> { gi, name } of the first group that uses it
  const coerced = coerceConfig(input);

  const groups = coerced.groups.map((group, gi) => {
    const name = group.name.trim();
    const where = name ? `Group "${name}"` : `Group #${gi + 1}`;
    if (!name) errors.push(`${where}: name is required.`);
    if (group.envs.length < 2) errors.push(`${where}: needs at least 2 environments to switch between.`);

    const labels = new Set();
    const origins = new Set();

    const envs = group.envs.map((env, ei) => {
      const label = env.label.trim();
      const short = env.short.trim();
      const origin = normalizeOrigin(env.origin);
      const envWhere = `${where}, environment ${label ? `"${label}"` : `#${ei + 1}`}`;

      if (!label) errors.push(`${envWhere}: label is required.`);
      if (!origin) errors.push(`${envWhere}: origin must be a valid http(s) URL, e.g. http://localhost:3000.`);
      if (short.length > MAX_SHORT_LENGTH) errors.push(`${envWhere}: tag can have at most ${MAX_SHORT_LENGTH} characters.`);

      const key = labelKey(label);
      if (key && labels.has(key)) errors.push(`${where}: label "${label}" is used twice.`);
      labels.add(key);

      if (origin) {
        if (origins.has(origin)) errors.push(`${where}: ${origin} is used twice.`);
        origins.add(origin);
        const owner = originOwner.get(origin);
        if (!owner) {
          originOwner.set(origin, { gi, name });
        } else if (owner.gi !== gi) {
          warnings.push(owner.name === name
            ? `${origin} is in two groups named "${name}". The first one wins.`
            : `${origin} is in both "${owner.name}" and "${name}". "${owner.name}" wins.`);
        }
      }

      return { label, origin: origin ?? env.origin.trim(), short };
    });

    return { name, envs };
  });

  return { config: { groups, openInNewTab: coerced.openInNewTab }, errors, warnings };
}
