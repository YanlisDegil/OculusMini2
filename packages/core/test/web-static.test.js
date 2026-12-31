import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const WEB = join(ROOT, 'apps/web');
const read = (p) => readFileSync(join(WEB, p), 'utf8');

test('web: OM-005 — innerHTML hiç kullanılmaz, inline handler yok', () => {
  for (const f of ['app.js', 'src/adapters.js']) {
    assert.doesNotMatch(read(f), /\.innerHTML\s*\+?=/, `${f} içinde innerHTML ataması olmamalı`);
    assert.doesNotMatch(read(f), /insertAdjacentHTML/, `${f} içinde insertAdjacentHTML olmamalı`);
  }
  const html = read('index.html');
  assert.doesNotMatch(html, /\son(click|load|error|change|submit)\s*=/i, 'inline olay yöneticisi olmamalı');
  assert.match(html, /lang="tr"/);
  assert.match(html, /aria-live="polite"/, 'ekran okuyucu canlı bölgesi olmalı');
});

test('web: OM-019 — harici CDN scripti yok, modüller yalnızca yerel vendor', () => {
  const html = read('index.html');
  assert.doesNotMatch(html, /<script[^>]+src=["']https?:\/\//i);
  assert.match(html, /vendor\/face-api\.esm\.js/);
  assert.match(html, /<script type="importmap">/, 'importmap geçerli script etiketiyle tanımlanmalı');
});

test('web: OM-003 — localStorage\'a anahtar/token yazılmaz', () => {
  const all = `${read('app.js')}\n${read('src/adapters.js')}`;
  for (const line of all.split('\n')) {
    if (line.includes('localStorage')) {
      assert.doesNotMatch(line, /token|apiKey|api_key|secret|password/i, `hassas localStorage satırı: ${line.trim()}`);
    }
  }
});

test('web: V1 ekran düzeni — 5 ekran + alt gezinme (Kamera/Asistan/Nesneler/Kişiler/Gizlilik)', () => {
  const html = read('index.html');
  for (const id of ['screen-home', 'screen-assistant', 'screen-objects', 'screen-people', 'screen-privacy']) {
    assert.match(html, new RegExp(`id="${id}"`), `${id} eksik`);
  }
  for (const target of ['home', 'assistant', 'objects', 'people', 'privacy']) {
    assert.match(html, new RegExp(`data-target="${target}"`), `nav hedefi ${target} eksik`);
  }
  assert.match(html, /class="src-tab active" data-src="local"/, 'V1 kaynak sekmeleri olmalı');
  assert.match(html, /id="btnLargeText"/, 'V1 A+ düğmesi olmalı');
  assert.match(html, /id="btnHighContrast"/, 'V1 yüksek kontrast düğmesi olmalı');
});

test('web: §059-061 erişilebilirlik — büyük dokunma hedefi, odak, azaltılmış hareket', () => {
  const css = read('styles.css');
  assert.match(css, /--tap:\s*56px/);
  assert.match(css, /min-height:\s*var\(--tap\)/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion/);
  const html = read('index.html');
  assert.match(html, /skip-link/);
});

test('web: OM-023 — PWA manifesti ikonları ve kapsamıyla tutarlı', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.start_url);
  assert.ok(manifest.scope);
  const sizes = manifest.icons.map((i) => i.sizes).join(' ');
  assert.match(sizes, /192x192/);
  assert.match(sizes, /512x512/);
  assert.ok(manifest.icons.some((i) => i.purpose?.includes('maskable')), 'maskable ikon olmalı');
  for (const icon of manifest.icons) {
    const p = join(WEB, icon.src.replace('./', ''));
    assert.ok(existsSync(p), `ikon yok: ${icon.src}`);
    const buf = readFileSync(p);
    assert.equal(buf.subarray(0, 4).toString('hex'), '89504e47', `${icon.src} geçerli PNG değil`);
    assert.ok(statSync(p).size > 0);
  }
});

test('web: OM-013/014 — service worker kabuk + vendor önbelleği tanımlı', () => {
  const sw = read('sw.js');
  assert.match(sw, /SHELL_CACHE/);
  assert.match(sw, /VENDOR_CACHE/);
  assert.match(sw, /vendor/);
});

test('web: tüm yerel modül dosyaları mevcut (PWA önbellek listesiyle uyumlu)', () => {
  for (const f of ['app.js', 'src/adapters.js', 'styles.css', 'index.html', 'sw.js', 'manifest.json']) {
    assert.ok(existsSync(join(WEB, f)), `${f} eksik`);
  }
});
