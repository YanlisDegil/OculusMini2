/**
 * @file Hata sözleşmesi (Devre §126): code + userMessageKey (Türkçe) + retryable + traceId.
 * Hassas detaylar (stack, gizli değer) kullanıcıya/API gövdesine sızdırılmaz.
 */

export const USER_MESSAGES_TR = Object.freeze({
  unauthorized: 'Bu işleme yetkiniz yok. Lütfen uygulamadan tekrar deneyin.',
  not_found: 'Aradığınız kayıt bulunamadı.',
  validation_failed: 'Girdiğiniz bilgi eksik veya hatalı. Lütfen kontrol edip tekrar deneyin.',
  consent_required: 'Bu işlem için önce izin vermeniz gerekiyor.',
  cloud_disabled: 'Bulut yapay zekâsı kapalı. Bu işlem yalnızca açık izninizle yapılabilir.',
  cloud_not_configured: 'Bulut servisi bu kurulumda yapılandırılmamış. Yerel işlevler çalışmaya devam ediyor.',
  rate_limited: 'Çok fazla istek gönderdiniz. Bir süre bekleyip tekrar deneyin.',
  payload_too_large: 'Gönderilen veri çok büyük.',
  pairing_invalid: 'Eşleşme bileti geçersiz, süresi dolmuş veya kullanılmış.',
  encryption_unavailable: 'Şifreleme anahtarı yapılandırılmamış. Hassas veri güvenle kaydedilemedi.',
  storage_full: 'Depolama doldu. Bazı eski kayıtlar temizlenebilir.',
  model_missing: 'Algılama modeli yüklü değil. Kurulum yönergesine bakın.',
  camera_unavailable: 'Kamera kullanılamıyor veya izin verilmedi.',
  internal: 'Beklenmeyen bir sorun oluştu. İşlem tekrar edilebilir.',
});

export class AppError extends Error {
  /**
   * @param {string} code USER_MESSAGES_TR anahtarı veya serbest kod
   * @param {{ userMessageKey?: string, retryable?: boolean, safeDetails?: object }} [opts]
   */
  constructor(code, opts = {}) {
    super(code);
    this.name = 'AppError';
    this.code = code;
    this.userMessageKey = opts.userMessageKey || (USER_MESSAGES_TR[code] ? code : 'internal');
    this.retryable = opts.retryable === true;
    this.safeDetails = opts.safeDetails || {};
  }
}

/** API hata gövdesi üretir. safeDetails yalnızca önceden güvenli işaretlenmiş alanlardır. */
export function toErrorResponse(err, traceId) {
  const key = err instanceof AppError && USER_MESSAGES_TR[err.userMessageKey]
    ? err.userMessageKey : 'internal';
  return {
    error: {
      code: err instanceof AppError ? err.code : 'internal',
      userMessageKey: key,
      userMessage: USER_MESSAGES_TR[key],
      retryable: err instanceof AppError ? err.retryable === true : false,
      traceId: traceId || 'trace-yok',
      ...(err instanceof AppError && err.safeDetails && Object.keys(err.safeDetails).length
        ? { safeDetails: err.safeDetails } : {}),
    },
  };
}

export function newTraceId() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return 'tr-' + [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}
