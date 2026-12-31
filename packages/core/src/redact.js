/**
 * @file Log karartma (Devre §115). API anahtarı, yüz tanımlayıcı, görüntü,
 * mikrofon metni ve kişisel alanlar loglara asla düz yazılmaz.
 */

const SENSITIVE_KEY = /(api[_-]?key|token|secret|password|passwd|authorization|descriptor|face[_-]?vector|image|audio|transcript|photo|thumbnail|base64|jwt|cookie)/i;

export function redactValue(value, keyHint = '') {
  if (SENSITIVE_KEY.test(keyHint)) return '[redacted]';
  if (typeof value === 'string') {
    if (value.startsWith('data:')) return '[redacted-data-url]';
    if (value.length > 200 && /^[A-Za-z0-9+/=_-]+$/.test(value)) return '[redacted-long-token]';
    return value;
  }
  if (Array.isArray(value)) {
    // 128 boyutlu vektör gibi sayısal dizileri de hassas say
    if (value.length >= 32 && value.every((v) => typeof v === 'number')) return '[redacted-vector]';
    return value.map((v) => redactValue(v, keyHint));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = redactValue(v, k);
    return out;
  }
  return value;
}

export function redactForLog(obj) {
  return redactValue(obj);
}
