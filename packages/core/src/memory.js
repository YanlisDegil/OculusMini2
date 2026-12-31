/**
 * @file Nesne hafızası (Devre §092-096; OM-026).
 *
 * "Son görüldü" ≠ "şu anda orada". Oda/zone yalnızca güvenilir kayıt varsa
 * doldurulur; yoksa alan null kalır ve cümle "kamera görüntüsünde en son..."
 * der. Aynı track'in tekrarlı gözlemleri tek kayda indirgenir (duplicate yok).
 * Saklama: retention süresi + azami kayıt sayısı; dolunca en eski kayıt düşer.
 */
import { normalizeLabelTr } from './labels-tr.js';

export function relativeTimeTr(atMs, nowMs = Date.now()) {
  const diff = Math.max(0, nowMs - atMs);
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'az önce';
  if (min < 60) return `${min} dakika önce`;
  const hour = Math.floor(min / 60);
  if (hour === 1) return '1 saat önce';
  if (hour < 24 && new Date(atMs).toDateString() === new Date(nowMs).toDateString()) {
    return `bugün ${hour} saat önce`;
  }
  const day = Math.floor(hour / 24);
  if (day === 1) return 'dün';
  if (day < 30) return `${day} gün önce`;
  return new Date(atMs).toLocaleDateString('tr-TR');
}

export function absoluteTimeTr(atMs) {
  return new Date(atMs).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
}

/**
 * Kullanıcıya söylenecek son-görülme cümlesi. Zone yoksa uydurulmaz.
 * @param {{labelTr:string, lastSeen:number, zone?:string|null}} entry
 */
export function formatLastSeen(entry, nowMs = Date.now()) {
  const rel = relativeTimeTr(entry.lastSeen, nowMs);
  const abs = absoluteTimeTr(entry.lastSeen);
  if (entry.zone) {
    return `${entry.labelTr} en son ${entry.zone} bölgesinde, ${rel} görüldü (${abs}). ` +
      `Bu, şu anda orada olduğu anlamına gelmez.`;
  }
  return `${entry.labelTr} en son kamera görüntüsünde, ${rel} görüldü (${abs}). ` +
    `Nerede olduğuna dair oda bilgisi kayıtlı değil.`;
}

export class ObjectMemory {
  /**
   * @param {{ maxRecords?: number, retentionDays?: number, now?: () => number }} [opts]
   */
  constructor(opts = {}) {
    this.maxRecords = opts.maxRecords ?? 500;
    this.retentionDays = opts.retentionDays ?? 90;
    this.now = opts.now || (() => Date.now());
    /** @type {Map<string, object>} trackId veya manual:<id> -> kayıt */
    this.entries = new Map();
    this.manualCounter = 0;
  }

  _purge() {
    const cutoff = this.now() - this.retentionDays * 86400000;
    for (const [key, e] of this.entries) {
      if (e.lastSeen < cutoff) this.entries.delete(key);
    }
    while (this.entries.size > this.maxRecords) {
      // En eski lastSeen'li kaydı düşür; kullanıcıya görünür politikadır (§202)
      let oldestKey = null, oldestAt = Infinity;
      for (const [key, e] of this.entries) {
        if (e.lastSeen < oldestAt) { oldestAt = e.lastSeen; oldestKey = key; }
      }
      if (oldestKey === null) break;
      this.entries.delete(oldestKey);
    }
  }

  /**
   * Aktif track gözlemi: aynı trackId tekrar çağrılırsa kayıt güncellenir (duplicate yok).
   * @param {{trackId:string, labelTr:string, zone?:string|null, source?:string, score?:number}} obs
   */
  observe(obs) {
    if (!obs?.trackId || !obs?.labelTr) throw new TypeError('trackId ve labelTr gerekli');
    this._purge();
    const at = this.now();
    const existing = this.entries.get(obs.trackId);
    const entry = {
      id: obs.trackId,
      labelTr: obs.labelTr,
      zone: obs.zone ?? existing?.zone ?? null,
      source: obs.source || existing?.source || 'kamera',
      score: typeof obs.score === 'number' ? obs.score : existing?.score ?? null,
      firstSeen: existing?.firstSeen ?? at,
      lastSeen: at,
      observations: (existing?.observations || 0) + 1,
    };
    this.entries.set(obs.trackId, entry);
    return { ...entry };
  }

  /** Kullanıcı bildirimi ile tek seferlik kayıt ("anahtarı mutfakta gördüm"). */
  addManual({ labelTr, zone = null, note = '' }) {
    if (!labelTr?.trim()) throw new TypeError('labelTr gerekli');
    this._purge();
    this.manualCounter += 1;
    const id = `manual-${this.manualCounter}-${this.now()}`;
    const entry = {
      id, labelTr: labelTr.trim(), zone: zone?.trim() || null,
      source: 'kullanıcı bildirimi', note: note.trim(), score: null,
      firstSeen: this.now(), lastSeen: this.now(), observations: 1,
    };
    this.entries.set(id, entry);
    return { ...entry };
  }

  /** Etiketle son görülme sorgusu (Türkçe normalizasyonlu). */
  lastSeen(labelTr) {
    if (!labelTr) return null;
    this._purge();
    const q = normalizeLabelTr(labelTr);
    let best = null;
    for (const e of this.entries.values()) {
      if (normalizeLabelTr(e.labelTr) === q && (!best || e.lastSeen > best.lastSeen)) best = e;
    }
    return best ? { ...best } : null;
  }

  list() {
    this._purge();
    return [...this.entries.values()]
      .sort((a, b) => b.lastSeen - a.lastSeen)
      .map((e) => ({ ...e }));
  }

  knownLabels() {
    return [...new Set(this.list().map((e) => e.labelTr))];
  }

  remove(id) { return this.entries.delete(id); }
  clear() { this.entries.clear(); }

  /** Dışa aktarma (JSON). İçe aktarma şeması aynıdır; bkz. docs/migration-v1-v2.md */
  exportJSON() {
    return JSON.stringify({ schema: 1, exportedAt: new Date(this.now()).toISOString(), entries: this.list() }, null, 2);
  }

  importJSON(text) {
    const data = JSON.parse(text);
    if (!data || data.schema !== 1 || !Array.isArray(data.entries)) {
      throw new TypeError('içe aktarma biçimi tanınmadı (schema 1 bekleniyor)');
    }
    let imported = 0;
    for (const e of data.entries) {
      if (!e?.id || !e?.labelTr || typeof e.lastSeen !== 'number') continue;
      this.entries.set(String(e.id), {
        id: String(e.id), labelTr: String(e.labelTr),
        zone: e.zone ? String(e.zone) : null,
        source: String(e.source || 'kamera'),
        score: typeof e.score === 'number' ? e.score : null,
        firstSeen: typeof e.firstSeen === 'number' ? e.firstSeen : e.lastSeen,
        lastSeen: e.lastSeen,
        observations: Number(e.observations) || 1,
        ...(e.note ? { note: String(e.note) } : {}),
      });
      imported += 1;
    }
    this._purge();
    return imported;
  }
}
