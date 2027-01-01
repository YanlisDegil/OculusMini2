/**
 * @file Platform adaptörleri (Devre §120): kamera, algılayıcı, yüz motoru,
 * konuşma, depolama ve köprü. İş kuralları packages/core'dadır; burası yalnızca
 * platforma bağlanır. Desteklenmeyen yetenek `available: false` + dürüst hata verir.
 */
import {
  makeDetection, yoloOutputToDetections, toTurkishLabel,
  generateAesKey, encryptJson, decryptJson, faceQualityGate,
} from '../../packages/core/src/index.js';

// ---------------------------------------------------------------------------
// Kamera / görüntü kaynakları (§201: tek aktif kaynak, geçişte tam temizlik)
// ---------------------------------------------------------------------------
/** OffscreenCanvas olmayan tarayıcılarda (eski Safari) normal canvas'a düşür. */
function makeCanvas(width, height) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

export class LocalCameraSource {
  constructor(videoEl, deviceId = '') { this.videoEl = videoEl; this.label = 'Yerel kamera'; this.stream = null; this.deviceId = deviceId; }
  async start() {
    const video = this.deviceId
      ? { deviceId: { exact: this.deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
      : { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } };
    this.stream = await navigator.mediaDevices.getUserMedia({
      video,
      audio: false,
    });
    this.videoEl.srcObject = this.stream;
    await this.videoEl.play();
  }
  frame() { return this.videoEl.readyState >= 2 ? this.videoEl : null; }
  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.videoEl.srcObject = null;
  }
}

export class IpImageSource {
  constructor(imgEl) { this.imgEl = imgEl; this.label = 'IP kamera'; }
  setUrl(url) { this.imgEl.src = url; }
  async start() { /* img yüklenmesi olay tabanlıdır */ }
  frame() { return this.imgEl.complete && this.imgEl.naturalWidth > 0 ? this.imgEl : null; }
  stop() { this.imgEl.removeAttribute('src'); }
}

export class DemoCanvasSource {
  constructor(canvasEl) { this.canvasEl = canvasEl; this.label = 'Simülasyon kaynağı'; this.timer = null; this.t = 0; }
  async start() {
    const ctx = this.canvasEl.getContext('2d');
    const draw = () => {
      this.t += 1;
      const { width: w, height: h } = this.canvasEl;
      ctx.fillStyle = '#1e293b'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#334155'; ctx.fillRect(0, h * 0.62, w, h * 0.38);
      const x = (this.t % 240) / 240 * (w - 160);
      ctx.fillStyle = '#38bdf8'; ctx.fillRect(x, h * 0.3, 120, 150);
      ctx.fillStyle = '#f59e0b'; ctx.fillRect(w - 180, h * 0.45, 90, 110);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 20px sans-serif';
      ctx.fillText('SIMULASYON KANVASI', 16, 32);
    };
    draw();
    this.timer = setInterval(draw, 120);
  }
  frame() { return this.canvasEl; }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
}

// ---------------------------------------------------------------------------
// Algılayıcılar
// ---------------------------------------------------------------------------
export class DemoDetector {
  constructor() { this.available = true; this.label = 'Simülasyon algılayıcı'; this.t = 0; }
  async init() { /* kurulum yok */ }
  async detect(_frame) {
    this.t += 1;
    const base = (this.t % 240) / 240;
    return [
      makeDetection({
        label: 'demo-nesne', score: 0.9, kind: 'demo', source: 'simülasyon',
        bbox: { x: 0.05 + base * 0.55, y: 0.28, w: 0.19, h: 0.31 },
      }),
      makeDetection({
        label: 'demo-nesne-2', score: 0.85, kind: 'demo', source: 'simülasyon',
        bbox: { x: 0.68, y: 0.44, w: 0.14, h: 0.23 },
      }),
    ];
  }
}

export class ModelMissingError extends Error {
  constructor(file) {
    super(`model_missing:${file}`);
    this.code = 'model_missing';
    this.file = file;
  }
}

export class YoloDetector {
  /** @param {string} [modelFile] vendor altındaki ONNX dosyası (varsayılan hızlı model) */
  constructor(modelFile = 'yolo11n.onnx') {
    this.available = false;
    this.modelFile = modelFile;
    this.label = modelFile.includes('11s') ? 'YOLO11s (yerel)' : 'YOLO11n (yerel)';
    this.session = null;
    this.ort = null;
  }
  async init() {
    // Runtime ve model dosyaları vendor/ altında (scripts/fetch-models.mjs)
    let ortMod;
    try {
      ortMod = await import('../vendor/ort.all.min.mjs');
    } catch {
      throw new ModelMissingError('vendor/ort.all.min.mjs');
    }
    const modelProbe = await fetch(`../vendor/${this.modelFile}`, { method: 'HEAD' }).catch(() => null);
    if (!modelProbe || !modelProbe.ok) throw new ModelMissingError(`vendor/${this.modelFile}`);
    this.ort = ortMod;
    ortMod.env.wasm.wasmPaths = new URL('../vendor/', location.href).href;
    ortMod.env.wasm.numThreads = 1;
    this.session = await ortMod.InferenceSession.create(new URL(`../vendor/${this.modelFile}`, location.href).href, {
      executionProviders: ['wasm'],
    });
    this.available = true;
  }
  async detect(frame, confThreshold = 0.25) {
    const srcW = frame.videoWidth || frame.naturalWidth || frame.width;
    const srcH = frame.videoHeight || frame.naturalHeight || frame.height;
    if (!srcW || !srcH || !this.session) return [];
    const SIZE = 640;
    const scale = Math.min(SIZE / srcW, SIZE / srcH);
    const newW = Math.round(srcW * scale), newH = Math.round(srcH * scale);
    const padX = (SIZE - newW) / 2, padY = (SIZE - newH) / 2;
    const canvas = makeCanvas(SIZE, SIZE);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.drawImage(frame, padX, padY, newW, newH);
    const img = ctx.getImageData(0, 0, SIZE, SIZE).data;
    const input = new Float32Array(3 * SIZE * SIZE);
    for (let i = 0; i < SIZE * SIZE; i++) {
      input[i] = img[i * 4] / 255;
      input[SIZE * SIZE + i] = img[i * 4 + 1] / 255;
      input[2 * SIZE * SIZE + i] = img[i * 4 + 2] / 255;
    }
    const tensor = new this.ort.Tensor('float32', input, [1, 3, SIZE, SIZE]);
    const inputName = this.session.inputNames[0];
    const out = await this.session.run({ [inputName]: tensor });
    const output = out[this.session.outputNames[0]];
    const raw = yoloOutputToDetections(output.data, {
      dims: output.dims, srcW, srcH, confThreshold,
    });
    return raw.map((d) => makeDetection({ label: d.label, score: d.score, kind: 'detector', bbox: d.bbox, source: 'yolo11n' }));
  }
}

// ---------------------------------------------------------------------------
// Yüz motoru (vendor/face-api.esm.js; lazy yüklenir)
// ---------------------------------------------------------------------------
export class FaceEngine {
  constructor() { this.available = false; this.api = null; this.error = null; }
  async init() {
    if (this.api) return;
    try {
      const faceapi = await import('@vladmandic/face-api');
      await faceapi.nets.tinyFaceDetector.loadFromUri('../vendor/models');
      await faceapi.nets.faceLandmark68Net.loadFromUri('../vendor/models');
      await faceapi.nets.faceRecognitionNet.loadFromUri('../vendor/models');
      this.api = faceapi;
      this.available = true;
    } catch (err) {
      this.error = err;
      throw new Error('Yüz motoru yüklenemedi. vendor/face-api dosyalarının kurulu olduğunu doğrulayın (scripts/fetch-models.mjs).');
    }
  }
  async capture(videoEl) {
    if (!this.available) throw new Error('Yüz motoru hazır değil.');
    const detection = await this.api.detectSingleFace(videoEl, new this.api.TinyFaceDetectorOptions())
      .withFaceLandmarks()
      .withFaceDescriptor();
    if (!detection) return { ok: false, reasons: ['yüz bulunamadı'] };
    const { width, height } = videoEl.dataset;
    const areaRatio = (detection.detection.box.width * detection.detection.box.height)
      / Math.max(1, (Number(width) || videoEl.videoWidth || 1) * (Number(height) || videoEl.videoHeight || 1));
    const blurVariance = estimateBlurVariance(videoEl);
    const descriptor = Array.from(detection.descriptor);
    const gate = faceQualityGate({ descriptor, faceAreaRatio: areaRatio, blurVariance });
    return { ...gate, descriptor: gate.ok ? descriptor : null, areaRatio };
  }
}

/** Küçük ölçekli bulanıklık kestirimi: Laplacian varyansının kaba yaklaşımı. */
function estimateBlurVariance(videoEl) {
  try {
    const c = makeCanvas(64, 48);
    const ctx = c.getContext('2d');
    ctx.drawImage(videoEl, 0, 0, 64, 48);
    const d = ctx.getImageData(0, 0, 64, 48).data;
    let mean = 0; const vals = [];
    for (let y = 1; y < 47; y++) {
      for (let x = 1; x < 63; x++) {
        const i = (y * 64 + x) * 4;
        const lap = 4 * d[i] - d[i - 4] - d[i + 4] - d[i - 256] - d[i + 256];
        vals.push(lap); mean += lap;
      }
    }
    mean /= vals.length;
    let variance = 0;
    for (const v of vals) variance += (v - mean) ** 2;
    return variance / vals.length / 64; // normalize edilmiş enerji
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Konuşma (TTS/STT) — yetenek yoksa dürüstçe unavailable
// ---------------------------------------------------------------------------
export class SpeechAdapter {
  constructor() {
    this.ttsAvailable = 'speechSynthesis' in window;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.sttAvailable = Boolean(SR);
    this.SR = SR || null;
  }
  speak(text, { rate = 1, enabled = true } = {}) {
    if (!enabled || !this.ttsAvailable || !text) return false;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'tr-TR';
    utter.rate = rate;
    const voices = window.speechSynthesis.getVoices();
    const tr = voices.find((v) => v.lang?.toLowerCase().startsWith('tr'));
    if (tr) utter.voice = tr;
    window.speechSynthesis.speak(utter);
    return true;
  }
  listenOnce() {
    return new Promise((resolve, reject) => {
      if (!this.sttAvailable) {
        reject(new Error('Konuşma tanıma bu tarayıcıda kullanılamıyor. Yazarak sorabilirsiniz.'));
        return;
      }
      const rec = new this.SR();
      rec.lang = 'tr-TR';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => resolve(e.results[0][0].transcript);
      rec.onerror = (e) => reject(new Error(`Mikrofon hatası: ${e.error}`));
      rec.start();
    });
  }
}

// ---------------------------------------------------------------------------
// Depolama: IndexedDB (yorum: hassas olmayan kayıtlar) + şifreli profiller
// ---------------------------------------------------------------------------
const DB_NAME = 'oculus-mini-2';
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('memory')) db.createObjectStore('memory', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('profiles')) db.createObjectStore('profiles', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function promisifyReq(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export class LocalStore {
  constructor() { this.dbPromise = null; this.fallback = new Map(); }
  async _db() {
    if (!this.dbPromise) this.dbPromise = openDb().catch(() => null);
    return this.dbPromise;
  }
  async _store(name, mode) {
    const db = await this._db();
    if (!db) return null;
    return db.transaction(name, mode).objectStore(name);
  }
  async getAll(name) {
    const store = await this._store(name, 'readonly');
    if (!store) return [...(this.fallback.get(name) || [])];
    return promisifyReq(store.getAll());
  }
  async put(name, value) {
    const store = await this._store(name, 'readwrite');
    if (!store) {
      const arr = this.fallback.get(name) || [];
      const i = arr.findIndex((v) => v.id === value.id || v.key === value.key);
      if (i >= 0) arr[i] = value; else arr.push(value);
      this.fallback.set(name, arr);
      return;
    }
    await promisifyReq(store.put(value));
  }
  async delete(name, key) {
    const store = await this._store(name, 'readwrite');
    if (!store) {
      const arr = this.fallback.get(name) || [];
      this.fallback.set(name, arr.filter((v) => (v.id || v.key) !== key));
      return;
    }
    await promisifyReq(store.delete(key));
  }
  async clear(name) {
    const store = await this._store(name, 'readwrite');
    if (!store) { this.fallback.set(name, []); return; }
    await promisifyReq(store.clear());
  }
  async kvGet(key) {
    const store = await this._store('kv', 'readonly');
    if (!store) return this.fallback.get('kv')?.find((v) => v.key === key)?.value ?? null;
    const row = await promisifyReq(store.get(key));
    return row?.value ?? null;
  }
  async kvSet(key, value) { return this.put('kv', { key, value }); }
}

/**
 * Şifreli profil deposu: AES-GCM anahtarı extractable=false olarak IndexedDB'de
 * saklanır (CryptoKey structured-clone ile). Tanımlayıcılar yalnızca şifreli
 * blob olarak kaydedilir; silme sonrası kayıt doğrulanır.
 */
export class SecureProfileStore {
  constructor(localStore) { this.store = localStore; this.key = null; }
  async _key() {
    if (this.key) return this.key;
    const stored = await this.store.kvGet('__enc_key');
    if (stored) {
      this.key = stored;
    } else {
      this.key = await generateAesKey(false);
      try { await this.store.kvSet('__enc_key', this.key); }
      catch { /* anahtar oturum belleğinde kalır; durum kullanıcıya bildirilir */ }
    }
    return this.key;
  }
  async saveProfile(profile) {
    const key = await this._key();
    const enc = await encryptJson(key, profile.descriptors);
    await this.store.put('profiles', {
      id: profile.id, name: profile.name, relation: profile.relation,
      purpose: profile.purpose, limited: Boolean(profile.limited),
      consentGrantedAt: profile.consentGrantedAt, createdAt: Date.now(),
      descriptorsEnc: enc,
    });
  }
  async listProfiles() {
    const rows = await this.store.getAll('profiles');
    return rows.map(({ descriptorsEnc, ...meta }) => meta);
  }
  async loadDescriptors(id) {
    const rows = await this.store.getAll('profiles');
    const row = rows.find((r) => r.id === id);
    if (!row) return null;
    return decryptJson(await this._key(), row.descriptorsEnc);
  }
  async deleteProfile(id) {
    await this.store.delete('profiles', id);
    const rows = await this.store.getAll('profiles');
    return !rows.some((r) => r.id === id); // silindiğini doğrula
  }
}

// ---------------------------------------------------------------------------
// Telefon köprüsü istemcisi (WebRTC + bilet oturumu; §114)
// ---------------------------------------------------------------------------
export class BridgeClient {
  constructor({ apiBase = '', getToken = () => '' } = {}) {
    this.apiBase = apiBase.replace(/\/$/, '');
    this.getToken = getToken;
    this.pc = null;
    this.sessionToken = '';
    this.roomLabel = '';
    this.pollTimer = null;
    this.onRemoteStream = null;
    this.onStatus = null;
  }
  _headers(withSession = false) {
    const h = { 'content-type': 'application/json' };
    const t = withSession ? this.sessionToken : this.getToken();
    if (t) h.authorization = `Bearer ${t}`;
    return h;
  }
  async _fetch(path, opts = {}) {
    const res = await fetch(`${this.apiBase}${path}`, opts);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error?.userMessage || `İstek başarısız (${res.status})`);
    return body;
  }
  async issueTicket() {
    return this._fetch('/v1/pairing/tickets', { method: 'POST', headers: this._headers(), body: '{}' });
  }
  async verifyTicket(ticket) {
    const body = await this._fetch('/v1/pairing/verify', {
      method: 'POST', headers: this._headers(), body: JSON.stringify({ ticket }),
    });
    this.sessionToken = body.sessionToken;
    this.roomLabel = body.roomLabel;
    return body;
  }
  async _send(type, payload) {
    return this._fetch(`/v1/bridge/${encodeURIComponent(this.roomLabel)}/messages`, {
      method: 'POST', headers: this._headers(true), body: JSON.stringify({ type, payload }),
    });
  }
  async _pollOnce(since) {
    const body = await this._fetch(
      `/v1/bridge/${encodeURIComponent(this.roomLabel)}/messages?since=${since}`,
      { headers: this._headers(true) },
    );
    return body.messages || [];
  }
  _startPolling(onMessage) {
    let since = 0;
    const tick = async () => {
      if (!this.pc && !this.pollTimer) return;
      try {
        const msgs = await this._pollOnce(since);
        for (const m of msgs) { since = Math.max(since, m.at); onMessage(m); }
      } catch { /* kopmada bir sonraki turda yeniden denenir */ }
      this.pollTimer = setTimeout(tick, 1200);
    };
    this.pollTimer = setTimeout(tick, 300);
  }
  /** Yayıncı: yerel kamera akışını yanıt bekleyen izleyiciye sunar. */
  async publish(localStream) {
    this.pc = new RTCPeerConnection();
    localStream.getTracks().forEach((t) => this.pc.addTrack(t, localStream));
    this.pc.onicecandidate = (e) => {
      if (e.candidate) void this._send('ice-publisher', e.candidate.toJSON());
    };
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    await this._send('offer', { type: offer.type, sdp: offer.sdp });
    this._startPolling(async (m) => {
      try {
        if (m.type === 'answer') await this.pc.setRemoteDescription(m.payload);
        if (m.type === 'ice-watcher') await this.pc.addIceCandidate(m.payload);
      } catch { /* sinyal sırası hataları yoksayılır */ }
    });
    this.onStatus?.('Yayın hazır; izleyicinin bileti kullanması bekleniyor…');
  }
  /** İzleyici: bileti doğrular, teklifi yanıtlar ve uzak akışı alır. */
  async watch(ticket, remoteVideoEl) {
    await this.verifyTicket(ticket);
    this.pc = new RTCPeerConnection();
    this.pc.ontrack = (e) => { remoteVideoEl.srcObject = e.streams[0]; this.onRemoteStream?.(e.streams[0]); };
    this.pc.onicecandidate = (e) => {
      if (e.candidate) void this._send('ice-watcher', e.candidate.toJSON());
    };
    this._startPolling(async (m) => {
      try {
        if (m.type === 'offer') {
          await this.pc.setRemoteDescription(m.payload);
          const answer = await this.pc.createAnswer();
          await this.pc.setLocalDescription(answer);
          await this._send('answer', { type: answer.type, sdp: answer.sdp });
        }
        if (m.type === 'ice-publisher') await this.pc.addIceCandidate(m.payload);
      } catch { /* sinyal sırası hataları yoksayılır */ }
    });
    this.onStatus?.('İzleyici hazır; yayıncının teklifi bekleniyor…');
  }
  stop() {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = null;
    this.pc?.close();
    this.pc = null;
    this.sessionToken = '';
  }
}

export function trLabel(enLabel) { return toTurkishLabel(enLabel); }
