#!/usr/bin/env node
/**
 * @file Sentetik benchmark (Devre §143-154).
 * DİKKAT: Bu ölçüm yalnızca bu makinedeki saf JS hesap yükünü gösterir;
 * gerçek cihaz benchmarkı (kamera, model çıkarımı, pil, ısı) yerine geçmez.
 * Cihaz ölçümü için docs/performance.md'deki prosedürü izleyin.
 */
import { Tracker } from '../packages/core/src/tracker.js';
import { yoloOutputToDetections } from '../packages/core/src/yolo-postprocess.js';
import { ScanLoop } from '../packages/core/src/scheduler.js';

const now = () => performance.now();
function bench(name, fn) {
  const t0 = now(); const r = fn(); const ms = now() - t0;
  console.log(`${name}: ${ms.toFixed(1)} ms`);
  return { name, ms: +ms.toFixed(1), result: r };
}

// 1) Tracker: 5 nesne x 600 kare, hafif hareket
const tracker = new Tracker();
bench('tracker 5 nesne x 600 kare', () => {
  for (let f = 0; f < 600; f++) {
    const dets = Array.from({ length: 5 }, (_, i) => ({
      label: 'chair', score: 0.9, kind: 'detector',
      bbox: { x: 0.05 + i * 0.17, y: 0.3 + Math.sin(f / 30 + i) * 0.01, w: 0.12, h: 0.25 },
    }));
    tracker.update(dets);
  }
  return tracker.active().length;
});

// 2) YOLO postprocess: [1,84,8400] sentetik çıktı
const N = 8400;
const data = new Float32Array(84 * N);
for (let i = 0; i < N; i++) { data[i] = 320; data[N + i] = 320; data[2 * N + i] = 80; data[3 * N + i] = 80; }
data[4 * N + 10] = 0.9; // tek aday
bench('yolo postprocess [84x8400] (1 aday)', () => {
  return yoloOutputToDetections(data, { dims: [1, 84, N], srcW: 1280, srcH: 720 }).length;
});

// 3) Scheduler: 120ms boyunca 15ms iş / 25ms hedef aralık
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const loop = new ScanLoop({ intervalMs: 25, work: async () => { await sleep(15); } });
loop.start();
await sleep(500);
loop.stop();
const s = loop.stats();
console.log(`scheduler: completed=${s.completed} fps=${s.measuredFps} p50=${s.p50Ms}ms p95=${s.p95Ms}ms skipped=${s.skippedSlots} maxConcurrent=${s.maxConcurrent}`);
console.log('\nNot: Yukarıdakiler bu makinenin sentetik ölçümleridir; telefon/kolye cihaz değerleri değildir (§154 dürüst raporlama).');
