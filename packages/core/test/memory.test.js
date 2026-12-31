import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ObjectMemory, formatLastSeen, relativeTimeTr } from '../src/memory.js';

// OM-026: "son görüldü" gerçek konum uydurmamalı; zone yoksa açıkça söylenmeli
test('OM-026: zone yoksa cümle oda uydurmaz, "kayıtlı değil" der', () => {
  const now = Date.parse('2026-12-31T12:00:00');
  const mem = new ObjectMemory({ now: () => now });
  mem.observe({ trackId: 'trk-1', labelTr: 'anahtar', source: 'kamera' });
  const entry = mem.lastSeen('anahtar');
  const sentence = formatLastSeen(entry, now);
  assert.match(sentence, /kamera görüntüsünde/);
  assert.match(sentence, /oda bilgisi kayıtlı değil/);
  assert.doesNotMatch(sentence, /salon|mutfak|odada/i);
});

test('zone kayıtlıysa cümle zone söyler ama "şu anda orada" demez', () => {
  const now = Date.parse('2026-12-31T12:00:00');
  const mem = new ObjectMemory({ now: () => now });
  mem.addManual({ labelTr: 'anahtar', zone: 'Salon' });
  const sentence = formatLastSeen(mem.lastSeen('anahtar'), now);
  assert.match(sentence, /Salon/);
  assert.match(sentence, /şu anda orada olduğu anlamına gelmez/);
});

test('aynı track tekrarları tek kayda iner (duplicate yok)', () => {
  let now = 1000000;
  const mem = new ObjectMemory({ now: () => now });
  mem.observe({ trackId: 'trk-9', labelTr: 'bardak' });
  now += 1000;
  mem.observe({ trackId: 'trk-9', labelTr: 'bardak' });
  now += 1000;
  const e = mem.observe({ trackId: 'trk-9', labelTr: 'bardak' });
  assert.equal(mem.list().length, 1);
  assert.equal(e.observations, 3);
  assert.equal(e.firstSeen, 1000000);
});

test('retention: süresi dolan kayıt düşer; kapasite aşımı en eskiyi atar', () => {
  let now = 0;
  const mem = new ObjectMemory({ now: () => now, retentionDays: 1, maxRecords: 3 });
  mem.addManual({ labelTr: 'a' });
  now = 2 * 86400000; // 2 gün sonra
  assert.equal(mem.list().length, 0, 'süresi dolan kayıt listelenmemeli');
  mem.addManual({ labelTr: 'a' }); mem.addManual({ labelTr: 'b' });
  mem.addManual({ labelTr: 'c' }); mem.addManual({ labelTr: 'd' });
  assert.equal(mem.list().length, 3);
  assert.equal(mem.lastSeen('a'), null, 'en eski kayıt kapasite politikasıyla düşmeli');
});

test('Türkçe etiket eşleşmesi büyük/küçük harf ve noktalı-noktasız harf duyarsız', () => {
  const mem = new ObjectMemory({ now: () => Date.now() });
  mem.addManual({ labelTr: 'Anahtar' });
  assert.ok(mem.lastSeen('ANAHTAR'));
  assert.ok(mem.lastSeen('anahtar'));
});

test('relativeTimeTr Türkçe ifadeler üretir', () => {
  const now = Date.parse('2026-12-31T12:00:00');
  assert.equal(relativeTimeTr(now - 30000, now), 'az önce');
  assert.equal(relativeTimeTr(now - 5 * 60000, now), '5 dakika önce');
  assert.equal(relativeTimeTr(now - 86400000, now), 'dün');
});

test('export/import JSON döngüsü şema 1 ile çalışır, bozuk şema reddedilir', () => {
  const mem = new ObjectMemory({ now: () => 5000 });
  mem.addManual({ labelTr: 'gözlük', zone: 'Çalışma odası' });
  const json = mem.exportJSON();
  const mem2 = new ObjectMemory({ now: () => 6000 });
  assert.equal(mem2.importJSON(json), 1);
  assert.equal(mem2.lastSeen('gözlük').zone, 'Çalışma odası');
  assert.throws(() => mem2.importJSON('{"schema":99,"entries":[]}'), /schema 1/);
});
