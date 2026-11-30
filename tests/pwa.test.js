// Static checks on the PWA wiring: cached asset list, versions, relative URLs, icons.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VERSION } from '../js/version.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

function walk(dir) {
  const out = [];
  for (const name of readdirSync(join(ROOT, dir))) {
    const p = join(dir, name);
    if (statSync(join(ROOT, p)).isDirectory()) out.push(...walk(p));
    else out.push(p.split(sep).join('/'));
  }
  return out;
}

const sw = read('sw.js');
const assets = [...sw.matchAll(/'(\.\/[^']*)'/g)].map((m) => m[1]);

test('service worker caches every app file', () => {
  const files = [...walk('js'), ...walk('css'), ...walk('icons'), 'index.html', 'manifest.webmanifest'].map((f) => `./${f}`);
  for (const f of files) assert.ok(assets.includes(f), `sw.js ASSETS is missing ${f}`);
  for (const a of assets) if (a !== './') assert.ok(existsSync(join(ROOT, a)), `sw.js lists a missing file: ${a}`);
});

test('sw.js VERSION matches js/version.js', () => {
  const m = /const VERSION = '([^']+)'/.exec(sw);
  assert.equal(m[1], VERSION);
});

test('manifest uses relative URLs and standalone display', () => {
  const man = JSON.parse(read('manifest.webmanifest'));
  assert.equal(man.display, 'standalone');
  assert.equal(man.start_url, './');
  assert.equal(man.scope, './');
  for (const i of man.icons) assert.ok(!i.src.startsWith('/'), i.src);
  const sizes = man.icons.map((i) => i.sizes);
  assert.ok(sizes.includes('192x192') && sizes.includes('512x512'));
});

test('index.html: relative asset links, iOS meta tags', () => {
  const html = read('index.html');
  for (const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) assert.ok(!m[1].startsWith('/') && !/^https?:/.test(m[1]), `absolute URL: ${m[1]}`);
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /apple-mobile-web-app-capable/);
  assert.match(html, /apple-mobile-web-app-title/);
  assert.match(html, /apple-touch-icon[^>]+icons\/icon-180\.png/);
});

test('service worker is registered with a relative path', () => {
  const reg = read('js/ui/sw-register.js');
  assert.match(reg, /register\('\.\/sw\.js'/);
});

test('no network calls besides loading the app', () => {
  for (const f of walk('js')) {
    const src = read(f);
    assert.ok(!/\bfetch\(/.test(src), `${f} calls fetch`);
    assert.ok(!/XMLHttpRequest|sendBeacon|WebSocket/.test(src), `${f} uses the network`);
    assert.ok(!/https?:\/\//.test(src), `${f} references an external URL`);
  }
});

test('today never comes from toISOString in app code', () => {
  for (const f of walk('js')) {
    const src = read(f);
    assert.ok(!/toISOString\(\)\.(slice|substring|split)/.test(src), `${f} derives a date from toISOString`);
  }
});

test('icons are PNGs of the right sizes', () => {
  for (const [name, size] of [['icon-180.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
    const buf = readFileSync(join(ROOT, 'icons', name));
    assert.equal(buf.toString('latin1', 1, 4), 'PNG');
    assert.equal(buf.readUInt32BE(16), size, `${name} width`);
    assert.equal(buf.readUInt32BE(20), size, `${name} height`);
  }
});

test('CSS: iOS polish rules present', () => {
  const css = read('css/app.css');
  assert.match(css, /100dvh/);
  assert.ok(!/100vh/.test(css), 'use 100dvh, not 100vh');
  assert.match(css, /safe-area-inset-bottom/);
  assert.match(css, /touch-action:\s*manipulation/);
  assert.match(css, /user-select:\s*none/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /prefers-color-scheme:\s*dark/);
  // every font-size on form controls >= 16px
  const inputRule = /input\[type='text'\][^{]*\{([^}]*)\}/.exec(css)[1];
  const px = Number(/font-size:\s*(\d+)px/.exec(inputRule)[1]);
  assert.ok(px >= 16);
});

test('UI code uses fill() instead of native replaceChildren (which renders null as text)', () => {
  for (const f of walk('js/ui').concat(['js/app.js'])) {
    if (f.endsWith('dom.js')) continue;
    assert.ok(!/\.replaceChildren\(/.test(read(f)), `${f} uses replaceChildren`);
  }
});

test('every JS file parses (UI files are not imported by other tests)', async () => {
  const { spawnSync } = await import('node:child_process');
  for (const f of [...walk('js'), 'sw.js', ...walk('scripts')]) {
    const r = spawnSync(process.execPath, ['--check', join(ROOT, f)], { encoding: 'utf8' });
    assert.equal(r.status, 0, `${f} has a syntax error:\n${r.stderr}`);
  }
});
