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

/**
 * Sahte hassasiyet temizliği (üst katman yardımcısı; OM-011/022 düzeltmesi).
 *
 * Birebir V1 kabuğu "%92 güven" ve bounding-box'tan türetilmiş "1,5 metre"
 * gibi ölçülmemiş kesinlikler gösterebilir. Bu fonksiyon yalnızca
 * güven/mesafe bağlamındaki sayıları kaldırır; pil yüzdesi ("%100 pil")
 * gibi gerçek ölçümlere dokunmaz.
 *
 * @param {string} text
 * @returns {string}
 */
export function scrubFakePrecision(text) {
  if (typeof text !== 'string' || !text) return text;
  let out = text;
  // "%92 güven" / "%92,5 eminlikle" → sayı düşer, sözcük kalır
  out = out.replace(/%\s*\d+(?:[.,]\d+)?\s*(?=(?:güven|emin|confidence|olasılık))/gi, '');
  // "güven: %92" / "güven %92,5" → sayı düşer
  out = out.replace(/\b(güven|eminlik|confidence)\s*[:：]?\s*%?\s*\d+(?:[.,]\d+)?/gi, '$1');
  // "1,5 metre" / "30 cm" / "5 m uzak" — kutudan mesafe uydurulamaz
  out = out.replace(/\d+(?:[.,]\d+)?\s*(?:metre|cm|mm)\b/gi, 'uzaklık ölçülmedi');
  out = out.replace(/\d+(?:[.,]\d+)?\s*m(?![\p{L}])/gu, 'uzaklık ölçülmedi');
  if (out !== text) {
    // Kaldırılan parçaların bıraktığı çift boşlukları tekilleştir (uçlara dokunma)
    out = out.replace(/[ \t]{2,}/g, ' ');
  }
  return out;
}

/**
 * Ayarlar nesnesinden gizli alanı ayıklar (OM-003 üst katman köprüsü için
 * saf yardımcı). Girdi değiştirilmez; `clean` kopyasında alan boşaltılır,
 * `extracted` taşınan değeri taşır (oturum belleğine yazmak çağıranın işidir).
 *
 * @param {object} settings
 * @param {string} field gizli alan adı (varsayılan: V1'in gemini alanı)
 * @returns {{ clean: object, extracted: object }}
 */
export function extractSettingsSecret(settings, field = 'gemini_api_key') {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    return { clean: settings, extracted: {} };
  }
  const clean = { ...settings };
  const extracted = {};
  if (field in clean) {
    if (clean[field]) extracted[field] = clean[field];
    clean[field] = '';
  }
  return { clean, extracted };
}
