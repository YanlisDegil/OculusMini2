/**
 * Oculus Mini 2 — Üst Katman (v2-enhance.3)
 *
 * Birebir V1 kabuğu (`index.html`, `styles.css`, `app.js`, `icon.svg`)
 * değiştirilmeden üzerine eklenen katman. Kabuk dosyalarına dokunmaz;
 * yalnızca DOM üzerinden çalışır (bkz. docs/design.md).
 *
 * v1: yerel beyin (hafıza soruları), sahte hassasiyet temizliği,
 *     dinamik düğüm sanitizasyonu, APK bağlantısı, durum kartı.
 * v2: yerel YOLO11n algılama (vendor/ + ORT, eşik config'den),
 *     tracker + streak onayı, onaylanan nesnelerin V1 deposuna kaydı,
 *     MobileNet kutusuz sahne etiketi (1000 sınıf, yalnızca metin).
 * v3: Gemini anahtarını kalıcı depodan oturum belleğine alma,
 *     yerel sahne anlatımı, Sil-düğmesi istisnasıyla güçlendirilmiş
 *     sanitizasyon, erişilebilirlik CSS'i (odak halkası, 48px hedefler).
 */

import { ObjectMemory, routeIntent, scrubFakePrecision, DEFAULT_CONFIG, Tracker, toTurkishLabel } from '../packages/core/src/index.js';
import { YoloDetector } from './src/adapters.js';

const LAYER_VERSION = '2.0.0-enhance.3';
const V1_OBJECTS_KEY = 'anikolye_objects_v1'; // V1 app.js LS_KEYS.OBJECTS
const V2_RELEASES_URL = 'https://github.com/YanlisDegil/OculusMini2/releases';
const CONF_THRESHOLD = DEFAULT_CONFIG.confidenceThreshold; // 0,25
const CONF_TR = CONF_THRESHOLD.toFixed(2).replace('.', ',');
const SCAN_MS = DEFAULT_CONFIG.scanIntervalMs;
const RECORD_COOLDOWN_MS = 15000;

// ---------------------------------------------------------------------------
// 1) Yerel beyin — V1 nesne deposundan ObjectMemory kurar
// ---------------------------------------------------------------------------

function parseV1LastSeen(item) {
  const direct = Number(item.lastSeenAt ?? item.lastSeen ?? item.ts ?? item.time);
  if (Number.isFinite(direct) && direct > 0) return direct;
  // V1'in kalıcı kaydı `captured_at` ("YYYY-MM-DD HH:MM:SS") kullanır
  const cap = item.captured_at || item.capturedAt;
  if (typeof cap === 'string') {
    const parsed = Date.parse(cap.replace(' ', 'T'));
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function buildMemoryFromV1() {
  const memory = new ObjectMemory();
  let raw = [];
  try {
    raw = JSON.parse(localStorage.getItem(V1_OBJECTS_KEY) || '[]');
  } catch {
    raw = [];
  }
  if (!Array.isArray(raw)) return memory;
  const entries = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const labelTr = item.labelTr || item.label || item.name || item.trName;
    const lastSeen = parseV1LastSeen(item);
    if (typeof labelTr !== 'string' || !labelTr.trim()) return;
    if (!Number.isFinite(lastSeen) || lastSeen <= 0) return;
    entries.push({
      id: `v1-${idx}`,
      labelTr: String(labelTr),
      zone: item.zone ? String(item.zone) : (item.room ? String(item.room) : null),
      source: 'kamera (V1 kabuğu)',
      score: null,
      firstSeen: lastSeen,
      lastSeen,
      observations: 1,
    });
  });
  if (entries.length > 0) {
    try {
      memory.importJSON(JSON.stringify({ schema: 1, entries }));
    } catch {
      /* bozuk kayıt beyinsiz bırakılır; uygulama yine de çalışır */
    }
  }
  return memory;
}

/** V1'in "Yanıtları otomatik sesli oku" ayarı işaretliyse (ya da bulunamazsa) konuş. */
function voicePrefEnabled() {
  const boxes = document.querySelectorAll('input[type="checkbox"]');
  for (const box of boxes) {
    const labelText = (box.closest('label')?.textContent || box.parentElement?.textContent || '').toLocaleLowerCase('tr-TR');
    if (labelText.includes('sesli oku')) return box.checked;
  }
  return true;
}

function speakTr(text) {
  try {
    const synth = window.speechSynthesis;
    if (!synth || !('SpeechSynthesisUtterance' in window)) return;
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(String(text).slice(0, 400));
    utter.lang = 'tr-TR';
    synth.speak(utter);
  } catch {
    /* konuşma desteklenmezse sessiz geç */
  }
}

/**
 * Soruyu yerel beyne sorar. Yanıtlandıysa true döner (çağıran olayı keser);
 * yanıtlanamadıysa false (istek V1 akışına bırakılır — uydurma yok).
 */
function tryLocalAnswer(question) {
  const localTracks = localState.on
    ? localState.lastTracks.map((t) => ({ labelTr: toTurkishLabel(t.label), bbox: t.bbox }))
    : [];
  const routed = routeIntent(question, {
    memory: buildMemoryFromV1(),
    tracks: localTracks,
    capabilities: { detector: localState.on, cloudAi: false },
  });
  if (routed.intent === 'unknown') return false;
  // Yerel algılama kapalıyken canlı sahneyi V1 yanıtlar; açıkken katman tracks'tan anlatır.
  if (routed.intent === 'scene.describe' && !localState.on) return false;

  const addBubble = window.addChatBubble;
  if (typeof addBubble !== 'function') return false;
  addBubble('user', question);
  addBubble('assistant', routed.reply, `yerel · ${routed.source}`);
  if (voicePrefEnabled()) speakTr(routed.reply);
  return true;
}

function interceptEvent(event) {
  const input = document.getElementById('questionInput');
  const question = (input?.value || '').trim();
  if (!question) return; // boşsa V1'in sesli soru akışına bırak
  let answered = false;
  try {
    answered = tryLocalAnswer(question);
  } catch {
    answered = false; // katman hatası uygulamayı kilitlemesin
  }
  if (!answered) return;
  event.preventDefault();
  event.stopPropagation();
  if (input) input.value = '';
}

// Olaylar belge düzeyinde, yakalama (capture) aşamasında kesilir; böylece
// V1'in düğme/giriş üzerindeki kendi dinleyicileri yerel yanıtta çalışmaz.
document.addEventListener('click', (event) => {
  if (event.target instanceof Element && event.target.closest('#btnSendQuestion')) {
    interceptEvent(event);
  }
}, true);

document.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.target instanceof Element
    && event.target.closest('#questionInput')) {
    interceptEvent(event);
  }
}, true);

// ---------------------------------------------------------------------------
// 1b) Gemini anahtarı: kalıcı depodan oturum belleğine (OM-003 düzeltmesi)
// ---------------------------------------------------------------------------
// V1 anahtarı `anikolye_settings_v1` içinde kalıcı saklar. Katman bunu
// engeller: yazılan ayarlardan anahtar ayıklanıp oturum belleğine alınır,
// okurken V1'e geçici olarak geri enjekte edilir. Böylece V1 akışı oturum
// boyunca çalışır ama anahtar diskte kalıcı olmaz (sayfa kapanınca silinir).
// Kalıcı çözüm sunucu tarafıdır (services/api); Pages statik olduğu için
// bu köprü adım uygulanır — bkz. docs/design.md.

const V1_SETTINGS_KEY = 'anikolye_settings_v1';
const GEMINI_FIELD = 'gemini_api_key';
const SESSION_KEY = 'om2_gemini_key';

function sessionKeyGet() {
  try {
    return sessionStorage.getItem(SESSION_KEY) || '';
  } catch {
    return '';
  }
}

function sessionKeySet(value) {
  try {
    if (value) sessionStorage.setItem(SESSION_KEY, String(value));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* oturum belleği kullanılamıyorsa anahtar saklanmaz */
  }
}

function scrubSettingsJson(json) {
  try {
    const settings = JSON.parse(json);
    if (settings && typeof settings === 'object' && GEMINI_FIELD in settings) {
      const moved = settings[GEMINI_FIELD];
      settings[GEMINI_FIELD] = '';
      if (moved) sessionKeySet(moved);
      return JSON.stringify(settings);
    }
  } catch {
    /* bozuk JSON aynen bırakılır */
  }
  return json;
}

function injectSettingsJson(json) {
  const key = sessionKeyGet();
  if (!key) return json;
  try {
    const settings = JSON.parse(json);
    if (settings && typeof settings === 'object') {
      settings[GEMINI_FIELD] = key;
      return JSON.stringify(settings);
    }
  } catch {
    /* bozuk JSON aynen bırakılır */
  }
  return json;
}

function containPersistedKey() {
  if (typeof Storage === 'undefined' || !Storage.prototype) return;
  const nativeGet = Storage.prototype.getItem;
  const nativeSet = Storage.prototype.setItem;
  if (nativeGet.__om2Patched) return;

  // 1) Varsa mevcut kalıcı anahtarı oturum belleğine taşı ve kalıcı kaydı temizle
  try {
    const current = nativeGet.call(localStorage, V1_SETTINGS_KEY);
    if (typeof current === 'string') {
      const scrubbed = scrubSettingsJson(current);
      if (scrubbed !== current) nativeSet.call(localStorage, V1_SETTINGS_KEY, scrubbed);
    }
  } catch {
    /* taşıma başarısızsa katman diğer görevlerle sürer */
  }

  // 2) Yazmaları ayıkla, okumaları oturum anahtarıyla zenginleştir
  const patchedGet = function patchedGet(key) {
    const value = nativeGet.call(this, key);
    if (key === V1_SETTINGS_KEY && typeof value === 'string') return injectSettingsJson(value);
    return value;
  };
  patchedGet.__om2Patched = true;
  const patchedSet = function patchedSet(key, value) {
    const next = (key === V1_SETTINGS_KEY && typeof value === 'string') ? scrubSettingsJson(value) : value;
    return nativeSet.call(this, key, next);
  };
  patchedSet.__om2Patched = true;
  Storage.prototype.getItem = patchedGet;
  Storage.prototype.setItem = patchedSet;

  // 3) Alanı oturum anahtarıyla doldur (kullanıcı yazdığını görsün; maskelidir)
  try {
    const input = document.getElementById('inputGeminiKey');
    const key = sessionKeyGet();
    if (input && key && !input.value) input.value = key;
  } catch {
    /* alan yoksa sorun değil */
  }
}

containPersistedKey();

// ---------------------------------------------------------------------------
// 2) Sahte hassasiyet temizliği + dinamik düğüm sanitizasyonu
// ---------------------------------------------------------------------------

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'SELECT']);
const REMOVE_TAGS = new Set(['IFRAME', 'OBJECT', 'EMBED']);
// V1'in kendi düğmeleri (Nesneler ekranındaki Sil) bu kalıpla çalışır; koru.
const TRUSTED_ONCLICK = /^\s*delete(Object|Person)\(\d+\)\s*;?\s*$/;

function scrubTextNode(node) {
  const before = node.nodeValue;
  if (!before || !before.trim()) return;
  const after = scrubFakePrecision(before);
  if (after !== before) node.nodeValue = after;
}

function sanitizeElement(el) {
  const tag = String(el.tagName || '').toUpperCase();
  // SVG içindeki <script> çalıştırılabilir; HTML akışını bozmayalım diye
  // yalnızca SVG ad-alanındakini söküyoruz.
  if (tag === 'SCRIPT' && String(el.namespaceURI || '').includes('svg')) {
    el.remove();
    return;
  }
  if (REMOVE_TAGS.has(tag)) {
    el.remove();
    return;
  }
  for (const attr of [...el.attributes]) {
    const name = attr.name.toLocaleLowerCase('tr-TR');
    if (name.startsWith('on')) {
      const trusted = name === 'onclick' && TRUSTED_ONCLICK.test(attr.value);
      if (!trusted) el.removeAttribute(attr.name);
    } else if (['href', 'src', 'action', 'formaction', 'xlink:href'].includes(name)
      && /^\s*(javascript|data\s*:\s*text\/html)/i.test(attr.value)) {
      el.removeAttribute(attr.name);
    }
  }
}

function walkSubtree(root, { sanitize = false } = {}) {
  if (!root) return;
  if (root.nodeType === Node.TEXT_NODE) {
    scrubTextNode(root);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  if (SKIP_TAGS.has(root.tagName)) return;
  if (sanitize) sanitizeElement(root);
  if (!root.isConnected) return; // sanitizasyonda söküldüyse devam etme
  for (const child of [...root.childNodes]) walkSubtree(child, { sanitize });
}

// Statik metinler bir kez temizlenir; sonradan eklenen/değişen her şey
// gözlemciyle izlenir. Kabuk içi innerHTML üreten kodlar da bu yoldan geçer
// ancak <script> öğeleri V1 akışını bozmayalım diye sökülmez (bkz. design.md).
walkSubtree(document.body, { sanitize: false });

const observer = new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    if (mutation.type === 'characterData') {
      scrubTextNode(mutation.target);
    } else if (mutation.type === 'childList') {
      for (const node of mutation.addedNodes) walkSubtree(node, { sanitize: true });
    }
  }
});
observer.observe(document.body, { childList: true, subtree: true, characterData: true });

// ---------------------------------------------------------------------------
// 2b) Erişilebilirlik CSS'i (kabuk styles.css'ine dokunmadan katman ekler)
// ---------------------------------------------------------------------------

function injectA11yCss() {
  if (document.getElementById('om2A11yCss')) return;
  const style = document.createElement('style');
  style.id = 'om2A11yCss';
  style.textContent = [
    ':focus-visible{outline:3px solid #f59e0b;outline-offset:2px;border-radius:4px}',
    '.src-tab,.icon-btn,.perm-btn,.small-btn{min-height:48px}',
    'input[type="text"],input[type="url"],input[type="password"],select,textarea{min-height:48px}',
    '.del-btn{min-width:44px;min-height:44px}',
    '@media (prefers-reduced-motion: reduce){*{transition:none!important;animation:none!important;scroll-behavior:auto!important}}',
  ].join('\n');
  document.head.appendChild(style);
}

// ---------------------------------------------------------------------------
// 3) APK bağlantısını V2'ye yönlendir
// ---------------------------------------------------------------------------

function repointApkLink() {
  const link = document.querySelector('a.apk-download');
  if (!link) return;
  link.href = V2_RELEASES_URL;
  link.title = 'Oculus Mini 2 Android APK indirmeleri (V2 deposu)';
  link.setAttribute('aria-label', 'Oculus Mini 2 Android APK indirmeleri');
}

// ---------------------------------------------------------------------------
// 4) Yerel YOLO algılama (vendor) + MobileNet kutusuz etiketi
// ---------------------------------------------------------------------------

const localState = {
  detector: null,
  tracker: new Tracker({ maxMissed: DEFAULT_CONFIG.trackingMaxMissed }),
  on: false,
  timer: null,
  busy: false,
  canvas: null,
  lastTracks: [],
  tickTimes: [],
  recordedAt: new Map(),
  mobilenetPromise: null,
  lastClsAt: 0,
  errorShown: false,
  statusEl: null,
  toggleBtn: null,
};

function setLocalStatus(text) {
  if (localState.statusEl) localState.statusEl.textContent = text;
}

function fpsText() {
  return (localState.tickTimes.length / 5).toFixed(1).replace('.', ',');
}

function formatCapturedAt(date) {
  // V1 kaydıyla aynı biçim: "YYYY-MM-DD HH:MM:SS"
  return `${date.toISOString().slice(0, 10)} ${date.toTimeString().slice(0, 8)}`;
}

/** Onaylanan (streak ≥ 2) track'leri V1 nesne deposuna yazar — Nesneler ekranı + yerel beyin görür. */
function recordConfirmed(tracks) {
  const now = Date.now();
  const fresh = tracks.filter((t) => t.streak >= 2 && t.misses === 0);
  if (fresh.length === 0) return;
  let objs = [];
  try {
    objs = JSON.parse(localStorage.getItem(V1_OBJECTS_KEY) || '[]');
    if (!Array.isArray(objs)) objs = [];
  } catch {
    objs = [];
  }
  let changed = false;
  for (const track of fresh) {
    const labelTr = toTurkishLabel(track.label);
    if ((now - (localState.recordedAt.get(labelTr) || 0)) < RECORD_COOLDOWN_MS) continue;
    localState.recordedAt.set(labelTr, now);
    objs.unshift({
      id: Date.now() + Math.floor(Math.random() * 1000),
      label: labelTr,
      confidence: Math.round(track.score * 100) / 100,
      captured_at: formatCapturedAt(new Date(now)),
      image_thumb: null,
    });
    changed = true;
  }
  if (changed) {
    try {
      localStorage.setItem(V1_OBJECTS_KEY, JSON.stringify(objs.slice(0, 120)));
    } catch {
      /* kota doluysa sessiz geç */
    }
  }
}

function ensureOverlay() {
  const video = document.getElementById('camVideo');
  if (!video || !video.parentElement) return null;
  if (localState.canvas && localState.canvas.isConnected) return localState.canvas;
  const canvas = document.createElement('canvas');
  canvas.id = 'om2Overlay';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5;';
  video.parentElement.appendChild(canvas);
  localState.canvas = canvas;
  return canvas;
}

/** Normalize bbox'u video kutusuna eşler (object-fit dikkate alınır). */
function mapBox(bbox, video, cw, ch) {
  const fit = getComputedStyle(video).objectFit || 'fill';
  const vw = video.videoWidth || cw;
  const vh = video.videoHeight || ch;
  let rw = cw;
  let rh = ch;
  let ox = 0;
  let oy = 0;
  if (fit === 'cover' || fit === 'contain') {
    const s = fit === 'cover' ? Math.max(cw / vw, ch / vh) : Math.min(cw / vw, ch / vh);
    rw = vw * s;
    rh = vh * s;
    ox = (cw - rw) / 2;
    oy = (ch - rh) / 2;
  }
  return { x: ox + bbox.x * rw, y: oy + bbox.y * rh, w: bbox.w * rw, h: bbox.h * rh };
}

function drawTracks(tracks) {
  const video = document.getElementById('camVideo');
  const canvas = ensureOverlay();
  if (!video || !canvas) return;
  const cw = video.clientWidth;
  const ch = video.clientHeight;
  if (!cw || !ch) return;
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, cw, ch);
  ctx.lineWidth = 2;
  ctx.font = '600 14px system-ui, sans-serif';
  for (const track of tracks) {
    if (!track.bbox) continue;
    const b = mapBox(track.bbox, video, cw, ch);
    ctx.strokeStyle = '#38bdf8';
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    const label = toTurkishLabel(track.label);
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(b.x, Math.max(0, b.y - 20), tw + 10, 20);
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText(label, b.x + 5, Math.max(14, b.y - 5));
  }
}

// ImageNet (1000 sınıf) → Türkçe kısa karşılık. Köpek ırkları "köpek"e
// indirgenir; eşlenmeyen sınıf kutusuz etikete hiç dönüşmez (uydurma yok).
const IMAGENET_TR = {
  'tabby': 'kedi', 'tiger cat': 'kedi', 'persian cat': 'kedi', 'siamese cat': 'kedi',
  'egyptian cat': 'kedi', 'lynx': 'kedi', 'cougar': 'kedi', 'snow leopard': 'leopar',
  'leopard': 'leopar', 'jaguar': 'jaguar', 'cheetah': 'çita', 'lion': 'aslan', 'tiger': 'kaplan',
  'golden retriever': 'köpek', 'labrador retriever': 'köpek', 'german shepherd': 'köpek',
  'poodle': 'köpek', 'beagle': 'köpek', 'boxer': 'köpek', 'kuvasz': 'köpek',
  'chihuahua': 'köpek', 'dachshund': 'köpek', 'doberman': 'köpek', 'great dane': 'köpek',
  'maltese dog': 'köpek', 'pug': 'köpek', 'rottweiler': 'köpek', 'saint bernard': 'köpek',
  'samoyed': 'köpek', 'siberian husky': 'köpek', 'vizsla': 'köpek', 'weimaraner': 'köpek',
  'border collie': 'köpek', 'cocker spaniel': 'köpek', 'dalmatian': 'köpek',
  'english setter': 'köpek', 'irish setter': 'köpek', 'malamute': 'köpek',
  'papillon': 'köpek', 'pekinese': 'köpek', 'pomeranian': 'köpek', 'shih-tzu': 'köpek',
  'coffee mug': 'bardak', 'cup': 'bardak', 'teapot': 'demlik', 'water bottle': 'şişe',
  'wine bottle': 'şişe', 'beer bottle': 'şişe', 'notebook': 'defter', 'book jacket': 'kitap',
  'laptop': 'dizüstü bilgisayar', 'cellular telephone': 'cep telefonu', 'cell phone': 'cep telefonu',
  'remote control': 'kumanda', 'computer mouse': 'fare', 'computer keyboard': 'klavye',
  'monitor': 'ekran', 'television': 'televizyon', 'loudspeaker': 'hoparlör',
  'sunglasses': 'güneş gözlüğü', 'teddy': 'oyuncak ayı', 'balloon': 'balon', 'kite': 'uçurtma',
  'desk': 'masa', 'table lamp': 'lamba', 'candle': 'mum', 'quilt': 'battaniye', 'pillow': 'yastık',
  'stethoscope': 'stetoskop', 'syringe': 'şırınga', 'crutch': 'koltuk değneği',
  'wheelchair': 'tekerlekli sandalye', 'banana': 'muz', 'pineapple': 'ananas',
  'strawberry': 'çilek', 'lemon': 'limon', 'orange': 'portakal', 'apple': 'elma',
  'coffee': 'kafein içeceği', 'cheeseburger': 'hamburger', 'hotdog': 'sosisli sandviç',
  'backpack': 'sırt çantası', 'purse': 'el çantası', 'suitcase': 'bavul', 'umbrella': 'şemsiye',
};

function imagenetTr(className) {
  const key = String(className || '').split(',')[0].trim().toLocaleLowerCase('en-US');
  return IMAGENET_TR[key] || null;
}

async function mobilenetTopLabel() {
  const video = document.getElementById('camVideo');
  if (!video || video.readyState < 2 || typeof window.mobilenet === 'undefined') return null;
  try {
    if (!localState.mobilenetPromise) {
      localState.mobilenetPromise = window.mobilenet.load({ version: 2, alpha: 1.0 });
    }
    const model = await localState.mobilenetPromise;
    const preds = await model.classify(video, 3);
    for (const p of preds) {
      if (p.probability < 0.20) continue;
      const tr = imagenetTr(p.className);
      if (tr) return tr;
    }
  } catch {
    localState.mobilenetPromise = null;
  }
  return null;
}

async function tickOnce() {
  const video = document.getElementById('camVideo');
  if (!localState.on || !localState.detector || !video || video.readyState < 2) return localState.lastTracks;
  if (localState.busy) return localState.lastTracks;
  localState.busy = true;
  try {
    const dets = await localState.detector.detect(video, CONF_THRESHOLD);
    const { tracks } = localState.tracker.update(dets);
    localState.lastTracks = tracks;
    drawTracks(tracks);
    recordConfirmed(tracks);
    const now = Date.now();
    localState.tickTimes.push(now);
    localState.tickTimes = localState.tickTimes.filter((t) => now - t < 5000);
    if (tracks.length === 0 && now - localState.lastClsAt > 5000) {
      localState.lastClsAt = now;
      const lbl = await mobilenetTopLabel();
      if (lbl) {
        setLocalStatus(`Yerel YOLO: kutulu nesne yok · sınıflandırıcı etiketi: ${lbl} (kutusuz) · ölçülen hız ~${fpsText()} kare/sn`);
      }
    }
    return tracks;
  } catch {
    if (!localState.errorShown) {
      localState.errorShown = true;
      setLocalStatus('Yerel YOLO çalışırken hata oluştu — V1 algılama aktif kalır.');
    }
    return localState.lastTracks;
  } finally {
    localState.busy = false;
  }
}

async function ensureDetector() {
  if (localState.detector) return true;
  setLocalStatus('Yerel YOLO yükleniyor…');
  try {
    const det = new YoloDetector();
    await det.init();
    localState.detector = det;
    return true;
  } catch {
    setLocalStatus('Yerel YOLO bulunamadı (vendor eksik) — V1 algılama aktif. Canlı sürümde model hazır gelir.');
    return false;
  }
}

function updateToggleUi() {
  if (localState.toggleBtn) {
    localState.toggleBtn.textContent = localState.on ? 'Yerel YOLO Algılama: Açık' : 'Yerel YOLO Algılama: Kapalı';
    localState.toggleBtn.setAttribute('aria-pressed', String(localState.on));
  }
}

async function setLocalEnabled(on) {
  localState.on = on;
  try {
    localStorage.setItem('om2_local_yolo', on ? '1' : '0');
  } catch {
    /* tercih kaydedilemezse sorun değil */
  }
  updateToggleUi();
  const v1Canvas = document.getElementById('camOverlay');
  if (on) {
    const ok = await ensureDetector();
    if (!ok) {
      localState.on = false;
      updateToggleUi();
      return;
    }
    if (v1Canvas) v1Canvas.style.visibility = 'hidden';
    ensureOverlay();
    if (!localState.timer) {
      localState.timer = setInterval(() => { tickOnce().catch(() => {}); }, SCAN_MS);
    }
    setLocalStatus(`Yerel YOLO açık · güven eşiği ${CONF_TR} · tarama aralığı ${SCAN_MS} ms (hız ölçülüyor)`);
  } else {
    if (localState.timer) {
      clearInterval(localState.timer);
      localState.timer = null;
    }
    if (v1Canvas) v1Canvas.style.visibility = '';
    if (localState.canvas) {
      try {
        const ctx = localState.canvas.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, localState.canvas.width, localState.canvas.height);
      } catch {
        /* boş canvas sorun değil */
      }
    }
    setLocalStatus(`Yerel YOLO kapalı · güven eşiği ${CONF_TR} (V1 algılama aktif)`);
  }
}

async function manualLocalScan() {
  const tracks = await tickOnce();
  const labels = [...new Set(tracks.map((t) => toTurkishLabel(t.label)))];
  let clsLabel = null;
  if (labels.length === 0) clsLabel = await mobilenetTopLabel();
  let text;
  if (labels.length > 0) {
    text = `Yerel YOLO ile görülenler: ${labels.join(', ')}.`;
  } else if (clsLabel) {
    text = `Yerel algılayıcı kutu bulamadı; sınıflandırıcı etiketi: ${clsLabel} (konumsuz).`;
  } else {
    text = 'Yerel algılamada nesne bulunamadı. Kamera açıksa nesneleri kadraja getirip tekrar deneyin.';
  }
  const addBubble = window.addChatBubble;
  if (typeof addBubble === 'function') {
    addBubble('assistant', text, `yerel · YOLO11n · eşik ${CONF_TR}`);
  }
  if (voicePrefEnabled()) speakTr(text);
}

// "Şimdi Tara" yerel algılama açıkken katmana gider; kapalıyken V1 davranır.
document.addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) return;
  if (!event.target.closest('#btnManualScan')) return;
  if (!localState.on) return;
  event.preventDefault();
  event.stopPropagation();
  manualLocalScan().catch(() => {});
}, true);

// ---------------------------------------------------------------------------
// 5) Gizlilik ekranına durum kartı
// ---------------------------------------------------------------------------

async function probeVendorFile(path) {
  try {
    const head = await fetch(path, { method: 'HEAD' });
    if (head.ok) return true;
  } catch {
    /* HEAD desteklenmezse GET aralığıyla dene */
  }
  try {
    const res = await fetch(path, { method: 'GET', headers: { Range: 'bytes=0-0' } });
    return res.ok || res.status === 206;
  } catch {
    return false;
  }
}

async function injectStatusCard() {
  const screen = document.getElementById('screen-privacy');
  if (!screen || document.getElementById('om2-layer-card')) return;

  const card = document.createElement('section');
  card.className = 'card';
  card.id = 'om2-layer-card';

  const heading = document.createElement('h3');
  heading.textContent = 'Oculus Mini 2 Yerel Katmanı';
  card.appendChild(heading);

  const hasSessionKey = Boolean(sessionKeyGet());
  const list = document.createElement('ul');
  const items = [
    'Bu katman V1 kabuğunu değiştirmez; hafıza sorularını internet olmadan yanıtlar.',
    `Yerel YOLO algılama güven eşiği ${CONF_TR} — daha fazla nesne için düşürüldü; yanlış pozitifler üst üste kare onayıyla elenir.`,
    hasSessionKey
      ? 'Gemini anahtarı: kalıcı depoya yazılmaz; yalnızca bu oturumda bellekte tutulur (oturumda kayıtlı).'
      : 'Gemini anahtarı: kalıcı depoya yazılmaz; yalnızca bu oturumda bellekte tutulur (kayıtlı anahtar yok).',
    'Yerel modeller (vendor): kontrol ediliyor…',
    `Katman sürümü: ${LAYER_VERSION}`,
  ];
  const itemEls = items.map((text) => {
    const li = document.createElement('li');
    li.textContent = text;
    list.appendChild(li);
    return li;
  });
  card.appendChild(list);

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'big-action primary full-w';
  toggleBtn.id = 'om2YoloToggle';
  toggleBtn.setAttribute('aria-pressed', 'false');
  toggleBtn.addEventListener('click', () => {
    setLocalEnabled(!localState.on).catch(() => {});
  });
  card.appendChild(toggleBtn);
  localState.toggleBtn = toggleBtn;

  const status = document.createElement('p');
  status.id = 'om2LocalStatus';
  status.className = 'muted';
  status.textContent = `Yerel YOLO kapalı · güven eşiği ${CONF_TR} (V1 algılama aktif)`;
  card.appendChild(status);
  localState.statusEl = status;

  screen.appendChild(card);
  updateToggleUi();

  const [yolo, faceApi] = await Promise.all([
    probeVendorFile('./vendor/yolo11n.onnx'),
    probeVendorFile('./vendor/face-api.esm.js'),
  ]);
  itemEls[3].textContent =
    `Yerel modeller (vendor): YOLO ${yolo ? 'hazır' : 'yok'} · yüz motoru ${faceApi ? 'hazır' : 'yok'}.`;
}

// ---------------------------------------------------------------------------
// Başlat
// ---------------------------------------------------------------------------

injectA11yCss();
repointApkLink();
injectStatusCard().catch(() => { /* kart gösterilemezse uygulama etkilenmesin */ });
try {
  if (localStorage.getItem('om2_local_yolo') === '1') {
    setTimeout(() => { setLocalEnabled(true).catch(() => {}); }, 800);
  }
} catch {
  /* tercih okunamazsa katman kapalı başlar */
}
window.__OM2_ENHANCE__ = { version: LAYER_VERSION, buildMemoryFromV1, localState };
