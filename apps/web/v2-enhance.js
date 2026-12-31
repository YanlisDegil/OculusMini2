/**
 * Oculus Mini 2 — Üst Katman (v2-enhance.1)
 *
 * Birebir V1 kabuğu (`index.html`, `styles.css`, `app.js`, `icon.svg`)
 * değiştirilmeden üzerine eklenen katman. Kabuk dosyalarına dokunmaz;
 * yalnızca DOM üzerinden çalışır (bkz. docs/design.md).
 *
 * Yapabildikleri:
 *  1) Yerel beyin: Asistan'da hafıza/yardım/kişi sorularını internet
 *     olmadan, çekirdek `routeIntent` + V1 nesne deposu üzerinden yanıtlar.
 *     Yanıtlanamayan soru V1 akışına (bulut) aynen bırakılır.
 *  2) Sahte hassasiyet temizliği: V1'in ürettiği "%92 güven" ve kutudan
 *     türetilen metre mesafesi metinlerini ekrandan kaldırır (OM-011/022).
 *  3) Dinamik düğüm sanitizasyonu: sonradan eklenen öğelerde olay
 *     yöneticisi niteliklerini ve `javascript:` adreslerini söker (OM-005
 *     hafifletmesi; kabuk içi `innerHTML` kullanımları ayrıca izlenir).
 *  4) APK↓ bağlantısını V2 deposuna yönlendirir.
 *  5) Gizlilik ekranına yerel model mevcudiyeti kartı ekler (dürüst durum).
 */

import { ObjectMemory, routeIntent, scrubFakePrecision } from '../packages/core/src/index.js';

const LAYER_VERSION = '2.0.0-enhance.1';
const V1_OBJECTS_KEY = 'anikolye_objects_v1'; // V1 app.js LS_KEYS.OBJECTS
const V2_RELEASES_URL = 'https://github.com/YanlisDegil/OculusMini2/releases';

// ---------------------------------------------------------------------------
// 1) Yerel beyin — V1 nesne deposundan ObjectMemory kurar
// ---------------------------------------------------------------------------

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
    const lastSeen = Number(item.lastSeenAt ?? item.lastSeen ?? item.ts ?? item.time);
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
  const routed = routeIntent(question, {
    memory: buildMemoryFromV1(),
    tracks: [],
    capabilities: { detector: false, cloudAi: false },
  });
  // Canlı sahne sorularını V1'in kendi algılayıcısı yanıtlasın; katman
  // kamerayı okumuyorken boş sahne anlatmak yanıltıcı olur.
  if (routed.intent === 'unknown' || routed.intent === 'scene.describe') return false;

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
// 2) Sahte hassasiyet temizliği + dinamik düğüm sanitizasyonu
// ---------------------------------------------------------------------------

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'SELECT']);
const REMOVE_TAGS = new Set(['IFRAME', 'OBJECT', 'EMBED']);

function scrubTextNode(node) {
  const before = node.nodeValue;
  if (!before || !before.trim()) return;
  const after = scrubFakePrecision(before);
  if (after !== before) node.nodeValue = after;
}

function sanitizeElement(el) {
  if (REMOVE_TAGS.has(el.tagName)) {
    el.remove();
    return;
  }
  for (const attr of [...el.attributes]) {
    const name = attr.name.toLocaleLowerCase('tr-TR');
    if (name.startsWith('on')) {
      el.removeAttribute(attr.name);
    } else if (['href', 'src', 'action', 'formaction'].includes(name)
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
// 4) Gizlilik ekranına yerel durum kartı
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

  const list = document.createElement('ul');
  const items = [
    'Bu katman V1 kabuğunu değiştirmez; yalnızca hafıza ve yardım sorularını internet olmadan yanıtlar.',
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
  screen.appendChild(card);

  const [yolo, faceApi] = await Promise.all([
    probeVendorFile('./vendor/yolo11n.onnx'),
    probeVendorFile('./vendor/face-api.esm.js'),
  ]);
  itemEls[1].textContent =
    `Yerel modeller (vendor): YOLO ${yolo ? 'hazır' : 'yok'} · yüz motoru ${faceApi ? 'hazır' : 'yok'}. `
    + 'Bilgisayarınızda/cihazınızda bu dosyalar yoksa katman çevrimdışı beyin ile çalışır; algılama V1 akışındadır.';
}

// ---------------------------------------------------------------------------
// Başlat
// ---------------------------------------------------------------------------

repointApkLink();
injectStatusCard().catch(() => { /* kart gösterilemezse uygulama etkilenmesin */ });
window.__OM2_ENHANCE__ = { version: LAYER_VERSION, buildMemoryFromV1 };
