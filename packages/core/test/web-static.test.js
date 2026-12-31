import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const WEB = join(ROOT, 'apps/web');
const read = (p) => readFileSync(join(WEB, p), 'utf8');

// NOT (2026-12-31): Kullanıcının açık isteğiyle apps/web'in kabuğu
// (index.html, styles.css, app.js, icon.svg) V1 ana sitesinden BİREBİR
// kopyalandı. V1 kodundaki bilinen sorunlar (innerHTML, CDN, tarayıcıda
// anahtar alanı) bu yüzden aynen mevcuttur; ayrıntı ve üstüne eklenecek
// V2 katmanı planı docs/design.md'dedir. Aşağıdaki OM-005/OM-003 kontrolleri
// V2'nin kendi katman dosyası (src/adapters.js) için geçerlidir; birebirlik
// SHA-256 sabitleriyle kilitlenmiştir.

test('web: V1 birebir kopya — index/styles/app/icon SHA-256 ile sabitli', () => {
  const V1_SHA256 = {
    'index.html': '8bdc828f25c4a91731d7f9037f9e178f233930d9e3fbb645f877e571c96d15ee',
    'styles.css': '3c405a1b5e1e38e878c556d5ca8bdda1edf60412d7e0d204a90bf1d849a02d64',
    'app.js': '072067b834e88d897f10d9a14abeaaadb1fb68bc1f309d41cb7b4407fe141eaa',
    'icon.svg': '75f10c5d4ba5cc7564bfec175bc827abaf0c524756a4a682c660de77f9354079',
  };
  for (const [file, expected] of Object.entries(V1_SHA256)) {
    const actual = createHash('sha256').update(readFileSync(join(WEB, file))).digest('hex');
    assert.equal(actual, expected, `${file} V1 kopyasından sapmış — birebirlik bozuldu`);
  }
});

test('web: OM-005 (V2 katmanı) — src/adapters.js innerHTML kullanmaz, inline handler yok', () => {
  assert.doesNotMatch(read('src/adapters.js'), /\.innerHTML\s*\+?=/, 'adapters içinde innerHTML ataması olmamalı');
  assert.doesNotMatch(read('src/adapters.js'), /insertAdjacentHTML/, 'adapters içinde insertAdjacentHTML olmamalı');
  const html = read('index.html');
  assert.doesNotMatch(html, /\son(click|load|error|change|submit)\s*=/i, 'inline olay yöneticisi olmamalı');
  assert.match(html, /lang="tr"/);
  assert.match(html, /aria-live="polite"/, 'ekran okuyucu canlı bölgesi olmalı');
});

test('web: OM-003 (V2 katmanı) — adapters localStorage\'a anahtar/token yazmaz', () => {
  for (const line of read('src/adapters.js').split('\n')) {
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

test('web: V1 kabuk düzeni — 500px mobil kabuk, ≥900px yan menü, 44px dokunma hedefleri', () => {
  const css = read('styles.css');
  assert.match(css, /max-width:\s*500px/, 'V1 mobil kabuk genişliği korunmalı');
  assert.match(css, /@media \(min-width: 900px\)/, 'V1 masaüstü yan menü kırılımı korunmalı');
  assert.match(css, /min-height:\s*44px/, 'V1 dokunma hedefleri (44px) korunmalı');
  const html = read('index.html');
  assert.match(html, /<main[^>]*aria-live="polite"/, 'V1 canlı bölgesi korunmalı');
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
