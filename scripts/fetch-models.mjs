#!/usr/bin/env node
/**
 * @file Model dosyalarını sabit sürüm + SHA-256 doğrulamasıyla indirir (Devre §089, §090).
 *
 * Modeller git'e GİRMEZ; `apps/web/vendor/` altına indirilir (gitignore'lu).
 * Her dosyanın beklenen hash'i aşağıda sabitlidir — tutmazsa işlem başarısız olur.
 * Kullanım: node scripts/fetch-models.mjs [--check]
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = join(ROOT, 'apps/web/vendor');
const CHECK_ONLY = process.argv.includes('--check');

const MANIFEST = [
  {
    file: 'yolo11n.onnx', kind: 'detector',
    url: 'https://github.com/ultralytics/assets/releases/download/v8.3.0/yolo11n.onnx',
    sha256: '634279b40c07c6391472c51ad45b81ebc48706a9a1fe72dd3396322acd0c053b',
    size: 10930182, license: 'AGPL-3.0 (Ultralytics)',
  },
  {
    file: 'ort.all.min.mjs', kind: 'runtime',
    direct: 'https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.21.0.tgz',
    tarPath: 'package/dist/ort.all.min.mjs',
    sha256: 'a690327d00ea77c7b4292c7f2bf453e4f8c1779363013bdddd827d1d27c26d18',
    license: 'MIT (Microsoft)',
  },
  {
    file: 'ort-wasm-simd-threaded.wasm', kind: 'runtime',
    direct: 'https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.21.0.tgz',
    tarPath: 'package/dist/ort-wasm-simd-threaded.wasm',
    sha256: '06b3f98e5aa2fffec1e3ac57a48bf1073828c6624e14d210750bc596c2e35d65',
    license: 'MIT (Microsoft)',
  },
  {
    file: 'face-api.esm.js', kind: 'face-runtime',
    direct: 'https://registry.npmjs.org/@vladmandic/face-api/-/face-api-1.7.15.tgz',
    tarPath: 'package/dist/face-api.esm.js',
    sha256: '14f0e9813f6d9f14a9cdafb6543a74835ebb13085090e2942310a7a737f55d9a',
    license: 'MIT (vladmandic fork)',
  },
  {
    file: 'tfjs.esm.js', kind: 'face-runtime',
    direct: 'https://registry.npmjs.org/@vladmandic/face-api/-/face-api-1.7.15.tgz',
    tarPath: 'package/dist/tfjs.esm.js',
    sha256: 'ead3fe66f8bf143e54646b90bbe9505e66ec3a38e81142c65dfd740a3a90b4bc',
    license: 'Apache-2.0 (Google)',
  },
  {
    file: 'face-api.js', kind: 'face-runtime',
    direct: 'https://registry.npmjs.org/@vladmandic/face-api/-/face-api-1.7.15.tgz',
    tarPath: 'package/dist/face-api.js',
    sha256: '0160f7af3a8c78cece45c7ecc765383bad74becfd438bb787cdd627b2d6f2cf6',
    license: 'MIT (vladmandic fork) — V1 kabuğu UMD global bekler',
  },
  {
    file: 'coco-ssd.min.js', kind: 'runtime',
    direct: 'https://registry.npmjs.org/@tensorflow-models/coco-ssd/-/coco-ssd-2.2.3.tgz',
    tarPath: 'package/dist/coco-ssd.min.js',
    sha256: '8875b8c1bb57723990c9d6506226e0e51cd21b8b6943eb53201086096de52df5',
    license: 'Apache-2.0 (Google)',
  },
  {
    file: 'mobilenet.min.js', kind: 'runtime',
    direct: 'https://registry.npmjs.org/@tensorflow-models/mobilenet/-/mobilenet-2.1.1.tgz',
    tarPath: 'package/dist/mobilenet.min.js',
    sha256: '8d647cdfef79d37353fea7a1645a451aca63b0118ad1ec21d451026386411f9e',
    license: 'Apache-2.0 (Google)',
  },
  {
    file: 'peerjs.min.js', kind: 'runtime',
    direct: 'https://registry.npmjs.org/peerjs/-/peerjs-1.5.4.tgz',
    tarPath: 'package/dist/peerjs.min.js',
    sha256: 'ad5d8870d1e389914f9cba8d35be313c4327c69ee0a221e482e9bf7621136fe5',
    license: 'MIT (PeerJS)',
  },
  {
    file: 'models/tiny_face_detector_model.bin', kind: 'face-model',
    direct: 'https://registry.npmjs.org/@vladmandic/face-api/-/face-api-1.7.15.tgz',
    tarPath: 'package/model/tiny_face_detector_model.bin',
    sha256: 'b7503ce7df31039b1c43316a9b865cab6a70dd748cc602d3fa28b551503c3871',
    license: 'MIT',
  },
  {
    file: 'models/tiny_face_detector_model-weights_manifest.json', kind: 'face-model',
    direct: 'https://registry.npmjs.org/@vladmandic/face-api/-/face-api-1.7.15.tgz',
    tarPath: 'package/model/tiny_face_detector_model-weights_manifest.json',
    sha256: '5d1af4849ac48d5b985f4a9b16010c512353ddd6fcc63d50fd0bc9e9e64296e5',
    license: 'MIT',
  },
  {
    file: 'models/face_landmark_68_model.bin', kind: 'face-model',
    direct: 'https://registry.npmjs.org/@vladmandic/face-api/-/face-api-1.7.15.tgz',
    tarPath: 'package/model/face_landmark_68_model.bin',
    sha256: '4611ef65c87d836d03d684b30eec4d195d8b219fa1dd58fc58945831c6b9299b',
    license: 'MIT',
  },
  {
    file: 'models/face_landmark_68_model-weights_manifest.json', kind: 'face-model',
    direct: 'https://registry.npmjs.org/@vladmandic/face-api/-/face-api-1.7.15.tgz',
    tarPath: 'package/model/face_landmark_68_model-weights_manifest.json',
    sha256: 'ca4886639f86e99b39fed0c155f81b63317225773bd9616716e887b0153389c9',
    license: 'MIT',
  },
  {
    file: 'models/face_recognition_model.bin', kind: 'face-model',
    direct: 'https://registry.npmjs.org/@vladmandic/face-api/-/face-api-1.7.15.tgz',
    tarPath: 'package/model/face_recognition_model.bin',
    sha256: 'b413e420d6840b2775fba32008db6f3cddb07d485967fb42cfcf379c16a8c589',
    license: 'MIT',
  },
  {
    file: 'models/face_recognition_model-weights_manifest.json', kind: 'face-model',
    direct: 'https://registry.npmjs.org/@vladmandic/face-api/-/face-api-1.7.15.tgz',
    tarPath: 'package/model/face_recognition_model-weights_manifest.json',
    sha256: 'cbaffa501b0b9275a12b63357a6843e7e30c054e1c9151e1a5f879b26e32986b',
    license: 'MIT',
  },
];

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/** Minimal ustar/pax tar okuyucu (npm tarball'ları için yeterli). */
export function extractTarGz(buffer, wantedPath) {
  const raw = gunzipSync(buffer);
  let offset = 0;
  let nextPath = null;
  while (offset + 512 <= raw.length) {
    const header = raw.subarray(offset, offset + 512);
    const name = header.toString('utf8', 0, 100).replace(/\0.*$/s, '');
    const prefix = header.toString('utf8', 345, 500).replace(/\0.*$/s, '');
    const size = parseInt(header.toString('utf8', 124, 136).replace(/\0.*$/s, '').trim() || '0', 8) || 0;
    const type = String.fromCharCode(header[156] || 48);
    const dataStart = offset + 512;
    const data = raw.subarray(dataStart, dataStart + size);
    const fullName = nextPath || (prefix ? `${prefix}/${name}` : name);
    nextPath = null;
    if (type === 'x' || type === 'g') {
      const text = data.toString('utf8');
      const m = text.match(/\d+ path=([^\n]+)/);
      if (m) nextPath = m[1];
    } else if (type === 'L') {
      nextPath = data.toString('utf8').replace(/\0.*$/s, '');
    } else if (type === '0' || type === '' || type === '\0') {
      if (fullName === wantedPath) return Buffer.from(data);
    }
    offset = dataStart + Math.ceil(size / 512) * 512;
    if (size === 0 && name === '') break;
  }
  return null;
}

async function download(url) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status} — ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

const tarballCache = new Map();
async function fetchEntry(entry) {
  if (entry.url) return download(entry.url);
  if (!tarballCache.has(entry.direct)) tarballCache.set(entry.direct, await download(entry.direct));
  const data = extractTarGz(tarballCache.get(entry.direct), entry.tarPath);
  if (!data) throw new Error(`tarball içinde bulunamadı: ${entry.tarPath}`);
  return data;
}

let failures = 0;
for (const entry of MANIFEST) {
  const dest = join(VENDOR, entry.file);
  if (existsSync(dest)) {
    const actual = sha256(readFileSync(dest));
    if (actual === entry.sha256) {
      console.log(`OK (mevcut, hash doğrulandı): ${entry.file}`);
      continue;
    }
    console.log(`BOZUK (hash tutmuyor, yeniden indiriliyor): ${entry.file}`);
  }
  if (CHECK_ONLY) {
    console.log(`EKSİK: ${entry.file} (${entry.license})`);
    failures += 1;
    continue;
  }
  try {
    const data = await fetchEntry(entry);
    const actual = sha256(data);
    if (actual !== entry.sha256) {
      console.error(`HASH UYUMSUZLUGU: ${entry.file} beklenen ${entry.sha256.slice(0, 12)}… gelen ${actual.slice(0, 12)}…`);
      failures += 1;
      continue;
    }
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, data);
    console.log(`İNDİRİLDİ: ${entry.file} (${(data.length / 1024).toFixed(0)} KB, ${entry.license})`);
  } catch (err) {
    console.error(`HATA: ${entry.file} indirilemedi — ${err.message}`);
    failures += 1;
  }
}
if (failures > 0) {
  console.error(`\n${failures} model dosyası eksik/bozuk. Ağ bağlantınızı ve model URL'lerini kontrol edin.`);
  process.exit(1);
}
console.log('\nTüm model dosyaları yerinde ve hash\'leri doğrulandı.');
