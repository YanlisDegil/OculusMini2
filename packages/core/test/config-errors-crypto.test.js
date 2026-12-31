import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateConfig, DEFAULT_CONFIG } from '../src/config.js';
import { AppError, toErrorResponse, USER_MESSAGES_TR } from '../src/errors.js';
import {
  generateAesKey, encryptJson, decryptJson, exportKeyRaw, importKeyRaw, sha256Hex,
} from '../src/crypto.js';
import { redactForLog, scrubFakePrecision, extractSettingsSecret } from '../src/redact.js';
import { RateLimiter } from '../src/rate-limit.js';
import { normalizeLabelTr, toTurkishLabel, COCO_LABELS_TR } from '../src/labels-tr.js';

test('§127: aralık dışı config reddedilir, bilinmeyen anahtar hata verir', () => {
  assert.equal(validateConfig({ scanIntervalMs: 50 }).ok, false);
  assert.equal(validateConfig({ confidenceThreshold: 2 }).ok, false);
  assert.equal(validateConfig({ bilinmeyenAyar: 1 }).ok, false);
  assert.equal(validateConfig({ scanIntervalMs: 500 }).ok, true);
  assert.equal(DEFAULT_CONFIG.cloudAiEnabled, false, 'bulut varsayılan kapalı');
  assert.equal(DEFAULT_CONFIG.faceRecognitionEnabled, false, 'yüz tanıma varsayılan kapalı');
  assert.equal(DEFAULT_CONFIG.confidenceThreshold, 0.25, 'güven eşiği 0,45→0,25 (daha çok nesne; streak onayıyla dengelenir)');
});

test('§126: hata gövdesi sözleşme alanlarını taşır, stack sızdırmaz', () => {
  const err = new AppError('unauthorized', { userMessageKey: 'unauthorized' });
  const body = toErrorResponse(err, 'tr-test123');
  assert.equal(body.error.code, 'unauthorized');
  assert.equal(body.error.userMessageKey, 'unauthorized');
  assert.equal(body.error.userMessage, USER_MESSAGES_TR.unauthorized);
  assert.equal(body.error.retryable, false);
  assert.equal('stack' in body.error, false);
  const unknown = toErrorResponse(new Error('boom SECRET'), 'tr-1');
  assert.equal(unknown.error.userMessageKey, 'internal');
  assert.doesNotMatch(JSON.stringify(unknown), /SECRET/);
  assert.ok(USER_MESSAGES_TR.consent_required.includes('izin'));
});

test('OM-007: AES-GCM şifreleme gidiş-dönüşü ve kurcalama reddi', async () => {
  const key = await generateAesKey(true);
  const secret = { descriptors: [[0.1, 0.2]], name: 'Anne' };
  const enc = await encryptJson(key, secret);
  assert.doesNotMatch(JSON.stringify(enc), /Anne/);
  assert.deepEqual(await decryptJson(key, enc), secret);
  const tampered = { ...enc, data: Buffer.from(enc.data, 'base64').toString('base64').slice(0, -4) + 'AAAA' };
  await assert.rejects(() => decryptJson(key, tampered));
  // Anahtar dışa/içe aktarımı (API sunucu anahtarı yolu)
  const raw = await exportKeyRaw(key);
  const key2 = await importKeyRaw(raw);
  assert.deepEqual(await decryptJson(key2, enc), secret);
});

test('§115: log karartma anahtar/vektör/görüntü alanlarını gizler', () => {
  const out = redactForLog({
    apiKey: 'sk-1234567890',
    faceDescriptor: Array.from({ length: 128 }, (_, i) => i * 0.01),
    label: 'sandalye',
    image: 'data:image/jpeg;base64,abcd',
    nested: { token: 'abc' },
    note: 'kısa metin',
  });
  assert.equal(out.apiKey, '[redacted]');
  assert.equal(out.faceDescriptor, '[redacted]');
  assert.equal(out.label, 'sandalye');
  assert.equal(out.image, '[redacted]');
  assert.equal(out.nested.token, '[redacted]');
  assert.equal(out.note, 'kısa metin');
});

test('§189: hız sınırı pencere dolunca reddeder ve retryAfter döner', () => {
  const rl = new RateLimiter({ windowMs: 1000, max: 3 });
  assert.equal(rl.tryAcquire('ip', 0).allowed, true);
  assert.equal(rl.tryAcquire('ip', 100).allowed, true);
  assert.equal(rl.tryAcquire('ip', 200).allowed, true);
  const denied = rl.tryAcquire('ip', 300);
  assert.equal(denied.allowed, false);
  assert.equal(denied.retryAfterMs, 700);
  assert.equal(rl.tryAcquire('ip', 1001).allowed, true, 'pencere açılınca tekrar izin');
  assert.equal(rl.tryAcquire('other', 300).allowed, true);
});

test('Türkçe etiket sözlüğü ve normalizasyon', () => {
  assert.equal(Object.keys(COCO_LABELS_TR).length, 80);
  assert.equal(toTurkishLabel('cell phone'), 'cep telefonu');
  assert.equal(normalizeLabelTr('İSTANBUL Iı'), 'istanbul ii');
  assert.equal(normalizeLabelTr('Gözlük'), 'gozluk');
});

test('sha256Hex deterministik özet üretir', async () => {
  const h1 = await sha256Hex('oculus');
  const h2 = await sha256Hex('oculus');
  assert.equal(h1, h2);
  assert.match(h1, /^[0-9a-f]{64}$/);
});

test('OM-011/022: sahte hassasiyet temizliği — % güven ve metre mesafesi kalkar', () => {
  assert.equal(scrubFakePrecision('%92 güvenle eşleşti'), 'güvenle eşleşti');
  assert.equal(scrubFakePrecision('güven: %87'), 'güven');
  assert.equal(scrubFakePrecision('Kişi %95,5 güven ile bulundu'), 'Kişi güven ile bulundu');
  assert.equal(scrubFakePrecision('yaklaşık 1,5 metre uzakta'), 'yaklaşık uzaklık ölçülmedi uzakta');
  assert.equal(scrubFakePrecision('30 cm yakında'), 'uzaklık ölçülmedi yakında');
});

test('OM-011/022: gerçek ölçümler temizleyiciye takılmaz', () => {
  assert.equal(scrubFakePrecision('Cihaz Pili %100'), 'Cihaz Pili %100');
  assert.equal(scrubFakePrecision('128-D yüz tanıma'), '128-D yüz tanıma');
  assert.equal(scrubFakePrecision('0,5 saniyede bir tara'), '0,5 saniyede bir tara');
  assert.equal(scrubFakePrecision(''), '');
  assert.equal(scrubFakePrecision(null), null);
});

test('OM-003: extractSettingsSecret gizli alanı ayıklar, girdiyi değiştirmez', () => {
  const orig = { gemini_api_key: 'AIza-secret', offline_mode: 'false', other: 1 };
  const { clean, extracted } = extractSettingsSecret(orig);
  assert.equal(clean.gemini_api_key, '', 'temiz kopyada alan boş olmalı');
  assert.equal(clean.offline_mode, 'false', 'diğer alanlar korunmalı');
  assert.equal(extracted.gemini_api_key, 'AIza-secret');
  assert.equal(orig.gemini_api_key, 'AIza-secret', 'girdi nesnesi değişmemeli');
  const empty = extractSettingsSecret({ gemini_api_key: '' });
  assert.deepEqual(empty.extracted, {});
  assert.deepEqual(extractSettingsSecret(null), { clean: null, extracted: {} });
  assert.deepEqual(extractSettingsSecret([1, 2]).extracted, {});
});
