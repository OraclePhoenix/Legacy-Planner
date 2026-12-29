// Keeps the web and iOS apps on one theme, one set of words and one structure.
// Each failure says which file to change.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { parse } from '@babel/parser';
import { ROOT, stale, structure, theme, words } from '../design/build.mjs';

const read = (path) => readFileSync(resolve(ROOT, path), 'utf8');
const files = (dir, ext) => readdirSync(resolve(ROOT, dir), { recursive: true }).filter((f) => ext.test(f)).map((f) => join(dir, f));
const sources = files('src', /\.jsx?$/).map((path) => ({ path, code: read(path) }));
const css = read('src/styles.css');

function walk(node, visit) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach((n) => walk(n, visit)); return; }
  if (node.type) visit(node);
  for (const [key, value] of Object.entries(node)) if (key !== 'loc') walk(value, visit);
}
const trees = sources.map(({ path, code }) => ({ path, tree: parse(code, { sourceType: 'module', plugins: ['jsx'] }).program }));

// ---- Theme -----------------------------------------------------------------
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('every color has a light value, a dark value and a purpose', () => {
  for (const [name, c] of Object.entries(theme.color)) {
    for (const mode of ['light', 'dark']) assert.match(c[mode] ?? '', /^#[0-9a-f]{6}([0-9a-f]{2})?$/, `theme.json color.${name}.${mode}`);
    assert.ok(c.use, `theme.json color.${name} needs a "use"`);
  }
});

test('text and outlines stay readable in both themes', () => {
  for (const [pair, min] of Object.entries(theme.contrast)) {
    if (pair.startsWith('$')) continue;
    const [front, back] = pair.split(' on ');
    for (const mode of ['light', 'dark']) {
      const ratio = contrast(theme.color[front][mode], theme.color[back][mode]);
      assert.ok(ratio >= min, `${pair} is ${ratio.toFixed(2)}:1 in ${mode}, needs ${min}:1`);
    }
  }
});

test('styles use theme values, not raw colors or font sizes', () => {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.deepEqual(rules.match(/#[0-9a-f]{3,8}\b|\b(rgb|hsl|oklch)a?\(/gi) ?? [], [], 'raw colors in styles.css');
  const sizes = [...rules.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1]).filter((v) => !/^var\(--text-/.test(v));
  // 16px is the size below which iOS zooms into a field; it is a limit, not a design choice.
  assert.deepEqual(sizes, ['max(16px, 1rem)'], 'raw font sizes in styles.css');
  for (const { path, code } of sources) assert.doesNotMatch(code, /['"`]#[0-9a-f]{3,8}['"`]/i, `raw color in ${path}`);
});

test('every theme value used exists, and none is left over', () => {
  const defined = new Set([...read('src/generated/theme.css').matchAll(/^\s*--([\w-]+):/gm)].map((m) => m[1]));
  const used = new Set([...css.matchAll(/var\(--([\w-]+)/g)].map((m) => m[1]));
  assert.deepEqual([...used].filter((v) => !defined.has(v)), [], 'used in styles.css but not in theme.json');
  assert.deepEqual([...defined].filter((v) => !used.has(v)), [], 'in theme.json but never used');
});

// ---- Words -----------------------------------------------------------------
const flat = (node, at = '') => Object.entries(node).filter(([k]) => !k.startsWith('$'))
  .flatMap(([k, v]) => (typeof v === 'string' ? [[at + k, v]] : flat(v, `${at}${k}.`)));
const allWords = flat(words);
const keys = new Set(allWords.map(([k]) => k));
const known = (key) => keys.has(key) || (keys.has(`${key}_one`) && keys.has(`${key}_other`));

test('no screen has its own wording: it all comes from words.json', () => {
  const shown = new Set(['label', 'title', 'placeholder', 'alt', 'hint', 'intro', 'empty', 'aria-label', 'submitLabel']);
  const found = [];
  for (const { path, tree } of trees) {
    walk(tree, (n) => {
      if (n.type === 'JSXText' && /\p{L}{2,}/u.test(n.value)) found.push(`${path}: ${n.value.trim()}`);
      if (n.type === 'JSXAttribute' && shown.has(n.name.name) && n.value?.type === 'StringLiteral' && /\p{L}{2,}/u.test(n.value.value)) {
        found.push(`${path}: ${n.name.name}="${n.value.value}"`);
      }
    });
  }
  assert.deepEqual(found, []);
});

test('every phrase asked for exists, and none is left over', () => {
  const missing = [];
  const seen = new Set();
  const patterns = [];
  const note = (path, value) => {
    if (known(value)) seen.add(value);
    else if (allWords.some(([k]) => k.startsWith(`${value}.`))) patterns.push(new RegExp(`^${value.replaceAll('.', '\\.')}\\.`));
    else missing.push(`${path}: ${value}`);
  };
  for (const { path, tree } of trees) {
    walk(tree, (n) => {
      // Any quoted text shaped like "group.name" whose group exists is a phrase key.
      if (n.type === 'StringLiteral' && !n.value.endsWith('.csv') && /^[a-zA-Z]+(\.\w+)+$/.test(n.value) && Object.hasOwn(words, n.value.split('.')[0])) note(path, n.value);
      if (n.type === 'TemplateLiteral' && n.expressions.length) {
        const raw = n.quasis.map((q) => q.value.raw);
        if (!/^[a-zA-Z]+\.$/.test(raw[0].match(/^[a-zA-Z]+\./)?.[0] ?? '') || !Object.hasOwn(words, raw[0].split('.')[0]) || /[\s/:]/.test(raw.join(''))) return;
        const pattern = new RegExp(`^${raw.map((q) => q.replaceAll('.', '\\.')).join('[^.]+')}(_one|_other)?$`);
        if (![...keys].some((k) => pattern.test(k))) missing.push(`${path}: ${raw.join('…')}`);
        patterns.push(pattern);
      }
    });
  }
  assert.deepEqual(missing, [], 'used on a screen but not in words.json');
  const unused = [...keys].filter((k) => !seen.has(k.replace(/_(one|other)$/, '')) && !seen.has(k) && !patterns.some((p) => p.test(k)));
  assert.deepEqual(unused, [], 'in words.json but never shown');
});

test('singular and plural phrases come in pairs', () => {
  for (const k of keys) {
    const other = k.endsWith('_one') ? k.replace(/_one$/, '_other') : k.endsWith('_other') ? k.replace(/_other$/, '_one') : k;
    assert.ok(keys.has(other), `words.json needs ${other}`);
  }
});

test('the activity log has a plain name for everything the server records', () => {
  const server = resolve(ROOT, '../backend/src');
  const code = readdirSync(server, { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(server, f), 'utf8')).join('\n');
  const actions = [...code.matchAll(/action: '([\w.]+)'/g)].map((m) => m[1]);
  // These are put together from a status or a kind in the server code.
  actions.push(...['awaiting_admin', 'awaiting_trustee', 'scheduled', 'sent', 'failed', 'admin_confirmed', 'trustee_confirmed'].map((s) => `activation.${s}`), 'trustee.accepted', 'trustee.declined');
  assert.deepEqual([...new Set(actions)].filter((a) => !words.activity.events[a]), [], 'add to words.json activity.events');
  const reasons = [...code.matchAll(/'((?:user|cancelled|withdrawn|rejected)_[a-z_]+)'/g)].map((m) => m[1]).filter((r) => /^(user_(active|signed_in|checked_in)|cancelled_by|withdrawn_by|rejected_by)/.test(r));
  assert.deepEqual([...new Set(reasons)].filter((r) => !words.send.reason[r]), [], 'add to words.json send.reason');
});

// ---- Structure -------------------------------------------------------------
test('every screen has a section, a name and a page', () => {
  const placed = structure.sections.flatMap((s) => s.screens);
  assert.deepEqual([...placed].sort(), Object.keys(structure.screens).sort(), 'structure.json: each screen belongs to exactly one section');
  const app = read('src/App.jsx').match(/const PAGES = \{([\s\S]*?)\}/)[1];
  for (const [id, s] of Object.entries(structure.screens)) {
    assert.ok(words.screens[id], `words.json needs screens.${id}`);
    assert.match(s.path, /^\/[a-z-]*$/);
    assert.match(app, new RegExp(`\\b${id}:`), `App.jsx PAGES needs ${id}`);
  }
  assert.equal(new Set(Object.values(structure.screens).map((s) => s.path)).size, placed.length, 'two screens share a path');
  const icons = read('src/components/icons.jsx').match(/ICONS = \{([^}]*)\}/)[1];
  for (const s of structure.sections) {
    assert.ok(words.sections[s.id], `words.json needs sections.${s.id}`);
    assert.match(icons, new RegExp(`(^|[\\s'])${s.icon}'?:`), `icons.jsx needs ${s.icon}`);
    assert.equal(structure.screens[s.screens[0]].role, undefined, `the first screen of ${s.id} must be open to everyone`);
  }
});

test('the iOS tab bar keeps to five sections', () => assert.ok(structure.sections.length <= 5));

// ---- Both apps -------------------------------------------------------------
test('generated files match the design files', () => assert.deepEqual(stale(), [], 'run: npm run design'));

test('the iOS project has the same name and id', () => {
  const ids = [...read('ios/App/App.xcodeproj/project.pbxproj').matchAll(/PRODUCT_BUNDLE_IDENTIFIER = "?([^";]+)"?;/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(ids)].sort(), [structure.app.id, `${structure.app.id}.uitests`]);
  assert.match(read('ios/App/App/Info.plist'), new RegExp(`<key>CFBundleDisplayName</key>\\s*<string>${structure.app.name}</string>`));
});

test('the iOS project links the installed Capacitor plugins', () => {
  const manifest = read('ios/App/CapApp-SPM/Package.swift');
  const { dependencies } = JSON.parse(read('package.json'));
  for (const name of Object.keys(dependencies).filter((d) => d.startsWith('@capacitor/') && !/\/(core|ios)$/.test(d))) {
    assert.ok(manifest.includes(`node_modules/${name}"`), `run: npm run ios:sync (${name})`);
  }
  assert.ok(existsSync(resolve(ROOT, 'ios/App/App/PrivacyInfo.xcprivacy')));
});

test('only platform.js knows which app it is running in', () => {
  for (const { path, code } of sources) {
    if (path === 'src/platform.js') continue;
    assert.doesNotMatch(code, /@capacitor\/|isNative|localStorage/, `${path}: move this into src/platform.js`);
  }
});

// ---- iOS -------------------------------------------------------------------
test('every Capacitor package is on the same major version', () => {
  const { dependencies, devDependencies } = JSON.parse(read('package.json'));
  const all = Object.entries({ ...dependencies, ...devDependencies }).filter(([name]) => name.startsWith('@capacitor/'));
  const major = (range) => range.match(/\d+/)[0];
  const expected = major(dependencies['@capacitor/core']);
  for (const [name, range] of all) {
    assert.equal(major(range), expected, `package.json: ${name} is ${range}, but @capacitor/core is on ${expected}. The iOS app can't build with a mix.`);
  }
});
