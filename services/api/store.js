/**
 * @file Yerel API veri katmanı (Devre §124; OM-007).
 * SQLite (node:sqlite) + alan bazlı AES-256-GCM şifreleme: yüz tanımlayıcıları
 * veritabanında şifreli saklanır. Şifreleme anahtarı yoksa hassas veri
 * KAYDEDiLMEZ (fail-closed).
 */
import { DatabaseSync } from 'node:sqlite';
import { encryptJson, decryptJson } from '../../packages/core/src/crypto.js';
import { AppError } from '../../packages/core/src/errors.js';

export const SCHEMA_VERSION = 1;

const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS memory (
     id TEXT PRIMARY KEY, label_tr TEXT NOT NULL, zone TEXT,
     source TEXT NOT NULL DEFAULT 'kamera', score REAL,
     first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL,
     observations INTEGER NOT NULL DEFAULT 1, note TEXT);
   CREATE INDEX IF NOT EXISTS idx_memory_label ON memory(label_tr);
   CREATE INDEX IF NOT EXISTS idx_memory_last_seen ON memory(last_seen DESC);
   CREATE TABLE IF NOT EXISTS consents (
     person_id TEXT PRIMARY KEY, purpose TEXT NOT NULL,
     granted_by TEXT NOT NULL, granted_at INTEGER NOT NULL, revoked_at INTEGER);
   CREATE TABLE IF NOT EXISTS people (
     id TEXT PRIMARY KEY, name TEXT NOT NULL, relation TEXT,
     descriptors_enc TEXT NOT NULL, limited INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS scans (
     id TEXT PRIMARY KEY, frame_id TEXT, source TEXT,
     det_count INTEGER NOT NULL, payload_json TEXT, created_at INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL);`,
];

export class Store {
  /**
   * @param {{ dbPath?: string, encryptionKey?: object|null }} opts
   *        encryptionKey: WebCrypto AES-GCM anahtarı (null ise hassas kayıt kapalı)
   */
  constructor(opts = {}) {
    this.db = new DatabaseSync(opts.dbPath || ':memory:');
    this.key = opts.encryptionKey || null;
    this.migrate();
  }

  migrate() {
    const current = this.db.prepare('PRAGMA user_version').get().user_version;
    for (let v = current; v < SCHEMA_VERSION; v++) {
      this.db.exec(MIGRATIONS[v]);
      this.db.exec(`PRAGMA user_version = ${v + 1}`);
    }
  }

  close() { this.db.close(); }

  // ---- Nesne hafızası ----
  upsertMemory(entry) {
    this.db.prepare(
      `INSERT INTO memory (id,label_tr,zone,source,score,first_seen,last_seen,observations,note)
       VALUES (@id,@labelTr,@zone,@source,@score,@firstSeen,@lastSeen,@observations,@note)
       ON CONFLICT(id) DO UPDATE SET label_tr=@labelTr, zone=@zone, source=@source,
         score=@score, last_seen=@lastSeen, observations=@observations`,
    ).run({
      id: entry.id, labelTr: entry.labelTr, zone: entry.zone ?? null,
      source: entry.source || 'kamera', score: entry.score ?? null,
      firstSeen: entry.firstSeen, lastSeen: entry.lastSeen,
      observations: entry.observations || 1, note: entry.note || null,
    });
    return entry;
  }

  listMemory(limit = 200) {
    return this.db.prepare('SELECT * FROM memory ORDER BY last_seen DESC LIMIT ?').all(limit)
      .map(rowToMemory);
  }

  getMemory(id) {
    const row = this.db.prepare('SELECT * FROM memory WHERE id=?').get(id);
    return row ? rowToMemory(row) : null;
  }

  deleteMemory(id) {
    return this.db.prepare('DELETE FROM memory WHERE id=?').run(id).changes > 0;
  }

  clearMemory() {
    return this.db.prepare('DELETE FROM memory').run().changes;
  }

  // ---- İzinler ----
  grantConsent({ personId, purpose, grantedBy = 'kullanıcı' }) {
    const at = Date.now();
    this.db.prepare(
      `INSERT INTO consents (person_id,purpose,granted_by,granted_at,revoked_at)
       VALUES (?,?,?,?,NULL)
       ON CONFLICT(person_id) DO UPDATE SET purpose=excluded.purpose,
         granted_by=excluded.granted_by, granted_at=excluded.granted_at, revoked_at=NULL`,
    ).run(personId, purpose, grantedBy, at);
    return this.getConsent(personId);
  }

  getConsent(personId) {
    const r = this.db.prepare('SELECT * FROM consents WHERE person_id=?').get(personId);
    if (!r) return null;
    return {
      personId: r.person_id, purpose: r.purpose, grantedBy: r.granted_by,
      grantedAt: r.granted_at, revokedAt: r.revoked_at,
    };
  }

  isConsentGranted(personId) {
    const c = this.getConsent(personId);
    return Boolean(c && c.revokedAt === null);
  }

  revokeConsent(personId) {
    this.db.prepare('UPDATE consents SET revoked_at=? WHERE person_id=?').run(Date.now(), personId);
    // İzin iptali profili de siler (bkz. server.js DELETE /v1/consents/:id)
    this.db.prepare('DELETE FROM people WHERE id=?').run(personId);
    return this.getConsent(personId);
  }

  listConsents() {
    return this.db.prepare('SELECT * FROM consents ORDER BY granted_at DESC').all().map((r) => ({
      personId: r.person_id, purpose: r.purpose, grantedBy: r.granted_by,
      grantedAt: r.granted_at, revokedAt: r.revoked_at,
    }));
  }

  // ---- İzinli kişiler (şifreli tanımlayıcılar) ----
  async savePerson({ id, name, relation = '', descriptors, limited = false }) {
    if (!this.key) {
      throw new AppError('encryption_unavailable', { userMessageKey: 'encryption_unavailable' });
    }
    const enc = await encryptJson(this.key, descriptors);
    this.db.prepare(
      `INSERT INTO people (id,name,relation,descriptors_enc,limited,created_at)
       VALUES (?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, relation=excluded.relation,
         descriptors_enc=excluded.descriptors_enc, limited=excluded.limited`,
    ).run(id, name, relation, JSON.stringify(enc), limited ? 1 : 0, Date.now());
    return { id, name, relation, limited: Boolean(limited) };
  }

  listPeople() {
    return this.db.prepare('SELECT id,name,relation,limited,created_at FROM people ORDER BY created_at DESC').all()
      .map((r) => ({ id: r.id, name: r.name, relation: r.relation, limited: Boolean(r.limited), createdAt: r.created_at }));
  }

  async getPersonDescriptors(id) {
    if (!this.key) throw new AppError('encryption_unavailable', { userMessageKey: 'encryption_unavailable' });
    const r = this.db.prepare('SELECT descriptors_enc FROM people WHERE id=?').get(id);
    if (!r) return null;
    return decryptJson(this.key, JSON.parse(r.descriptors_enc));
  }

  deletePerson(id) {
    return this.db.prepare('DELETE FROM people WHERE id=?').run(id).changes > 0;
  }

  // ---- Taramalar / ayarlar ----
  saveScan({ id, frameId, source, detCount, payload }) {
    this.db.prepare('INSERT INTO scans (id,frame_id,source,det_count,payload_json,created_at) VALUES (?,?,?,?,?,?)')
      .run(id, frameId ?? null, source || 'kamera', detCount, JSON.stringify(payload || {}), Date.now());
  }

  getScan(id) {
    const r = this.db.prepare('SELECT * FROM scans WHERE id=?').get(id);
    if (!r) return null;
    return {
      id: r.id, frameId: r.frame_id, source: r.source, detCount: r.det_count,
      payload: JSON.parse(r.payload_json || '{}'), createdAt: r.created_at,
    };
  }

  setSetting(key, value) {
    this.db.prepare('INSERT INTO settings (key,value_json) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json')
      .run(key, JSON.stringify(value));
  }

  getSetting(key) {
    const r = this.db.prepare('SELECT value_json FROM settings WHERE key=?').get(key);
    return r ? JSON.parse(r.value_json) : null;
  }
}

function rowToMemory(r) {
  return {
    id: r.id, labelTr: r.label_tr, zone: r.zone, source: r.source, score: r.score,
    firstSeen: r.first_seen, lastSeen: r.last_seen, observations: r.observations, note: r.note,
  };
}
