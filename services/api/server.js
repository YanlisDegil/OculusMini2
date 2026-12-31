/**
 * @file Oculus Mini 2 yerel API (Devre §111, §121-126; OM-006).
 *
 * Güvenlik varsayılanları:
 *  - Varsayılan bind 127.0.0.1; loopback dışı bind açık yapılandırma + token olmadan açılmaz.
 *  - Tüm /v1 uçları Bearer token ister (/v1/health hariç). Karşılaştırma sabit zamanlıdır.
 *  - Gövde sınırı 1 MB, hız sınırı var, hata gövdesi sözleşmesi (§126) uygulanır.
 *  - API anahtarları yalnızca sunucu ortam değişkeninden okunur; istemciye hiç dönülmez (§108).
 *  - Yüz tanımlayıcıları alan bazlı şifreli saklanır; anahtar yoksa kayıt reddedilir (§107).
 */
import { createServer as httpCreateServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { Store } from './store.js';
import {
  validateConfig, DEFAULT_CONFIG, AppError, toErrorResponse, newTraceId,
  TicketStore, RateLimiter, evaluateFrameSend, parseVlmResponse, allowedLabelSet,
  ObjectMemory, routeIntent, validateEnrollment, matchFace, makeDetection,
  importKeyRaw, sha256Hex, randomToken, toTurkishLabel,
} from '../../packages/core/src/index.js';
import { redactForLog } from '../../packages/core/src/redact.js';

const MAX_BODY_BYTES = 1_000_000;

function tokenEquals(a, b) {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  if (ba.length !== bb.length || ba.length === 0) return false;
  return timingSafeEqual(ba, bb);
}

/**
 * Bind kararı (OM-006): loopback dışı host yalnızca token tanımlıysa kabul edilir.
 * @param {{host?:string, token?:string}} env
 */
export function resolveBind(env = process.env) {
  const host = env.OCULUS_HOST || '127.0.0.1';
  const token = env.OCULUS_API_TOKEN || '';
  const isLoopback = host === '127.0.0.1' || host === '::1' || host === 'localhost';
  if (!isLoopback && !token) {
    throw new Error('Güvenlik: loopback dışı arayüz için OCULUS_API_TOKEN zorunludur (fail-closed).');
  }
  return { host, token: token || null, ephemeral: !token };
}

export async function createApiServer(opts = {}) {
  const bind = opts.bind || resolveBind(opts.env || process.env);
  const token = bind.token || randomToken(24);
  const startedAt = Date.now();

  let encryptionKey = null;
  const dataKeyB64 = opts.env?.OCULUS_DATA_KEY || process.env.OCULUS_DATA_KEY || '';
  if (dataKeyB64) encryptionKey = await importKeyRaw(dataKeyB64);

  const store = opts.store || new Store({
    dbPath: (opts.env || process.env).OCULUS_DB || ':memory:',
    encryptionKey,
  });
  const tickets = new TicketStore({ ttlMs: DEFAULT_CONFIG.pairingTtlMs });
  const limiter = new RateLimiter({ windowMs: 60000, max: opts.rateLimitMax ?? 120 });
  const bridgeLimiter = new RateLimiter({ windowMs: 60000, max: 30 });
  /** roomLabel -> { tokenHash, expiresAt, messages: [] } */
  const bridgeRooms = new Map();
  const settings = { ...DEFAULT_CONFIG, ...(store.getSetting('config') || {}) };

  function sendJson(res, status, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
    });
    res.end(body);
  }

  function sendError(res, err, traceId, statusOverride) {
    const status = statusOverride
      ?? (err instanceof AppError && err.code === 'unauthorized' ? 401
        : err instanceof AppError && err.code === 'consent_required' ? 403
        : err instanceof AppError && err.code === 'not_found' ? 404
        : err instanceof AppError && err.code === 'cloud_not_configured' ? 503
        : err instanceof AppError && err.code === 'rate_limited' ? 429
        : err instanceof AppError && err.code === 'payload_too_large' ? 413
        : err instanceof AppError ? 400 : 500);
    console.error('[api]', JSON.stringify(redactForLog({ traceId, code: err?.code, message: err?.message })));
    sendJson(res, status, toErrorResponse(err, traceId));
  }

  async function readJson(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) throw new AppError('payload_too_large', { userMessageKey: 'payload_too_large' });
      chunks.push(chunk);
    }
    if (size === 0) return {};
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      throw new AppError('validation_failed', { userMessageKey: 'validation_failed' });
    }
  }

  function requireAuth(req) {
    const header = req.headers.authorization || '';
    const presented = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!tokenEquals(presented, token)) {
      throw new AppError('unauthorized', { userMessageKey: 'unauthorized' });
    }
  }

  async function requireBridgeSession(req, roomLabel) {
    const header = req.headers.authorization || '';
    const presented = header.startsWith('Bearer ') ? header.slice(7) : '';
    const room = bridgeRooms.get(roomLabel);
    if (!room || !presented) throw new AppError('unauthorized', { userMessageKey: 'unauthorized' });
    const hash = await sha256Hex(presented);
    if (!tokenEquals(hash, room.tokenHash) || Date.now() > room.expiresAt) {
      throw new AppError('unauthorized', { userMessageKey: 'unauthorized' });
    }
    return room;
  }

  const server = httpCreateServer(async (req, res) => {
    const traceId = newTraceId();
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;
    const method = req.method || 'GET';
    try {
      // --- Açık uçlar ---
      if (path === '/v1/health' && method === 'GET') {
        return sendJson(res, 200, { ok: true, version: '2.0.0' });
      }

      // Hız sınırı (IP bazlı)
      const ip = req.socket.remoteAddress || 'unknown';
      const rl = path.startsWith('/v1/pairing') || path.startsWith('/v1/bridge')
        ? bridgeLimiter.tryAcquire(`bridge:${ip}`)
        : limiter.tryAcquire(`api:${ip}`);
      if (!rl.allowed) {
        res.setHeader('retry-after', String(Math.ceil(rl.retryAfterMs / 1000)));
        throw new AppError('rate_limited', { userMessageKey: 'rate_limited', retryable: true });
      }

      // Köprü mesajları ana API tokenıyla değil, bilet oturum tokenıyla yetkilendirilir.
      const isBridgePath = path.startsWith('/v1/bridge/');
      if (!isBridgePath) requireAuth(req);

      // --- Durum ---
      if (path === '/v1/status' && method === 'GET') {
        return sendJson(res, 200, {
          ok: true, version: '2.0.0', uptimeMs: Date.now() - startedAt,
          capabilities: {
            cloudAi: Boolean((opts.env || process.env).GEMINI_API_KEY || (opts.env || process.env).OCULUS_CLOUD_AI),
            faceEncryption: Boolean(encryptionKey),
            bridge: true,
          },
        });
      }

      // --- Eşleşme biletleri (OM-002) ---
      if (path === '/v1/pairing/tickets' && method === 'POST') {
        const issued = await tickets.issue();
        return sendJson(res, 201, issued);
      }
      if (path === '/v1/pairing/verify' && method === 'POST') {
        const body = await readJson(req);
        const result = await tickets.verify(body.ticket);
        if (!result.ok) {
          throw new AppError('pairing_invalid', { userMessageKey: 'pairing_invalid', safeDetails: { reason: result.reason } });
        }
        const sessionToken = randomToken(32);
        bridgeRooms.set(result.roomLabel, {
          tokenHash: await sha256Hex(sessionToken),
          expiresAt: Date.now() + 10 * 60000,
          messages: [],
        });
        return sendJson(res, 200, { ok: true, roomLabel: result.roomLabel, sessionToken });
      }

      // --- Köprü sinyalizasyonu (bilet oturumu şart; oda etiketi yetmez) ---
      const bridgeMatch = path.match(/^\/v1\/bridge\/([^/]+)\/messages$/);
      if (bridgeMatch) {
        const roomLabel = decodeURIComponent(bridgeMatch[1]);
        const room = await requireBridgeSession(req, roomLabel);
        if (method === 'POST') {
          const body = await readJson(req);
          if (!body.type || typeof body.type !== 'string') {
            throw new AppError('validation_failed', { userMessageKey: 'validation_failed' });
          }
          const msg = { id: randomToken(8), type: body.type, payload: body.payload ?? null, at: Date.now() };
          room.messages.push(msg);
          if (room.messages.length > 100) room.messages.splice(0, room.messages.length - 100);
          return sendJson(res, 201, { ok: true, id: msg.id });
        }
        if (method === 'GET') {
          const since = Number(url.searchParams.get('since') || 0);
          return sendJson(res, 200, { messages: room.messages.filter((m) => m.at > since) });
        }
      }

      // --- Nesne hafızası ---
      if (path === '/v1/memory' && method === 'GET') {
        return sendJson(res, 200, { entries: store.listMemory() });
      }
      if (path === '/v1/memory' && method === 'POST') {
        const body = await readJson(req);
        if (!body?.id || !body?.labelTr) {
          throw new AppError('validation_failed', { userMessageKey: 'validation_failed' });
        }
        const now = Date.now();
        const entry = store.upsertMemory({
          id: String(body.id), labelTr: String(body.labelTr),
          zone: body.zone ? String(body.zone) : null,
          source: String(body.source || 'kamera'),
          score: typeof body.score === 'number' ? body.score : null,
          firstSeen: typeof body.firstSeen === 'number' ? body.firstSeen : now,
          lastSeen: typeof body.lastSeen === 'number' ? body.lastSeen : now,
          observations: Number(body.observations) || 1,
          note: body.note ? String(body.note) : null,
        });
        return sendJson(res, 201, { entry });
      }
      if (path === '/v1/memory/search' && method === 'GET') {
        const q = (url.searchParams.get('q') || '').toLocaleLowerCase('tr-TR');
        const entries = store.listMemory(500).filter((e) => e.labelTr.toLocaleLowerCase('tr-TR').includes(q));
        return sendJson(res, 200, { entries });
      }
      const memoryIdMatch = path.match(/^\/v1\/memory\/([^/]+)$/);
      if (memoryIdMatch && method === 'DELETE') {
        const ok = store.deleteMemory(decodeURIComponent(memoryIdMatch[1]));
        if (!ok) throw new AppError('not_found', { userMessageKey: 'not_found' });
        return sendJson(res, 200, { ok: true });
      }

      // --- Taramalar (doğrulanan algılama kaydı; inference istemcidedir) ---
      if (path === '/v1/scans' && method === 'POST') {
        const body = await readJson(req);
        const detections = Array.isArray(body.detections) ? body.detections : null;
        if (!detections) throw new AppError('validation_failed', { userMessageKey: 'validation_failed' });
        const validated = [];
        for (const d of detections) {
          try {
            validated.push(makeDetection({
              label: String(d.label || ''), score: Number(d.score),
              kind: String(d.kind || 'detector'), bbox: d.bbox, source: d.source,
            }));
          } catch {
            throw new AppError('validation_failed', { userMessageKey: 'validation_failed', safeDetails: { field: 'detections' } });
          }
        }
        const id = randomToken(10);
        store.saveScan({ id, frameId: body.frameId, source: body.source, detCount: validated.length, payload: { detections: validated } });
        return sendJson(res, 202, { id, status: 'completed', detCount: validated.length });
      }
      const scanMatch = path.match(/^\/v1\/scans\/([^/]+)$/);
      if (scanMatch && method === 'GET') {
        const scan = store.getScan(decodeURIComponent(scanMatch[1]));
        if (!scan) throw new AppError('not_found', { userMessageKey: 'not_found' });
        return sendJson(res, 200, { scan });
      }

      // --- İzinler ve izinli kişiler ---
      if (path === '/v1/consents' && method === 'GET') {
        return sendJson(res, 200, { consents: store.listConsents() });
      }
      if (path === '/v1/consents' && method === 'POST') {
        const body = await readJson(req);
        if (!body?.personId || !String(body.purpose || '').trim()) {
          throw new AppError('validation_failed', { userMessageKey: 'validation_failed' });
        }
        const consent = store.grantConsent({
          personId: String(body.personId), purpose: String(body.purpose),
          grantedBy: body.grantedBy ? String(body.grantedBy) : 'kullanıcı',
        });
        return sendJson(res, 201, { consent });
      }
      const consentMatch = path.match(/^\/v1\/consents\/([^/]+)$/);
      if (consentMatch && method === 'DELETE') {
        const personId = decodeURIComponent(consentMatch[1]);
        if (!store.getConsent(personId)) throw new AppError('not_found', { userMessageKey: 'not_found' });
        store.revokeConsent(personId); // profili de siler (store)
        return sendJson(res, 200, { ok: true, deleted: true });
      }
      if (path === '/v1/people' && method === 'GET') {
        return sendJson(res, 200, { people: store.listPeople() });
      }
      if (path === '/v1/people' && method === 'POST') {
        const body = await readJson(req);
        const personId = String(body.id || '');
        if (!personId || !store.isConsentGranted(personId)) {
          throw new AppError('consent_required', { userMessageKey: 'consent_required' });
        }
        const descriptors = Array.isArray(body.descriptors) ? body.descriptors : [];
        const enrollment = validateEnrollment(descriptors, {
          requiredSamples: settings.requiredFaceSamples,
          allowSingleSample: body.allowSingleSample === true,
        });
        if (!enrollment.ok) {
          throw new AppError('validation_failed', {
            userMessageKey: 'validation_failed',
            safeDetails: { reasons: enrollment.reasons },
          });
        }
        const saved = await store.savePerson({
          id: personId, name: String(body.name || 'İsimsiz'),
          relation: body.relation ? String(body.relation) : '',
          descriptors, limited: enrollment.limited,
        });
        return sendJson(res, 201, { person: saved });
      }
      if (path === '/v1/people/match' && method === 'POST') {
        const body = await readJson(req);
        if (!Array.isArray(body.descriptor)) {
          throw new AppError('validation_failed', { userMessageKey: 'validation_failed' });
        }
        const people = store.listPeople();
        const profiles = [];
        for (const p of people) {
          const descriptors = await store.getPersonDescriptors(p.id);
          if (descriptors) profiles.push({ id: p.id, name: p.name, descriptors });
        }
        const result = matchFace(body.descriptor, profiles, settings.faceMatchThreshold);
        const person = result.matched ? people.find((p) => p.id === result.profileId) : null;
        return sendJson(res, 200, {
          matched: result.matched,
          person: person ? { id: person.id, name: person.name } : null,
          distance: result.distance,
          score: result.score,
          note: 'Skor bir doğruluk olasılığı değildir; uzaklık ve eşik karşılaştırmasıdır.',
        });
      }
      const peopleMatch = path.match(/^\/v1\/people\/([^/]+)$/);
      if (peopleMatch && method === 'DELETE') {
        const ok = store.deletePerson(decodeURIComponent(peopleMatch[1]));
        if (!ok) throw new AppError('not_found', { userMessageKey: 'not_found' });
        return sendJson(res, 200, { ok: true });
      }

      // --- Asistan (yerel hafıza + niyet yönlendirici; §097) ---
      if (path === '/v1/assistant/ask' && method === 'POST') {
        const body = await readJson(req);
        const mem = new ObjectMemory({});
        for (const e of store.listMemory(500)) {
          mem.entries.set(e.id, {
            id: e.id, labelTr: e.labelTr, zone: e.zone, source: e.source,
            score: e.score, firstSeen: e.firstSeen, lastSeen: e.lastSeen,
            observations: e.observations,
          });
        }
        const result = routeIntent(String(body.text || ''), {
          memory: mem, tracks: [],
          capabilities: { detector: true, cloudAi: Boolean((opts.env || process.env).GEMINI_API_KEY) },
        });
        return sendJson(res, 200, result);
      }

      // --- Ayarlar (gizli değer dönülmez) ---
      if (path === '/v1/settings' && method === 'GET') {
        return sendJson(res, 200, { settings });
      }
      if (path === '/v1/settings' && method === 'PUT') {
        const body = await readJson(req);
        const check = validateConfig(body);
        if (!check.ok) {
          throw new AppError('validation_failed', {
            userMessageKey: 'validation_failed', safeDetails: { errors: check.errors },
          });
        }
        Object.assign(settings, check.config);
        store.setSetting('config', settings);
        return sendJson(res, 200, { settings });
      }

      // --- Bulut analizi: kullanıcı işlemi + izin olmadan kare çıkmaz (OM-001) ---
      if (path === '/v1/cloud/analyze' && method === 'POST') {
        const body = await readJson(req);
        const gate = evaluateFrameSend({
          cloudAiGranted: settings.cloudAiEnabled === true && body.consentGranted === true,
          explicitUserAction: body.explicitAction === true,
          automatic: body.automatic === true,
        });
        if (!gate.allowed) {
          throw new AppError('cloud_disabled', {
            userMessageKey: 'cloud_disabled', safeDetails: { reasons: gate.reasons },
          });
        }
        const apiKey = (opts.env || process.env).GEMINI_API_KEY || '';
        if (!apiKey) {
          throw new AppError('cloud_not_configured', { userMessageKey: 'cloud_not_configured' });
        }
        if (typeof body.imageDataUrl !== 'string' || !body.imageDataUrl.startsWith('data:image/')) {
          throw new AppError('validation_failed', { userMessageKey: 'validation_failed' });
        }
        const base64 = body.imageDataUrl.split(',')[1] || '';
        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              contents: [{
                parts: [
                  { text: 'Bu karedeki ana nesneyi tek etiketle adlandır. Yanıtı yalnızca JSON nesnesi olarak ver: {"suggestedLabel":"...","score":0.0-1.0,"note":"..."} Etiket Türkçe veya İngilizce COCO adı olabilir.' },
                  { inline_data: { mime_type: 'image/jpeg', data: base64 } },
                ],
              }],
              generationConfig: { temperature: 0 },
            }),
          },
        );
        if (!geminiRes.ok) {
          throw new AppError('internal', { userMessageKey: 'internal', retryable: true });
        }
        const payload = await geminiRes.json();
        const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        let parsed = null;
        try { parsed = JSON.parse(text); } catch { parsed = null; }
        const checked = parsed
          ? parseVlmResponse(parsed, allowedLabelSet())
          : { ok: false, errors: ['json_parse'] };
        if (!checked.ok) {
          return sendJson(res, 422, { ok: false, errors: checked.errors, traceId });
        }
        return sendJson(res, 200, {
          ok: true,
          kind: 'second-opinion',
          suggestion: {
            labelTr: toTurkishLabel(checked.value.suggestedLabel),
            score: checked.value.score,
            note: checked.value.note,
          },
          trackId: body.trackId || null,
          frameId: body.frameId ?? null,
        });
      }

      throw new AppError('not_found', { userMessageKey: 'not_found' });
    } catch (err) {
      if (!res.headersSent) sendError(res, err, traceId);
    }
  });

  return {
    server, store, settings, bind, token,
    listen(port = 8787) {
      const { host } = resolveBind({ ...(opts.env || process.env), OCULUS_API_TOKEN: token, OCULUS_HOST: (opts.env || process.env).OCULUS_HOST });
      return new Promise((resolve) => {
        server.listen(port, host, () => resolve({ port: server.address().port, host }));
      });
    },
    close() {
      return new Promise((resolve) => server.close(() => { store.close(); resolve(); }));
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const bind = resolveBind(process.env);
  const api = await createApiServer({ env: process.env });
  const port = Number(process.env.PORT || 8787);
  const { host } = await api.listen(port);
  console.log(`[api] Oculus Mini 2 API http://${host}:${port}/v1 (bind=${bind.host}${bind.ephemeral ? ', geçici token üretildi' : ''})`);
  if (bind.ephemeral) {
    console.log('[api] UYARI: OCULUS_API_TOKEN tanımlı değil; bu oturumluk token:', api.token);
  }
}
