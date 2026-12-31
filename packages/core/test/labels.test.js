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

test('günlük eşanlamlılar kanonik etikete bağlanır (telefon→cep telefonu vb.)', () => {
  const labels = ['cep telefonu', 'kanepe', 'bardak', 'kitap', 'dizüstü bilgisayar'];
  assert.equal(matchTurkishLabel('telefon', labels), 'cep telefonu');
  assert.equal(matchTurkishLabel('telefonum', labels), 'cep telefonu');
  assert.equal(matchTurkishLabel('koltuk', labels), 'kanepe');
  assert.equal(matchTurkishLabel('fincan', labels), 'bardak');
  assert.equal(matchTurkishLabel('su bardağı', labels), 'bardak');
  assert.equal(matchTurkishLabel('defter', labels), 'kitap');
  // COCO'da olmayan nesne eşanlamlısı da uydurulmaz
  assert.equal(matchTurkishLabel('anahtar', labels), null);
});
