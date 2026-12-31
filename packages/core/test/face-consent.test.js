import { test } from 'node:test';
import assert from 'node:assert/strict';
import { euclideanDistance, faceQualityGate, validateEnrollment, matchFace, DESCRIPTOR_DIM } from '../src/face.js';
import { ConsentRegistry, assertConsent } from '../src/consent.js';

const vec = (seed = 0, n = DESCRIPTOR_DIM) => Array.from({ length: n }, (_, i) => Math.sin(seed + i * 0.1));

// OM-022: benzerlik skoru yüzde doğruluk olasılığı olarak sunulmamalı
test('OM-022: eşleşme sonucunda yüzde/olasılık alanı olmaz, uzaklık döner', () => {
  const profile = { id: 'p1', name: 'Anne', descriptors: [vec(1)] };
  const r = matchFace(vec(1.01), [profile], 0.6);
  assert.equal(r.matched, true);
  assert.equal(r.profileId, 'p1');
  assert.ok(typeof r.distance === 'number');
  assert.equal('probability' in r, false);
  assert.equal('accuracyPercent' in r, false);
  assert.equal('confidencePercent' in r, false);
});

test('tanınmayan yüz kayıtlı kişiye eşleştirilmez (isim tahmini yok)', () => {
  const profiles = [{ id: 'p1', name: 'Anne', descriptors: [vec(1)] }];
  const r = matchFace(vec(9), profiles, 0.6);
  assert.equal(r.matched, false);
  assert.equal(r.profileId, null);
});

// OM-029: tek örnek varsayılanı ve kalite kapısı
test('OM-029: yetersiz örnek reddedilir; tek örnek yalnızca sınırlı işaretle kabul edilir', () => {
  const two = [vec(1), vec(2)];
  assert.equal(validateEnrollment(two).ok, false);
  const limited = validateEnrollment([vec(1)], { allowSingleSample: true });
  assert.equal(limited.ok, true);
  assert.equal(limited.limited, true);
  assert.equal(validateEnrollment([vec(1), vec(2), vec(3)]).ok, true);
});

test('OM-029: bulanık/küçük yüz kayıt kapısından geçemez', () => {
  const small = faceQualityGate({ descriptor: vec(1), faceAreaRatio: 0.005 });
  assert.equal(small.ok, false);
  assert.match(small.reasons.join(' '), /küçük/);
  const blurry = faceQualityGate({ descriptor: vec(1), faceAreaRatio: 0.1, blurVariance: 2 });
  assert.equal(blurry.ok, false);
  const bad = faceQualityGate({ descriptor: [1, 2, 3] });
  assert.equal(bad.ok, false);
});

test('euclideanDistance boyut uyumsuzluğunda hata verir', () => {
  assert.throws(() => euclideanDistance(vec(1, 128), vec(1, 64)), /boyut/);
  assert.ok(euclideanDistance(vec(1), vec(1)) === 0);
});

// OM-004: izin kaydı ve iptali
test('OM-004: izin kaydı amaç+tarih taşır; iptal sonrası profil oluşturulamaz', () => {
  const registry = new ConsentRegistry();
  const rec = registry.grant({ personId: 'p1', purpose: 'Yakın kişileri tanımam için' });
  assert.equal(rec.purpose, 'Yakın kişileri tanımam için');
  assert.ok(rec.grantedAt > 0);
  assert.equal(registry.isGranted('p1'), true);
  assert.doesNotThrow(() => assertConsent(registry, 'p1'));

  registry.revoke('p1');
  assert.equal(registry.isGranted('p1'), false);
  assert.throws(() => assertConsent(registry, 'p1'), /consent_required/);

  assert.throws(() => registry.grant({ personId: 'p2', purpose: '' }), /purpose/);
  assert.throws(() => registry.grant({ personId: '', purpose: 'x' }), /personId/);
});
