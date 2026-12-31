/**
 * @file Bulut AI kare gönderim kapısı (Devre §104, §109; OM-001, OM-012).
 *
 * Varsayılan kapalı. Kare ancak (1) bulut izni açıksa VE (2) kullanıcı o kare
 * için açık bir işlem yaptıysa gönderilebilir. Otomatik tarama döngüsü asla
 * kullanıcı işlemi sayılmaz. VLM düzeltmesi trackId+frameId'ye bağlıdır;
 * bir nesnenin düzeltmesi başka nesneye bulaşmaz.
 */
import { COCO_LABELS_TR, normalizeLabelTr } from './labels-tr.js';

/**
 * @param {{ cloudAiGranted: boolean, explicitUserAction: boolean, automatic?: boolean }} input
 * @returns {{ allowed: boolean, reasons: string[], showIndicator: boolean }}
 */
export function evaluateFrameSend(input) {
  const reasons = [];
  if (!input?.cloudAiGranted) reasons.push('cloud_consent_missing');
  if (!input?.explicitUserAction) reasons.push('no_explicit_user_action');
  if (input?.automatic) reasons.push('automatic_send_forbidden');
  return {
    allowed: reasons.length === 0,
    reasons,
    // Gönderim anında kullanıcıya gösterge zorunludur (§185)
    showIndicator: reasons.length === 0,
  };
}

/** İzinli etiketleri (Türkçe + İngilizce) normalize küme olarak döner. */
export function allowedLabelSet(extraTrLabels = []) {
  const set = new Set();
  for (const en of Object.keys(COCO_LABELS_TR)) set.add(normalizeLabelTr(en));
  for (const tr of Object.values(COCO_LABELS_TR)) set.add(normalizeLabelTr(tr));
  for (const x of extraTrLabels) set.add(normalizeLabelTr(x));
  return set;
}

/**
 * VLM yanıtını şemaya göre doğrular (§080). Şema dışı cevap reddedilir.
 * @param {unknown} json
 * @param {Set<string>} allowed normalize etiket kümesi
 * @returns {{ ok: boolean, value?: object, errors: string[] }}
 */
export function parseVlmResponse(json, allowed) {
  const errors = [];
  if (!json || typeof json !== 'object') return { ok: false, errors: ['yanıt nesne değil'] };
  const { suggestedLabel, score, note } = json;
  if (typeof suggestedLabel !== 'string' || !suggestedLabel.trim()) errors.push('suggestedLabel eksik');
  else if (!allowed.has(normalizeLabelTr(suggestedLabel))) errors.push('suggestedLabel izinli listede değil');
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 1) {
    errors.push('score 0..1 aralığında olmalı');
  }
  if (note !== undefined && typeof note !== 'string') errors.push('note metin olmalı');
  if (errors.length) return { ok: false, errors };
  return { ok: true, value: { suggestedLabel: suggestedLabel.trim(), score, note: note || '' }, errors: [] };
}

/**
 * Düzeltme nesnesi: belirli track + belirli kareye bağlı, süreli.
 * @param {{trackId:string, frameId:(number|string), labelTr:string, score:number, ttlMs?:number, now?:number}} input
 */
export function makeVlmCorrection(input) {
  if (!input?.trackId) throw new TypeError('trackId gerekli (OM-012)');
  if (input.frameId === undefined || input.frameId === null) throw new TypeError('frameId gerekli (OM-012)');
  if (!input.labelTr?.trim()) throw new TypeError('labelTr gerekli');
  return Object.freeze({
    trackId: input.trackId,
    frameId: input.frameId,
    labelTr: input.labelTr.trim(),
    score: input.score ?? null,
    kind: 'second-opinion', // kesin gerçek değil, ikinci model önerisi
    expiresAt: (input.now ?? Date.now()) + (input.ttlMs ?? 30000),
  });
}

/** Düzeltmeyi yalnızca aynı trackId ve aynı frameId için uygular. */
export function applyVlmCorrection(track, correction, currentFrameId, now = Date.now()) {
  if (!track || !correction) return { applied: false, reason: 'missing' };
  if (track.trackId !== correction.trackId) return { applied: false, reason: 'track_mismatch' };
  if (correction.frameId !== currentFrameId) return { applied: false, reason: 'frame_mismatch' };
  if (now > correction.expiresAt) return { applied: false, reason: 'expired' };
  return { applied: true, labelTr: correction.labelTr };
}
