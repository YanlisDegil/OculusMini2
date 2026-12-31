/**
 * @file Yüz eşleştirme kuralları (Devre §106, §158; OM-004, OM-022, OM-029).
 *
 * - Skor bir OLASILIK DEĞİLDİR. Yüzde doğruluk iddiası üretilmez; yalnızca
 *   Öklid uzaklığı ve eşik karşılaştırması döner. UI "eşleşme skoru" demelidir.
 * - Kayıt çok örnekli olmalıdır (varsayılan 3). Tek örnek yalnızca açıkça
 *   sınırlı işaretlenerek kabul edilebilir.
 * - Kalite kapısı: boyut/ışık/bulanıklık bilgileri adaptörden gelir; yetersiz
 *   karede kayıt yapılmaz.
 */

export const DESCRIPTOR_DIM = 128;

export function euclideanDistance(a, b) {
  if (!Array.isArray(a) && !ArrayBuffer.isView(a)) throw new TypeError('vektör gerekli');
  if (!Array.isArray(b) && !ArrayBuffer.isView(b)) throw new TypeError('vektör gerekli');
  if (a.length !== b.length) throw new TypeError('vektör boyutları uyuşmuyor');
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const av = a[i], bv = b[i];
    if (!Number.isFinite(av) || !Number.isFinite(bv)) throw new TypeError('vektör sonlu sayı içermeli');
    const d = av - bv;
    sum += d * d;
  }
  return Math.sqrt(sum);
}

/**
 * Yüz kalite kapısı. Adaptör (face-api) yüz kutusu alanı ve bulanıklık ölçüsünü verir.
 * @param {{ descriptor: ArrayLike<number>, faceAreaRatio?: number, blurVariance?: number }} input
 * @returns {{ ok: boolean, reasons: string[] }}
 */
export function faceQualityGate(input) {
  const reasons = [];
  const desc = input?.descriptor;
  if (!desc || desc.length !== DESCRIPTOR_DIM) reasons.push('tanımlayıcı boyutu 128 değil');
  else {
    let norm = 0, finite = true;
    for (let i = 0; i < desc.length; i++) {
      if (!Number.isFinite(desc[i])) { finite = false; break; }
      norm += desc[i] * desc[i];
    }
    if (!finite) reasons.push('tanımlayıcı sonlu olmayan değer içeriyor');
    else if (Math.sqrt(norm) < 1e-6) reasons.push('tanımlayıcı sıfır vektörü');
  }
  if (typeof input?.faceAreaRatio === 'number' && input.faceAreaRatio < 0.02) {
    reasons.push('yüz görüntüde çok küçük');
  }
  if (typeof input?.blurVariance === 'number' && input.blurVariance < 8) {
    reasons.push('görüntü bulanık görünüyor');
  }
  return { ok: reasons.length === 0, reasons };
}

/**
 * Profil oluşturma politikası (OM-029).
 * @param {ArrayLike<number>[]} descriptors
 * @param {{ requiredSamples?: number, allowSingleSample?: boolean }} [opts]
 */
export function validateEnrollment(descriptors, opts = {}) {
  const required = opts.requiredSamples ?? 3;
  if (!Array.isArray(descriptors) || descriptors.length === 0) {
    return { ok: false, limited: false, reasons: ['hiç örnek yok'] };
  }
  const reasons = [];
  descriptors.forEach((d, i) => {
    const q = faceQualityGate({ descriptor: d });
    if (!q.ok) reasons.push(`örnek ${i + 1}: ${q.reasons.join(', ')}`);
  });
  if (reasons.length) return { ok: false, limited: false, reasons };
  if (descriptors.length < required) {
    if (opts.allowSingleSample === true) {
      return { ok: true, limited: true, reasons: ['tek örnekle kayıt: eşleşme güvenilirliği sınırlıdır'] };
    }
    return { ok: false, limited: false, reasons: [`en az ${required} kaliteli örnek gerekli (gelen: ${descriptors.length})`] };
  }
  return { ok: true, limited: false, reasons: [] };
}

/**
 * Aday tanımlayıcıyı izinli profillerle eşleştirir.
 * @param {ArrayLike<number>} candidate
 * @param {Array<{id:string, name:string, descriptors: ArrayLike<number>[]}>} profiles
 * @param {number} threshold Öklid uzaklığı eşiği (varsayılan 0.6)
 * @returns {{ matched: boolean, profileId: string|null, distance: number|null, score: number|null, note: string }}
 */
export function matchFace(candidate, profiles, threshold = 0.6) {
  let best = null;
  for (const p of profiles || []) {
    for (const d of p.descriptors || []) {
      const dist = euclideanDistance(candidate, d);
      if (!best || dist < best.distance) best = { profileId: p.id, distance: dist };
    }
  }
  if (!best) return { matched: false, profileId: null, distance: null, score: null, note: 'Kayıtlı profil yok.' };
  const matched = best.distance < threshold;
  return {
    matched,
    profileId: matched ? best.profileId : null,
    distance: best.distance,
    // Skor 0..1 aralığında bir yakınlık ölçüsüdür; doğruluk olasılığı DEĞİLDİR.
    score: Math.max(0, Math.min(1, 1 - best.distance / (threshold * 2))),
    note: matched ? 'eşleşme bulundu' : 'eşik altı eşleşme yok',
  };
}
