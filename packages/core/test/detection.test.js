import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  makeDetection, framePosition, formatSceneSummary, formatObjectPosition,
} from '../src/detection.js';

// OM-010: MobileNet/classifier çıktısında boundingBox bulunmamalı
test('OM-010: classifier çıktısında bbox alanı hiç olmaz', () => {
  const det = makeDetection({ label: 'kedisi', score: 0.7, kind: 'classifier' });
  assert.equal('bbox' in det, false);
  assert.equal('boundingBox' in det, false);
  // bbox verilse bile classifier konum üretemez: alan eklenmez
  const det2 = makeDetection({ label: 'x', score: 0.5, kind: 'classifier', bbox: { x: 0.4, y: 0.4, w: 0.2, h: 0.2 } });
  assert.equal('bbox' in det2, false);
});

test('detector çıktısı bbox ister ve aralık doğrular', () => {
  const det = makeDetection({ label: 'chair', score: 0.9, kind: 'detector', bbox: { x: 0.1, y: 0.2, w: 0.3, h: 0.3 } });
  assert.deepEqual(det.bbox, { x: 0.1, y: 0.2, w: 0.3, h: 0.3 });
  assert.throws(() => makeDetection({ label: 'x', score: 0.9, kind: 'detector' }), /bbox gerekli/);
  assert.throws(() => makeDetection({ label: 'x', score: 2, kind: 'detector', bbox: { x: 0, y: 0, w: 0.5, h: 0.5 } }), /skor/);
});

// OM-011: metre mesafe üretilmez; yalnızca kadraj göreli konum
test('OM-011: konum anlatımı metre içermez, kadraj bölgesi söyler', () => {
  const det = makeDetection({ label: 'sandalye', score: 0.9, kind: 'detector', bbox: { x: 0.02, y: 0.4, w: 0.15, h: 0.3 } });
  assert.equal('distance' in det, false);
  assert.equal('mesafe' in det, false);
  const pos = framePosition(det.bbox);
  assert.equal(pos.horizontal, 'sol');
  const sentence = formatObjectPosition({ labelTr: 'sandalye', bbox: det.bbox });
  assert.match(sentence, /solunda/);
  assert.doesNotMatch(sentence, /\d+\s*cm|\d+\s*m\b|metre|yakın|uzakta/i);
});

test('sahne özeti sınıf sayısını doğru kurar, mesafe söylemez', () => {
  const s = formatSceneSummary([
    { labelTr: 'sandalye', bbox: { x: 0, y: 0, w: 0.1, h: 0.1 } },
    { labelTr: 'sandalye', bbox: { x: 0.5, y: 0, w: 0.1, h: 0.1 } },
    { labelTr: 'bardak', bbox: { x: 0.8, y: 0, w: 0.1, h: 0.1 } },
  ]);
  assert.match(s, /2 sandalye/);
  assert.match(s, /1 bardak/);
  assert.doesNotMatch(s, /metre|cm|yakın/i);
  assert.equal(formatSceneSummary([]), 'Görüntüde tanınabilir bir nesne görünmüyor.');
});
