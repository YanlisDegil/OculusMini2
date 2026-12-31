/**
 * @file Tek doğrulanmış yapılandırma kaynağı (Devre §127).
 * Aralık dışı değerler sessizce kabul edilmez; validateConfig hataları listeler.
 */

export const CONFIG_BOUNDS = Object.freeze({
  scanIntervalMs: { min: 200, max: 5000, type: 'int' },
  confidenceThreshold: { min: 0.05, max: 0.95, type: 'float' },
  maxDetections: { min: 1, max: 100, type: 'int' },
  frameWidth: { min: 160, max: 1920, type: 'int' },
  retentionDays: { min: 1, max: 3650, type: 'int' },
  maxMemoryRecords: { min: 10, max: 100000, type: 'int' },
  faceMatchThreshold: { min: 0.3, max: 0.9, type: 'float' },
  requiredFaceSamples: { min: 1, max: 10, type: 'int' },
  trackingMaxMissed: { min: 0, max: 60, type: 'int' },
  pairingTtlMs: { min: 15000, max: 600000, type: 'int' },
});

/** Üretim varsayılanları — mahremiyet koruyucu (bulut kapalı, yüz kapalı değil ama örnek sayısı 3). */
export const DEFAULT_CONFIG = Object.freeze({
  scanIntervalMs: 700,
  confidenceThreshold: 0.25,
  maxDetections: 20,
  frameWidth: 640,
  retentionDays: 90,
  maxMemoryRecords: 500,
  faceMatchThreshold: 0.6,
  requiredFaceSamples: 3,
  trackingMaxMissed: 5,
  pairingTtlMs: 120000,
  cloudAiEnabled: false,
  faceRecognitionEnabled: false,
  voiceRepliesEnabled: true,
  speechRate: 1.0,
  fontScale: 'm',
});

/**
 * @param {object} [partial]
 * @returns {{ ok: boolean, config: object, errors: string[] }}
 */
export function validateConfig(partial = {}) {
  const errors = [];
  const config = { ...DEFAULT_CONFIG };
  if (partial === null || typeof partial !== 'object' || Array.isArray(partial)) {
    return { ok: false, config, errors: ['config bir nesne olmalı'] };
  }
  for (const [key, value] of Object.entries(partial)) {
    if (!(key in DEFAULT_CONFIG)) {
      errors.push(`bilinmeyen ayar: ${key}`);
      continue;
    }
    const bound = CONFIG_BOUNDS[key];
    if (bound) {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        errors.push(`${key} sayı olmalı`); continue;
      }
      if (bound.type === 'int' && !Number.isInteger(value)) {
        errors.push(`${key} tam sayı olmalı`); continue;
      }
      if (value < bound.min || value > bound.max) {
        errors.push(`${key} aralık dışında (${bound.min}–${bound.max})`); continue;
      }
      config[key] = value;
    } else if (key === 'speechRate') {
      if (typeof value !== 'number' || value < 0.5 || value > 2) { errors.push('speechRate 0.5–2 aralığında olmalı'); continue; }
      config[key] = value;
    } else if (key === 'fontScale') {
      if (!['s', 'm', 'l'].includes(value)) { errors.push("fontScale 's'|'m'|'l' olmalı"); continue; }
      config[key] = value;
    } else {
      if (typeof value !== 'boolean') { errors.push(`${key} boolean olmalı`); continue; }
      config[key] = value;
    }
  }
  return { ok: errors.length === 0, config: Object.freeze(config), errors };
}
