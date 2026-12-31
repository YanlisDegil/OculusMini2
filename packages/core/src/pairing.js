/**
 * @file Cihaz/köprü eşleşmesi (Devre §114, §125; OM-002).
 *
 * 4 haneli oda etiketi YALNIZCA kullanıcıya yardımcı bir etikettir; kimlik
 * doğrulama değildir. Erişim tek kullanımlık, kısa ömürlü kriptografik biletle
 * verilir. Bilet DB'de yalnızca SHA-256 özeti ile tutulur; doğrulama bir kez
 * başarılı olur, tekrar/süresi dolmuş/iptal bilet reddedilir.
 */
import { randomToken, sha256Hex } from './crypto.js';

/** Rasgele 4 haneli görünen etiket (güvenlik değeri yok — test pinler). */
export function makeRoomLabel(random = Math.random) {
  return String(1000 + Math.floor(random() * 9000));
}

export class TicketStore {
  /** @param {{ ttlMs?: number, now?: () => number }} [opts] */
  constructor(opts = {}) {
    this.ttlMs = opts.ttlMs ?? 120000;
    this.now = opts.now || (() => Date.now());
    /** tokenHash -> { roomLabel, expiresAt, used } */
    this.tickets = new Map();
  }

  /** Bilet üretir. Dönen ticket yalnızca bu anda görünür; saklanan özetidir. */
  async issue(roomLabel = makeRoomLabel()) {
    const ticket = randomToken(32);
    const tokenHash = await sha256Hex(ticket);
    const expiresAt = this.now() + this.ttlMs;
    this.tickets.set(tokenHash, { roomLabel, expiresAt, used: false });
    return { ticket, roomLabel, expiresAt };
  }

  /**
   * Bileti doğrular ve tüketir (tek kullanım).
   * @returns {Promise<{ok:true, roomLabel:string}|{ok:false, reason:string}>}
   */
  async verify(ticket) {
    if (typeof ticket !== 'string' || ticket.length < 20) {
      return { ok: false, reason: 'invalid_format' };
    }
    const tokenHash = await sha256Hex(ticket);
    const rec = this.tickets.get(tokenHash);
    if (!rec) return { ok: false, reason: 'unknown_ticket' };
    if (rec.used) return { ok: false, reason: 'already_used' };
    if (this.now() > rec.expiresAt) {
      this.tickets.delete(tokenHash);
      return { ok: false, reason: 'expired' };
    }
    rec.used = true;
    return { ok: true, roomLabel: rec.roomLabel };
  }

  revoke(tokenHash) { return this.tickets.delete(tokenHash); }

  /** Oda etiketi tek başına asla yetki vermez (OM-002 regresyon pin'i). */
  verifyRoomLabelOnly(_roomLabel) {
    return { ok: false, reason: 'room_label_is_not_a_credential' };
  }
}
