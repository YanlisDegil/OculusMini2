import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TicketStore, makeRoomLabel } from '../src/pairing.js';
import {
  evaluateFrameSend, parseVlmResponse, allowedLabelSet,
  makeVlmCorrection, applyVlmCorrection,
} from '../src/cloudgate.js';

// OM-002: 4 haneli oda kodu tek başına akışa erişim sağlamamalı
test('OM-002: oda etiketi tek başına asla yetki vermez', async () => {
  const store = new TicketStore();
  const issued = await store.issue();
  assert.equal(store.verifyRoomLabelOnly(issued.roomLabel).ok, false);
  assert.equal(store.verifyRoomLabelOnly('1234').ok, false);
});

test('OM-002: bilet tek kullanımlık, kısa ömürlü ve kriptografik', async () => {
  let now = 100000;
  const store = new TicketStore({ ttlMs: 60000, now: () => now });
  const { ticket, roomLabel } = await store.issue();
  assert.ok(ticket.length >= 32, 'bilet tahmin edilemez uzunlukta olmalı');
  assert.match(roomLabel, /^\d{4}$/);

  assert.equal((await store.verify('yanlış-bilet-değeri-1234567890')).ok, false);
  const first = await store.verify(ticket);
  assert.equal(first.ok, true);
  assert.equal(first.roomLabel, roomLabel);
  const reuse = await store.verify(ticket);
  assert.equal(reuse.ok, false);
  assert.equal(reuse.reason, 'already_used');
});

test('OM-002: süresi dolan bilet reddedilir', async () => {
  let now = 0;
  const store = new TicketStore({ ttlMs: 1000, now: () => now });
  const { ticket } = await store.issue();
  now = 5000;
  const r = await store.verify(ticket);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'expired');
});

test('OM-002: biletten saklanan değer özet; düz bilet DB anahtarı değil', async () => {
  const store = new TicketStore();
  const { ticket } = await store.issue();
  assert.equal(store.tickets.has(ticket), false, 'düz bilet saklanmamalı');
  assert.equal([...store.tickets.keys()].every((k) => /^[0-9a-f]{64}$/.test(k)), true);
});

// OM-001: onaysız kare gönderimi yok
test('OM-001: izin yoksa kare gönderilemez', () => {
  const r = evaluateFrameSend({ cloudAiGranted: false, explicitUserAction: true });
  assert.equal(r.allowed, false);
  assert.ok(r.reasons.includes('cloud_consent_missing'));
});

test('OM-001: kullanıcı işlemi yoksa (otomatik tarama) gönderim yasak', () => {
  const auto = evaluateFrameSend({ cloudAiGranted: true, explicitUserAction: false, automatic: true });
  assert.equal(auto.allowed, false);
  assert.ok(auto.reasons.includes('automatic_send_forbidden'));
  const ok = evaluateFrameSend({ cloudAiGranted: true, explicitUserAction: true });
  assert.equal(ok.allowed, true);
  assert.equal(ok.showIndicator, true, 'gönderimde gösterge zorunlu');
});

// OM-012: Gemini düzeltmesi tüm sınıfı yeniden adlandırmamalı; track+frame bağlı
test('OM-012: düzeltme başka track\'e veya eski kareye uygulanamaz', () => {
  const corr = makeVlmCorrection({ trackId: 'trk-1', frameId: 42, labelTr: 'gözlük', score: 0.8, now: 1000 });
  assert.equal(applyVlmCorrection({ trackId: 'trk-1' }, corr, 42, 2000).applied, true);
  assert.equal(applyVlmCorrection({ trackId: 'trk-2' }, corr, 42, 2000).applied, false);
  assert.equal(applyVlmCorrection({ trackId: 'trk-1' }, corr, 43, 2000).applied, false);
  assert.equal(applyVlmCorrection({ trackId: 'trk-1' }, corr, 42, 999999).applied, false, 'süresi dolan düzeltme uygulanmaz');
  assert.equal(corr.kind, 'second-opinion');
});

test('OM-012: şema dışı VLM yanıtı reddedilir', () => {
  const allowed = allowedLabelSet(['anahtar', 'gözlük']);
  assert.equal(parseVlmResponse({ suggestedLabel: 'gözlük', score: 0.9 }, allowed).ok, true);
  assert.equal(parseVlmResponse({ suggestedLabel: 'uçan halı', score: 0.9 }, allowed).ok, false);
  assert.equal(parseVlmResponse({ suggestedLabel: 'gözlük', score: 5 }, allowed).ok, false);
  assert.equal(parseVlmResponse('metin', allowed).ok, false);
  assert.equal(parseVlmResponse({ score: 0.5 }, allowed).ok, false);
});
