import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Tracker } from '../src/tracker.js';

// OM-009: Aynı sınıftaki farklı nesneler tek kayda indirgenmemeli
test('OM-009: aynı karede iki sandalye ayrı trackId alır', () => {
  const tr = new Tracker();
  const { tracks } = tr.update([
    { label: 'chair', score: 0.9, kind: 'detector', bbox: { x: 0.05, y: 0.3, w: 0.2, h: 0.4 } },
    { label: 'chair', score: 0.85, kind: 'detector', bbox: { x: 0.6, y: 0.3, w: 0.2, h: 0.4 } },
  ]);
  assert.equal(tracks.length, 2);
  assert.notEqual(tracks[0].trackId, tracks[1].trackId);
  assert.equal(tracks.filter((t) => t.label === 'chair').length, 2);
});

test('OM-009: hareket eden nesne trackId korur (IoU eşleşmesi)', () => {
  const tr = new Tracker();
  const first = tr.update([
    { label: 'cup', score: 0.9, kind: 'detector', bbox: { x: 0.40, y: 0.40, w: 0.10, h: 0.10 } },
  ]).tracks[0];
  const second = tr.update([
    { label: 'cup', score: 0.9, kind: 'detector', bbox: { x: 0.43, y: 0.41, w: 0.10, h: 0.10 } },
  ]).tracks[0];
  assert.equal(second.trackId, first.trackId);
  assert.equal(second.hits, 2);
});

// OM-030: streak track bazında; aynı karedeki çoklu detection sayacı şişirmemeli
test('OM-030: streak kare başına en fazla bir kez artar ve track bazındadır', () => {
  const tr = new Tracker({ maxMissed: 0 });
  const det = (x) => ({ label: 'chair', score: 0.9, kind: 'detector', bbox: { x, y: 0.3, w: 0.15, h: 0.3 } });
  tr.update([det(0.05), det(0.7)]);
  const after2 = tr.update([det(0.05), det(0.7)]);
  for (const t of after2.tracks) assert.equal(t.streak, 2, 'iki karede streak 2 olmalı, sınıf sayacı değil');
  const after3 = tr.update([det(0.05)]); // sağdaki sandalye kayboldu
  const gone = after3.tracks.find((t) => t.bbox.x > 0.5);
  assert.equal(gone, undefined, 'maxMissed=0 ile kaybolan track kapanır');
  assert.equal(after3.ended.length, 1);
  assert.equal(tr.isVerificationReady(after3.tracks[0].trackId, 3), true, 'kalan track streak=3 hazır');
});

// v13: etiket oylaması — aynı nesne kareler arasında savrulsa bile çoğunluk etiketi sabitler
test('v13: etiket oylaması savrulmayı çoğunluğa sabitler', () => {
  const tr = new Tracker();
  const det = (label, score) => ({
    label, score, kind: 'detector',
    bbox: { x: 0.3, y: 0.2, w: 0.25, h: 0.5 },
  });
  tr.update([det('refrigerator', 0.55)]);          // kapı yanlışlıkla buzdolabı
  tr.update([det('surfboard', 0.5)]);              // sonraki kare sörf tahtası
  const t3 = tr.update([det('refrigerator', 0.6)]).tracks[0];
  assert.equal(t3.label, 'refrigerator', 'puan toplamında buzdolabı önde (1,15 > 0,5)');
  const t4 = tr.update([det('surfboard', 0.55)]).tracks[0];
  assert.equal(t4.label, 'refrigerator', 'ikişer oyunda toplam hâlâ buzdolabı lehine (1,15 > 1,05)');
  const t5 = tr.update([det('surfboard', 0.9)]).tracks[0];
  assert.equal(t5.label, 'surfboard', 'güçlü ardıl gözlemler etiketi çevirebilir (1,95 > 1,15)');
  assert.equal(t5.streak, 5, 'etiket değişse de track streak\'i sürer');
});

test('v13: güven EWMA ile yumuşar (tek karelik sıçrama tabanı aşmaz)', () => {
  const tr = new Tracker();
  const det = (score) => ({
    label: 'bottle', score, kind: 'detector',
    bbox: { x: 0.4, y: 0.4, w: 0.15, h: 0.3 },
  });
  tr.update([det(0.3)]);
  const t2 = tr.update([det(0.95)]).tracks[0];
  assert.ok(t2.score < 0.8, `yumuşatılmış güven tek seferde 0,95 olmamalı (gelen: ${t2.score})`);
  assert.ok(t2.score > 0.3, 'güven yeni gözleme doğru ilerlemeli');
});

test('classifier algılamaları tracker\'a konumla giremez', () => {
  const tr = new Tracker();
  const { tracks } = tr.update([{ label: 'kedi', score: 0.8, kind: 'classifier' }]);
  assert.equal(tracks.length, 0);
});
