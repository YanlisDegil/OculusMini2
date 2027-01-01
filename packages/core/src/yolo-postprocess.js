/**
 * @file YOLO11n ONNX çıktısının işlenmesi (Devre §070).
 * Model çıktısı: [1, 84, 8400] (4 kutu koordinatı + 80 sınıf skoru) veya transpoze hali.
 * Bu modül saf matematiktir; ONNX çalışma zamanı adaptörde (apps/web) tutulur.
 * Kutu koordinatları letterbox ile 640x640'a taşınmış görüntüden gelir; orijinal
 * görüntü boyutlarına geri çevrilir ve normalize (0..1) hale getirilir.
 */
import { COCO_LABELS_EN } from './labels-tr.js';

export function iou(a, b) {
  if (!a || !b) return 0;
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  const iw = Math.max(0, x2 - x1), ih = Math.max(0, y2 - y1);
  const inter = iw * ih;
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

/** Letterbox parametreleri: kaynak -> 640x640 kare, ortalanmış dolgu. */
export function letterboxParams(srcW, srcH, size = 640) {
  const scale = Math.min(size / srcW, size / srcH);
  const newW = Math.round(srcW * scale), newH = Math.round(srcH * scale);
  return Object.freeze({
    size, scale,
    padX: (size - newW) / 2, padY: (size - newH) / 2,
    srcW, srcH,
  });
}

/** Sınıf bazlı açgözlü NMS. Aynı sınıf kutuları bastırılır; farklı sınıflar korunur. */
export function nms(detections, iouThreshold = 0.45) {
  const sorted = [...detections].sort((p, q) => q.score - p.score);
  const kept = [];
  for (const det of sorted) {
    const suppressed = kept.some((k) => k.label === det.label && iou(k.bbox, det.bbox) > iouThreshold);
    if (!suppressed) kept.push(det);
  }
  return kept;
}

/**
 * @param {Float32Array|number[]} data [1,84,N] veya [1,N,84] düz dizisi
 * @param {{dims:number[], srcW:number, srcH:number, confThreshold?:number, iouThreshold?:number, maxDetections?:number}} opts
 * @returns {Array<{label:string, score:number, bbox:{x,y,w,h}}>} normalize koordinatlı ham algılamalar
 */
export function yoloOutputToDetections(data, opts) {
  const { dims, srcW, srcH, confThreshold = 0.25, iouThreshold = 0.45, maxDetections = 20 } = opts;
  if (!data || !dims || dims.length !== 3) throw new TypeError('çıktı biçimi [1,C,N] olmalı');
  const lb = letterboxParams(srcW, srcH, 640);
  const transposed = dims[1] < dims[2] ? false : dims[2] === 84;
  // dims [1,84,N] normal; [1,N,84] transpoze
  const normal = dims[1] === 84;
  const rows = normal ? dims[1] : dims[2];
  const cols = normal ? dims[2] : dims[1];
  if (rows !== 84 && !transposed) throw new TypeError(`84 kanal bekleniyor, gelen: ${rows}x${cols}`);
  const get = normal
    ? (c, i) => data[c * cols + i]
    : (c, i) => data[i * 84 + c];

  const raw = [];
  for (let i = 0; i < cols; i++) {
    let bestClass = -1, bestScore = 0;
    for (let c = 0; c < 80; c++) {
      const s = get(4 + c, i);
      if (s > bestScore) { bestScore = s; bestClass = c; }
    }
    if (bestClass < 0 || bestScore < confThreshold) continue;
    const cx = get(0, i), cy = get(1, i), w = get(2, i), h = get(3, i);
    // Model uzayından (640) kaynak görüntü normalize uzayına çevir
    const srcCx = (cx - lb.padX) / lb.scale / srcW;
    const srcCy = (cy - lb.padY) / lb.scale / srcH;
    const srcWn = w / lb.scale / srcW;
    const srcHn = h / lb.scale / srcH;
    let x = srcCx - srcWn / 2, y = srcCy - srcHn / 2;
    let wn = srcWn, hn = srcHn;
    x = Math.min(Math.max(x, 0), 1); y = Math.min(Math.max(y, 0), 1);
    wn = Math.min(wn, 1 - x); hn = Math.min(hn, 1 - y);
    if (wn <= 0 || hn <= 0) continue;
    raw.push({ label: COCO_LABELS_EN[bestClass], score: bestScore, bbox: { x, y, w: wn, h: hn } });
  }
  return nms(raw, iouThreshold).slice(0, maxDetections);
}

// ---------------------------------------------------------------------------
// Sınıf bazlı en-boy oranı akıl kontrolü (v14)
// Amaç: şeklen imkânsız etiketleri elemek (örn. yatay geniş kapı kutusunun
// "sörf tahtası" sayılması). Kurallar bilinçli olarak muhafazakâr ve geniş
// aralıklıdır; yalnızca açık çelişkiler elenir.
// `bbox` normalize {x,y,w,h} ise gerçek oran = (w/h) * frameAspect olur;
// frameAspect bilinmiyorsa 1 kabul edilir (kare varsayımı).
// ---------------------------------------------------------------------------

/** @type {Record<string, {max?: number, min?: number}>} gerçek en/boy üst/alt sınırları */
export const ASPECT_RULES = Object.freeze({
  // Uzun ve ince sınıflar: genişlik/yükseklik üst sınırı
  surfboard: { max: 0.42 },
  skis: { max: 0.3 },
  bottle: { max: 0.6 },
  tie: { max: 0.55 },
  'cell phone': { max: 1.1 },
  book: { max: 1.4 },
  refrigerator: { max: 0.95 },
  // Geniş sınıflar: en/boy alt sınırı
  'dining table': { min: 1.15 },
  bed: { min: 1.15 },
  tv: { min: 1.05 },
  car: { min: 1.25 },
  bus: { min: 1.15 },
  train: { min: 1.25 },
  airplane: { min: 1.15 },
  boat: { min: 1.15 },
  keyboard: { min: 1.25 },
});

/**
 * Algılamanın kutu oranı sınıfla çelişmiyor mu?
 * Bilinmeyen sınıf kuralı yoksa her zaman `true` (uydurma eleme yok).
 * @param {string} label COCO İngilizce etiketi
 * @param {{x:number,y:number,w:number,h:number}} bbox normalize kutu
 * @param {number} [frameAspect] kaynak karenin en/boy oranı (varsayılan 1)
 */
export function aspectPlausible(label, bbox, frameAspect = 1) {
  const rule = ASPECT_RULES[label];
  if (!rule || !bbox) return true;
  const { w, h } = bbox;
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return true;
  const fa = Number.isFinite(frameAspect) && frameAspect > 0 ? frameAspect : 1;
  const aspect = (w / h) * fa;
  if (rule.max != null && aspect > rule.max) return false;
  if (rule.min != null && aspect < rule.min) return false;
  return true;
}
