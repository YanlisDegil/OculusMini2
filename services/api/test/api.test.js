import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApiServer, resolveBind } from '../server.js';
import { generateAesKey, exportKeyRaw } from '../../../packages/core/src/crypto.js';

const TOKEN = 'test-token-1234567890';
let api, base, dbPath, dataKeyB64;

async function req(path, { method = 'GET', body, token = TOKEN } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await res.json().catch(() => ({}));
  return { status: res.status, payload };
}

const vec = (s) => Array.from({ length: 128 }, (_, i) => Math.sin(s + i * 0.13));

before(async () => {
  const key = await generateAesKey(true);
  dataKeyB64 = await exportKeyRaw(key);
  const dir = mkdtempSync(join(tmpdir(), 'oculus-api-'));
  dbPath = join(dir, 'test.db');
  api = await createApiServer({
    env: { OCULUS_API_TOKEN: TOKEN, OCULUS_DATA_KEY: dataKeyB64, OCULUS_DB: dbPath, OCULUS_HOST: '127.0.0.1' },
    rateLimitMax: 40,
  });
  const { port, host } = await api.listen(0);
  base = `http://${host}:${port}`;
});

after(async () => { await api.close(); });

test('OM-006: yetkisiz istek reddedilir (401), health açıktır', async () => {
  const health = await req('/v1/health', { token: null });
  assert.equal(health.status, 200);
  const noAuth = await req('/v1/memory', { token: null });
  assert.equal(noAuth.status, 401);
  assert.equal(noAuth.payload.error.code, 'unauthorized');
  const wrong = await req('/v1/memory', { token: 'yanlis-token-xyz' });
  assert.equal(wrong.status, 401);
});

test('OM-006: hata gövdesi sözleşmesi (§126)', async () => {
  const r = await req('/v1/olmayan-uc', {});
  assert.equal(r.status, 404);
  assert.ok(r.payload.error.userMessageKey);
  assert.ok(r.payload.error.userMessage);
  assert.ok(r.payload.error.traceId);
  assert.equal(typeof r.payload.error.retryable, 'boolean');
});

test('OM-006: loopback dışı bind tokensuz fail-closed reddedilir', () => {
  assert.throws(() => resolveBind({ OCULUS_HOST: '0.0.0.0' }), /fail-closed|zorunludur/);
  const ok = resolveBind({ OCULUS_HOST: '0.0.0.0', OCULUS_API_TOKEN: 'x'.repeat(8) });
  assert.equal(ok.host, '0.0.0.0');
  const local = resolveBind({});
  assert.equal(local.host, '127.0.0.1', 'varsayılan loopback');
});

test('hafıza CRUD: yaz, ara, sil', async () => {
  const created = await req('/v1/memory', {
    method: 'POST',
    body: { id: 'trk-1', labelTr: 'anahtar', zone: 'Salon', source: 'kamera', lastSeen: Date.now() },
  });
  assert.equal(created.status, 201);
  const list = await req('/v1/memory');
  assert.equal(list.status, 200);
  assert.ok(list.payload.entries.some((e) => e.id === 'trk-1' && e.zone === 'Salon'));
  const found = await req('/v1/memory/search?q=anahtar');
  assert.equal(found.payload.entries.length, 1);
  const del = await req('/v1/memory/trk-1', { method: 'DELETE' });
  assert.equal(del.status, 200);
  const delAgain = await req('/v1/memory/trk-1', { method: 'DELETE' });
  assert.equal(delAgain.status, 404);
});

test('tarama kaydı: classifier bbox\'sız kabul, detector bbox\'sız reddedilir (OM-010)', async () => {
  const ok = await req('/v1/scans', {
    method: 'POST',
    body: { frameId: 'f1', source: 'kamera', detections: [{ label: 'kedi', score: 0.8, kind: 'classifier' }] },
  });
  assert.equal(ok.status, 202);
  const scan = await req(`/v1/scans/${ok.payload.id}`);
  assert.equal(scan.status, 200);
  assert.equal(scan.payload.scan.detCount, 1);
  const bad = await req('/v1/scans', {
    method: 'POST',
    body: { frameId: 'f2', detections: [{ label: 'sandalye', score: 0.9, kind: 'detector' }] },
  });
  assert.equal(bad.status, 400);
});

test('OM-004/007: izinsiz kişi kaydı yasak; izinli kayıt şifreli saklanır', async () => {
  const denied = await req('/v1/people', {
    method: 'POST',
    body: { id: 'person-1', name: 'Anne', descriptors: [vec(1), vec(2), vec(3)] },
  });
  assert.equal(denied.status, 403);
  assert.equal(denied.payload.error.code, 'consent_required');

  const consent = await req('/v1/consents', {
    method: 'POST',
    body: { personId: 'person-1', purpose: 'Yakın kişileri tanımak için' },
  });
  assert.equal(consent.status, 201);

  const created = await req('/v1/people', {
    method: 'POST',
    body: { id: 'person-1', name: 'Anne', relation: 'yakın', descriptors: [vec(1), vec(2), vec(3)] },
  });
  assert.equal(created.status, 201);
  assert.equal('descriptors' in created.payload.person, false, 'tanımlayıcı yanıtla dönmemeli');

  // DB dosyasında düz tanımlayıcı aranmammalı (şifreli alan)
  const dbRaw = readFileSync(dbPath);
  assert.equal(dbRaw.includes(Buffer.from(JSON.stringify(vec(1)).slice(0, 40))), false);

  const people = await req('/v1/people');
  assert.equal(people.payload.people.length, 1);
  assert.equal('descriptors' in people.payload.people[0], false);

  const match = await req('/v1/people/match', { method: 'POST', body: { descriptor: vec(1.01) } });
  assert.equal(match.status, 200);
  assert.equal(match.payload.matched, true);
  assert.equal(match.payload.person.name, 'Anne');
  assert.equal('accuracyPercent' in match.payload, false);
});

test('OM-004: izin iptali profili de siler', async () => {
  const revoke = await req('/v1/consents/person-1', { method: 'DELETE' });
  assert.equal(revoke.status, 200);
  assert.equal(revoke.payload.deleted, true);
  const people = await req('/v1/people');
  assert.equal(people.payload.people.length, 0, 'iptal sonrası profil kalmamalı');
});

test('OM-002: köprü bileti tek kullanımlık; oda etiketi yetmez', async () => {
  const issued = await req('/v1/pairing/tickets', { method: 'POST', body: {} });
  assert.equal(issued.status, 201);
  const { ticket, roomLabel } = issued.payload;
  assert.ok(ticket.length >= 20);

  // Oda etiketiyle mesaj gönderme girişimi (Bearer yok / session yok) reddedilir
  const noSession = await req(`/v1/bridge/${roomLabel}/messages`, {
    method: 'POST', token: null, body: { type: 'offer', payload: {} },
  });
  assert.equal(noSession.status, 401);

  const verified = await req('/v1/pairing/verify', { method: 'POST', body: { ticket } });
  assert.equal(verified.status, 200);
  const sessionToken = verified.payload.sessionToken;
  assert.ok(sessionToken);

  const reuse = await req('/v1/pairing/verify', { method: 'POST', body: { ticket } });
  assert.equal(reuse.status, 400, 'kullanılmış bilet reddedilmeli');

  const posted = await req(`/v1/bridge/${roomLabel}/messages`, {
    method: 'POST', token: sessionToken, body: { type: 'offer', payload: { sdp: 'x' } },
  });
  assert.equal(posted.status, 201);
  const polled = await req(`/v1/bridge/${roomLabel}/messages`, { token: sessionToken });
  assert.equal(polled.payload.messages.length, 1);
});

test('OM-001: bulut kapısı izinsiz/otomatik kareyi reddeder; yapılandırma yoksa 503', async () => {
  const denied = await req('/v1/cloud/analyze', {
    method: 'POST',
    body: { imageDataUrl: 'data:image/jpeg;base64,abcd', consentGranted: true, explicitAction: false },
  });
  assert.equal(denied.status, 400);
  assert.equal(denied.payload.error.code, 'cloud_disabled');

  const auto = await req('/v1/cloud/analyze', {
    method: 'POST',
    body: { imageDataUrl: 'data:image/jpeg;base64,abcd', consentGranted: true, explicitAction: true, automatic: true },
  });
  assert.equal(auto.status, 400);

  const notConfigured = await req('/v1/cloud/analyze', {
    method: 'POST',
    body: { imageDataUrl: 'data:image/jpeg;base64,abcd', consentGranted: true, explicitAction: true },
  });
  // settings.cloudAiEnabled varsayılan false olduğu için önce cloud_disabled beklenir
  assert.ok([400, 503].includes(notConfigured.status));
});

test('ayarlar: aralık dışı değer reddedilir, gizli alan dönülmez', async () => {
  const bad = await req('/v1/settings', { method: 'PUT', body: { scanIntervalMs: 10 } });
  assert.equal(bad.status, 400);
  const good = await req('/v1/settings', { method: 'PUT', body: { scanIntervalMs: 500 } });
  assert.equal(good.status, 200);
  assert.equal(good.payload.settings.scanIntervalMs, 500);
  assert.doesNotMatch(JSON.stringify(good.payload), /GEMINI|apiKey/i);
});

test('asistan: hafıza sorgusuna yerel cevap', async () => {
  await req('/v1/memory', {
    method: 'POST',
    body: { id: 'trk-77', labelTr: 'gözlük', zone: 'Çalışma odası', lastSeen: Date.now() - 60000 },
  });
  const r = await req('/v1/assistant/ask', { method: 'POST', body: { text: 'Gözlüğü en son ne zaman gördün?' } });
  assert.equal(r.status, 200);
  assert.equal(r.payload.intent, 'memory.lastSeen');
  assert.match(r.payload.reply, /gözlük/);
});

test('hız sınırı: pencere dolunca 429', async () => {
  let last;
  for (let i = 0; i < 45; i++) {
    last = await req('/v1/status');
    if (last.status === 429) break;
  }
  assert.equal(last.status, 429);
});
