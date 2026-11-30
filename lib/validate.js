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
 * Checks a config before saving. Returns the cleaned config (trimmed values,
 * normalized origins) plus blocking errors and non-blocking warnings.
 */
export function validateConfig(input) {
  const errors = [];
  const warnings = [];
  const originOwner = new Map(); // origin -> name of the first group that uses it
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
        if (owner !== undefined && owner !== name) {
          warnings.push(`${origin} is in both "${owner}" and "${name}". "${owner}" wins.`);
        } else {
          originOwner.set(origin, name);
        }
      }

      return { label, origin: origin ?? env.origin.trim(), short };
    });

    return { name, envs };
  });

  return { config: { groups, openInNewTab: coerced.openInNewTab }, errors, warnings };
}
