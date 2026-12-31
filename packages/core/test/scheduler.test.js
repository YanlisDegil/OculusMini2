import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ScanLoop } from '../src/scheduler.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// OM-008: 500ms setInterval üst üste binmeyi engellemezdi; backpressure engeller
test('OM-008: yavaş iş üst üste binmez, eşzamanlılık 1 ile sınırlı', async () => {
  let concurrent = 0, maxSeen = 0;
  const loop = new ScanLoop({
    intervalMs: 20,
    work: async () => {
      concurrent += 1;
      maxSeen = Math.max(maxSeen, concurrent);
      await sleep(45); // aralıktan uzun sürer
      concurrent -= 1;
    },
  });
  loop.start();
  await sleep(320);
  loop.stop();
  const s = loop.stats();
  assert.equal(maxSeen, 1, 'işler üst üste binmemeli');
  assert.equal(s.maxConcurrent, 1);
  // 320ms / (45ms iş) ~ en fazla ~7 tamamlanır; interval tabanlı olsaydı ~16 çağrı atlanırdı
  assert.ok(s.completed >= 3 && s.completed <= 8, `completed=${s.completed}`);
  assert.ok(s.skippedSlots >= 1, 'aralığı aşan işte atlanan slot sayılmalı');
});

test('hızlı işte bile yinelenen taramalar hedef aralığı aşmaz', async () => {
  let runs = 0;
  const loop = new ScanLoop({ intervalMs: 25, work: async () => { runs += 1; await sleep(2); } });
  loop.start();
  await sleep(210);
  loop.stop();
  const s = loop.stats();
  assert.ok(runs >= 5 && runs <= 10, `runs=${runs}`);
  assert.ok(s.measuredFps > 0 && s.measuredFps < 50, `fps=${s.measuredFps}`);
  assert.ok(s.p50Ms >= 0 && s.p95Ms >= s.p50Ms);
});
