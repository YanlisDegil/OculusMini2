#!/usr/bin/env node
/**
 * @file Geliştirme sunucusu (YALNIZCA yerelde kullanılır).
 *  - 0.0.0.0:5173 üzerinde apps/web + packages/core statik sunumu
 *  - /v1/* isteklerini loopback API'ye (127.0.0.1:8787) vekil eder; API token'ı
 *    sunucu tarafında eklenir, tarayıcıya hiç verilmez.
 * Bu dosya üretim dağıtımında kullanılmaz; GitHub Pages statik sunumu yapar.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const API_HOST = '127.0.0.1';
const API_PORT = Number(process.env.DEV_API_PORT || 8787);

process.env.OCULUS_HOST ||= '127.0.0.1';
process.env.OCULUS_API_TOKEN ||= 'dev-token-do-not-use-in-production';
process.env.OCULUS_DB ||= join(ROOT, 'services/api/data/dev.db');
import { mkdirSync } from 'node:fs';
mkdirSync(dirname(process.env.OCULUS_DB), { recursive: true });
const { createApiServer } = await import('../services/api/server.js');
const api = await createApiServer({ env: process.env });
const { port: apiPort } = await api.listen(API_PORT);
console.log(`[dev] API http://${API_HOST}:${apiPort}/v1`);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png',
  '.wasm': 'application/wasm', '.onnx': 'application/octet-stream',
  '.bin': 'application/octet-stream', '.svg': 'image/svg+xml',
};
const ALLOWED_PREFIXES = ['/apps/web/', '/packages/core/'];

const web = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/v1/')) {
      const headers = { ...req.headers, host: `${API_HOST}:${API_PORT}`, authorization: `Bearer ${process.env.OCULUS_API_TOKEN}` };
      delete headers.origin;
      const upstream = await fetch(`http://${API_HOST}:${API_PORT}${url.pathname}${url.search}`, {
        method: req.method,
        headers,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : req,
        duplex: req.method === 'GET' || req.method === 'HEAD' ? undefined : 'half',
      });
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.writeHead(upstream.status, { 'content-type': upstream.headers.get('content-type') || 'application/json' });
      return res.end(buf);
    }
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') pathname = '/apps/web/index.html';
    if (!ALLOWED_PREFIXES.some((p) => pathname.startsWith(p)) && pathname !== '/favicon.ico') {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      return res.end('Bulunamadı (dev sunucusu yalnızca apps/web ve packages/core sunar).');
    }
    const filePath = normalize(join(ROOT, pathname));
    if (!filePath.startsWith(ROOT)) {
      res.writeHead(403); return res.end('Yasak');
    }
    const data = await readFile(filePath);
    res.writeHead(200, {
      'content-type': MIME[extname(filePath)] || 'application/octet-stream',
      'cross-origin-isolation-policy': 'require-corp',
      'cross-origin-embedder-policy': 'require-corp',
    });
    res.end(data);
  } catch (err) {
    res.writeHead(err?.code === 'ENOENT' ? 404 : 500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(err?.code === 'ENOENT' ? 'Dosya bulunamadı.' : `Sunucu hatası: ${err.message}`);
  }
});

const PORT = Number(process.env.DEV_PORT || 5173);
web.listen(PORT, '0.0.0.0', () => {
  console.log(`[dev] Web http://0.0.0.0:${PORT}/ adresinde (yalnızca geliştirme).`);
});
