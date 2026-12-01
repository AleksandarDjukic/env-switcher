import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findEnvByLabel, findGroup, matchPattern, nextEnv, normalizeOrigin, rewriteUrl } from '../lib/url.js';
import { parseConfigJson, validateConfig } from '../lib/validate.js';
import { DEFAULT_CONFIG } from '../lib/config.js';

const STAGING = 'https://staging.example.com';
const LOCAL = 'http://localhost:3000';
const PATH = '/blog/2024/hello-world';
// Test fixture only: the extension itself ships with no environments.
const groups = [{
  name: 'Test app',
  envs: [
    { label: 'Local', origin: LOCAL, short: 'LOC' },
    { label: 'Staging', origin: STAGING, short: 'STG' },
  ],
}];

test('the extension ships with no environments', () => {
  assert.deepEqual(DEFAULT_CONFIG.groups, []);
});

test('staging → local keeps the path (example from the plan)', () => {
  assert.equal(rewriteUrl(STAGING + PATH, LOCAL), LOCAL + PATH);
});

test('local → staging keeps the path', () => {
  assert.equal(rewriteUrl(LOCAL + PATH, STAGING), STAGING + PATH);
});

test('keeps query and hash', () => {
  assert.equal(
    rewriteUrl(`${STAGING}${PATH}?query=1&b=2#notes`, LOCAL),
    `${LOCAL}${PATH}?query=1&b=2#notes`,
  );
});

test('root path', () => {
  assert.equal(rewriteUrl(`${STAGING}/`, LOCAL), `${LOCAL}/`);
  assert.equal(rewriteUrl(STAGING, LOCAL), `${LOCAL}/`);
});

test('target origin with trailing slash, path or uppercase is normalized', () => {
  assert.equal(rewriteUrl(STAGING + PATH, 'http://LOCALHOST:3000/'), LOCAL + PATH);
  assert.equal(rewriteUrl(STAGING + PATH, 'http://localhost:3000/ignored/path'), LOCAL + PATH);
});

test('invalid target origin throws', () => {
  assert.throws(() => rewriteUrl(STAGING + PATH, 'not a url'));
  assert.throws(() => rewriteUrl(STAGING + PATH, 'ftp://example.com'));
});

test('findGroup matches by exact origin, including the port', () => {
  const match = findGroup(groups, STAGING + PATH);
  assert.equal(match.group.name, 'Test app');
  assert.equal(match.current.label, 'Staging');

  assert.equal(findGroup(groups, `${LOCAL}/x`).current.label, 'Local');
  assert.equal(findGroup(groups, 'http://localhost:5173/x'), null);
});

test('findGroup tolerates a trailing slash in the config', () => {
  const withSlash = [{ name: 'G', envs: [{ label: 'Local', origin: 'http://localhost:3000/' }, { label: 'X', origin: 'https://x.dev' }] }];
  assert.equal(findGroup(withSlash, `${LOCAL}/a`).current.label, 'Local');
});

test('findGroup returns null for unknown or non-http URLs without throwing', () => {
  assert.equal(findGroup(groups, 'https://example.com/'), null);
  assert.equal(findGroup(groups, 'brave://settings'), null);
  assert.equal(findGroup(groups, 'chrome://extensions'), null);
  assert.equal(findGroup(groups, 'file:///Users/me/a.html'), null);
  assert.equal(findGroup(groups, ''), null);
  assert.equal(findGroup(groups, undefined), null);
});

test('nextEnv cycles through the group', () => {
  const group = { envs: [{ label: 'A' }, { label: 'B' }, { label: 'C' }] };
  assert.equal(nextEnv(group, group.envs[0]).label, 'B');
  assert.equal(nextEnv(group, group.envs[2]).label, 'A');
});

test('findEnvByLabel ignores case and whitespace', () => {
  assert.equal(findEnvByLabel(groups[0], ' staging ').origin, STAGING);
  assert.equal(findEnvByLabel(groups[0], 'prod'), null);
});

test('matchPattern drops the port', () => {
  assert.equal(matchPattern(LOCAL), 'http://localhost/*');
  assert.equal(matchPattern(STAGING), 'https://staging.example.com/*');
});

test('normalizeOrigin', () => {
  assert.equal(normalizeOrigin(' http://localhost:3000/ '), LOCAL);
  assert.equal(normalizeOrigin('localhost:3000'), null);
  assert.equal(normalizeOrigin('javascript:alert(1)'), null);
});

test('validateConfig accepts a normal config', () => {
  const { errors, warnings } = validateConfig({ groups });
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
});

test('validateConfig normalizes origins and trims values', () => {
  const { config, errors } = validateConfig({
    groups: [{ name: ' App ', envs: [
      { label: ' Local ', origin: 'http://localhost:3000/', short: ' LOC ' },
      { label: 'Prod', origin: 'https://app.example.com/some/path' },
    ] }],
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(config.groups[0], {
    name: 'App',
    envs: [
      { label: 'Local', origin: LOCAL, short: 'LOC' },
      { label: 'Prod', origin: 'https://app.example.com', short: '' },
    ],
  });
});

test('validateConfig reports blocking errors', () => {
  const { errors } = validateConfig({
    groups: [
      { name: '', envs: [{ label: 'Local', origin: 'localhost:3000' }] },
      { name: 'Dupes', envs: [
        { label: 'A', origin: LOCAL, short: 'TOOLONG' },
        { label: 'a', origin: 'http://localhost:3000/' },
      ] },
    ],
  });
  const text = errors.join('\n');
  assert.match(text, /name is required/);
  assert.match(text, /at least 2 environments/);
  assert.match(text, /valid http\(s\) URL/);
  assert.match(text, /at most 4 characters/);
  assert.match(text, /label "a" is used twice/);
  assert.match(text, /is used twice/);
});

test('validateConfig warns when an origin is in two groups', () => {
  const { errors, warnings } = validateConfig({
    groups: [
      { name: 'One', envs: [{ label: 'Local', origin: LOCAL }, { label: 'Staging', origin: STAGING }] },
      { name: 'Two', envs: [{ label: 'Local', origin: LOCAL }, { label: 'Prod', origin: 'https://prod.example.com' }] },
    ],
  });
  assert.deepEqual(errors, []);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /"One" wins/);
});

test('validateConfig accepts an empty config, so all groups can be removed', () => {
  assert.deepEqual(validateConfig({ groups: [] }).errors, []);
  assert.deepEqual(validateConfig(null).errors, []);
});

test('parseConfigJson reads a full export', () => {
  const parsed = parseConfigJson(JSON.stringify({ groups, openInNewTab: true }));
  assert.deepEqual(parsed.groups, groups);
  assert.equal(parsed.openInNewTab, true);
});

test('parseConfigJson accepts a list of groups or a single group', () => {
  assert.deepEqual(parseConfigJson(JSON.stringify(groups)).groups, groups);
  assert.deepEqual(parseConfigJson(JSON.stringify(groups[0])).groups, groups);
});

test('parseConfigJson leaves openInNewTab undefined when the JSON has none', () => {
  assert.equal(parseConfigJson(JSON.stringify({ groups })).openInNewTab, undefined);
});

test('parseConfigJson fills in missing fields as empty strings', () => {
  const { groups: [group] } = parseConfigJson('{"groups":[{"name":"A","envs":[{"origin":"http://localhost:3000"}]}]}');
  assert.deepEqual(group.envs[0], { label: '', origin: 'http://localhost:3000', short: '' });
});

test('parseConfigJson rejects invalid JSON and JSON without groups', () => {
  assert.throws(() => parseConfigJson('{ groups: [ }'), /isn't valid JSON/);
  assert.throws(() => parseConfigJson('{"foo": 1}'), /"groups" list/);
  assert.throws(() => parseConfigJson('42'), /"groups" list/);
  assert.throws(() => parseConfigJson('null'), /"groups" list/);
});

test('validateConfig warns when the same group is added twice', () => {
  const { errors, warnings } = validateConfig({ groups: [groups[0], groups[0]] });
  assert.deepEqual(errors, []);
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /two groups named "Test app"/);
});

test('an origin repeated inside one group is an error, not also a warning', () => {
  const { errors, warnings } = validateConfig({
    groups: [{ name: 'A', envs: [{ label: 'Local', origin: LOCAL }, { label: 'Again', origin: LOCAL }] }],
  });
  assert.equal(errors.length, 1);
  assert.deepEqual(warnings, []);
});
