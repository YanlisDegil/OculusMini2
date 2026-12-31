/**
 * Oculus Mini 2 web uygulaması (Devre §046-069, §180).
 * İş kuralları packages/core'da; bu dosya yalnızca UI + adaptör bağlamasıdır.
 * Güvenlik: kullanıcı/model girdisi innerHTML ile ASLA yazılmaz (OM-005);
 * olaylar addEventListener/delegation ile bağlanır, inline handler yoktur.
 */
import {
  Tracker, ScanLoop, ObjectMemory, ConsentRegistry, DEFAULT_CONFIG, validateConfig,
  routeIntent, toTurkishLabel, framePosition, formatSceneSummary, formatLastSeen,
  matchFace, validateEnrollment, evaluateFrameSend, makeVlmCorrection, applyVlmCorrection,
  makeDetection,
} from '../packages/core/src/index.js';
import {
  LocalCameraSource, IpImageSource, DemoCanvasSource, DemoDetector, YoloDetector,
  ModelMissingError, FaceEngine, SpeechAdapter, LocalStore, SecureProfileStore, BridgeClient,
} from './src/adapters.js';

const $ = (id) => document.getElementById(id);
const store = new LocalStore();
const secureProfiles = new SecureProfileStore(store);
const speech = new SpeechAdapter();

function loadSettings() {
  try {
    const raw = localStorage.getItem('om2.settings.v1');
    if (!raw) return { ...DEFAULT_CONFIG };
    const parsed = JSON.parse(raw);
    // Yalnızca hassas olmayan ayarlar saklanır; anahtar/token ASLA (OM-003).
    const allowed = ['fontScale', 'speechRate', 'voiceRepliesEnabled', 'scanIntervalMs',
      'confidenceThreshold', 'retentionDays', 'cloudAiEnabled', 'faceRecognitionEnabled'];
    const subset = {};
    for (const k of allowed) if (k in parsed) subset[k] = parsed[k];
    return validateConfig(subset).config;
  } catch { return { ...DEFAULT_CONFIG }; }
}
function saveSettings() {
  const { fontScale, speechRate, voiceRepliesEnabled, scanIntervalMs, confidenceThreshold,
    retentionDays, cloudAiEnabled, faceRecognitionEnabled } = config;
  localStorage.setItem('om2.settings.v1', JSON.stringify({
    fontScale, speechRate, voiceRepliesEnabled, scanIntervalMs, confidenceThreshold,
    retentionDays, cloudAiEnabled, faceRecognitionEnabled,
  }));
}

let config = loadSettings();
document.documentElement.dataset.font = config.fontScale;

const tracker = new Tracker({ maxMissed: config.trackingMaxMissed });
const memory = new ObjectMemory({ maxRecords: config.maxMemoryRecords, retentionDays: config.retentionDays });
const registry = new ConsentRegistry();
const recordedTracks = new Set();
const logLines = [];

let activeSource = null;
let activeDetector = null;
let demoDetector = new DemoDetector();
let yoloDetector = new YoloDetector();
let yoloReady = false;
let scanLoop = null;
let scanning = false;
let frameSeq = 0;
let bridge = null;
let apiTokenMemory = ''; // yalnızca oturum belleği (OM-003)
let faceEngine = new FaceEngine();
let enrollmentSamples = [];
let identifiedCooldown = new Map();
let lastAnnouncedSummary = '';
let lastAnnounceAt = 0;

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function announce(text) {
  const region = $('announcer');
  region.textContent = '';
  requestAnimationFrame(() => { region.textContent = text; });
}
function logEvent(name) {
  const line = `${new Date().toLocaleTimeString('tr-TR')} — ${name}`;
  logLines.unshift(line);
  if (logLines.length > 40) logLines.pop();
  const list = $('diagLog');
  list.replaceChildren(...logLines.map((l) => el('li', l)));
}
function downloadJson(filename, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = el('a');
  a.href = url; a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// --- Bildirim / konuşma ---
function speak(text, { announceToo = true } = {}) {
  speech.speak(text, { rate: config.speechRate, enabled: config.voiceRepliesEnabled });
  if (announceToo) announce(text);
}

// --- Sekmeler (ARIA) ---
function selectPanel(panelId) {
  document.querySelectorAll('[role="tab"]').forEach((tab) => {
    const selected = tab.dataset.panel === panelId;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(tab.dataset.panel).hidden = !selected;
  });
}
document.querySelectorAll('[role="tab"]').forEach((tab) => {
  tab.addEventListener('click', () => selectPanel(tab.dataset.panel));
  tab.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const tabs = [...document.querySelectorAll('[role="tab"]')];
    const i = tabs.indexOf(tab);
    const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    selectPanel(next.dataset.panel);
    next.focus();
  });
});

// --- Kaynak ve algılayıcı seçimi ---
function currentSourceKind() { return $('sourceSelect').value; }
function makeSource(kind) {
  if (kind === 'local') return new LocalCameraSource($('video'));
  if (kind === 'ip') return new IpImageSource($('ipImg'));
  if (kind === 'demo') return new DemoCanvasSource($('demoCanvas'));
  return { label: 'WebRTC köprüsü', frame: () => $('video').readyState >= 2 ? $('video') : null, start: async () => {}, stop: () => {} };
}
function showSourceSurface(kind) {
  $('video').hidden = !(kind === 'local' || kind === 'bridge');
  $('ipImg').hidden = kind !== 'ip';
  $('demoCanvas').hidden = kind !== 'demo';
  $('ipRow').hidden = kind !== 'ip';
  $('simBadge').hidden = !(kind === 'demo' || $('detectorSelect').value === 'demo');
}
function fitOverlay() {
  const wrap = document.querySelector('.video-wrap');
  const canvas = $('overlay');
  canvas.width = wrap.clientWidth;
  canvas.height = wrap.clientHeight;
}
function drawOverlay(tracks) {
  const canvas = $('overlay');
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const frame = activeSource?.frame();
  const fw = frame?.videoWidth || frame?.naturalWidth || frame?.width || 640;
  const fh = frame?.videoHeight || frame?.naturalHeight || frame?.height || 480;
  const scale = Math.min(canvas.width / fw, canvas.height / fh);
  const ox = (canvas.width - fw * scale) / 2;
  const oy = (canvas.height - fh * scale) / 2;
  ctx.font = '600 15px system-ui, sans-serif';
  for (const t of tracks) {
    if (!t.bbox) continue;
    const x = ox + t.bbox.x * fw * scale;
    const y = oy + t.bbox.y * fh * scale;
    const w = t.bbox.w * fw * scale;
    const h = t.bbox.h * fh * scale;
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);
    const label = `${toTurkishLabel(t.label)} ${t.score.toFixed(2)}`;
    const tw = ctx.measureText(label).width + 12;
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(x, Math.max(0, y - 24), tw, 22);
    ctx.fillStyle = '#f1f5f9';
    ctx.fillText(label, x + 6, Math.max(16, y - 8));
  }
}

async function ensureDetector() {
  if ($('detectorSelect').value === 'demo') { activeDetector = demoDetector; return; }
  if (!yoloReady) {
    try {
      await yoloDetector.init();
      yoloReady = true;
      $('homeModelStatus').textContent = 'YOLO11n hazır (yerel, çevrimdışı çalışır)';
      logEvent('YOLO11n modeli yüklendi');
    } catch (err) {
      const yoloMsg = err instanceof ModelMissingError
        ? `Model dosyası eksik (${err.file}). Kurulum: scripts/fetch-models.mjs çalıştırın. Şimdilik simülasyon algılayıcı kullanılacak.`
        : `Model yüklenemedi: ${err.message} Şimdilik simülasyon algılayıcı kullanılacak.`;
      $('homeModelStatus').textContent = 'YOLO11n yüklü değil (simülasyon kullanılabilir)';
      announce(yoloMsg);
      logEvent('model_missing');
      $('detectorSelect').value = 'demo';
      showSourceSurface(currentSourceKind());
    }
  }
  activeDetector = yoloReady ? yoloDetector : demoDetector;
}

// --- Tarama yaşam döngüsü (§048, §201) ---
async function startScan() {
  if (scanning) return;
  fitOverlay();
  await ensureDetector();
  const kind = currentSourceKind();
  showSourceSurface(kind);
  activeSource = makeSource(kind);
  try {
    if (kind === 'ip') {
      const url = $('ipUrl').value.trim();
      if (!url) { announce('IP kamera adresini girin.'); return; }
      activeSource.setUrl(url);
    }
    await activeSource.start();
    if (kind === 'bridge' && $('video').readyState < 2) {
      announce('Köprü akışı henüz yok. Önce Cihazlar bölümünden biletinizi doğrulayın.');
      return;
    }
  } catch (err) {
    announce(`Kamera başlatılamadı: ${err.message}. İzinleri kontrol edin veya başka kaynak seçin.`);
    logEvent('camera_unavailable');
    return;
  }
  scanning = true;
  tracker.reset();
  recordedTracks.clear();
  $('btnStartCam').disabled = true;
  $('btnToggleScanHero').textContent = 'Taramayı Durdur';
  $('btnStopCam').disabled = false;
  $('homeCameraStatus').textContent = `${activeSource.label} açık`;
  $('cameraStatus').textContent = scanningText();
  logEvent('tarama başladı');
  announce('Tarama başladı.');
  scanLoop = new ScanLoop({
    intervalMs: config.scanIntervalMs,
    budgetMs: 400,
    onAdaptive: (level) => logEvent(`adaptif kademe ${level} (cihaz yükü yüksek)`),
    work: scanOnce,
  });
  scanLoop.start();
}
function scanningText() {
  return `Tarama çalışıyor (${activeSource?.label}). Hedef aralık ölçülen değerlerle Tanılama bölümünde gösterilir.`;
}
function stopScan({ silent = false } = {}) {
  scanLoop?.stop();
  scanLoop = null;
  if (activeSource) { try { activeSource.stop(); } catch { /* temizlik */ } }
  activeSource = null;
  tracker.reset();
  recordedTracks.clear();
  const ctx = $('overlay').getContext('2d');
  ctx.clearRect(0, 0, $('overlay').width, $('overlay').height);
  scanning = false;
  $('btnStartCam').disabled = false;
  $('btnToggleScanHero').textContent = 'Taramayı Başlat';
  $('btnStopCam').disabled = true;
  $('homeCameraStatus').textContent = 'Kapalı';
  $('cameraStatus').textContent = 'Kamera kapalı.';
  $('sceneSummary').textContent = 'Tarama durdu.';
  renderTracks([]);
  if (!silent) { announce('Tarama durduruldu.'); logEvent('tarama durdu'); }
}

async function scanOnce() {
  frameSeq += 1;
  const frame = activeSource?.frame();
  if (!frame) return;
  const isDemoDetector = activeDetector === demoDetector;
  let detections;
  try {
    detections = isDemoDetector
      ? await demoDetector.detect(frame)
      : await yoloDetector.detect(frame, config.confidenceThreshold);
  } catch (err) {
    logEvent(`algılama hatası: ${err.code || 'error'}`);
    return;
  }
  const { tracks, ended } = tracker.update(detections);
  drawOverlay(tracks);

  // Doğrulanmış track'leri hafızaya işle (track başına bir kez; OM-030)
  for (const t of tracks) {
    if (tracker.isVerificationReady(t.trackId, 3) && !recordedTracks.has(t.trackId)) {
      recordedTracks.add(t.trackId);
      const entry = memory.observe({
        trackId: t.trackId, labelTr: toTurkishLabel(t.label),
        source: t.kind === 'demo' ? 'simülasyon (test)' : 'kamera',
        score: t.score,
      });
      await store.put('memory', entry);
      logEvent(`hafıza kaydı: ${entry.labelTr}`);
      renderHomeLastSeen();
    }
  }
  for (const t of ended) {
    recordedTracks.delete(t.trackId);
    const entry = memory.entries.get(t.trackId);
    if (entry) await store.put('memory', entry);
  }

  // Sahne özeti + ekran okuyucu duyurusu (sınırlı sıklıkta; her kare değil)
  const summaryItems = tracks.map((t) => ({ labelTr: toTurkishLabel(t.label), bbox: t.bbox }));
  const summary = formatSceneSummary(summaryItems);
  $('sceneSummary').textContent = summary;
  renderTracks(tracks);
  const now = Date.now();
  if (summary !== lastAnnouncedSummary && now - lastAnnounceAt > 4000 && tracks.length > 0) {
    lastAnnouncedSummary = summary;
    lastAnnounceAt = now;
    announce(summary);
  }
  updateStatsUi();
  maybeIdentifyPerson(frame);
}

// --- İzinli kişi eşleştirme (yalnızca açıkken; §106 korumaları) ---
async function maybeIdentifyPerson(frame) {
  if (!config.faceRecognitionEnabled || !faceEngine.available) return;
  if (currentSourceKind() !== 'local') return;
  if (frameSeq % 45 !== 0) return;
  try {
    const profiles = (await secureProfiles.listProfiles()).filter((p) => registry.isGranted(p.id));
    if (profiles.length === 0) return;
    const capture = await faceEngine.capture($('video'));
    if (!capture.ok || !capture.descriptor) return;
    const withDescriptors = [];
    for (const p of profiles) {
      const descriptors = await secureProfiles.loadDescriptors(p.id);
      if (descriptors) withDescriptors.push({ ...p, descriptors });
    }
    const result = matchFace(capture.descriptor, withDescriptors, config.faceMatchThreshold);
    if (result.matched && result.profileId) {
      const last = identifiedCooldown.get(result.profileId) || 0;
      if (Date.now() - last > 60000) {
        identifiedCooldown.set(result.profileId, Date.now());
        const person = withDescriptors.find((p) => p.id === result.profileId);
        speak(`Tanıdık bir yüz: ${person?.name || ''}`);
        logEvent('izinli kişi eşleşmesi');
      }
    }
  } catch { /* eşleştirme hatası taramayı durdurmaz */ }
}

function renderTracks(tracks) {
  const list = $('trackList');
  list.replaceChildren();
  for (const t of tracks) {
    const pos = t.bbox ? framePosition(t.bbox) : null;
    const li = el('li');
    const main = el('span', `${toTurkishLabel(t.label)} — güven ${t.score.toFixed(2)}`, 'grow');
    li.append(main);
    if (pos) {
      const where = pos.horizontal === 'orta' ? 'görüntünün ortası' : `görüntünün ${pos.horizontal === 'sol' ? 'solu' : 'sağı'}`;
      li.append(el('span', where));
    }
    li.append(el('span', t.kind === 'demo' ? '(simülasyon)' : ''));
    list.append(li);
  }
  if (tracks.length === 0) list.append(el('li', 'Şu an izlenen nesne yok.'));
}

let statsLastAt = 0;
function updateStatsUi() {
  const now = Date.now();
  if (now - statsLastAt < 800 || !scanLoop) return;
  statsLastAt = now;
  const s = scanLoop.stats();
  $('homeFps').textContent = `${s.measuredFps} tarama/sn (ölçülen)`;
  $('homeScanAge').textContent = `Tamamlanan: ${s.completed} · p95: ${s.p95Ms} ms · atlanan kare: ${s.skippedSlots}`;
  renderDiag(s);
}

// --- Ana görünüm son görülenler ---
function renderHomeLastSeen() {
  const list = $('homeLastSeen');
  list.replaceChildren();
  const entries = memory.list().slice(0, 5);
  if (entries.length === 0) {
    list.append(el('li', 'Henüz kayıt yok. Taramayı başlatın veya Nesne Hafızası bölümünden el ile kayıt ekleyin.'));
    return;
  }
  for (const e of entries) list.append(el('li', formatLastSeen(e)));
}

// --- Nesne hafızası bölümü ---
function renderMemory() {
  const q = $('memorySearch').value.trim();
  const list = $('memoryList');
  list.replaceChildren();
  let entries = memory.list();
  if (q) entries = entries.filter((e) => e.labelTr.toLocaleLowerCase('tr-TR').includes(q.toLocaleLowerCase('tr-TR')));
  if (entries.length === 0) { list.append(el('li', 'Kayıt bulunamadı.')); return; }
  for (const e of entries) {
    const li = el('li');
    li.append(el('span', formatLastSeen(e), 'grow'));
    li.append(el('span', `(${e.source})`));
    const del = el('button', 'Sil', 'btn');
    del.type = 'button';
    del.dataset.deleteId = e.id;
    del.setAttribute('aria-label', `${e.labelTr} kaydını sil`);
    li.append(del);
    list.append(li);
  }
}
$('memorySearch').addEventListener('input', renderMemory);
$('memoryList').addEventListener('click', async (e) => {
  const id = e.target?.dataset?.deleteId;
  if (!id) return;
  memory.remove(id);
  await store.delete('memory', id);
  renderMemory(); renderHomeLastSeen();
  announce('Kayıt silindi.');
});
$('manualForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const entry = memory.addManual({
    labelTr: $('manualLabel').value, zone: $('manualZone').value || null,
  });
  await store.put('memory', entry);
  $('manualLabel').value = ''; $('manualZone').value = '';
  renderMemory(); renderHomeLastSeen();
  announce('Kayıt eklendi.');
});
$('btnExportMemory').addEventListener('click', () => downloadJson('oculus-mini-2-hafiza.json', memory.exportJSON()));
$('importFile').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const n = memory.importJSON(await file.text());
    for (const entry of memory.list()) await store.put('memory', entry);
    renderMemory(); renderHomeLastSeen();
    announce(`${n} kayıt içe aktarıldı.`);
  } catch {
    announce('İçe aktarma başarısız: dosya biçimi tanınmadı (schema 1 bekleniyor).');
  }
  e.target.value = '';
});
let clearArmed = false;
$('btnClearMemory').addEventListener('click', async () => {
  if (!clearArmed) {
    clearArmed = true;
    $('btnClearMemory').textContent = 'Emin misiniz? Tekrar basarsanız tüm hafıza silinir';
    setTimeout(() => { clearArmed = false; $('btnClearMemory').textContent = 'Tümünü Sil'; }, 4000);
    return;
  }
  clearArmed = false;
  $('btnClearMemory').textContent = 'Tümünü Sil';
  memory.clear();
  await store.clear('memory');
  renderMemory(); renderHomeLastSeen();
  announce('Tüm hafıza kayıtları silindi.');
});

// --- Asistan ---
function addBubble(text, who, source) {
  const log = $('chatLog');
  const wrap = el('div', null, `bubble ${who}`);
  wrap.append(el('span', text));
  if (source) wrap.append(el('span', `Yanıt kaynağı: ${source}`, 'src'));
  wrap.style.whiteSpace = 'pre-line';
  log.append(wrap);
  log.scrollTop = log.scrollHeight;
}
function currentCapabilities() {
  return {
    detector: yoloReady || $('detectorSelect').value === 'demo',
    cloudAi: config.cloudAiEnabled,
  };
}
async function askAssistant(text) {
  if (!text.trim()) return;
  addBubble(text, 'user', null);
  const tracks = tracker.active().map((t) => ({ labelTr: toTurkishLabel(t.label), bbox: t.bbox }));
  const result = routeIntent(text, { memory, tracks, capabilities: currentCapabilities() });
  addBubble(result.reply, 'assistant', result.source);
  if (config.voiceRepliesEnabled) speech.speak(result.reply, { rate: config.speechRate, enabled: true });
}
$('chatForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('chatInput').value;
  $('chatInput').value = '';
  void askAssistant(text);
});
document.querySelectorAll('[data-q]').forEach((btn) => {
  btn.addEventListener('click', () => void askAssistant(btn.dataset.q));
});
$('btnMic').addEventListener('click', async () => {
  try {
    const text = await speech.listenOnce();
    $('chatInput').value = text;
    void askAssistant(text);
  } catch (err) {
    announce(err.message);
    $('sttHint').textContent = err.message;
  }
});

// --- İzinli kişiler ---
function syncFaceMaster() {
  $('faceMaster').checked = config.faceRecognitionEnabled;
  $('prefFaceMirror').checked = config.faceRecognitionEnabled;
  $('peopleBody').hidden = !config.faceRecognitionEnabled;
}
async function initFaceEngineOnce() {
  if (faceEngine.available) { $('faceStatus').textContent = 'Yüz motoru hazır (yerel).'; return; }
  $('faceStatus').textContent = 'Yüz motoru yükleniyor…';
  try {
    await faceEngine.init();
    $('faceStatus').textContent = 'Yüz motoru hazır (cihaz içinde çalışır, görüntü buluta gitmez).';
    logEvent('yüz motoru yüklendi');
  } catch (err) {
    $('faceStatus').textContent = err.message;
    logEvent('face_engine_unavailable');
  }
}
$('faceMaster').addEventListener('change', async (e) => {
  config.faceRecognitionEnabled = e.target.checked;
  saveSettings();
  syncFaceMaster();
  if (config.faceRecognitionEnabled) await initFaceEngineOnce();
  announce(config.faceRecognitionEnabled ? 'Kişi tanıma açıldı. Yalnızca izinli kişiler tanınır.' : 'Kişi tanıma kapatıldı.');
});
$('prefFaceMirror').addEventListener('change', (e) => {
  $('faceMaster').checked = e.target.checked;
  $('faceMaster').dispatchEvent(new Event('change'));
});
$('btnCaptureSample').addEventListener('click', async () => {
  if (!config.faceRecognitionEnabled) { announce('Önce kişi tanımayı açın.'); return; }
  await initFaceEngineOnce();
  if (!faceEngine.available) return;
  if ($('video').readyState < 2 || currentSourceKind() !== 'local') {
    announce('Örnek yakalamak için Canlı Kamera bölümünden yerel kamerayı başlatın.');
    return;
  }
  const capture = await faceEngine.capture($('video'));
  if (!capture.ok) {
    $('sampleHint').textContent = `Örnek reddedildi: ${capture.reasons.join(', ')}. Işığı ve mesafeyi düzeltip yeniden deneyin.`;
    announce(`Örnek kabul edilmedi: ${capture.reasons.join(', ')}`);
    return;
  }
  enrollmentSamples.push(capture.descriptor);
  updateSampleUi();
  announce(`Örnek kabul edildi (${enrollmentSamples.length}).`);
});
function updateSampleUi() {
  $('sampleCount').textContent = `(${enrollmentSamples.length}/3)`;
  const need = config.requiredFaceSamples;
  const ok = enrollmentSamples.length >= need
    || (enrollmentSamples.length >= 1 && $('allowSingle').checked);
  $('btnEnroll').disabled = !ok;
}
$('allowSingle').addEventListener('change', updateSampleUi);
$('enrollForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!$('consentCheck').checked) { announce('Kaydetmek için izin onay kutusunu işaretleyin.'); return; }
  const purpose = $('personPurpose').value.trim();
  if (!purpose) { announce('İzin amacını yazın.'); return; }
  const enrollment = validateEnrollment(enrollmentSamples, {
    requiredSamples: config.requiredFaceSamples,
    allowSingleSample: $('allowSingle').checked,
  });
  if (!enrollment.ok) { announce(`Kayıt yapılamadı: ${enrollment.reasons.join(', ')}`); return; }
  const personId = crypto.randomUUID();
  const consent = registry.grant({ personId, purpose, grantedBy: 'kullanıcı' });
  await store.kvSet('consents', registry.exportJSON());
  await secureProfiles.saveProfile({
    id: personId,
    name: $('personName').value.trim(),
    relation: $('personRelation').value.trim(),
    purpose,
    descriptors: enrollmentSamples,
    limited: enrollment.limited,
    consentGrantedAt: consent.grantedAt,
  });
  enrollmentSamples = [];
  updateSampleUi();
  $('personName').value = ''; $('personRelation').value = ''; $('personPurpose').value = '';
  $('consentCheck').checked = false;
  await renderPeople();
  renderConsents();
  announce('Kişi kaydedildi. Tanımlayıcı şifreli olarak yalnızca bu cihazda saklanıyor.');
  logEvent('kişi kaydı (izinli, şifreli)');
});
async function renderPeople() {
  const list = $('peopleList');
  list.replaceChildren();
  const profiles = await secureProfiles.listProfiles();
  if (profiles.length === 0) { list.append(el('li', 'Kayıtlı kişi yok.')); return; }
  for (const p of profiles) {
    const li = el('li');
    const note = p.limited ? ' (sınırlı güvenilirlik: tek örnek)' : '';
    li.append(el('span', `${p.name}${p.relation ? ` — ${p.relation}` : ''}${note}`, 'grow'));
    const del = el('button', 'Kaydı ve İzni Sil', 'btn');
    del.type = 'button';
    del.dataset.personDelete = p.id;
    del.setAttribute('aria-label', `${p.name} kaydını ve iznini sil`);
    li.append(del);
    list.append(li);
  }
}
$('peopleList').addEventListener('click', async (e) => {
  const id = e.target?.dataset?.personDelete;
  if (!id) return;
  registry.revoke(id);
  await store.kvSet('consents', registry.exportJSON());
  const deleted = await secureProfiles.deleteProfile(id);
  await renderPeople();
  renderConsents();
  announce(deleted ? 'Kişi kaydı ve izin silindi.' : 'Silme doğrulanamadı, Tanılama bölümüne bakın.');
  logEvent('kişi kaydı silindi');
});

// --- Cihazlar ---
function getBridge() {
  if (!bridge) {
    bridge = new BridgeClient({
      apiBase: $('apiBase').value.trim(),
      getToken: () => apiTokenMemory,
    });
    bridge.onStatus = (msg) => { $('bridgeStatus').textContent = msg; };
  }
  return bridge;
}
$('apiToken').addEventListener('input', (e) => { apiTokenMemory = e.target.value; });
$('btnIssueTicket').addEventListener('click', async () => {
  try {
    const issued = await getBridge().issueTicket();
    $('ticketOut').textContent = `Oda etiketi: ${issued.roomLabel} · Bilet: ${issued.ticket} (tek kullanımlık, yaklaşık ${Math.round((issued.expiresAt - Date.now()) / 1000)} saniye geçerli. Bileti yalnızca güvendiğiniz cihazla paylaşın.)`;
    announce('Bilet üretildi. Bileti izleyici cihazda Cihazlar bölümüne yapıştırın.');
    // Bu cihaz yayıncı olur: yerel kamerayı başlatıp yayınla
    if (currentSourceKind() !== 'bridge') {
      $('sourceSelect').value = 'local';
      showSourceSurface('local');
      const src = new LocalCameraSource($('video'));
      await src.start();
      activeSource = src;
      await getBridge().publish(src.stream);
      $('bridgeStatus').textContent = `Yayıncı hazır (oda ${issued.roomLabel}). İzleyici bileti kullanınca görüntü paylaşılacak.`;
    }
  } catch (err) {
    $('ticketOut').textContent = `Bilet üretilemedi: ${err.message} API adresini ve anahtarını kontrol edin; sunucu yoksa köprü çalışmaz.`;
  }
});
$('btnUseTicket').addEventListener('click', async () => {
  const ticket = $('ticketInput').value.trim();
  if (!ticket) { announce('Önce bileti yapıştırın.'); return; }
  try {
    $('sourceSelect').value = 'bridge';
    showSourceSurface('bridge');
    await getBridge().watch(ticket, $('video'));
    $('bridgeStatus').textContent = 'İzleyici hazır; yayıncının görüntüsü bekleniyor.';
    announce('Köprüye bağlanıldı. Görüntü geldiğinde Canlı Kamera bölümünden taramayı başlatabilirsiniz.');
  } catch (err) {
    $('bridgeStatus').textContent = `Bağlantı kurulamadı: ${err.message}`;
  }
});
$('btnBleScan').addEventListener('click', async () => {
  $('bleStatus').textContent = 'Cihaz seçici açılıyor…';
  try {
    const device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: ['battery_service'],
    });
    const server = await device.gatt.connect();
    const service = await server.getPrimaryService('battery_service');
    const ch = await service.getCharacteristic('battery_level');
    const value = await ch.readValue();
    const pct = value.getUint8(0);
    $('bleStatus').textContent = `Standart pil servisi okundu: %${pct}. Not: Bu, kolye sensör protokolünün tamamlandığı anlamına gelmez; kamera/firmware durumu ayrıca doğrulanmalıdır.`;
    $('fwVersion').textContent = 'bilinmiyor (özel firmware servisi bu sürümde tanımlı değil)';
    logEvent('BLE pil servisi okundu');
  } catch (err) {
    $('bleStatus').textContent = `BLE bağlantısı kurulamadı: ${err.name === 'NotFoundError' ? 'cihaz seçilmedi' : err.message}`;
  }
});

// --- Bulut kare incelemesi (OM-001 kapısı) ---
$('btnCloudFrame').addEventListener('click', async () => {
  const gate = evaluateFrameSend({
    cloudAiGranted: config.cloudAiEnabled,
    explicitUserAction: true,
  });
  if (!gate.allowed) {
    announce('Bulut incelemesi kapalı. Önce Gizlilik bölümünden izin verin.');
    return;
  }
  const frame = activeSource?.frame();
  if (!frame) { announce('İncelenecek görüntü yok.'); return; }
  const canvas = document.createElement('canvas');
  canvas.width = 640; canvas.height = 480;
  canvas.getContext('2d').drawImage(frame, 0, 0, 640, 480);
  const imageDataUrl = canvas.toDataURL('image/jpeg', 0.7);
  $('cloudIndicator').hidden = false;
  try {
    const res = await fetch(`${$('apiBase').value.trim().replace(/\/$/, '')}/v1/cloud/analyze`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(apiTokenMemory ? { authorization: `Bearer ${apiTokenMemory}` } : {}),
      },
      body: JSON.stringify({
        imageDataUrl, consentGranted: true, explicitAction: true,
        trackId: tracker.active()[0]?.trackId || null, frameId: frameSeq,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 503) {
      announce('Bulut servisi bu kurulumda yapılandırılmadı. Yerel işlevler çalışmaya devam ediyor.');
    } else if (!res.ok) {
      announce(body?.error?.userMessage || 'Bulut incelemesi başarısız oldu.');
    } else if (body.ok) {
      const tracks = tracker.active();
      let note = `İkinci görüş önerisi: ${body.suggestion.labelTr} (güven ${body.suggestion.score.toFixed(2)}). Kesin doğrulama değildir.`;
      if (body.trackId && tracks[0]) {
        const corr = makeVlmCorrection({
          trackId: body.trackId, frameId: body.frameId,
          labelTr: body.suggestion.labelTr, score: body.suggestion.score,
        });
        const applied = applyVlmCorrection(tracks[0], corr, body.frameId);
        if (applied.applied) note += ' Bu düzeltme yalnızca ilgili nesneye uygulandı.';
      }
      $('sceneSummary').textContent = note;
      speak(note);
      logEvent('bulut ikinci görüş uygulandı');
    }
  } catch {
    announce('Bulut incelemesine ulaşılamadı. İnternet bağlantınızı kontrol edin.');
  } finally {
    $('cloudIndicator').hidden = true;
  }
});

// --- Gizlilik ---
function renderConsents() {
  const list = $('consentList');
  list.replaceChildren();
  const records = registry.list();
  if (records.length === 0) { list.append(el('li', 'İzin kaydı yok.')); return; }
  for (const r of records) {
    const state = r.revokedAt ? 'iptal edildi' : 'geçerli';
    list.append(el('li', `${r.personId.slice(0, 8)}… — amaç: ${r.purpose} — durum: ${state} — tarih: ${new Date(r.grantedAt).toLocaleString('tr-TR')}`));
  }
}
$('prefCloud').addEventListener('change', (e) => {
  config.cloudAiEnabled = e.target.checked;
  saveSettings();
  $('btnCloudFrame').disabled = !scanning || !config.cloudAiEnabled;
  announce(config.cloudAiEnabled
    ? 'Bulut yapay zekâsı açıldı. Kareler yalnızca düğmeye bastığınızda gönderilir.'
    : 'Bulut yapay zekâsı kapatıldı. Kareler cihazdan çıkmayacak.');
});
$('btnExportAll').addEventListener('click', async () => {
  const data = {
    schema: 1, exportedAt: new Date().toISOString(),
    memory: JSON.parse(memory.exportJSON()),
    consents: registry.list(),
    peopleMetadata: await secureProfiles.listProfiles(),
    settings: { ...config },
  };
  downloadJson('oculus-mini-2-tum-veriler.json', JSON.stringify(data, null, 2));
});
let eraseArmed = false;
$('btnEraseAll').addEventListener('click', async () => {
  if (!eraseArmed) {
    eraseArmed = true;
    $('btnEraseAll').textContent = 'Emin misiniz? Tüm veriler silinecek — tekrar basın';
    setTimeout(() => { eraseArmed = false; $('btnEraseAll').textContent = 'Tüm Verilerimi Sil'; }, 5000);
    return;
  }
  eraseArmed = false;
  $('btnEraseAll').textContent = 'Tüm Verilerimi Sil';
  for (const p of await secureProfiles.listProfiles()) await secureProfiles.deleteProfile(p.id);
  registry.records.clear();
  await store.kvSet('consents', registry.exportJSON());
  memory.clear();
  await store.clear('memory');
  localStorage.removeItem('om2.settings.v1');
  enrollmentSamples = []; updateSampleUi();
  await renderPeople(); renderConsents(); renderMemory(); renderHomeLastSeen();
  announce('Tüm verileriniz silindi.');
  logEvent('tüm veriler silindi');
});

// --- Ayarlar ---
$('prefVoice').addEventListener('change', (e) => {
  config.voiceRepliesEnabled = e.target.checked;
  saveSettings();
});
$('speechRate').addEventListener('input', (e) => {
  config.speechRate = Number(e.target.value);
  $('speechRateVal').textContent = config.speechRate.toFixed(1);
  saveSettings();
});
document.querySelectorAll('[data-font]').forEach((btn) => {
  btn.addEventListener('click', () => {
    config.fontScale = btn.dataset.font;
    document.documentElement.dataset.font = config.fontScale;
    saveSettings();
    announce(`Yazı boyutu: ${btn.textContent}`);
  });
});
$('scanIntervalSel').addEventListener('change', (e) => {
  config.scanIntervalMs = Number(e.target.value);
  saveSettings();
  if (scanLoop) scanLoop.intervalMs = config.scanIntervalMs;
});
$('confSel').addEventListener('change', (e) => {
  config.confidenceThreshold = Number(e.target.value);
  saveSettings();
});
$('retentionSel').addEventListener('change', (e) => {
  config.retentionDays = Number(e.target.value);
  memory.retentionDays = config.retentionDays;
  saveSettings();
});

// --- Tarama düğmeleri ---
$('btnStartCam').addEventListener('click', () => void startScan());
$('btnStopCam').addEventListener('click', () => stopScan());
$('btnToggleScanHero').addEventListener('click', () => {
  if (scanning) stopScan();
  else { selectPanel('panel-camera'); void startScan(); }
});
$('btnAskHero').addEventListener('click', () => {
  selectPanel('panel-assistant');
  $('chatInput').focus();
});
$('btnSpeakScene').addEventListener('click', () => {
  const tracks = tracker.active().map((t) => ({ labelTr: toTurkishLabel(t.label), bbox: t.bbox }));
  speak(formatSceneSummary(tracks));
});
$('sourceSelect').addEventListener('change', async (e) => {
  showSourceSurface(e.target.value);
  if (scanning) {
    stopScan({ silent: true });
    await startScan();
  }
});
$('detectorSelect').addEventListener('change', async () => {
  showSourceSurface(currentSourceKind());
  if ($('detectorSelect').value === 'yolo') {
    await ensureDetector();
    if (!yoloReady) $('detectorSelect').value = activeDetector === demoDetector ? 'demo' : 'yolo';
  } else {
    activeDetector = demoDetector;
    $('homeModelStatus').textContent = 'Simülasyon algılayıcı (test amaçlı)';
  }
});
window.addEventListener('resize', () => { if (scanning) fitOverlay(); });

// --- Tanılama ---
function renderDiag(stats) {
  const list = $('diagList');
  list.replaceChildren();
  const s = stats || scanLoop?.stats();
  const rows = [];
  rows.push(`Tarama durumu: ${scanning ? 'çalışıyor' : 'kapalı'}`);
  rows.push(`Algılayıcı: ${activeDetector === demoDetector ? 'simülasyon (test)' : activeDetector === yoloDetector && yoloReady ? 'YOLO11n yerel' : 'seçilmedi'}`);
  rows.push(`Kaynak: ${activeSource?.label || 'yok'}`);
  if (s) {
    rows.push(`Ölçülen hız: ${s.measuredFps} tarama/sn (hedef aralık ${s.intervalMs} ms)`);
    rows.push(`Tamamlanan tarama: ${s.completed} · atlanan slot: ${s.skippedSlots}`);
    rows.push(`Süre p50: ${s.p50Ms} ms · p95: ${s.p95Ms} ms · son: ${s.lastDurationMs} ms`);
    rows.push(`Eşzamanlı iş üst sınırı: ${s.maxConcurrent} (1 olmalı) · adaptif kademe: ${s.adaptiveLevel}`);
  } else {
    rows.push('Ölçüm yok (tarama başlamadı).');
  }
  rows.push(`Konuşma sentezi: ${speech.ttsAvailable ? 'var' : 'yok'} · konuşma tanıma: ${speech.sttAvailable ? 'var' : 'yok'}`);
  rows.push(`Web Bluetooth: ${'bluetooth' in navigator ? 'var' : 'yok'} · IndexedDB: var`);
  rows.push(`Yüz motoru: ${faceEngine.available ? 'hazır' : 'hazır değil'}`);
  rows.push(`Bulut AI: ${config.cloudAiEnabled ? 'açık (izinli, düğme başına)' : 'kapalı'}`);
  for (const r of rows) list.append(el('li', r));
  if (navigator.storage?.estimate) {
    navigator.storage.estimate().then((est) => {
      const li = el('li', `Depolama kullanımı: ${((est.usage || 0) / 1048576).toFixed(2)} MB / kota ${est.quota ? `${(est.quota / 1048576).toFixed(0)} MB` : 'bilinmiyor'}`);
      list.append(li);
    }).catch(() => {});
  }
}
$('btnSelfCheck').addEventListener('click', async () => {
  const results = [];
  const smoke = new Tracker();
  const { tracks } = smoke.update([
    makeDetection({ label: 'chair', score: 0.9, kind: 'detector', bbox: { x: 0.05, y: 0.3, w: 0.15, h: 0.3 } }),
    makeDetection({ label: 'chair', score: 0.9, kind: 'detector', bbox: { x: 0.7, y: 0.3, w: 0.15, h: 0.3 } }),
  ]);
  results.push(`Takipçi öz-denetimi (2 sandalye ayrı track): ${tracks.length === 2 ? 'GEÇTİ' : 'KALDI'}`);
  results.push(`Yapılandırma doğrulaması: ${validateConfig(config).ok ? 'GEÇTİ' : 'KALDI'}`);
  try {
    await store.kvSet('__selfcheck', 'ok');
    const v = await store.kvGet('__selfcheck');
    results.push(`Depolama yaz/oku/sil: ${v === 'ok' ? 'GEÇTİ' : 'KALDI'}`);
  } catch { results.push('Depolama yaz/oku/sil: KALDI'); }
  for (const f of ['../vendor/yolo11n.onnx', '../vendor/ort.all.min.mjs', '../vendor/face-api.esm.js']) {
    try {
      const r = await fetch(new URL(f, location.href), { method: 'HEAD' });
      results.push(`Model dosyası ${f.split('/').pop()}: ${r.ok ? 'VAR' : 'YOK (fetch-models.mjs)'}`);
    } catch { results.push(`Model dosyası ${f.split('/').pop()}: ulaşılamadı`); }
  }
  const list = $('diagList');
  list.replaceChildren(...results.map((r) => el('li', r)));
  announce('Öz denetim tamamlandı.');
});

// --- Başlangıç ---
async function init() {
  // Ayarları uygula
  $('prefVoice').checked = config.voiceRepliesEnabled;
  $('speechRate').value = config.speechRate;
  $('speechRateVal').textContent = Number(config.speechRate).toFixed(1);
  $('scanIntervalSel').value = String(config.scanIntervalMs);
  $('confSel').value = String(config.confidenceThreshold);
  $('retentionSel').value = String(config.retentionDays);
  $('prefCloud').checked = config.cloudAiEnabled;
  syncFaceMaster();

  // Kalıcı verileri yükle (365 gün retention ile)
  try {
    const saved = await store.getAll('memory');
    for (const e of saved) {
      memory.entries.set(e.id, {
        id: e.id, labelTr: e.labelTr, zone: e.zone ?? null, source: e.source,
        score: e.score ?? null, firstSeen: e.firstSeen, lastSeen: e.lastSeen,
        observations: e.observations || 1, ...(e.note ? { note: e.note } : {}),
      });
    }
  } catch { logEvent('hafıza yüklenemedi (oturum belleği kullanılacak)'); }
  try {
    const consentsJson = await store.kvGet('consents');
    if (consentsJson) {
      const data = JSON.parse(consentsJson);
      for (const r of data.consents || []) registry.records.set(r.personId, r);
    }
  } catch { /* izin kaydı yoksa boş başla */ }

  // BLE yeteneği
  if ('bluetooth' in navigator) {
    $('bleStatus').textContent = 'Web Bluetooth destekleniyor. Cihaz seçici ile kolyeyi bulabilirsiniz.';
    $('btnBleScan').disabled = false;
  } else {
    $('bleStatus').textContent = 'Bu tarayıcı Web Bluetooth desteklemiyor. Yalnızca yerel kamera ve köprü kullanılabilir.';
  }
  if (!speech.sttAvailable) {
    $('sttHint').textContent = 'Bu tarayıcı konuşma tanımayı desteklemiyor; sesli soru devre dışı, yazarak sorabilirsiniz.';
  }
  // Model varlığını ön kontrol (indirme yapmadan)
  try {
    const probe = await fetch(new URL('../vendor/yolo11n.onnx', location.href), { method: 'HEAD' });
    $('homeModelStatus').textContent = probe.ok
      ? 'YOLO11n dosyası hazır (ilk taramada yüklenecek)'
      : 'YOLO11n yüklü değil — scripts/fetch-models.mjs çalıştırın';
  } catch {
    $('homeModelStatus').textContent = 'Model durumu bilinmiyor (dosya kontrol edilemedi)';
  }
  // API durumu (aynı kökte /v1 varsa dev vekili çalışıyor demektir)
  try {
    const res = await fetch('/v1/health');
    $('homeApiStatus').textContent = res.ok ? 'Yerel API bağlı (geliştirme vekili)' : 'Yerel mod (sunucusuz çalışır)';
  } catch {
    $('homeApiStatus').textContent = 'Yerel mod (sunucusuz çalışır)';
  }

  renderHomeLastSeen();
  renderMemory();
  await renderPeople();
  renderConsents();
  renderDiag(null);
  $('headerStatus').textContent = 'Yerel mod';
  addBubble('Merhaba. Ben Oculus Mini 2 asistanıyım. Nasıl yardımcı olabilirim? "Bana yardım et" yazarak yeteneklerimi öğrenebilirsiniz.', 'assistant', 'yerel bilgi');
  logEvent('uygulama başlatıldı');

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      logEvent('service worker kaydedilemedi (ortam desteklemiyor olabilir)');
    });
  }
  if (speech.ttsAvailable) window.speechSynthesis.getVoices();
}

void init();
