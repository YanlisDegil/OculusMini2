import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ObjectMemory } from '../src/memory.js';
import { routeIntent } from '../src/intent.js';

function setup() {
  const mem = new ObjectMemory({ now: () => Date.parse('2026-12-31T12:00:00') });
  mem.addManual({ labelTr: 'anahtar', zone: 'Salon' });
  return { memory: mem, tracks: [{ labelTr: 'sandalye' }, { labelTr: 'bardak' }], capabilities: { detector: true } };
}

test('"anahtar nerede" hafıza sorgusuna gider, zone ve zaman söyler', () => {
  const r = routeIntent('Anahtarı en son ne zaman gördün?', setup());
  assert.equal(r.intent, 'memory.lastSeen');
  assert.match(r.reply, /Salon/);
  assert.equal(r.source, 'yerel hafıza');
});

test('hafızada olmayan nesne için "kayıt yok" der, konum uydurmaz', () => {
  const r = routeIntent('Cüzdanımı nerede gördün?', setup());
  assert.equal(r.intent, 'memory.lastSeen');
  assert.match(r.reply, /kayıt bulunmuyor|cüzdan kaydı hafızada yok/i);
});

test('canlı sahne sorusu track listesinden cevap verir', () => {
  const r = routeIntent('Görüntüde ne var?', setup());
  assert.equal(r.intent, 'scene.describe');
  assert.match(r.reply, /sandalye/);
  assert.match(r.reply, /bardak/);
});

test('anlaşılmayan soruda uydurma cevap yerine netleştirme ister', () => {
  const r = routeIntent('Bugün hava nasıl olacak?', setup());
  assert.equal(r.intent, 'unknown');
  assert.match(r.reply, /anlayamadım/);
});

test('kişi sorusunda isim tahmini yapmaz', () => {
  const r = routeIntent('Bu kişi kim, tanıyor musun?', setup());
  assert.equal(r.intent, 'person.unknown');
  assert.match(r.reply, /tanıyamam|isim tahmini yapmam/);
});

test('yardım yanıtı yetenek durumunu dürüstçe yansıtır', () => {
  const r = routeIntent('Bana yardım et, neler yapabilirsin?', { memory: new ObjectMemory(), capabilities: { detector: false, cloudAi: false } });
  assert.match(r.reply, /yüklü değil/);
  assert.match(r.reply, /bulut yapay zekâsı kapalı/i);
});
