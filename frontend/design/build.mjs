// Turns design/*.json into the files each app needs.
//
//   npm run design           write them
//   npm run design -- --check   fail if any is missing or out of date (CI)
//
// Everything listed by `outputs()` is generated: edit the JSON, never the output.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { PNG } from 'pngjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(ROOT, path), 'utf8');
export const theme = JSON.parse(read('design/theme.json'));
export const structure = JSON.parse(read('design/structure.json'));
export const words = JSON.parse(read('design/words.json'));

const NOTE = 'Generated from design/ by `npm run design`. Do not edit.';
const entries = (group) => Object.entries(theme[group]).filter(([k]) => !k.startsWith('$'));
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

// ---- Web and iOS screens: one stylesheet of custom properties --------------
function css() {
  const colors = (mode) => entries('color').map(([k, v]) => `  --${k}: ${v[mode]};`).join('\n');
  const rest = ['font', 'text', 'space', 'radius', 'size', 'motion']
    .flatMap((g) => entries(g).map(([k, v]) => `  --${g}-${k}: ${v.value};`)).join('\n');
  return `/* ${NOTE} */
@custom-media --wide (min-width: ${theme.breakpoint.wide.value});

:root {
  color-scheme: light dark;
${colors('light')}
${rest}
}

@media (prefers-color-scheme: dark) {
  :root {
${colors('dark').replace(/^/gm, '  ')}
  }
}
`;
}

// ---- Design tools: the standard Design Tokens format, one file per theme ---
function designTokens(mode) {
  const out = { $description: NOTE, color: {} };
  for (const [k, v] of entries('color')) out.color[k] = { $type: 'color', $value: v[mode], $description: v.use };
  for (const g of ['text', 'space', 'radius', 'size']) {
    out[g] = {};
    for (const [k, v] of entries(g)) {
      out[g][k] = { $type: 'dimension', $value: `${parseFloat(v.value) * 16}px`, ...(v.use && { $description: v.use }) };
    }
  }
  return json(out);
}

// ---- Installable website ---------------------------------------------------
const manifest = () => json({
  name: structure.app.name,
  short_name: structure.app.shortName,
  description: structure.app.description,
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: theme.color.bg.light,
  theme_color: theme.color.bg.light,
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
});

// ---- iOS project -----------------------------------------------------------
const capacitor = () => json({
  appId: structure.app.id,
  appName: structure.app.name,
  webDir: 'dist',
  ios: { contentInset: 'never' },
  plugins: { Keyboard: { resize: 'native' } },
});

function colorset(name) {
  const component = (hex, i) => `0x${hex.slice(1 + i * 2, 3 + i * 2).toUpperCase()}`;
  const color = (hex) => ({
    'color-space': 'srgb',
    components: { alpha: '1.000', blue: component(hex, 2), green: component(hex, 1), red: component(hex, 0) },
  });
  return json({
    colors: [
      { color: color(theme.color[name].light), idiom: 'universal' },
      { appearances: [{ appearance: 'luminosity', value: 'dark' }], color: color(theme.color[name].dark), idiom: 'universal' },
    ],
    info: { author: 'xcode', version: 1 },
  });
}

const markPaths = () => read('design/icon/mark.svg').match(/<g[\s\S]*<\/g>/)[0];
const markSvg = (color) => `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 512 512">${markPaths().replaceAll('currentColor', color)}</svg>\n`;

// `rounded` leaves transparent corners for browsers. iOS wants a full square
// with no transparency and rounds it itself. `scale` keeps the mark inside the
// circle Android may crop to.
function iconSvg({ rounded = false, scale = 1 } = {}) {
  const { primary, 'on-primary': ink } = theme.color;
  const inset = (512 * (1 - scale)) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512"${rounded ? ' rx="96"' : ''} fill="${primary.light}"/><g transform="translate(${inset} ${inset}) scale(${scale})">${markPaths().replaceAll('currentColor', ink.light)}</g></svg>\n`;
}

function png(svg, size, { opaque = true } = {}) {
  const image = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render();
  const out = new PNG({ width: size, height: size });
  out.data = Buffer.from(image.pixels);
  return PNG.sync.write(out, { colorType: opaque ? 2 : 6 });
}

export function outputs() {
  const assets = 'ios/App/App/Assets.xcassets';
  const imageset = json({
    images: [
      { filename: 'mark.svg', idiom: 'universal' },
      { appearances: [{ appearance: 'luminosity', value: 'dark' }], filename: 'mark-dark.svg', idiom: 'universal' },
    ],
    info: { author: 'xcode', version: 1 },
    properties: { 'preserves-vector-representation': true },
  });
  return {
    'src/generated/theme.css': css(),
    'design/export/light.tokens.json': designTokens('light'),
    'design/export/dark.tokens.json': designTokens('dark'),
    'capacitor.config.json': capacitor(),
    'public/manifest.webmanifest': manifest(),
    'public/icon.svg': iconSvg({ rounded: true }),
    'public/icon-192.png': png(iconSvg({ rounded: true }), 192, { opaque: false }),
    'public/icon-512.png': png(iconSvg({ rounded: true }), 512, { opaque: false }),
    'public/icon-maskable-512.png': png(iconSvg({ scale: 0.8 }), 512),
    'public/apple-touch-icon.png': png(iconSvg(), 180),
    [`${assets}/AppIcon.appiconset/AppIcon-512@2x.png`]: png(iconSvg(), 1024),
    [`${assets}/Background.colorset/Contents.json`]: colorset('bg'),
    [`${assets}/Accent.colorset/Contents.json`]: colorset('primary'),
    [`${assets}/LaunchMark.imageset/Contents.json`]: imageset,
    [`${assets}/LaunchMark.imageset/mark.svg`]: markSvg(theme.color.primary.light),
    [`${assets}/LaunchMark.imageset/mark-dark.svg`]: markSvg(theme.color.primary.dark),
  };
}

// PNGs are compared by pixels: zlib versions compress the same picture differently.
function same(path, want) {
  let have;
  try { have = readFileSync(resolve(ROOT, path)); } catch { return false; }
  if (typeof want === 'string') return have.toString() === want;
  const [a, b] = [PNG.sync.read(have), PNG.sync.read(want)];
  return a.width === b.width && a.colorType === b.colorType && a.data.equals(b.data);
}

export const stale = () => Object.entries(outputs()).filter(([path, want]) => !same(path, want)).map(([path]) => path);

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const changed = stale();
  if (process.argv.includes('--check')) {
    if (changed.length) {
      console.error(`Out of date, run \`npm run design\`:\n  ${changed.join('\n  ')}`);
      process.exit(1);
    }
    console.log('Generated design files are up to date.');
  } else {
    const all = outputs();
    for (const path of changed) {
      mkdirSync(dirname(resolve(ROOT, path)), { recursive: true });
      writeFileSync(resolve(ROOT, path), all[path]);
      console.log(`wrote ${path}`);
    }
    if (!changed.length) console.log('Nothing to update.');
  }
}
