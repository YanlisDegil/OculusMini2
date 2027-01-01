import { test } from 'node:test';
import assert from 'node:assert/strict';
import { yoloOutputToDetections, nms, letterboxParams, iou, aspectPlausible } from '../src/yolo-postprocess.js';

test('letterbox: en-boy oranı korunur, kareye ortalanır', () => {
  const lb = letterboxParams(1280, 720);
  assert.equal(lb.scale, 0.5);
  assert.equal(lb.padY, 140);
  assert.equal(lb.padX, 0);
});

test('iou temel değerler', () => {
  assert.equal(iou({ x: 0, y: 0, w: 0.5, h: 0.5 }, { x: 0.5, y: 0, w: 0.5, h: 0.5 }), 0);
  assert.ok(Math.abs(iou({ x: 0, y: 0, w: 0.5, h: 0.5 }, { x: 0, y: 0, w: 0.5, h: 0.5 }) - 1) < 1e-9);
});

test('nms: aynı sınıf çakışan kutu bastırılır, farklı sınıf korunur', () => {
  const a = { label: 'chair', score: 0.9, bbox: { x: 0.1, y: 0.1, w: 0.3, h: 0.3 } };
  const b = { label: 'chair', score: 0.8, bbox: { x: 0.12, y: 0.12, w: 0.3, h: 0.3 } };
  const c = { label: 'cup', score: 0.7, bbox: { x: 0.12, y: 0.12, w: 0.3, h: 0.3 } };
  const kept = nms([a, b, c], 0.45);
  assert.equal(kept.length, 2);
  assert.ok(kept.includes(a) && kept.includes(c));
});

test('yolo çıktısı [1,84,N]: en yüksek sınıf seçilir, normalize bbox döner', () => {
  const N = 4, C = 84;
  const data = new Float32Array(C * N);
  const set = (c, i, v) => { data[c * N + i] = v; };
  // 0. aday: merkez (320,320) 128x128, sınıf 0 (person) 0.9
  set(0, 0, 320); set(1, 0, 320); set(2, 0, 128); set(3, 0, 128); set(4 + 0, 0, 0.9);
  // 1. aday: düşük skor elenir
  set(0, 1, 100); set(1, 1, 100); set(2, 1, 50); set(3, 1, 50); set(4 + 1, 1, 0.2);
  // 2. aday: sınıf 41 (cup=41? COCO sırası: cup index 41) 0.8, sağ üst
  set(0, 2, 512); set(1, 2, 160); set(2, 2, 64); set(3, 2, 64); set(4 + 41, 2, 0.8);
  // 3. aday: aynı kişi düşük skorlu kopya -> NMS bastırmalı
  set(0, 3, 324); set(1, 3, 318); set(2, 3, 128); set(3, 3, 128); set(4 + 0, 3, 0.75);

  const dets = yoloOutputToDetections(data, { dims: [1, 84, N], srcW: 640, srcH: 640, confThreshold: 0.45 });
  assert.equal(dets.length, 2);
  const person = dets.find((d) => d.label === 'person');
  assert.ok(person, 'person bulunmalı');
  assert.ok(Math.abs(person.bbox.x - 0.4) < 1e-6, `x=${person.bbox.x}`);
  assert.ok(Math.abs(person.bbox.w - 0.2) < 1e-6);
});

test('yolo çıktısı transpoze [1,N,84] de işlenir', () => {
  const N = 2, C = 84;
  const data = new Float32Array(N * C);
  const set = (i, c, v) => { data[i * C + c] = v; };
  set(0, 0, 320); set(0, 1, 320); set(0, 2, 200); set(0, 3, 200); set(0, 4 + 56, 0.88); // chair=56
  const dets = yoloOutputToDetections(data, { dims: [1, 2, 84], srcW: 640, srcH: 640 });
  assert.equal(dets.length, 1);
  assert.equal(dets[0].label, 'chair');
});

// v14: en-boy oranı akıl kontrolü (saha: kapı → "sörf tahtası" yanlış etiketini eler)
test('v14: en-boy oranı imkânsız etiketi eler, makul olanı bırakır', () => {
  const doorBox = { x: 0.3, y: 0.05, w: 0.2, h: 0.6 }; // gerçek oran ~0,33 (karede)
  assert.equal(aspectPlausible('surfboard', doorBox, 1), true, 'ince uzun kutu sörf tahtası olabilir');
  const wideBox = { x: 0.2, y: 0.3, w: 0.55, h: 0.35 }; // oran ~1,57
  assert.equal(aspectPlausible('surfboard', wideBox, 1), false, 'geniş kutu sörf tahtası olamaz');
  assert.equal(aspectPlausible('dining table', wideBox, 1), true, 'geniş kutu masa olabilir');
  assert.equal(aspectPlausible('dining table', doorBox, 1), false, 'uzun ince kutu masa olamaz');
  assert.equal(aspectPlausible('person', wideBox, 1), true, 'kuralı olmayan sınıf elenmez');
  // 16:9 karede normalize oran gerçek oranın ~(9/16)'sı görünür; frameAspect düzeltiyor
  assert.equal(aspectPlausible('surfboard', { x: 0.4, y: 0.2, w: 0.12, h: 0.5 }, 16 / 9), false,
    '16:9 düzeltmesiyle oran 0,43 > 0,42 sınırı → elenir');
});
