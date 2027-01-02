import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const WEB = join(ROOT, 'apps/web');
const read = (p) => readFileSync(join(WEB, p), 'utf8');

// NOT (2026-12-31): Kabuk görünümü V1 ana sitesiyle birebirdi. Kullanıcının
// onayı ve "aklına gelen tüm yükseltmeleri yap" yetkisiyle (katman v4):
//  - app.js içindeki innerHTML kullanımları DOM API'sine çevrildi (OM-005),
//    yüz modeli URL'si yerel vendor'a alındı.
//  - index.html'deki CDN scriptleri yerel vendor dosyalarına alındı;
//    tek satırlık v2-enhance.js etiketi korundu.
// styles.css ve icon.svg hâlâ V1 ile baytı baytına aynıdır.
// Hashler bu durumu sabitler; sapma olursa test haber verir.

test('web: V1 kabuğu — styles/icon birebir; app/index güvenlik düzeltmeleriyle sabitli', () => {
  const V1_SHA256 = {
    'index.html': 'e3482bb7b08373ffc221972805d60dd2c311bc1e8a7d1f8cb435fd35bd4b0ca4',
    'styles.css': '3c405a1b5e1e38e878c556d5ca8bdda1edf60412d7e0d204a90bf1d849a02d64',
    'app.js': 'e94afc9dadd8ce2a4d0cfbcab372b393fbd5478a7ec798046582f64a175019f6',
    'icon.svg': '75f10c5d4ba5cc7564bfec175bc827abaf0c524756a4a682c660de77f9354079',
  };
  for (const [file, expected] of Object.entries(V1_SHA256)) {
    const actual = createHash('sha256').update(readFileSync(join(WEB, file))).digest('hex');
    assert.equal(actual, expected, `${file} sabitlenen sürümden sapmış`);
  }
  const html = read('index.html');
  assert.match(html, /<script type="module" src="\.\/v2-enhance\.js"><\/script>/, 'katman etiketi tek satır olmalı');
  assert.doesNotMatch(html, /<script[^>]+src=["']https?:\/\//i, 'CDN scripti olmamalı; kitaplıklar yerel vendor');
  assert.match(html, /src="\.\/vendor\/face-api\.js"/);
  assert.match(html, /src="\.\/vendor\/coco-ssd\.min\.js"/);
  assert.match(html, /src="\.\/vendor\/mobilenet\.min\.js"/);
  assert.match(html, /src="\.\/vendor\/peerjs\.min\.js"/);
});

test('web: OM-005 — kabuk dahil hiçbir web dosyası innerHTML kullanmaz, inline handler yok', () => {
  for (const f of ['app.js', 'src/adapters.js', 'v2-enhance.js']) {
    assert.doesNotMatch(read(f), /\.innerHTML\s*\+?=/, `${f} içinde innerHTML ataması olmamalı`);
    assert.doesNotMatch(read(f), /insertAdjacentHTML/, `${f} içinde insertAdjacentHTML olmamalı`);
  }
  assert.doesNotMatch(read('app.js'), /on(click|error|load)\s*=\s*"/i, 'app.js içinde inline olay niteliği olmamalı');
  const html = read('index.html');
  assert.doesNotMatch(html, /\son(click|load|error|change|submit)\s*=/i, 'inline olay yöneticisi olmamalı');
  assert.match(html, /lang="tr"/);
  assert.match(html, /aria-live="polite"/, 'ekran okuyucu canlı bölgesi olmalı');
  assert.match(read('app.js'), /rec\.lang = navigator\.language/, 'STT dili cihaz dilinden gelmeli');
});

test('web: OM-003 (V2 katmanı) — katman localStorage\'a anahtar/token yazmaz', () => {
  for (const f of ['src/adapters.js', 'v2-enhance.js']) {
    for (const line of read(f).split('\n')) {
      if (line.includes('localStorage')) {
        assert.doesNotMatch(line, /token|apiKey|api_key|secret|password/i, `hassas localStorage satırı (${f}): ${line.trim()}`);
      }
    }
  }
});

test('web: üst katman v4 — enhance çekirdeğe bağlı, sunucu köprüsü ve profiller tanımlı', () => {
  const enhance = read('v2-enhance.js');
  assert.match(enhance, /from '\.\.\/packages\/core\/src\/index\.js'/, 'enhance çekirdeği içe aktarmalı');
  assert.match(enhance, /routeIntent/, 'yerel beyin routeIntent kullanmalı');
  assert.match(enhance, /scrubFakePrecision/, 'sahte hassasiyet temizliği bağlı olmalı');
  assert.match(enhance, /btnSendQuestion/, 'asistan düğmesi yakalanmalı');
  assert.match(enhance, /OculusMini2\/releases/, 'APK bağlantısı V2 deposuna işaret etmeli');
  assert.match(enhance, /Yerel Katmanı/, 'durum kartı başlığı olmalı');
  assert.match(enhance, /YoloDetector/, 'yerel YOLO algılama bağlı olmalı');
  assert.match(enhance, /om2Overlay/, 'yerel kutu canvası olmalı');
  assert.match(enhance, /btnManualScan/, 'yerel Tara yakalaması olmalı');
  assert.match(enhance, /2\.0\.0-enhance\.15/, 'katman sürümü v15 olmalı');
  assert.match(enhance, /DEFAULT_CONFIG\.confidenceThreshold/, 'eşik tek kaynaktan (config 0,25) gelmeli');
  assert.match(enhance, /om2_gemini_key/, 'anahtar oturum belleğinde tutulmalı');
  assert.match(enhance, /anikolye_settings_v1/, 'V1 ayar anahtarı bilinmeli');
  assert.match(enhance, /focus-visible/, 'odak halkası CSSi olmalı');
  assert.match(enhance, /prefers-reduced-motion/, 'azaltılmış hareket desteği olmalı');
  assert.match(enhance, /delete\(Object\|Person\)/, 'Sil düğmesi istisnası olmalı');
  assert.match(enhance, /extractSettingsSecret/, 'anahtar ayıklama çekirdekten gelmeli');
  assert.match(enhance, /formatObjectPosition/, 'kadraj konumu anlatımı bağlı olmalı');
  assert.match(enhance, /om2_api_base/, 'sunucu adresi oturumda tutulmalı');
  assert.match(enhance, /\/v1\/cloud\/analyze/, 'izinli bulut etiketi ucu kullanılmalı');
  assert.match(enhance, /om2_profile/, 'tarama profili tercihi olmalı');
  assert.match(enhance, /VENDOR_FALLBACKS/, 'CDN yedeği tanımlı olmalı');
  assert.match(enhance, /om2_conf_override/, 'eşik geçersiz kılma tercihi olmalı');
  assert.match(enhance, /announceEnabled/, 'onay duyurusu tercihi olmalı');
  assert.match(enhance, /logEvent/, 'tanılama günlüğü olmalı');
  assert.match(enhance, /om2DiagList/, 'günlük listesi karta bağlı olmalı');
  assert.match(enhance, /om2-light/, 'açık tema desteği olmalı');
  assert.match(enhance, /beforeinstallprompt/, 'PWA kurulum yakalaması olmalı');
  assert.match(enhance, /om2InstallBtn/, 'kurulum düğmesi karta bağlı olmalı');
  assert.match(enhance, /__om2AskWrapped/, 'askQuestion sarmalaması olmalı');
  assert.match(enhance, /om2WrappedAsk/, 'sarmalanmış işlev tanımlı olmalı');
  assert.match(enhance, /adaptInterval/, 'adaptif aralık işlevi olmalı');
  assert.match(enhance, /om2CapBtn/, 'kare kaydetme düğmesi olmalı');
  assert.match(enhance, /captureFrameDataUrl/, 'kare yakalama yardımcısı olmalı');
  assert.match(enhance, /captureAnnotatedFrame/, 'kutulu kare yakalama olmalı');
  assert.match(enhance, /stampText/, 'kareye zaman damgası yakılmalı');
  assert.match(enhance, /adaptivePct/, 'adaptif aralık yüzdesi gösterilmeli');
  assert.match(enhance, /suppressOverlaps/, 'çakışan kutu bastırma olmalı');
  assert.match(enhance, /RECORD_MIN_CONF/, 'kayıt güven tabanı olmalı');
  assert.match(enhance, /roundRectPath/, 'yuvarlak köşeli kutular olmalı');
  assert.match(enhance, /backdrop-filter/, 'cam efektli kart olmalı');
  assert.match(enhance, /aspectPlausible/, 'en-boy oranı kontrolü bağlı olmalı');
  assert.match(enhance, /om2ModelSelect/, 'model seçimi karta bağlı olmalı');
  assert.match(enhance, /SCAN_FLOOR_MS/, 'tarama tabanı 5 ms olmalı');
  assert.match(enhance, /pickTurkishVoice/, 'Türkçe ses seçimi olmalı');
  assert.match(enhance, /om2DiagDownloadBtn/, 'günlük indirme düğmesi olmalı');
  assert.match(enhance, /reclassifyCrops/, 'kırpma yeniden sınıflandırma olmalı');
  assert.match(enhance, /crossCheckBlocked/, 'çapraz doğrulama olmalı');
  assert.match(enhance, /cropCanvasFor/, 'kırpma yardımcısı olmalı');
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
  for (const f of ['app.js', 'v2-enhance.js', 'src/adapters.js', 'styles.css', 'index.html', 'sw.js', 'manifest.json']) {
    assert.ok(existsSync(join(WEB, f)), `${f} eksik`);
  }
});
