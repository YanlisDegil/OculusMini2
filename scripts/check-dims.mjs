#!/usr/bin/env node
/**
 * @file Kasa ölçüsü tutarlılığı (Devre §134; OM-024).
 * Tek kaynak: hardware/dimensions.json. case.scad sabitleri bu dosyayla
 * uyuşmazsa kontrol başarısız olur.
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dims = JSON.parse(readFileSync(join(ROOT, 'hardware/dimensions.json'), 'utf8'));
const scad = readFileSync(join(ROOT, 'hardware/case.scad'), 'utf8');

function scadValue(name) {
  const m = scad.match(new RegExp(`${name}\\s*=\\s*([0-9.]+)`));
  return m ? Number(m[1]) : null;
}

const checks = [
  ['W (genişlik)', dims.body.widthMm, scadValue('BODY_W')],
  ['H (yükseklik)', dims.body.heightMm, scadValue('BODY_H')],
  ['D (toplam derinlik)', dims.body.depthMm, scadValue('TOTAL_D')],
  ['Ön kabuk kalınlığı', dims.shell.frontWallMm, scadValue('FRONT_WALL')],
  ['Pil genişliği', dims.battery.widthMm, scadValue('BATTERY_W')],
];

let failures = 0;
for (const [name, expected, actual] of checks) {
  const ok = actual !== null && Math.abs(expected - actual) < 1e-9;
  console.log(`${ok ? 'OK ' : 'HATA'} ${name}: dimensions.json=${expected}mm case.scad=${actual}mm`);
  if (!ok) failures += 1;
}
if (failures) {
  console.error('\nÖlçü tutarsızlığı var. Tek kaynak dimensions.json; case.scad\'i case.scad sabitlerini güncelleyin.');
  process.exit(1);
}
console.log('\nKasa ölçüleri tutarlı (nominal; fiziksel baskı toleransı ayrıca doğrulanacak).');
