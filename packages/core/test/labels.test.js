import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchTurkishLabel, COCO_LABELS_TR } from '../src/labels-tr.js';

test('kullanıcı sorgusu bilinen etikete eşlenir (ek toleranslı)', () => {
  const labels = ['anahtar', 'gözlük', 'sandalye'];
  assert.equal(matchTurkishLabel('ANAHTAR', labels), 'anahtar');
  assert.equal(matchTurkishLabel('anahtarı', labels), 'anahtar');
  assert.equal(matchTurkishLabel('cüzdan', labels), null);
});

test('COCO sözlüğünde 80 sınıf eksiksiz', () => {
  assert.equal(Object.keys(COCO_LABELS_TR).length, 80);
  for (const tr of Object.values(COCO_LABELS_TR)) assert.ok(tr.length > 0);
});
