/**
 * @file Algılama nesnesi kuralları (Devre §071, §075, §082; OM-010, OM-011).
 *
 * Kesin kurallar:
 *  - Sınıflandırma (classifier) çıktısında `bbox` ALANI OLMAZ. Konum uydurulmaz.
 *  - Fiziksel mesafe (metre) alanı üretilmez. Yalnızca kadraj içi göreli konum anlatılır.
 *  - Skor 0..1 aralığında sonlu bir sayı olmalı; kalibrasyonsuz "doğruluk olasılığı" denmez.
 */

export const DETECTION_KINDS = Object.freeze(['detector', 'classifier', 'manual', 'demo']);

function assertScore(score) {
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 1) {
    throw new TypeError('skor 0..1 aralığında sonlu bir sayı olmalı');
  }
}

function validateBbox(bbox) {
  if (!bbox || typeof bbox !== 'object') throw new TypeError('detector için bbox gerekli');
  const { x, y, w, h } = bbox;
  for (const [k, v] of Object.entries({ x, y, w, h })) {
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new TypeError(`bbox.${k} sayı olmalı`);
  }
  if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > 1.0001 || y + h > 1.0001) {
    throw new TypeError('bbox normalize (0..1) aralıkta olmalı');
  }
  return Object.freeze({ x, y, w, h });
}

/**
 * @param {{label:string, score:number, kind:string, bbox?:object, source?:string}} input
 * @returns {Readonly<object>} classifier çıktısında bbox anahtarı bulunmaz.
 */
export function makeDetection(input) {
  const { label, score, kind, bbox, source } = input || {};
  if (typeof label !== 'string' || !label.trim()) throw new TypeError('label boş olamaz');
  assertScore(score);
  if (!DETECTION_KINDS.includes(kind)) throw new TypeError(`bilinmeyen algılama türü: ${kind}`);

  const base = { label: label.trim(), score, kind, source: source || kind };
  if (kind === 'classifier') {
    // OM-010 düzeltmesi: sınıflandırma konum üretemez, bbox alanı hiç eklenmez.
    return Object.freeze(base);
  }
  if (kind === 'detector' || kind === 'demo') {
    return Object.freeze({ ...base, bbox: validateBbox(bbox) });
  }
  // manual: kullanıcı bildirimi; bbox yoksa konum alanı da yok.
  return Object.freeze(bbox ? { ...base, bbox: validateBbox(bbox) } : base);
}

/**
 * Kadraj içi göreli konum (fiziksel mesafe DEĞİL).
 * @param {{x:number,y:number,w:number,h:number}} bbox normalize kutu
 * @returns {{horizontal:'sol'|'orta'|'sağ', vertical:'üst'|'orta'|'alt'}}
 */
export function framePosition(bbox) {
  if (!bbox) return null;
  const cx = bbox.x + bbox.w / 2;
  const cy = bbox.y + bbox.h / 2;
  return Object.freeze({
    horizontal: cx < 1 / 3 ? 'sol' : cx > 2 / 3 ? 'sağ' : 'orta',
    vertical: cy < 1 / 3 ? 'üst' : cy > 2 / 3 ? 'alt' : 'orta',
  });
}

/**
 * Sahne özeti cümlesi. Mesafe/yön-yol talimatı içermez (§082, OM-011).
 * @param {Array<{labelTr:string, bbox?:object}>} items izlenen nesneler (track'ler)
 */
export function formatSceneSummary(items) {
  if (!items || items.length === 0) return 'Görüntüde tanınabilir bir nesne görünmüyor.';
  const counts = new Map();
  for (const it of items) counts.set(it.labelTr, (counts.get(it.labelTr) || 0) + 1);
  const parts = [...counts.entries()].map(([label, n]) => (n > 1 ? `${n} ${label}` : `1 ${label}`));
  return `Görüntüde ${parts.join(', ')} görünüyor.`;
}

/** Tek nesne konumu için kadraj cümlesi; bbox yoksa konum söylenmez. */
export function formatObjectPosition(item) {
  if (!item || !item.bbox) return null;
  const pos = framePosition(item.bbox);
  const horiz = { 'sol': 'görüntünün solunda', 'sağ': 'görüntünün sağında', 'orta': 'görüntünün ortasında' }[pos.horizontal];
  return `${item.labelTr} ${horiz} görünüyor.`;
}
