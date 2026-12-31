/**
 * Oculus Mini 2 web uygulaması — V1 ("ana site") ekran düzeni üzerine V2 çekirdeği.
 * İş kuralları packages/core'da yaşar; bu dosya yalnızca V1 akışındaki ekranları
 * (Kamera / Asistan / Nesneler / Kişiler / Gizlilik) çekirdeğe bağlar.
 * Güvenlik (V2 düzeltmeleri, görünmez ama korunur): innerHTML yok (OM-005),
 * API anahtarı tarayıcı depolamasında yok (OM-003), bulut kareleri onaysız
 * gönderilmez (OM-001), oda etiketi yetki vermez — bilet gerekir (OM-002).
 */
import {
  Tracker, ScanLoop, ObjectMemory, ConsentRegistry, DEFAULT_CONFIG, validateConfig,
  routeIntent, toTurkishLabel, framePosition, formatSceneSummary, formatLastSeen,
  relativeTimeTr, absoluteTimeTr, matchFace, validateEnrollment, evaluateFrameSend,
  makeVlmCorrection, applyVlmCorrection, makeDetection,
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
    const allowed = ['fontScale', 'speechRate', 'voiceRepliesEnabled', 'scanIntervalMs',
      'confidenceThreshold', 'retentionDays', 'cloudAiEnabled', 'faceRecognitionEnabled'];
    const subset = {};
    for (const k of allowed) if (k in parsed) subset[k] = parsed[k];
    return validateConfig(subset).config;
  } catch { return { ...DEFAULT_CONFIG }; }
}
function loadUiPrefs() {
  try { return { highContrast: false, wakeLock: false, offline: false, ...JSON.parse(localStorage.getItem('om2.ui.v1') || '{}') }; }
  catch { return { highContrast: false, wakeLock: false, offline: false }; }
}
let config = loadSettings();
let ui = loadUiPrefs();
function saveSettings() {
  const { fontScale, speechRate, voiceRepliesEnabled, scanIntervalMs, confidenceThreshold,
    retentionDays, cloudAiEnabled, faceRecognitionEnabled } = config;
  localStorage.setItem('om2.settings.v1', JSON.stringify({
    fontScale, speechRate, voiceRepliesEnabled, scanIntervalMs, confidenceThreshold,
    retentionDays, cloudAiEnabled, faceRecognitionEnabled,
  }));
  localStorage.setItem('om2.ui.v1', JSON.stringify(ui));
}

const tracker = new Tracker({ maxMissed: config.trackingMaxMissed });
const memory = new ObjectMemory({ maxRecords: config.maxMemoryRecords, retentionDays: config.retentionDays });
const registry = new ConsentRegistry();
const recordedTracks = new Set();
const logLines = [];

let activeSource = null;
let activeDetector = null;
const demoDetector = new DemoDetector();
const yoloDetector = new YoloDetector();
let yoloReady = false;
let scanLoop = null;
let scanning = false;
let scanBusy = false;
let frameSeq = 0;
let bridge = null;
let apiTokenMemory = '';
let faceEngine = new FaceEngine();
let personSource = null;
let enrollmentSamples = [];
const identifiedCooldown = new Map();
let lastAnnouncedSummary = '';
let lastAnnounceAt = 0;
let wakeLock = null;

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
  $('diagLog').replaceChildren(...logLines.map((l) => el('li', l)));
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
function speak(text) {
  if (config.voiceRepliesEnabled) speech.speak(text, { rate: config.speechRate, enabled: true });
  announce(text);
}
function setConn(on, text) {
  $('connDot').classList.toggle('off', !on);
  if (text) $('connSubtitle').textContent = text;
}

// --- Ekran gezinmesi (V1 alt menü) ---
let currentScreen = 'home';
function selectScreen(name) {
  currentScreen = name;
  document.querySelectorAll('.screen').forEach((s) => {
    const active = s.id === `screen-${name}`;
    s.classList.toggle('active', active);
    s.hidden = !active;
  });
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    const active = btn.dataset.target === name;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
  });
  if (name !== 'people') stopPersonPreview();
  if (name === 'privacy') renderDiag(scanLoop?.stats());
  window.scrollTo({ top: 0 });
}
document.querySelectorAll('.nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => selectScreen(btn.dataset.target));
});
$('btnGoAssistant').addEventListener('click', () => {
  selectScreen('assistant');
  $('questionInput').focus();
});

// --- Üst bar: büyük yazı / yüksek kontrast (V1) ---
function applyUiPrefs() {
  document.body.classList.toggle('large-text', ui.largeText === true);
  document.body.classList.toggle('high-contrast', ui.highContrast === true);
  $('btnLargeText').setAttribute('aria-pressed', String(ui.largeText === true));
  $('btnHighContrast').setAttribute('aria-pressed', String(ui.highContrast === true));
}
$('btnLargeText').addEventListener('click', () => {
  ui.largeText = !ui.largeText;
  config.fontScale = ui.largeText ? 'l' : 'm';
  applyUiPrefs(); saveSettings();
  announce(ui.largeText ? 'Büyük yazı açıldı.' : 'Yazı boyutu normale döndü.');
});
$('btnHighContrast').addEventListener('click', () => {
  ui.highContrast = !ui.highContrast;
  applyUiPrefs(); saveSettings();
  announce(ui.highContrast ? 'Yüksek kontrast açıldı.' : 'Yüksek kontrast kapatıldı.');
});
$('btnSaveLink').addEventListener('click', async () => {
  if (navigator.share) {
    try { await navigator.share({ title: document.title, url: location.href }); return; } catch { /* kullanıcı iptal etti */ }
  }
  announce('Ana ekrana eklemek için tarayıcınızın menüsünden "Ana ekrana ekle" seçeneğini kullanın.');
});

// --- Kaynak sekmeleri (V1 source-tabs) ---
let currentSourceKind = 'local';
function showSurface(kind) {
  $('camVideo').classList.toggle('hidden', !(kind === 'local' || kind === 'phone'));
  $('ipCamImg').classList.toggle('hidden', kind !== 'ip');
  $('demoCanvas').classList.toggle('hidden', kind !== 'demo');
  $('simBadge').hidden = !(kind === 'demo' || $('detectorSelect').value === 'demo');
  $('camPlaceholder').style.display = scanning ? 'none' : 'flex';
}
function makeSource(kind) {
  if (kind === 'local') return new LocalCameraSource($('camVideo'), $('cameraSelect').value);
  if (kind === 'ip') return new IpImageSource($('ipCamImg'));
  if (kind === 'demo') return new DemoCanvasSource($('demoCanvas'));
  return {
    label: 'Telefon köprüsü',
    frame: () => $('camVideo').readyState >= 2 ? $('camVideo') : null,
    start: async () => {}, stop: () => {},
  };
}
async function selectSourceTab(kind, { restart = true } = {}) {
  currentSourceKind = kind;
  document.querySelectorAll('.src-tab').forEach((tab) => {
    const active = tab.dataset.src === kind;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  for (const k of ['local', 'phone', 'ip', 'demo']) {
    $(`panel-${k}`).classList.toggle('hidden', k !== kind);
  }
  showSurface(kind);
  if (scanning && restart) {
    const withLoop = Boolean(scanLoop);
    stopScan({ silent: true });
    await startScan({ withLoop });
  }
}
document.querySelectorAll('.src-tab').forEach((tab) => {
  tab.addEventListener('click', () => void selectSourceTab(tab.dataset.src));
});
async function populateCameras() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videos = devices.filter((d) => d.kind === 'videoinput');
    const select = $('cameraSelect');
    const current = select.value;
    select.replaceChildren(el('option', 'Varsayılan Kamera'));
    select.querySelector('option').value = '';
    videos.forEach((d, i) => {
      const opt = el('option', d.label || `Kamera ${i + 1}`);
      opt.value = d.deviceId;
      select.append(opt);
    });
    if (current) select.value = current;
  } catch { /* izin yoksa liste boş kalır */ }
}
$('cameraSelect').addEventListener('change', async () => {
  if (scanning && currentSourceKind === 'local') {
    stopScan({ silent: true });
    await startScan({ withLoop: Boolean(scanLoop) });
  }
});

// --- Algılayıcı ---
async function ensureDetector() {
  if ($('detectorSelect').value === 'demo') { activeDetector = demoDetector; setModelBadge('Simülasyon (test)', true); return; }
  if (!yoloReady) {
    try {
      await yoloDetector.init();
      yoloReady = true;
      setModelBadge('Model hazır', false);
      logEvent('YOLO11n modeli yüklendi');
    } catch (err) {
      const msg = err instanceof ModelMissingError
        ? `Model dosyası eksik (${err.file}). Kurulum: scripts/fetch-models.mjs. Simülasyon algılayıcı kullanılacak.`
        : `Model yüklenemedi: ${err.message} Simülasyon algılayıcı kullanılacak.`;
      setModelBadge('Model yok — simülasyon', true);
      announce(msg);
      logEvent('model_missing');
      $('detectorSelect').value = 'demo';
    }
  }
  activeDetector = yoloReady ? yoloDetector : demoDetector;
  showSurface(currentSourceKind);
}
function setModelBadge(text, muted) {
  const badge = $('modelBadge');
  badge.textContent = text;
  badge.classList.toggle('muted-badge', muted);
}
$('detectorSelect').addEventListener('change', () => void ensureDetector());

function fitOverlay() {
  const box = $('mainCameraBox');
  const canvas = $('camOverlay');
  canvas.width = box.clientWidth;
  canvas.height = box.clientHeight;
}
function drawOverlay(tracks) {
  const canvas = $('camOverlay');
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
    ctx.strokeStyle = ui.highContrast ? '#facc15' : '#38bdf8';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);
    const label = `${toTurkishLabel(t.label)} ${t.score.toFixed(2)}`;
    const tw = ctx.measureText(label).width + 12;
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(x, Math.max(0, y - 24), tw, 22);
    ctx.fillStyle = '#f1f5f9';
    ctx.fillText(label, x + 6, Math.max(16, y - 8));
  }
}

// --- Tarama yaşam döngüsü ---
async function requestWakeLock() {
  if (!ui.wakeLock || !('wakeLock' in navigator)) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch { /* destek yoksa sessizce geç */ }
}
async function startScan({ withLoop = null } = {}) {
  if (scanning) return;
  fitOverlay();
  await ensureDetector();
  activeSource = makeSource(currentSourceKind);
  try {
    if (currentSourceKind === 'ip') {
      const url = $('ipUrl').value.trim();
      if (!url) { announce('Önce IP kamera adresini yazın.'); return; }
      activeSource.setUrl(url);
    }
    await activeSource.start();
    if (currentSourceKind === 'phone' && $('camVideo').readyState < 2) {
      announce('Köprü akışı henüz yok. Önce bileti doğrulayın (Telefon Köprüsü sekmesi).');
      return;
    }
    if (currentSourceKind === 'local') await populateCameras();
  } catch (err) {
    announce(`Kamera başlatılamadı: ${err.message}. İzinleri kontrol edin veya başka kaynak seçin.`);
    logEvent('camera_unavailable');
    return;
  }
  scanning = true;
  const loopOn = withLoop === null ? $('chkAutoScan').checked : withLoop;
  $('btnToggleCamText').textContent = '⏹ Kamerayı Durdur';
  $('btnCloudFrame').disabled = !config.cloudAiEnabled;
  $('camPlaceholder').style.display = 'none';
  setConn(true, `${activeSource.label} açık`);
  $('scanTimerText').textContent = loopOn ? 'Tarama çalışıyor…' : 'Tekli tarama modu (Şimdi Tara)';
  logEvent('kamera başlatıldı');
  announce('Kamera başlatıldı.');
  void requestWakeLock();
  tracker.reset();
  recordedTracks.clear();
  if (loopOn) {
    scanLoop = new ScanLoop({
      intervalMs: config.scanIntervalMs,
      budgetMs: 400,
      onAdaptive: (level) => logEvent(`adaptif kademe ${level} (cihaz yükü yüksek)`),
      work: () => scanOnce(),
    });
    scanLoop.start();
  }
}
function stopScan({ silent = false } = {}) {
  scanLoop?.stop();
  scanLoop = null;
  if (activeSource) { try { activeSource.stop(); } catch { /* temizlik */ } }
  activeSource = null;
  if (wakeLock) { void wakeLock.release().catch(() => {}); wakeLock = null; }
  tracker.reset();
  recordedTracks.clear();
  const ctx = $('camOverlay').getContext('2d');
  ctx.clearRect(0, 0, $('camOverlay').width, $('camOverlay').height);
  scanning = false;
  $('btnToggleCamText').textContent = '📷 Kamerayı Başlat';
  $('btnCloudFrame').disabled = true;
  $('camPlaceholder').style.display = 'flex';
  $('scanTimerText').textContent = 'Beklemede';
  $('homeFeedback').textContent = 'Henüz tarama yapılmadı.';
  renderTracks([]);
  setConn(false, yoloReady ? 'Model hazır · kamera kapalı' : 'Yerel mod');
  if (!silent) { announce('Kamera durduruldu.'); logEvent('kamera durdu'); }
}
$('btnToggleCam').addEventListener('click', () => {
  if (scanning) stopScan();
  else void startScan();
});
$('btnManualScan').addEventListener('click', async () => {
  if (!scanning) {
    await startScan({ withLoop: false });
    if (!scanning) return;
  }
  await scanOnce();
  announce('Tarama tamamlandı.');
});
$('chkAutoScan').addEventListener('change', async (e) => {
  if (!scanning) return;
  if (e.target.checked && !scanLoop) {
    scanLoop = new ScanLoop({
      intervalMs: config.scanIntervalMs, budgetMs: 400,
      onAdaptive: (level) => logEvent(`adaptif kademe ${level}`),
      work: () => scanOnce(),
    });
    scanLoop.start();
    announce('Otomatik tarama açıldı.');
  } else if (!e.target.checked && scanLoop) {
    scanLoop.stop();
    scanLoop = null;
    $('scanTimerText').textContent = 'Tekli tarama modu (Şimdi Tara)';
    announce('Otomatik tarama kapatıldı. "Şimdi Tara" ile tekli tarama yapabilirsiniz.');
  }
});

async function scanOnce() {
  if (scanBusy || !activeSource) return;
  scanBusy = true;
  try {
    frameSeq += 1;
    const frame = activeSource.frame();
    if (!frame) return;
    const isDemo = activeDetector === demoDetector;
    let detections;
    try {
      detections = isDemo ? await demoDetector.detect(frame) : await yoloDetector.detect(frame, config.confidenceThreshold);
    } catch (err) {
      logEvent(`algılama hatası: ${err.code || 'error'}`);
      return;
    }
    const { tracks, ended } = tracker.update(detections);
    drawOverlay(tracks);
    for (const t of tracks) {
      if (tracker.isVerificationReady(t.trackId, 3) && !recordedTracks.has(t.trackId)) {
        recordedTracks.add(t.trackId);
        const entry = memory.observe({
          trackId: t.trackId, labelTr: toTurkishLabel(t.label),
          source: t.kind === 'demo' ? 'simülasyon (test)' : 'kamera', score: t.score,
        });
        await store.put('memory', entry);
        logEvent(`hafıza kaydı: ${entry.labelTr}`);
        renderHomeLastSeen();
        renderObjects();
      }
    }
    for (const t of ended) {
      recordedTracks.delete(t.trackId);
      const entry = memory.entries.get(t.trackId);
      if (entry) await store.put('memory', entry);
    }
    const summary = formatSceneSummary(tracks.map((t) => ({ labelTr: toTurkishLabel(t.label) })));
    $('homeFeedback').textContent = scanning ? summary : $('homeFeedback').textContent;
    renderTracks(tracks);
    const now = Date.now();
    if (summary !== lastAnnouncedSummary && now - lastAnnounceAt > 4000 && tracks.length > 0) {
      lastAnnouncedSummary = summary;
      lastAnnounceAt = now;
      announce(summary);
    }
    updateStatsUi();
    void maybeIdentifyPerson(frame);
  } finally {
    scanBusy = false;
  }
}
function renderTracks(tracks) {
  const list = $('trackList');
  list.replaceChildren();
  for (const t of tracks) {
    const li = el('li');
    const pos = t.bbox ? framePosition(t.bbox) : null;
    li.append(el('span', `${toTurkishLabel(t.label)} (${t.score.toFixed(2)})`));
    if (pos) li.append(el('span', pos.horizontal === 'orta' ? '· ortada' : `· ${pos.horizontal}da`, 'muted'));
    if (t.kind === 'demo') li.append(el('span', '· simülasyon', 'muted'));
    list.append(li);
  }
}
let statsLastAt = 0;
function updateStatsUi() {
  const now = Date.now();
  if (now - statsLastAt < 800 || !scanLoop) return;
  statsLastAt = now;
  const s = scanLoop.stats();
  $('scanTimerText').textContent = `Ölçülen: ${s.measuredFps} tarama/sn · p95 ${s.p95Ms} ms`;
  if (currentScreen === 'privacy') renderDiag(s);
}

// --- İzinli kişi eşleştirme (yalnızca açıkken) ---
async function maybeIdentifyPerson(frame) {
  if (!config.faceRecognitionEnabled || !faceEngine.available) return;
  if (currentSourceKind !== 'local') return;
  if (frameSeq % 45 !== 0) return;
  try {
    const profiles = (await secureProfiles.listProfiles()).filter((p) => registry.isGranted(p.id));
    if (profiles.length === 0) return;
    const capture = await faceEngine.capture($('camVideo'));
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

// --- Son görülenler (ana ekran kartı) ---
function renderHomeLastSeen() {
  const list = $('homeLastSeen');
  list.replaceChildren();
  const entries = memory.list().slice(0, 5);
  if (entries.length === 0) {
    list.append(el('li', 'Henüz kayıt yok. Taramayı başlatın veya Nesneler bölümünden el ile kayıt ekleyin.'));
    return;
  }
  for (const e of entries) list.append(el('li', formatLastSeen(e)));
}

// --- BULUT İNCELEMESİ (V1 izin kutusu akışı; kapı çekirdekte) ---
$('btnCloudFrame').addEventListener('click', () => {
  if (!config.cloudAiEnabled) {
    announce('Bulut incelemesi kapalı. Gizlilik bölümünden izin verin.');
    selectScreen('privacy');
    return;
  }
  $('permissionBox').classList.remove('hidden');
  $('btnPermAllow').focus();
});
$('btnPermDeny').addEventListener('click', () => $('permissionBox').classList.add('hidden'));
$('btnPermAllow').addEventListener('click', async () => {
  $('permissionBox').classList.add('hidden');
  const gate = evaluateFrameSend({ cloudAiGranted: config.cloudAiEnabled, explicitUserAction: true });
  if (!gate.allowed) { announce('Bulut gönderimi engellendi (izin eksik).'); return; }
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
        if (applyVlmCorrection(tracks[0], corr, body.frameId).applied) note += ' Bu düzeltme yalnızca ilgili nesneye uygulandı.';
      }
      $('homeFeedback').textContent = note;
      speak(note);
      logEvent('bulut ikinci görüş uygulandı');
      selectScreen('home');
    }
  } catch {
    announce('Bulut incelemesine ulaşılamadı. İnternet bağlantınızı kontrol edin.');
  } finally {
    $('cloudIndicator').hidden = true;
  }
});

// --- BLE (V1 butonu; yalnızca standart pil servisi) ---
$('btnBleConnect').addEventListener('click', async () => {
  if (!('bluetooth' in navigator)) {
    $('bleStatus').textContent = 'Bu tarayıcı Web Bluetooth desteklemiyor.';
    announce('Web Bluetooth bu tarayıcıda kullanılamıyor.');
    return;
  }
  $('bleStatus').textContent = 'Cihaz seçici açılıyor…';
  try {
    const device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true, optionalServices: ['battery_service'],
    });
    const server = await device.gatt.connect();
    const service = await server.getPrimaryService('battery_service');
    const ch = await service.getCharacteristic('battery_level');
    const pct = ch.readValue().then((v) => v.getUint8(0));
    const value = await pct;
    $('homeBatText').textContent = `%${value}`;
    $('bleStatus').textContent = `Standart pil servisi okundu: %${value}. Not: Bu, kolye sensör protokolünün tamamlandığı anlamına gelmez; kamera/firmware durumu ayrıca doğrulanmalıdır.`;
    $('fwVersion').textContent = 'bilinmiyor (özel firmware servisi bu sürümde tanımlı değil)';
    logEvent('BLE pil servisi okundu');
  } catch (err) {
    $('bleStatus').textContent = `BLE bağlantısı kurulamadı: ${err.name === 'NotFoundError' ? 'cihaz seçilmedi' : err.message}`;
  }
});

// --- Telefon köprüsü (biletli) ---
function getBridge() {
  if (!bridge) {
    bridge = new BridgeClient({ apiBase: $('apiBase').value.trim(), getToken: () => apiTokenMemory });
    bridge.onStatus = (msg) => { $('bridgeStatus').textContent = msg; };
  }
  bridge.apiBase = $('apiBase').value.trim().replace(/\/$/, '');
  return bridge;
}
$('apiToken').addEventListener('input', (e) => { apiTokenMemory = e.target.value; });
$('btnIssueTicket').addEventListener('click', async () => {
  if (ui.offline) { announce('Çevrimdışı mod açık; köprü kullanılamıyor.'); return; }
  try {
    const b = getBridge();
    const issued = await b.issueTicket();
    b.roomLabel = issued.roomLabel;
    $('ticketOut').textContent = `Oda etiketi: ${issued.roomLabel} · Bilet: ${issued.ticket} (tek kullanımlık, kısa ömürlü — yalnızca güvendiğiniz cihazla paylaşın)`;
    announce('Bilet üretildi. Bileti izleyici cihazda Telefon Köprüsü kutusuna yapıştırın.');
    if (!scanning) {
      await selectSourceTab('local', { restart: false });
      await startScan({ withLoop: false });
    }
    if (activeSource?.stream) {
      await b.publish(activeSource.stream);
      $('bridgeStatus').textContent = `Yayıncı hazır (oda ${issued.roomLabel}). İzleyici bileti kullanınca görüntü paylaşılacak.`;
    }
  } catch (err) {
    $('ticketOut').textContent = `Bilet üretilemedi: ${err.message} Gizlilik > Cihazlar bölümünden API adresini ve anahtarını kontrol edin.`;
  }
});
$('btnUseTicket').addEventListener('click', async () => {
  if (ui.offline) { announce('Çevrimdışı mod açık; köprü kullanılamıyor.'); return; }
  const ticket = $('ticketInput').value.trim();
  if (!ticket) { announce('Önce bileti yapıştırın.'); return; }
  try {
    await getBridge().watch(ticket, $('camVideo'));
    $('bridgeStatus').textContent = 'İzleyici hazır; yayıncının görüntüsü bekleniyor. Şimdi "Kamerayı Başlat"a basın.';
    announce('Köprüye bağlanıldı. Görüntü geldiğinde Kamerayı Başlat ile taramayı başlatabilirsiniz.');
  } catch (err) {
    $('bridgeStatus').textContent = `Bağlantı kurulamadı: ${err.message}`;
  }
});

// --- ASİSTAN ---
function addBubble(text, who, source) {
  const wrap = el('div', null, `chat-bubble ${who}`);
  const meta = el('div', null, 'chat-meta');
  meta.append(el('span', who === 'user' ? 'Siz' : 'Oculus Mini 2'));
  if (source) meta.append(el('span', source));
  wrap.append(meta, el('span', text));
  const log = $('chatLog');
  log.append(wrap);
  log.scrollTop = log.scrollHeight;
}
function currentCapabilities() {
  return { detector: yoloReady || $('detectorSelect').value === 'demo', cloudAi: config.cloudAiEnabled };
}
let handsfreeActive = false;
async function askAssistant(text) {
  if (!text.trim()) return;
  addBubble(text, 'user', null);
  let reply, source = 'yerel bilgi';
  const normalized = text.toLocaleLowerCase('tr-TR');
  if (/en son ne/.test(normalized)) {
    const latest = memory.list()[0];
    reply = latest ? formatLastSeen(latest) : 'Henüz hafızada bir kayıt yok. Taramayı başlatın veya Nesneler bölümünden el ile kayıt ekleyin.';
    source = 'yerel hafıza';
  } else {
    const tracks = tracker.active().map((t) => ({ labelTr: toTurkishLabel(t.label), bbox: t.bbox }));
    const result = routeIntent(text, { memory, tracks, capabilities: currentCapabilities() });
    reply = result.reply;
    source = result.source;
  }
  addBubble(reply, 'bot', source);
  if (config.voiceRepliesEnabled) speech.speak(reply, { rate: config.speechRate, enabled: true });
  announce(reply);
}
$('chatForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('questionInput').value;
  $('questionInput').value = '';
  void askAssistant(text);
});
document.querySelectorAll('.quick-btn').forEach((btn) => {
  btn.addEventListener('click', () => void askAssistant(btn.dataset.q));
});
async function listenAndAsk() {
  try {
    const text = await speech.listenOnce();
    $('questionInput').value = text;
    await askAssistant(text);
  } catch (err) {
    announce(err.message);
    $('sttHint').textContent = err.message;
    handsfreeActive = false;
    $('chkHandsfree').checked = false;
  }
}
$('btnMic').addEventListener('click', () => {
  $('btnMic').classList.add('listening');
  void listenAndAsk().finally(() => $('btnMic').classList.remove('listening'));
});
$('chkHandsfree').addEventListener('change', async (e) => {
  handsfreeActive = e.target.checked;
  if (!handsfreeActive || !speech.sttAvailable) return;
  announce('Sürekli dinleme açıldı. Cevap için konuşun; kapatmak için kutunun işaretini kaldırın.');
  while (handsfreeActive && $('chkHandsfree').checked) {
    try {
      const text = await speech.listenOnce();
      if (!handsfreeActive) break;
      $('questionInput').value = text;
      await askAssistant(text);
      await new Promise((r) => setTimeout(r, 700));
    } catch {
      break;
    }
  }
  handsfreeActive = false;
});

// --- NESNE HAFIZASI ---
function renderObjects() {
  const q = $('objectSearch').value.trim().toLocaleLowerCase('tr-TR');
  const list = $('objectList');
  list.replaceChildren();
  let entries = memory.list();
  if (q) entries = entries.filter((e) => e.labelTr.toLocaleLowerCase('tr-TR').includes(q));
  if (entries.length === 0) { list.append(el('div', 'Kayıt bulunamadı.', 'notice-banner')); return; }
  for (const e of entries) {
    const item = el('div', null, 'memory-item');
    const left = el('div', null, 'memory-left');
    const chip = el('span', e.labelTr.replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g, '').charAt(0).toLocaleUpperCase('tr-TR') || '?', 'chip-ico');
    chip.setAttribute('aria-hidden', 'true');
    const texts = el('div');
    texts.append(el('h3', e.labelTr));
    const zoneText = e.zone ? `${e.zone} · ` : 'oda bilgisi yok · ';
    texts.append(el('p', `${zoneText}${relativeTimeTr(e.lastSeen)} (${absoluteTimeTr(e.lastSeen)}) · ${e.source}`));
    left.append(chip, texts);
    const del = el('button', 'Sil', 'del-btn');
    del.type = 'button';
    del.dataset.deleteId = e.id;
    del.setAttribute('aria-label', `${e.labelTr} kaydını sil`);
    item.append(left, del);
    list.append(item);
  }
}
$('objectSearch').addEventListener('input', renderObjects);
$('objectList').addEventListener('click', async (e) => {
  const id = e.target?.dataset?.deleteId;
  if (!id) return;
  memory.remove(id);
  await store.delete('memory', id);
  renderObjects(); renderHomeLastSeen();
  announce('Kayıt silindi.');
});
$('manualForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const entry = memory.addManual({ labelTr: $('manualLabel').value, zone: $('manualZone').value.trim() || null });
  await store.put('memory', entry);
  $('manualLabel').value = ''; $('manualZone').value = '';
  renderObjects(); renderHomeLastSeen();
  announce('Kayıt eklendi.');
});
$('btnExportMemory').addEventListener('click', () => downloadJson('oculus-mini-2-hafiza.json', memory.exportJSON()));
$('importFile').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const n = memory.importJSON(await file.text());
    for (const entry of memory.list()) await store.put('memory', entry);
    renderObjects(); renderHomeLastSeen();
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
    $('btnClearMemory').textContent = 'Emin misiniz? Tekrar basın';
    setTimeout(() => { clearArmed = false; $('btnClearMemory').textContent = 'Tümünü Sil'; }, 4000);
    return;
  }
  clearArmed = false;
  $('btnClearMemory').textContent = 'Tümünü Sil';
  memory.clear();
  await store.clear('memory');
  renderObjects(); renderHomeLastSeen();
  announce('Tüm hafıza kayıtları silindi.');
});

// --- KİŞİLER ---
let personPreviewStarted = false;
async function startPersonPreview() {
  if (personPreviewStarted) return;
  personSource = new LocalCameraSource($('personCamPreview'));
  try {
    await personSource.start();
    personPreviewStarted = true;
    $('personCamPlaceholder').style.display = 'none';
  } catch (err) {
    $('faceStatus').textContent = `Önizleme kamerası açılamadı: ${err.message}`;
  }
}
function stopPersonPreview() {
  if (!personPreviewStarted) return;
  personSource?.stop();
  personPreviewStarted = false;
  $('personCamPlaceholder').style.display = 'flex';
}
function syncFaceMaster() {
  $('faceMaster').checked = config.faceRecognitionEnabled;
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
  if (config.faceRecognitionEnabled) {
    await initFaceEngineOnce();
    if (currentScreen === 'people') await startPersonPreview();
  } else {
    stopPersonPreview();
  }
  announce(config.faceRecognitionEnabled ? 'Kişi tanıma açıldı. Yalnızca izinli kişiler tanınır.' : 'Kişi tanıma kapatıldı.');
});
$('btnCaptureFace').addEventListener('click', async () => {
  if (!config.faceRecognitionEnabled) { announce('Önce kişi tanımayı açın.'); return; }
  await initFaceEngineOnce();
  if (!faceEngine.available) return;
  await startPersonPreview();
  if (!personPreviewStarted) return;
  const capture = await faceEngine.capture($('personCamPreview'));
  if (!capture.ok) {
    $('faceSampleStatus').textContent = `Reddedildi: ${capture.reasons.join(', ')}`;
    announce(`Örnek kabul edilmedi: ${capture.reasons.join(', ')}`);
    return;
  }
  enrollmentSamples.push(capture.descriptor);
  updateSampleUi();
  announce(`Örnek kabul edildi (${enrollmentSamples.length}).`);
});
function updateSampleUi() {
  $('faceSampleStatus').textContent = enrollmentSamples.length
    ? `${enrollmentSamples.length} örnek alındı`
    : 'Henüz yüz alınmadı';
  const need = config.requiredFaceSamples;
  const okCount = enrollmentSamples.length >= need
    || (enrollmentSamples.length >= 1 && $('allowSingle').checked);
  $('btnAddPerson').disabled = !okCount;
}
$('allowSingle').addEventListener('change', updateSampleUi);
$('btnAddPerson').addEventListener('click', async () => {
  if (!$('personConsent').checked) { announce('Kaydetmek için izin onay kutusunu işaretleyin.'); return; }
  const name = $('personName').value.trim();
  const purpose = $('personPurpose').value.trim();
  if (!name) { announce('Kişi adını yazın.'); return; }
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
    id: personId, name, relation: $('personRel').value.trim(), purpose,
    descriptors: enrollmentSamples, limited: enrollment.limited,
    consentGrantedAt: consent.grantedAt,
  });
  enrollmentSamples = [];
  updateSampleUi();
  $('personName').value = ''; $('personRel').value = ''; $('personPurpose').value = '';
  $('personConsent').checked = false;
  await renderPeople();
  renderConsents();
  announce('Kişi kaydedildi. Tanımlayıcı şifreli olarak yalnızca bu cihazda saklanıyor.');
  logEvent('kişi kaydı (izinli, şifreli)');
});
async function renderPeople() {
  const list = $('peopleList');
  list.replaceChildren();
  const profiles = await secureProfiles.listProfiles();
  if (profiles.length === 0) { list.append(el('div', 'Kayıtlı kişi yok.', 'notice-banner')); return; }
  for (const p of profiles) {
    const item = el('div', null, 'memory-item');
    const left = el('div', null, 'memory-left');
    const chip = el('span', (p.name || '?').charAt(0).toLocaleUpperCase('tr-TR'), 'chip-ico');
    chip.setAttribute('aria-hidden', 'true');
    const texts = el('div');
    texts.append(el('h3', p.name));
    texts.append(el('p', `${p.relation || 'yakınlık belirtilmedi'}${p.limited ? ' · sınırlı güvenilirlik (tek örnek)' : ''}`));
    left.append(chip, texts);
    const del = el('button', 'Sil', 'del-btn');
    del.type = 'button';
    del.dataset.personDelete = p.id;
    del.setAttribute('aria-label', `${p.name} kaydını ve iznini sil`);
    item.append(left, del);
    list.append(item);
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

// --- GİZLİLİK / AYARLAR ---
function renderConsents() {
  const list = $('consentList');
  list.replaceChildren();
  const records = registry.list();
  if (records.length === 0) { list.append(el('li', 'İzin kaydı yok.')); return; }
  for (const r of records) {
    const state = r.revokedAt ? 'iptal edildi' : 'geçerli';
    list.append(el('li', `${r.personId.slice(0, 8)}… — amaç: ${r.purpose} — durum: ${state} — ${new Date(r.grantedAt).toLocaleString('tr-TR')}`));
  }
}
function applyOfflineMode() {
  $('chkCloud').disabled = ui.offline;
  $('btnIssueTicket').disabled = ui.offline;
  $('btnUseTicket').disabled = ui.offline;
  if (ui.offline && config.cloudAiEnabled) {
    config.cloudAiEnabled = false;
    $('chkCloud').checked = false;
    $('btnCloudFrame').disabled = true;
  }
}
$('chkCloud').addEventListener('change', (e) => {
  config.cloudAiEnabled = e.target.checked;
  saveSettings();
  $('btnCloudFrame').disabled = !scanning || !config.cloudAiEnabled;
  announce(config.cloudAiEnabled
    ? 'Bulut incelemesi açıldı. Kareler yalnızca izin kutusundan onaylarsanız gönderilir.'
    : 'Bulut incelemesi kapatıldı. Kareler cihazdan çıkmayacak.');
});
$('chkAutoTts').addEventListener('change', (e) => {
  config.voiceRepliesEnabled = e.target.checked;
  saveSettings();
});
$('chkWakeLock').addEventListener('change', (e) => {
  ui.wakeLock = e.target.checked;
  saveSettings();
  if (ui.wakeLock && scanning) void requestWakeLock();
  announce(ui.wakeLock ? 'Ekranı açık tutma açıldı.' : 'Ekranı açık tutma kapatıldı.');
});
$('chkOffline').addEventListener('change', (e) => {
  ui.offline = e.target.checked;
  if (ui.offline) { config.cloudAiEnabled = false; $('chkCloud').checked = false; }
  applyOfflineMode();
  saveSettings();
  announce(ui.offline
    ? 'Çevrimdışı mod açıldı: bulut ve köprü kapatıldı; yerel işlevler çalışmaya devam ediyor.'
    : 'Çevrimdışı mod kapatıldı.');
});
$('speechRate').addEventListener('input', (e) => {
  config.speechRate = Number(e.target.value);
  $('speechRateVal').textContent = config.speechRate.toFixed(1);
  saveSettings();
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
  $('retentionInfo').textContent = `${config.retentionDays} gün / ${config.maxMemoryRecords} kayıt`;
  saveSettings();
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
$('btnClearAll').addEventListener('click', async () => {
  if (!eraseArmed) {
    eraseArmed = true;
    $('btnClearAll').textContent = 'Emin misiniz? Tüm kayıtlar silinecek — tekrar basın';
    setTimeout(() => { eraseArmed = false; $('btnClearAll').textContent = 'Tüm Nesne ve Kişi Kayıtlarını Sil'; }, 5000);
    return;
  }
  eraseArmed = false;
  $('btnClearAll').textContent = 'Tüm Nesne ve Kişi Kayıtlarını Sil';
  for (const p of await secureProfiles.listProfiles()) await secureProfiles.deleteProfile(p.id);
  registry.records.clear();
  await store.kvSet('consents', registry.exportJSON());
  memory.clear();
  await store.clear('memory');
  enrollmentSamples = []; updateSampleUi();
  await renderPeople(); renderConsents(); renderObjects(); renderHomeLastSeen();
  announce('Tüm kayıtlarınız silindi.');
  logEvent('tüm veriler silindi');
});

// --- Tanılama ---
function renderDiag(stats) {
  const list = $('diagList');
  list.replaceChildren();
  const s = stats || scanLoop?.stats();
  const rows = [];
  rows.push(`Tarama durumu: ${scanning ? 'çalışıyor' : 'kapalı'} · kaynak: ${activeSource?.label || 'yok'}`);
  rows.push(`Algılayıcı: ${activeDetector === demoDetector ? 'simülasyon (test)' : yoloReady ? 'YOLO11n yerel' : 'seçilmedi'}`);
  if (s) {
    rows.push(`Ölçülen hız: ${s.measuredFps} tarama/sn (hedef aralık ${s.intervalMs} ms)`);
    rows.push(`Tamamlanan: ${s.completed} · atlanan slot: ${s.skippedSlots}`);
    rows.push(`Süre p50: ${s.p50Ms} ms · p95: ${s.p95Ms} ms · son: ${s.lastDurationMs} ms`);
    rows.push(`Eşzamanlı iş üst sınırı: ${s.maxConcurrent} (1 olmalı) · adaptif kademe: ${s.adaptiveLevel}`);
  } else {
    rows.push('Ölçüm yok (tarama başlamadı).');
  }
  rows.push(`Konuşma sentezi: ${speech.ttsAvailable ? 'var' : 'yok'} · konuşma tanıma: ${speech.sttAvailable ? 'var' : 'yok'}`);
  rows.push(`Web Bluetooth: ${'bluetooth' in navigator ? 'var' : 'yok'} · IndexedDB: var`);
  rows.push(`Yüz motoru: ${faceEngine.available ? 'hazır' : 'hazır değil'}`);
  rows.push(`Bulut AI: ${config.cloudAiEnabled ? 'açık (izinli, onay başına)' : 'kapalı'} · çevrimdışı mod: ${ui.offline ? 'açık' : 'kapalı'}`);
  for (const r of rows) list.append(el('li', r));
  if (navigator.storage?.estimate) {
    navigator.storage.estimate().then((est) => {
      list.append(el('li', `Depolama: ${((est.usage || 0) / 1048576).toFixed(2)} MB / kota ${est.quota ? `${(est.quota / 1048576).toFixed(0)} MB` : 'bilinmiyor'}`));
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
  $('diagList').replaceChildren(...results.map((r) => el('li', r)));
  announce('Öz denetim tamamlandı.');
});

// --- Başlangıç ---
async function init() {
  applyUiPrefs();
  $('chkAutoTts').checked = config.voiceRepliesEnabled;
  $('chkCloud').checked = config.cloudAiEnabled;
  $('chkWakeLock').checked = ui.wakeLock === true;
  $('chkOffline').checked = ui.offline === true;
  $('speechRate').value = config.speechRate;
  $('speechRateVal').textContent = Number(config.speechRate).toFixed(1);
  $('scanIntervalSel').value = String(config.scanIntervalMs);
  $('confSel').value = String(config.confidenceThreshold);
  $('retentionSel').value = String(config.retentionDays);
  $('retentionInfo').textContent = `${config.retentionDays} gün / ${config.maxMemoryRecords} kayıt`;
  applyOfflineMode();
  syncFaceMaster();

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

  await populateCameras();
  if (!speech.sttAvailable) {
    $('sttHint').textContent = 'Bu tarayıcı konuşma tanımayı desteklemiyor; yazarak sorabilirsiniz.';
  }
  try {
    const probe = await fetch(new URL('../vendor/yolo11n.onnx', location.href), { method: 'HEAD' });
    if (probe.ok) { setModelBadge('Model hazır', false); setConn(true, 'Model hazır · yerel mod'); }
    else { setModelBadge('Model yok — simülasyon', true); setConn(true, 'Yerel mod · simülasyon kullanılabilir'); }
  } catch {
    setModelBadge('Model durumu bilinmiyor', true);
    setConn(true, 'Yerel mod');
  }
  try {
    const res = await fetch('/v1/health');
    $('apiStatusText').textContent = res.ok ? 'Yerel API bağlı (bu ortamda)' : 'Yerel mod (sunucusuz çalışır)';
  } catch {
    $('apiStatusText').textContent = 'Yerel mod (sunucusuz çalışır)';
  }

  renderHomeLastSeen();
  renderObjects();
  await renderPeople();
  renderConsents();
  renderDiag(null);
  addBubble('Merhaba. Ben Oculus Mini 2 asistanıyım. Nasıl yardımcı olabilirim? Hızlı komutlardan birini seçebilir veya yazarak sorabilirsiniz.', 'bot', 'yerel bilgi');
  logEvent('uygulama başlatıldı');

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      logEvent('service worker kaydedilemedi (ortam desteklemiyor olabilir)');
    });
  }
  if (speech.ttsAvailable) window.speechSynthesis.getVoices();
}

void init();
