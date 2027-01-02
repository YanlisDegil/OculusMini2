/**
 * Oculus Mini 2 — Üst Katman (v2-enhance.15)
 *
 * V1 kabuğu (görünüm birebir; `app.js` innerHTML + CDN noktaları
 * güvenlik için düzeltildi — bkz. docs/design.md) değiştirilmeden
 * üzerine eklenen katman. DOM üzerinden çalışır.
 *
 * v1: yerel beyin (hafıza soruları), sahte hassasiyet temizliği,
 *     dinamik düğüm sanitizasyonu, APK bağlantısı, durum kartı.
 * v2: yerel YOLO11n algılama (vendor/ + ORT, eşik config'den),
 *     tracker + streak onayı, onaylanan nesnelerin V1 deposuna kaydı,
 *     MobileNet kutusuz sahne etiketi (1000 sınıf, yalnızca metin).
 * v3: Gemini anahtarını kalıcı depodan oturum belleğine alma,
 *     yerel sahne anlatımı, Sil-düğmesi istisnası, erişilebilirlik CSS'i.
 * v4: IP kamera kaynağında yerel YOLO, tarama profilleri, sunucu köprüsü
 *     (yerel API: soru + izinli kare etiketi), kadraj konumu anlatımı,
 *     konuşma hızı ayarı, ilk kullanım balonu, CDN yedeği.
 * v5: onaylanan nesne duyurusu, tanılama olay günlüğü, eşik kaydırıcısı,
 *     açık tema, PWA "ana ekrana ekle" düğmesi.
 * v6: sesli (STT) soruların da yerel beyinden geçmesi (askQuestion
 * sarmalama), ölçülen kare süresine göre adaptif tarama aralığı,
 * son kareyi kaydetme/önizleme/indirme.
 * v7: kaydedilen kareye algılama kutuları + Türkçe etiket/güven yakma.
 * v8: STT tanıma dili cihaz dilinden (`navigator.language`).
 * v9: kaydedilen kareye tarih/saat damgası yakma.
 * v10: adaptif aralık yüzdesi durum satırında; zaman damgalı indirme adı.
 * v11: yanlış etiket azaltma — çakışan kutularda en güvenileni bırakma,
 * kayıt/duyuru için asgari güven (0,45; kaydırıcı geçersiz kılması korunur).
 * v12: görsel cila — cam efektli degrade kart, degrade düğmeler, yuvarlak
 * köşeli ve yüzdeli algılama kutuları (kabuk düzeni değişmez).
 * v13: algoritma — tracker'da puan-ağırlıklı etiket oylaması + EWMA güven;
 * kutu biçimi düzeltmeleri (çakışma bastırma ve kareye kutu yakma artık
 * normalize {x,y,w,h} kutularıyla gerçekten çalışıyor).
 * v14: en-boy oranı akıl kontrolü; model seçimi (varsayılan hızlı 11n);
 * tarama 5 ms tabanla başlar (kadans ölçülür); en iyi Türkçe ses +
 * cümleli okuma; tanılama günlüğü indirme.
 * v15: kırp-yakınlaştır yeniden sınıflandırma (küçük/kararsız nesneler) ve
 * MobileNet çapraz doğrulaması (güçlü uyumsuzlukta kaydı erteleme).
 */

import { ObjectMemory, routeIntent, scrubFakePrecision, extractSettingsSecret, DEFAULT_CONFIG, Tracker, toTurkishLabel, formatObjectPosition, iou, aspectPlausible } from '../packages/core/src/index.js';
import { YoloDetector } from './src/adapters.js';

const LAYER_VERSION = '2.0.0-enhance.15';
const V1_OBJECTS_KEY = 'anikolye_objects_v1'; // V1 app.js LS_KEYS.OBJECTS
const V2_RELEASES_URL = 'https://github.com/YanlisDegil/OculusMini2/releases';
const BASE_CONF = DEFAULT_CONFIG.confidenceThreshold; // 0,25
const BASE_SCAN_MS = DEFAULT_CONFIG.scanIntervalMs; // 700
const RECORD_COOLDOWN_MS = 15000;
// Kayıt/duyuru asgari güveni: görüntüleme eşiğinden (0,25) yüksek tutulur;
// kullanıcı kaydırıcıyı bilinçli değiştirirse o değer esas alınır.
const RECORD_MIN_CONF = 0.45;
// Aynı bölgeye binen farklı etiketli kutularda IoU bu değeri aşarsa yalnızca
// en güvenileni bırakılır (ör. kapıya aynı anda "buzdolabı" + "sörf tahtası").
const OVERLAP_IOU = 0.5;

// Tarama profilleri: hız/güç dengesi + eşik, tek yerden (config sınırları içinde)
const PROFILES = {
  hizli: { name: 'Hızlı', scanMs: 450, conf: 0.25 },
  dengeli: { name: 'Dengeli', scanMs: BASE_SCAN_MS, conf: BASE_CONF },
  tasarruf: { name: 'Tasarruf', scanMs: 1200, conf: 0.35 },
};

function getProfile() {
  try {
    const key = localStorage.getItem('om2_profile') || '';
    if (PROFILES[key]) return { key, ...PROFILES[key] };
  } catch {
    /* tercih okunamazsa dengeli */
  }
  return { key: 'dengeli', ...PROFILES.dengeli };
}

/** Kullanıcı eşiği (kaydırıcı) tanımlıysa profilin üstüne geçer. */
function effectiveConf() {
  try {
    const v = parseFloat(localStorage.getItem('om2_conf_override') || '');
    if (Number.isFinite(v) && v >= 0.05 && v <= 0.95) return v;
  } catch {
    /* geçersiz kılma yoksa profil eşiği */
  }
  return getProfile().conf;
}

function confTr() {
  return effectiveConf().toFixed(2).replace('.', ',');
}

function announceEnabled() {
  try {
    return localStorage.getItem('om2_announce') !== '0';
  } catch {
    return true;
  }
}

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

function speechRate() {
  try {
    const r = parseFloat(sessionStorage.getItem('om2_speech_rate') || '');
    if (Number.isFinite(r) && r >= 0.5 && r <= 2) return r;
  } catch {
    /* oturum okunamazsa varsayılan */
  }
  return 1;
}

/** Kurulu sesler arasından en iyi Türkçe sesi seçer (v14 ses iyileştirmesi). */
function pickTurkishVoice(synth) {
  let voices = [];
  try { voices = synth.getVoices() || []; } catch { voices = []; }
  const tr = voices.filter((v) => v.lang && v.lang.toLowerCase().replace('_', '-').startsWith('tr'));
  if (tr.length === 0) return null;
  const prefs = ['emel', 'filiz', 'türkçe', 'turkish', 'google'];
  for (const p of prefs) {
    const hit = tr.find((v) => v.name.toLocaleLowerCase('tr-TR').includes(p));
    if (hit) return hit;
  }
  return tr[0];
}

function speakTr(text) {
  try {
    const synth = window.speechSynthesis;
    if (!synth || !('SpeechSynthesisUtterance' in window)) return;
    synth.cancel();
    const voice = pickTurkishVoice(synth);
    // Uzun metinler cümle sınırlarında parçalanır; motor takılmadan okur (v14)
    const full = String(text).slice(0, 400);
    const sentences = full.match(/[^.!?…]+(?:[.!?…]+|$)/g) || [full];
    const chunks = [];
    let cur = '';
    for (const s of sentences) {
      const t = s.trim();
      if (!t) continue;
      if ((`${cur} ${t}`).trim().length > 180) {
        if (cur) chunks.push(cur);
        cur = t;
      } else {
        cur = `${cur} ${t}`.trim();
      }
    }
    if (cur) chunks.push(cur);
    for (const chunk of chunks) {
      const utter = new SpeechSynthesisUtterance(chunk);
      utter.lang = 'tr-TR';
      if (voice) utter.voice = voice;
      utter.rate = speechRate();
      synth.speak(utter);
    }
  } catch {
    /* konuşma desteklenmezse sessiz geç */
  }
}

/**
 * Soruyu yerel beyne sorar. Yanıtlandıysa true döner (çağıran olayı keser);
 * yanıtlanamadıysa false (istek sunucuya ya da V1 akışına bırakılır).
 */
function tryLocalAnswer(question) {
  const localTracks = localState.on
    ? localState.lastTracks
      .filter((t) => (t.score || 0) >= 0.35)
      .map((t) => ({ labelTr: toTurkishLabel(t.label), bbox: t.bbox }))
    : [];
  const routed = routeIntent(question, {
    memory: buildMemoryFromV1(),
    tracks: localTracks,
    capabilities: { detector: localState.on, cloudAi: false },
  });
  if (routed.intent === 'unknown') return false;
  // Yerel algılama kapalıyken canlı sahneyi V1 yanıtlar; açıkken katman tracks'tan anlatır.
  if (routed.intent === 'scene.describe' && !localState.on) return false;

  let reply = routed.reply;
  if (routed.intent === 'scene.describe' && localTracks.length > 0) {
    const positions = localTracks.slice(0, 3)
      .map((t) => formatObjectPosition(t))
      .filter(Boolean);
    if (positions.length > 0) reply = `${reply} ${positions.join(' ')}`;
  }

  const addBubble = window.addChatBubble;
  if (typeof addBubble !== 'function') return false;
  addBubble('user', question);
  addBubble('assistant', reply, `yerel · ${routed.source}`);
  if (voicePrefEnabled()) speakTr(reply);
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
  if (answered) {
    event.preventDefault();
    event.stopPropagation();
    if (input) input.value = '';
    return;
  }
  // Yerel beyin yanıtlayamadıysa ve yerel sunucu tanımlıysa sunucuya sor.
  if (apiBase()) {
    event.preventDefault();
    event.stopPropagation();
    if (input) input.value = '';
    askServerAssistant(question)
      .then((data) => {
        const reply = (data && typeof data.reply === 'string' && data.reply) ? data.reply : null;
        const addBubble = window.addChatBubble;
        if (reply && typeof addBubble === 'function') {
          addBubble('user', question);
          addBubble('assistant', reply, 'sunucu · yerel API');
          if (voicePrefEnabled()) speakTr(reply);
          logEvent('sunucu', 'soru yanıtlandı');
        } else if (typeof window.askQuestion === 'function') {
          window.askQuestion(question);
        }
      })
      .catch(() => {
        logEvent('sunucu', 'ulaşılamadı; V1 akışına düşüldü');
        if (typeof window.askQuestion === 'function') window.askQuestion(question);
      });
  }
  // Sunucu tanımlı değilse olay V1 akışına aynen bırakılır.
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
// Tam çözüm sunucu tarafıdır (bkz. bölüm 1c); Pages statik olduğu için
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
    const { clean, extracted } = extractSettingsSecret(JSON.parse(json), GEMINI_FIELD);
    if (extracted[GEMINI_FIELD]) sessionKeySet(extracted[GEMINI_FIELD]);
    return JSON.stringify(clean);
  } catch {
    return json;
  }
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
// 1c) Yerel sunucu köprüsü (services/api): soru + izinli kare etiketi
// ---------------------------------------------------------------------------
// Sunucu adresi yalnızca oturum belleğinde tutulur. Kare yalnızca
// düğmeye basıldığında ve açık izinle gönderilir (OM-001); sunucu
// tarafında anahtar sunucu ortamındadır, tarayıcıya hiç dönmez.

const API_BASE_KEY = 'om2_api_base';
const API_TOKEN_KEY = 'om2_api_token';

function apiBase() {
  try {
    return (sessionStorage.getItem(API_BASE_KEY) || '').trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function apiToken() {
  try {
    return sessionStorage.getItem(API_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

async function apiPost(path, body) {
  const base = apiBase();
  if (!base) throw new Error('api_base_yok');
  const headers = { 'content-type': 'application/json' };
  const token = apiToken();
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, { method: 'POST', headers, body: JSON.stringify(body || {}) });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const code = (data && data.error && data.error.code) || `http_${res.status}`;
    const err = new Error(code);
    err.code = code;
    throw err;
  }
  return data;
}

async function askServerAssistant(question) {
  return apiPost('/v1/assistant/ask', { text: question });
}

/** Aktif kare kaynağından JPEG veri URL'si üretir (yalnızca açık eylemde çağrılır). */
function captureFrameDataUrl(maxW = 640) {
  const el = frameEl();
  if (!el) return null;
  const srcW = el.videoWidth || el.naturalWidth || 0;
  const srcH = el.videoHeight || el.naturalHeight || 0;
  if (!srcW || !srcH) return null;
  const scale = Math.min(1, maxW / srcW);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(srcW * scale));
  canvas.height = Math.max(1, Math.round(srcH * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  try {
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } catch {
    return null;
  }
}

/**
 * Son kareyi güncel algılama kutuları + Türkçe etiketlerle kaydedilmiş hâlde
 * üretir. Kutular yalnızca yerel indirme içindir; bulut etiketi kutusuz
 * kare kullanır (captureFrameDataUrl).
 */
function captureAnnotatedFrame(maxW = 640) {
  const el = frameEl();
  if (!el) return null;
  const srcW = el.videoWidth || el.naturalWidth || 0;
  const srcH = el.videoHeight || el.naturalHeight || 0;
  if (!srcW || !srcH) return null;
  const scale = Math.min(1, maxW / srcW);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(srcW * scale));
  canvas.height = Math.max(1, Math.round(srcH * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  try {
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
    const tracks = Array.isArray(localState.lastTracks) ? localState.lastTracks : [];
    ctx.lineWidth = Math.max(2, Math.round(canvas.width / 320));
    ctx.font = `600 ${Math.max(12, Math.round(canvas.width / 40))}px sans-serif`;
    let drawn = 0;
    for (const t of tracks) {
      // Çekirdek kutusu normalize {x,y,w,h} nesnesidir (v13 düzeltmesi:
      // dizi sanılması kutuların hiç yakılmamasına yol açıyordu).
      if (!t || !t.bbox || typeof t.bbox !== 'object') continue;
      const bx = Number(t.bbox.x); const by = Number(t.bbox.y);
      const bw = Number(t.bbox.w); const bh = Number(t.bbox.h);
      if (![bx, by, bw, bh].every(Number.isFinite) || bw <= 0 || bh <= 0) continue;
      const x = bx * canvas.width;
      const y = by * canvas.height;
      const w = bw * canvas.width;
      const h = bh * canvas.height;
      const labelTr = toTurkishLabel(t.label) || t.label || '';
      const pct = Number.isFinite(t.score) ? ` %${Math.round(t.score * 100)}` : '';
      const text = `${labelTr}${pct}`;
      ctx.strokeStyle = '#22c55e';
      roundRectPath(ctx, x, y, w, h, Math.min(12, w / 8));
      ctx.stroke();
      if (text) {
        const tw = ctx.measureText(text).width;
        const th = parseInt(ctx.font, 10) || 14;
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        roundRectPath(ctx, x, Math.max(0, y - th - 4), tw + 8, th + 4, 6);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, x + 4, Math.max(th, y - 6));
      }
      drawn += 1;
    }
    // Zaman damgası (kanıtlenebilirlik için karenin sol alt köşesine)
    const stampText = new Date().toLocaleString('tr-TR');
    const sw = ctx.measureText(stampText).width;
    const sh = parseInt(ctx.font, 10) || 14;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(0, canvas.height - sh - 8, sw + 12, sh + 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(stampText, 6, canvas.height - 8);
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.82), drawn };
  } catch {
    return null;
  }
}

async function cloudLabelFromServer() {
  const imageDataUrl = captureFrameDataUrl(640);
  if (!imageDataUrl) throw new Error('no_frame');
  // Kare yalnızca bu açık işlemle ve izin bayraklarıyla gönderilir (OM-001).
  return apiPost('/v1/cloud/analyze', { imageDataUrl, consentGranted: true, explicitAction: true });
}

// ---------------------------------------------------------------------------
// 1d) Sesli soruları da yerel beyne bağla (V1 askQuestion sarmalama)
// ---------------------------------------------------------------------------
// V1'in mikrofon akışı askQuestion'u doğrudan çağırır; düğme yakalaması
// bunu görmez. Sarmalama: önce yerel beyin dener, yanıtlarsa V1 akışı
// hiç başlamaz; yanıtlayamazsa özgün işlev aynen çağrılır.

function wrapAskQuestion() {
  try {
    const nativeAsk = window.askQuestion;
    if (typeof nativeAsk !== 'function' || window.__om2AskWrapped) return;
    window.__om2AskWrapped = true;
    window.askQuestion = function om2WrappedAsk(question, phoneAiApproved = false) {
      try {
        const q = String(question || '').trim();
        if (q && !phoneAiApproved && tryLocalAnswer(q)) {
          // Eller-serbest modda dinlemeyi V1 akışındaki gibi sürdür
          try {
            if (typeof state !== 'undefined' && state && state.handsfree
              && typeof startVoiceListening === 'function') {
              startVoiceListening();
            }
          } catch {
            /* dinleme sürdürülemezse sorun değil */
          }
          return undefined;
        }
      } catch {
        /* yerel beyin hatası V1 akışını engellemesin */
      }
      return nativeAsk(question, phoneAiApproved);
    };
    logEvent('beyin', 'sesli sorular yerel beyne bağlandı');
  } catch {
    /* sarmalama başarısızsa V1 akışı aynen sürer */
  }
}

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
// 2b) Erişilebilirlik + tema CSS'i (kabuk styles.css'ine dokunmadan eklenir)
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
    // Açık tema: yalnızca renk değişkenleri üzerine yazılır; düzen aynı kalır
    'body.om2-light{--bg:#eef2f7;--surface:#ffffff;--surface-2:#f1f5f9;--border:#cbd5e1;--text:#0f172a;--muted:#475569;color-scheme:light}',
    'body.om2-light .camera-box{background:#dbe4f0}',
    'body.om2-light .topbar,body.om2-light .bottom-nav{background:rgba(255,255,255,.94)}',
    // Görsel cila (v12): yalnızca katman kartı ve öğeleri; kabuk düzeni aynı
    'body{background:radial-gradient(1100px 560px at 82% -10%,rgba(56,189,248,.13),transparent 60%),radial-gradient(900px 520px at -10% 108%,rgba(129,140,248,.10),transparent 60%),var(--bg)}',
    '#om2-layer-card{background:linear-gradient(160deg,rgba(56,189,248,.12),rgba(15,23,42,.35) 48%,rgba(99,102,241,.10));border:1px solid rgba(125,211,252,.28);border-radius:18px;box-shadow:0 18px 42px -18px rgba(0,0,0,.75),inset 0 1px 0 rgba(255,255,255,.07);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}',
    '#om2-layer-card h2{background:linear-gradient(90deg,#7dd3fc,#a5b4fc);-webkit-background-clip:text;background-clip:text;color:transparent}',
    '#om2-layer-card h3,#om2-layer-card h4{letter-spacing:.02em}',
    '#om2-layer-card button{border-radius:12px;transition:transform .15s ease,box-shadow .15s ease,filter .15s ease}',
    '#om2-layer-card button:hover{filter:brightness(1.12)}',
    '#om2-layer-card button:active{transform:scale(.98)}',
    '#om2-layer-card .primary{background:linear-gradient(135deg,#0ea5e9,#6366f1);border:none;color:#fff;box-shadow:0 10px 22px -10px rgba(56,189,248,.85)}',
    '#om2-layer-card input[type="range"]{accent-color:#38bdf8;width:100%}',
    '#om2DiagList{list-style:none;padding:0;margin:0;display:grid;gap:6px}',
    '#om2DiagList li{background:rgba(125,211,252,.08);border:1px solid rgba(125,211,252,.16);border-radius:10px;padding:6px 10px;font-size:.85em}',
    '#om2FramePreview{border-radius:14px;box-shadow:0 12px 30px -14px rgba(0,0,0,.8)}',
    'body.om2-light #om2-layer-card{background:linear-gradient(160deg,#ffffff,#eaf4ff 55%,#eef2ff);border-color:#bae6fd;box-shadow:0 16px 36px -20px rgba(14,116,233,.45)}',
    'body.om2-light #om2DiagList li{background:#eef6ff;border-color:#dbeafe}',
  ].join('\n');
  document.head.appendChild(style);
}

function applyTheme() {
  let light = false;
  try {
    light = localStorage.getItem('om2_theme') === 'light';
  } catch {
    /* tercih okunamazsa koyu tema (V1 varsayılanı) */
  }
  document.body.classList.toggle('om2-light', light);
  return light;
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
// 3b) Vendor kitaplıkları yüklenemediyse CDN yedeği (site asla kilitlenmesin)
// ---------------------------------------------------------------------------

const VENDOR_FALLBACKS = [
  ['faceapi', 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/dist/face-api.js'],
  ['cocoSsd', 'https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js'],
  ['mobilenet', 'https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1/dist/mobilenet.min.js'],
  ['Peer', 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'],
];

function loadScriptOnce(src) {
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

async function ensureVendorGlobals() {
  for (const [globalName, src] of VENDOR_FALLBACKS) {
    if (window[globalName]) continue;
    const ok = await loadScriptOnce(src);
    if (ok) {
      setLocalStatus(`Yerel kitaplık (${globalName}) yüklenemedi; yedeği CDN'den alındı.`);
      logEvent('vendor', `${globalName} CDN yedeğinden alındı`);
    }
  }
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
  cropCheckAt: new Map(),
  lastClsAt: 0,
  errorShown: false,
  statusEl: null,
  toggleBtn: null,
  serverStatusEl: null,
  diagEl: null,
  installBtn: null,
  detectEwma: null,
  adaptiveMs: null,
  adaptAt: 0,
};

// Tanılama olay günlüğü (yalnızca bu oturumda, son 12 olay)
const diagLog = [];

function renderDiag() {
  const ul = localState.diagEl;
  if (!ul) return;
  ul.replaceChildren(...diagLog.map((text) => {
    const li = document.createElement('li');
    li.textContent = text;
    return li;
  }));
}

function logEvent(kind, message) {
  diagLog.unshift(`${new Date().toLocaleTimeString('tr-TR')} · ${kind}: ${message}`);
  if (diagLog.length > 12) diagLog.pop();
  renderDiag();
}

function setLocalStatus(text) {
  if (localState.statusEl) localState.statusEl.textContent = text;
}

function setServerStatus(text) {
  if (localState.serverStatusEl) localState.serverStatusEl.textContent = text;
}

function fpsText() {
  return (localState.tickTimes.length / 5).toFixed(1).replace('.', ',');
}

function effectiveScanMs() {
  return localState.adaptiveMs ?? getProfile().scanMs;
}

// Tarama aralığı tabanı (v14 — kullanıcı isteği): tarama en düşük aralıkla başlar;
// gerçek kadansı çıkarım süresi belirler, aralık yalnızca yavaşlamada uzar.
const SCAN_FLOOR_MS = 5;
const SCAN_CEIL_MS = 2500;

/** Ölçülen kare süresine göre tarama aralığını uyarlar (takılmayı ve ısınmayı azaltır). */
function adaptInterval() {
  if (!localState.on || localState.detectEwma == null) return;
  const base = getProfile().scanMs;
  const now = Date.now();
  if (now - (localState.adaptAt || 0) < 4000) return;
  const ewma = localState.detectEwma;
  let next = localState.adaptiveMs ?? SCAN_FLOOR_MS;
  let changed = false;
  if (ewma > base * 1.6 && next < SCAN_CEIL_MS) {
    // Isınma/yavaşlık koruması: aralığı uzat (2,5 sn tavan)
    next = Math.min(SCAN_CEIL_MS, Math.max(next * 1.25, ewma * 1.2));
    changed = true;
  } else if (ewma < base * 0.8) {
    // Hızlı: tabana (5 ms) doğru kısalt; profil aralığının altına inilebilir
    const shrunk = Math.max(SCAN_FLOOR_MS, Math.floor(next * 0.7));
    if (shrunk !== next) {
      next = shrunk;
      changed = true;
    }
  }
  if (changed) {
    localState.adaptiveMs = Math.round(next);
    localState.adaptAt = now;
    restartLocalTimer();
    setLocalStatus(localStatusLine());
    logEvent('adaptif', `tarama aralığı ${localState.adaptiveMs} ms`);
  }
}

/** Son kareler arası ölçülen gerçek kadans (ms); yetersiz veride null. */
function measuredPeriodMs() {
  const ts = localState.tickTimes;
  if (!Array.isArray(ts) || ts.length < 2) return null;
  const span = ts[ts.length - 1] - ts[0];
  const period = Math.round(span / (ts.length - 1));
  return Number.isFinite(period) && period > 0 ? period : null;
}

function formatCapturedAt(date) {
  // V1 kaydıyla aynı biçim: "YYYY-MM-DD HH:MM:SS"
  return `${date.toISOString().slice(0, 10)} ${date.toTimeString().slice(0, 8)}`;
}

/** Aktif kare kaynağı: cihaz/telefon video öncelikli, yoksa IP kamera görseli. */
function frameEl() {
  const video = document.getElementById('camVideo');
  if (video && video.readyState >= 2 && video.videoWidth > 0) return video;
  const img = document.getElementById('ipCamImg');
  if (img && img.complete && img.naturalWidth > 0) return img;
  return null;
}

/**
 * Aynı bölgeye binen algılamalardan yalnızca en güvenileni bırakır.
 * Düşük eşikte model aynı nesneye birden çok sınıf verebilir; yanlış
 * etiketler ("kapı → buzdolabı") böylece tek etikete iner.
 * Çekirdeğin normalize {x,y,w,h} kutuları için `iou` kullanılır (v13 düzeltmesi:
 * önceki dizi biçimli hesap bu kutularla her zaman 0 dönüyordu).
 */
function suppressOverlaps(dets) {
  const sorted = [...dets].sort((p, q) => (q.score || 0) - (p.score || 0));
  const kept = [];
  for (const det of sorted) {
    if (!kept.some((k) => iou(k.bbox, det.bbox) >= OVERLAP_IOU)) kept.push(det);
  }
  return kept;
}

/** Kayıt/duyuru güven tabanı: kaydırıcı geçersiz kılınmışsa o değer, yoksa en az RECORD_MIN_CONF. */
function recordConfFloor() {
  try {
    const raw = localStorage.getItem('om2_conf_override');
    if (raw != null && Number.isFinite(parseFloat(raw))) return effectiveConf();
  } catch {
    /* tercih okunamazsa taban kuralı */
  }
  return Math.max(effectiveConf(), RECORD_MIN_CONF);
}

/** Onaylanan (streak ≥ 2) track'leri V1 nesne deposuna yazar; yeni etiketleri döndürür. */
function recordConfirmed(tracks, blockedLabels = new Set()) {
  const now = Date.now();
  const floor = recordConfFloor();
  const fresh = tracks.filter((t) => t.streak >= 2 && t.misses === 0 && (t.score || 0) >= floor);
  if (fresh.length === 0) return [];
  let objs = [];
  try {
    objs = JSON.parse(localStorage.getItem(V1_OBJECTS_KEY) || '[]');
    if (!Array.isArray(objs)) objs = [];
  } catch {
    objs = [];
  }
  const newly = [];
  for (const track of fresh) {
    const labelTr = toTurkishLabel(track.label);
    if (blockedLabels.has(labelTr)) continue; // çapraz doğrulama erteledi (v15)
    if ((now - (localState.recordedAt.get(labelTr) || 0)) < RECORD_COOLDOWN_MS) continue;
    localState.recordedAt.set(labelTr, now);
    objs.unshift({
      id: Date.now() + Math.floor(Math.random() * 1000),
      label: labelTr,
      confidence: Math.round(track.score * 100) / 100,
      captured_at: formatCapturedAt(new Date(now)),
      image_thumb: null,
    });
    newly.push(labelTr);
  }
  if (newly.length > 0) {
    try {
      localStorage.setItem(V1_OBJECTS_KEY, JSON.stringify(objs.slice(0, 120)));
    } catch {
      /* kota doluysa sessiz geç */
    }
  }
  return newly;
}

function ensureOverlay(el) {
  if (!el || !el.parentElement) return null;
  if (localState.canvas && localState.canvas.isConnected && localState.canvas.parentElement === el.parentElement) {
    return localState.canvas;
  }
  const canvas = document.createElement('canvas');
  canvas.id = 'om2Overlay';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5;';
  el.parentElement.appendChild(canvas);
  localState.canvas = canvas;
  return canvas;
}

/** Normalize bbox'u öğe kutusuna eşler (object-fit dikkate alınır). */
function mapBox(bbox, el, cw, ch) {
  const fit = getComputedStyle(el).objectFit || 'fill';
  const vw = el.videoWidth || el.naturalWidth || cw;
  const vh = el.videoHeight || el.naturalHeight || ch;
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

/** Yuvarlak köşeli dikdörtgen yolu (ctx.roundRect yoksa el yordamı). */
function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, rad);
    return;
  }
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawTracks(tracks, el) {
  const canvas = ensureOverlay(el);
  if (!el || !canvas) return;
  const cw = el.clientWidth;
  const ch = el.clientHeight;
  if (!cw || !ch) return;
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, cw, ch);
  ctx.lineWidth = 2.5;
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.shadowColor = 'rgba(56,189,248,.65)';
  ctx.shadowBlur = 8;
  for (const track of tracks) {
    if (!track.bbox) continue;
    const b = mapBox(track.bbox, el, cw, ch);
    ctx.strokeStyle = '#38bdf8';
    roundRectPath(ctx, b.x, b.y, b.w, b.h, 10);
    ctx.stroke();
    ctx.shadowBlur = 0;
    const label = toTurkishLabel(track.label);
    const pct = Number.isFinite(track.score) ? ` %${Math.round(track.score * 100)}` : '';
    const text = `${label}${pct}`;
    const tw = ctx.measureText(text).width;
    const ly = Math.max(0, b.y - 24);
    ctx.fillStyle = 'rgba(11,18,32,.88)';
    roundRectPath(ctx, b.x, ly, tw + 14, 22, 8);
    ctx.fill();
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText(text, b.x + 7, Math.max(15, ly + 15));
    ctx.shadowBlur = 8;
  }
  ctx.shadowBlur = 0;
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
  const el = frameEl();
  if (!el || typeof window.mobilenet === 'undefined') return null;
  try {
    if (!localState.mobilenetPromise) {
      localState.mobilenetPromise = window.mobilenet.load({ version: 2, alpha: 1.0 });
    }
    const model = await localState.mobilenetPromise;
    const preds = await model.classify(el, 3);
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

/**
 * Algılama kutusunun bölgesini bağlam payıyla kırpar ve büyütür (v15).
 * Küçük nesneler yakınlaştırılınca daha doğru sınıflandırılır.
 */
function cropCanvasFor(el, bbox) {
  const srcW = el.videoWidth || el.naturalWidth || 0;
  const srcH = el.videoHeight || el.naturalHeight || 0;
  if (!srcW || !srcH || !bbox) return null;
  const pad = 0.12;
  let sx = (bbox.x - bbox.w * pad) * srcW;
  let sy = (bbox.y - bbox.h * pad) * srcH;
  let sw = bbox.w * (1 + 2 * pad) * srcW;
  let sh = bbox.h * (1 + 2 * pad) * srcH;
  sx = Math.max(0, sx);
  sy = Math.max(0, sy);
  if (sx + sw > srcW) sw = srcW - sx;
  if (sy + sh > srcH) sh = srcH - sy;
  if (sw < 8 || sh < 8) return null;
  const scale = Math.min(4, Math.max(1, 224 / Math.min(sw, sh)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  try {
    ctx.drawImage(el, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch {
    return null;
  }
}

/**
 * Kırpı-yakınlaştır ile yeniden sınıflandırma (v15, madde 3):
 * küçük ve kararsız (güven < 0,70) algılamalarda bölge kırpılıp büyütülür;
 * kırpımdaki en güçlü etiket özgün etiketi belirgin farkla geçerse değiştirilir.
 */
async function reclassifyCrops(dets, el) {
  if (!localState.detector || dets.length === 0) return dets;
  const frameAspect = (el.videoWidth && el.videoHeight)
    ? el.videoWidth / el.videoHeight
    : (el.naturalWidth && el.naturalHeight ? el.naturalWidth / el.naturalHeight : 1);
  const out = [...dets];
  const order = out
    .map((d, i) => i)
    .filter((i) => {
      const d = out[i];
      const area = (d.bbox?.w || 0) * (d.bbox?.h || 0);
      return d.score < 0.7 && area < 0.12;
    })
    .sort((a, b) => out[a].score - out[b].score);
  let budget = 2;
  for (const idx of order) {
    if (budget-- <= 0) break;
    const det = out[idx];
    const crop = cropCanvasFor(el, det.bbox);
    if (!crop) continue;
    try {
      const cropDets = await localState.detector.detect(crop, effectiveConf());
      if (cropDets.length === 0) continue;
      const top = cropDets.reduce((m, d) => (d.score > m.score ? d : m), cropDets[0]);
      const same = cropDets.find((d) => d.label === det.label);
      const sameScore = same ? same.score : 0;
      if (top.label !== det.label
        && top.score >= 0.4
        && top.score >= sameScore + 0.15
        && aspectPlausible(top.label, det.bbox, frameAspect)) {
        logEvent('crop', `etiket düzeltildi: ${toTurkishLabel(top.label)} (önce: ${toTurkishLabel(det.label)})`);
        out[idx] = { ...det, label: top.label, score: Math.min(det.score, top.score) };
      }
    } catch {
      /* kırpma çıkarımı başarısızsa özgün etiket kalır */
    }
  }
  return out;
}

/**
 * MobileNet çapraz doğrulaması (v15, madde 2): kayda aday track'lerin bölgesi
 * sınıflandırıcıyla denetlenir; sınıflandırıcı güçlü biçimde (≥ %55) farklı bir
 * Türkçe etikete işaret ederse kayıt o karede ertelenir (kutular etkilenmez).
 */
async function crossCheckBlocked(candidates, el) {
  const blocked = new Set();
  if (typeof window.mobilenet === 'undefined' || candidates.length === 0) return blocked;
  const now = Date.now();
  let budget = 2;
  for (const t of candidates) {
    if (budget-- <= 0) break;
    const key = `${t.trackId}:${t.label}`;
    if (now - (localState.cropCheckAt.get(key) || 0) < 4000) continue;
    localState.cropCheckAt.set(key, now);
    const crop = cropCanvasFor(el, t.bbox);
    if (!crop) continue;
    try {
      if (!localState.mobilenetPromise) {
        localState.mobilenetPromise = window.mobilenet.load({ version: 2, alpha: 1.0 });
      }
      const model = await localState.mobilenetPromise;
      const preds = await model.classify(crop, 3);
      const top = preds && preds[0];
      if (!top || top.probability < 0.55) continue;
      const clsTr = imagenetTr(top.className);
      if (!clsTr) continue;
      const yoloTr = toTurkishLabel(t.label);
      if (clsTr !== yoloTr) {
        blocked.add(yoloTr);
        logEvent('çapraz', `kayıt ertelendi: YOLO "${yoloTr}", sınıflandırıcı "${clsTr}"`);
      }
    } catch {
      localState.mobilenetPromise = null;
    }
  }
  return blocked;
}

async function tickOnce() {
  const el = frameEl();
  if (!localState.on || !localState.detector || !el) return localState.lastTracks;
  if (localState.busy) return localState.lastTracks;
  localState.busy = true;
  try {
    const detectStart = performance.now();
    const dets = await localState.detector.detect(el, effectiveConf());
    const detectMs = performance.now() - detectStart;
    localState.detectEwma = localState.detectEwma == null
      ? detectMs
      : (localState.detectEwma * 0.7 + detectMs * 0.3);
    // En-boy oranı akıl kontrolü (v14): şeklen imkânsız etiketi ele
    const frameAspect = (el.videoWidth && el.videoHeight)
      ? el.videoWidth / el.videoHeight
      : (el.naturalWidth && el.naturalHeight ? el.naturalWidth / el.naturalHeight : 1);
    const plausible = dets.filter((d) => aspectPlausible(d.label, d.bbox, frameAspect));
    const verified = await reclassifyCrops(suppressOverlaps(plausible), el);
    const { tracks } = localState.tracker.update(verified);
    localState.lastTracks = tracks;
    drawTracks(tracks, el);
    // Çapraz doğrulama (v15): kayda adaylar sınıflandırıcıyla denetlenir
    const floorNow = recordConfFloor();
    const candidates = tracks.filter((t) => t.streak >= 2 && t.misses === 0 && (t.score || 0) >= floorNow);
    const blocked = await crossCheckBlocked(candidates, el);
    const freshLabels = recordConfirmed(tracks, blocked);
    if (freshLabels.length > 0) {
      logEvent('algılama', `kaydedildi: ${freshLabels.join(', ')}`);
      if (announceEnabled()) {
        const text = `Görüldü: ${freshLabels.join(', ')}.`;
        const addBubble = window.addChatBubble;
        if (typeof addBubble === 'function') addBubble('assistant', text, 'yerel · YOLO11n onay');
        if (voicePrefEnabled()) speakTr(text);
      }
    }
    adaptInterval();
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
      logEvent('hata', 'yerel YOLO döngüsü durduruldu');
    }
    return localState.lastTracks;
  } finally {
    localState.busy = false;
  }
}

async function ensureDetector() {
  if (localState.detector) return true;
  setLocalStatus('Yerel YOLO yükleniyor…');
  // Model tercihi (v14): varsayılan hızlı YOLO11n; YOLO11s seçilirse önce o denenir
  let wantSmall = false;
  try { wantSmall = localStorage.getItem('om2_model') === 's'; } catch { /* varsayılan hızlı */ }
  try {
    const det = new YoloDetector(wantSmall ? 'yolo11s.onnx' : 'yolo11n.onnx');
    await det.init();
    localState.detector = det;
    if (wantSmall) logEvent('yolo', 'YOLO11s kullanıldı (daha doğru, daha yavaş)');
    return true;
  } catch {
    if (wantSmall) {
      try {
        const det = new YoloDetector('yolo11n.onnx');
        await det.init();
        localState.detector = det;
        logEvent('yolo', 'YOLO11s bulunamadı; varsayılan hızlı modele (11n) düşüldü');
        return true;
      } catch {
        /* aşağıdaki genel hata mesajına düş */
      }
    }
    setLocalStatus('Yerel YOLO bulunamadı (vendor eksik) — V1 algılama aktif. Canlı sürümde model hazır gelir.');
    logEvent('hata', 'yerel YOLO modeli yüklenemedi');
    return false;
  }
}

function updateToggleUi() {
  if (localState.toggleBtn) {
    localState.toggleBtn.textContent = localState.on ? 'Yerel YOLO Algılama: Açık' : 'Yerel YOLO Algılama: Kapalı';
    localState.toggleBtn.setAttribute('aria-pressed', String(localState.on));
  }
}

function restartLocalTimer() {
  if (localState.timer) {
    clearInterval(localState.timer);
    localState.timer = null;
  }
  if (localState.on) {
    localState.timer = setInterval(() => { tickOnce().catch(() => {}); }, effectiveScanMs());
  }
}

function localStatusLine() {
  const profile = getProfile();
  let adaptiveNote = '';
  if (localState.adaptiveMs && localState.adaptiveMs !== profile.scanMs) {
    const adaptivePct = Math.round(((localState.adaptiveMs / profile.scanMs) - 1) * 100);
    if (adaptivePct > 0) adaptiveNote = ` (adaptif +%${adaptivePct})`;
    else if (adaptivePct <= -10) adaptiveNote = ` (adaptif %${adaptivePct})`;
    else adaptiveNote = ' (adaptif)';
  }
  const period = measuredPeriodMs();
  const cadence = period ? ` · ölçülen kadans ~${period} ms` : ' (hız ölçülüyor)';
  return localState.on
    ? `Yerel YOLO açık · profil: ${profile.name} · güven eşiği ${confTr()} · tarama aralığı ${effectiveScanMs()} ms${adaptiveNote}${cadence}`
    : `Yerel YOLO kapalı · güven eşiği ${confTr()} (V1 algılama aktif)`;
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
    ensureOverlay(frameEl());
    // Tarama en düşük aralıkla başlar (v14); yavaşsa adaptInterval uzatır
    localState.adaptiveMs = SCAN_FLOOR_MS;
    localState.adaptAt = 0;
    restartLocalTimer();
    setLocalStatus(localStatusLine());
    logEvent('yolo', 'yerel algılama açıldı');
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
    setLocalStatus(localStatusLine());
    logEvent('yolo', 'yerel algılama kapatıldı');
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
    addBubble('assistant', text, `yerel · YOLO11n · eşik ${confTr()}`);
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

function labeledField(labelText, inputEl) {
  const wrap = document.createElement('div');
  const label = document.createElement('label');
  label.className = 'field-label';
  label.textContent = labelText;
  label.appendChild(document.createElement('br'));
  label.appendChild(inputEl);
  wrap.appendChild(label);
  return wrap;
}

function checkRow(id, text, checked, onChange) {
  const label = document.createElement('label');
  label.className = 'check-row';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.id = id;
  input.checked = checked;
  input.addEventListener('change', () => onChange(input.checked));
  const span = document.createElement('span');
  span.textContent = text;
  label.append(input, span);
  return label;
}

async function handleCloudLabel() {
  if (!apiBase()) {
    setServerStatus('Önce yerel sunucu adresini girip kaydedin.');
    return;
  }
  setServerStatus('Sunucuya kare gönderiliyor (izinli işlem)…');
  try {
    const data = await cloudLabelFromServer();
    const labelTr = data?.suggestion?.labelTr;
    const text = labelTr
      ? `Sunucu kareden şu etiketi önerdi: ${labelTr}. Bu bir öneridir; kutu ve konum sunucudan gelmez.`
      : 'Sunucu yanıt verdi ancak etiket önerisi yoktu.';
    const addBubble = window.addChatBubble;
    if (typeof addBubble === 'function') addBubble('assistant', text, 'sunucu · yerel API');
    if (voicePrefEnabled()) speakTr(text);
    setServerStatus('Sunucu etiketi alındı (oturum kaydı tutulmadı).');
    logEvent('sunucu', 'kare etiketi alındı');
  } catch (err) {
    const code = err && err.code ? String(err.code) : '';
    const msg = code === 'cloud_not_configured'
      ? 'Sunucuda bulut anahtarı (GEMINI_API_KEY) tanımlı değil.'
      : code === 'unauthorized'
        ? 'Sunucu tokeni geçersiz ya da eksik.'
        : code === 'no_frame'
          ? 'Kare alınacak görüntü yok; kamerayı başlatın.'
          : 'Sunucuya ulaşılamadı ya da istek reddedildi.';
    setServerStatus(msg);
    logEvent('sunucu', `etiket hatası: ${code || 'bilinmiyor'}`);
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
    `Yerel YOLO algılama güven eşiği ${confTr()} — daha fazla nesne için düşürüldü; yanlış pozitifler üst üste kare onayıyla elenir.`,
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
  status.textContent = localStatusLine();
  card.appendChild(status);
  localState.statusEl = status;

  // Tarama profili seçimi
  const profileSelect = document.createElement('select');
  profileSelect.id = 'om2ProfileSelect';
  for (const [key, p] of Object.entries(PROFILES)) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = `${p.name} (${p.scanMs} ms, eşik ${p.conf.toFixed(2).replace('.', ',')})`;
    profileSelect.appendChild(opt);
  }
  profileSelect.value = getProfile().key;
  card.appendChild(labeledField('Tarama profili (yerel YOLO)', profileSelect));

  // Model seçimi (v14): varsayılan hızlı YOLO11n; 11s dosyası yoksa 11n'e düşülür
  const modelSelect = document.createElement('select');
  modelSelect.id = 'om2ModelSelect';
  const modelOpt = (value, text) => {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = text;
    return opt;
  };
  modelSelect.append(
    modelOpt('n', 'Hızlı — YOLO11n (varsayılan)'),
    modelOpt('s', 'Dengeli — YOLO11s (varsa)'),
  );
  try { modelSelect.value = localStorage.getItem('om2_model') === 's' ? 's' : 'n'; } catch { modelSelect.value = 'n'; }
  modelSelect.addEventListener('change', async () => {
    try { localStorage.setItem('om2_model', modelSelect.value); } catch { /* tercih kaydedilemezse sorun değil */ }
    localState.detector = null; // yeni modelle yeniden yükle
    if (localState.on) {
      setLocalEnabled(false);
      await setLocalEnabled(true);
    }
    logEvent('yolo', `model tercihi: ${modelSelect.value === 's' ? 'YOLO11s' : 'YOLO11n'}`);
  });
  card.appendChild(labeledField('Algılama modeli (yerel)', modelSelect));

  // Güven eşiği kaydırıcısı (profil üstü geçersiz kılma)
  const confRange = document.createElement('input');
  confRange.type = 'range';
  confRange.id = 'om2ConfRange';
  confRange.min = '0.10';
  confRange.max = '0.60';
  confRange.step = '0.05';
  const confValue = document.createElement('span');
  confValue.className = 'muted';
  const refreshConfUi = () => {
    const c = effectiveConf();
    confRange.value = String(c);
    confValue.textContent = `eşik: ${c.toFixed(2).replace('.', ',')}`;
  };
  confRange.addEventListener('input', () => {
    try {
      localStorage.setItem('om2_conf_override', confRange.value);
    } catch {
      /* kaydırıcı bu oturumla sınırlı kalır */
    }
    confValue.textContent = `eşik: ${Number(confRange.value).toFixed(2).replace('.', ',')}`;
    if (localState.on) setLocalStatus(localStatusLine());
  });
  profileSelect.addEventListener('change', () => {
    try {
      localStorage.setItem('om2_profile', profileSelect.value);
    } catch {
      /* profil bu oturumla sınırlı kalır */
    }
    refreshConfUi();
    if (localState.on) {
      restartLocalTimer();
      setLocalStatus(localStatusLine());
    }
  });
  const confReset = document.createElement('button');
  confReset.type = 'button';
  confReset.className = 'small-btn';
  confReset.textContent = 'Eşiği Sıfırla';
  confReset.addEventListener('click', () => {
    try {
      localStorage.removeItem('om2_conf_override');
    } catch {
      /* sıfırlama yalnızca bu oturumu etkiler */
    }
    refreshConfUi();
    if (localState.on) setLocalStatus(localStatusLine());
  });
  const confWrap = labeledField('Algılama güven eşiği (yerel YOLO)', confRange);
  confWrap.appendChild(confValue);
  confWrap.appendChild(confReset);
  card.appendChild(confWrap);
  refreshConfUi();

  // Konuşma hızı seçimi
  const speechSelect = document.createElement('select');
  speechSelect.id = 'om2SpeechSelect';
  for (const [value, text] of [['0.9', 'Yavaş'], ['1', 'Dengeli'], ['1.12', 'Hızlı']]) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = text;
    speechSelect.appendChild(opt);
  }
  try {
    speechSelect.value = String(speechRate());
  } catch {
    speechSelect.value = '1';
  }
  speechSelect.addEventListener('change', () => {
    try {
      sessionStorage.setItem('om2_speech_rate', speechSelect.value);
    } catch {
      /* hız bu oturumda uygulanamayabilir */
    }
  });
  card.appendChild(labeledField('Katman seslendirme hızı', speechSelect));

  // Onaylanan nesne duyurusu tercihi
  let announceInit = true;
  try {
    announceInit = localStorage.getItem('om2_announce') !== '0';
  } catch {
    announceInit = true;
  }
  card.appendChild(checkRow('om2AnnounceChk', 'Onaylanan nesneleri sesli duyur (yerel YOLO)', announceInit, (checked) => {
    try {
      localStorage.setItem('om2_announce', checked ? '1' : '0');
    } catch {
      /* tercih bu oturumla sınırlı kalır */
    }
  }));

  // Açık tema tercihi (varsayılan V1 koyu teması)
  card.appendChild(checkRow('om2ThemeChk', 'Açık tema kullan', applyTheme(), (checked) => {
    try {
      localStorage.setItem('om2_theme', checked ? 'light' : 'dark');
    } catch {
      /* tema bu oturumla sınırlı kalır */
    }
    document.body.classList.toggle('om2-light', checked);
  }));

  // Yerel sunucu köprüsü alanları (yalnızca oturum belleğinde)
  const apiBaseInput = document.createElement('input');
  apiBaseInput.type = 'url';
  apiBaseInput.id = 'om2ApiBase';
  apiBaseInput.placeholder = 'http://127.0.0.1:8787';
  apiBaseInput.autocomplete = 'off';
  try {
    apiBaseInput.value = apiBase();
  } catch {
    /* alan boş başlar */
  }
  card.appendChild(labeledField('Yerel sunucu adresi (services/api)', apiBaseInput));

  const apiTokenInput = document.createElement('input');
  apiTokenInput.type = 'password';
  apiTokenInput.id = 'om2ApiToken';
  apiTokenInput.placeholder = 'Sunucu tokeni (varsa)';
  apiTokenInput.autocomplete = 'off';
  card.appendChild(labeledField('Sunucu tokeni (oturumda tutulur)', apiTokenInput));

  const saveServerBtn = document.createElement('button');
  saveServerBtn.type = 'button';
  saveServerBtn.className = 'big-action primary full-w';
  saveServerBtn.id = 'om2ApiSave';
  saveServerBtn.textContent = 'Sunucu Ayarını Kaydet (yalnızca bu oturum)';
  saveServerBtn.addEventListener('click', () => {
    try {
      sessionStorage.setItem(API_BASE_KEY, apiBaseInput.value.trim().replace(/\/+$/, ''));
      if (apiTokenInput.value) sessionStorage.setItem(API_TOKEN_KEY, apiTokenInput.value);
      else sessionStorage.removeItem(API_TOKEN_KEY);
      setServerStatus(apiBase() ? 'Sunucu ayarı kaydedildi (oturum). Bilinmeyen sorular artık sunucuya sorulur.' : 'Sunucu adresi boş; yerel/V1 akışı kullanılır.');
      logEvent('sunucu', apiBase() ? 'adres kaydedildi' : 'adres temizlendi');
    } catch {
      setServerStatus('Ayar kaydedilemedi (oturum belleği kapalı olabilir).');
    }
  });
  card.appendChild(saveServerBtn);

  const cloudBtn = document.createElement('button');
  cloudBtn.type = 'button';
  cloudBtn.className = 'big-action accent full-w';
  cloudBtn.id = 'om2CloudBtn';
  cloudBtn.textContent = 'Bu Kare İçin Sunucu Etiketi Öner';
  cloudBtn.addEventListener('click', () => {
    handleCloudLabel().catch(() => {});
  });
  card.appendChild(cloudBtn);

  const serverStatus = document.createElement('p');
  serverStatus.id = 'om2ServerStatus';
  serverStatus.className = 'muted';
  serverStatus.textContent = apiBase()
    ? 'Sunucu tanımlı: bilinmeyen sorular yerel APIye gider; kare yalnızca düğmeyle ve izinli gönderilir.'
    : 'Sunucu tanımsız: sorular yerel beyin ve V1 akışıyla yanıtlanır. Kare cihazdan çıkmaz.';
  card.appendChild(serverStatus);
  localState.serverStatusEl = serverStatus;

  // Son kareyi kaydetme (yalnızca açık eylemle; önizleme bu oturumda)
  const capBtn = document.createElement('button');
  capBtn.type = 'button';
  capBtn.className = 'big-action primary full-w';
  capBtn.id = 'om2CapBtn';
  capBtn.textContent = 'Son Kareyi Kaydet';
  const frameImg = document.createElement('img');
  frameImg.id = 'om2FramePreview';
  frameImg.alt = 'Kaydedilen son kare';
  frameImg.hidden = true;
  frameImg.style.cssText = 'max-width:100%;border-radius:8px;margin-top:8px;';
  const frameLink = document.createElement('a');
  frameLink.id = 'om2FrameDownload';
  frameLink.textContent = 'Kaydedilen kareyi indir';
  frameLink.hidden = true;
  frameLink.setAttribute('download', 'om2-kare.jpg');
  capBtn.addEventListener('click', () => {
    const shot = captureAnnotatedFrame();
    const url = shot ? shot.dataUrl : captureFrameDataUrl();
    if (!url) {
      setServerStatus('Kaydedilecek görüntü yok; kamerayı başlatın.');
      return;
    }
    frameImg.src = url;
    frameImg.hidden = false;
    frameLink.href = url;
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    frameLink.setAttribute('download',
      `om2-kare-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.jpg`);
    frameLink.hidden = false;
    const drawn = shot ? shot.drawn : 0;
    logEvent('kare', drawn > 0
      ? `son kare ${drawn} kutuyla kaydedildi (yalnızca bu oturumda)`
      : 'son kare kaydedildi (yalnızca bu oturumda)');
  });
  card.append(capBtn, frameImg, frameLink);

  // Tanılama olay günlüğü (yalnızca bu oturum)
  const diagTitle = document.createElement('h4');
  diagTitle.textContent = 'Tanılama olayları (bu oturum)';
  card.appendChild(diagTitle);
  const diagList = document.createElement('ul');
  diagList.id = 'om2DiagList';
  diagList.className = 'muted';
  card.appendChild(diagList);
  localState.diagEl = diagList;
  renderDiag();

  // Tanılama günlüğünü indirme (v14; sorun bildirimi için kanıt dosyası)
  const diagBtn = document.createElement('button');
  diagBtn.type = 'button';
  diagBtn.className = 'big-action full-w';
  diagBtn.id = 'om2DiagDownloadBtn';
  diagBtn.textContent = 'Tanılama Günlüğünü İndir';
  diagBtn.addEventListener('click', () => {
    const head = [
      'Oculus Mini 2 tanılama günlüğü',
      `Katman sürümü: ${LAYER_VERSION}`,
      `Dışa aktarım: ${new Date().toLocaleString('tr-TR')}`,
      '',
    ];
    const body = diagLog.length > 0 ? [...diagLog] : ['(kayıtlı olay yok)'];
    const blob = new Blob([[...head, ...body].join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    a.href = url;
    a.download = `om2-tanilama-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    logEvent('tanilama', 'günlük indirildi');
  });
  card.appendChild(diagBtn);

  // PWA kurulum düğmesi (yalnızca tetiklenebilirse görünür)
  const installBtn = document.createElement('button');
  installBtn.type = 'button';
  installBtn.className = 'big-action primary full-w';
  installBtn.id = 'om2InstallBtn';
  installBtn.textContent = 'Ana Ekrana Ekle';
  installBtn.hidden = !deferredInstallPrompt;
  installBtn.addEventListener('click', () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    deferredInstallPrompt = null;
    installBtn.hidden = true;
  });
  card.appendChild(installBtn);
  localState.installBtn = installBtn;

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

let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  if (localState.installBtn) localState.installBtn.hidden = false;
});

function maybeWelcome() {
  try {
    if (localStorage.getItem('om2_welcomed') === '1') return;
    const log = document.getElementById('chatLog');
    if (!log || log.children.length > 0) return;
    if (typeof window.addChatBubble !== 'function') return;
    window.addChatBubble(
      'assistant',
      'Merhaba! Ben cihaz içi yerel katmanım. "Anahtarı en son ne zaman gördün?" gibi hafıza ve "Önümde ne var?" gibi sahne sorularını internet olmadan yanıtlarım. Gizlilik ekranından yerel YOLO algılamayı açabilirsin.',
      'yerel katman',
    );
    localStorage.setItem('om2_welcomed', '1');
  } catch {
    /* karşılama gösterilemezse sorun değil */
  }
}

injectA11yCss();
applyTheme();
repointApkLink();
wrapAskQuestion();
injectStatusCard().catch(() => { /* kart gösterilemezse uygulama etkilenmesin */ });
ensureVendorGlobals().catch(() => {});
setTimeout(maybeWelcome, 400);
try {
  if (localStorage.getItem('om2_local_yolo') === '1') {
    setTimeout(() => { setLocalEnabled(true).catch(() => {}); }, 800);
  }
} catch {
  /* tercih okunamazsa katman kapalı başlar */
}
window.__OM2_ENHANCE__ = { version: LAYER_VERSION, buildMemoryFromV1, localState };
