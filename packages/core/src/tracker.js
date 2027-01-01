/**
 * @file Çoklu-nesne takibi (Devre §073, §076; OM-009, OM-030).
 *
 * Her fiziksel nesne örneği kararlı bir `trackId` alır. Aynı sınıftan iki nesne
 * (örn. iki sandalye) ayrı track'ler olarak izlenir; streak (art arda görülme)
 * sınıf bazında değil track bazında tutulur ve kare başına en fazla bir kez artar.
 */
import { iou } from './yolo-postprocess.js';

let globalCounter = 0;

// Etiket oylaması penceresi: son N gözlemin puan-ağırlıklı çoğunluğu etiketi sabitler
// (aynı nesne kareden kareye "buzdolabı/sörf tahtası" arasında savrulsa bile).
const VOTE_WINDOW = 6;
// Güven yumuşatma: yeni gözlemin ağırlığı (kalanı geçmiş EWMA).
const SCORE_ALPHA = 0.45;
// Farklı etiketli algılamanın mevcut track'e bağlanabilmesi için gereken IoU.
const CROSS_LABEL_IOU = 0.45;

/** Puan-ağırlıklı çoğunluk etiketi; eşitlikte en son oyu veren kazanır. */
function majorityLabel(votes) {
  const sums = new Map();
  for (const v of votes) sums.set(v.label, (sums.get(v.label) || 0) + v.score);
  let best = null;
  let bestSum = -Infinity;
  for (const [label, sum] of sums) {
    if (sum > bestSum) { best = label; bestSum = sum; }
  }
  if (bestSum === Math.max(...sums.values())) {
    const tied = [...sums.entries()].filter(([, s]) => s === bestSum).map(([l]) => l);
    if (tied.length > 1) {
      for (let i = votes.length - 1; i >= 0; i--) {
        if (tied.includes(votes[i].label)) return votes[i].label;
      }
    }
  }
  return best;
}

function cloneTrack(t) {
  return {
    ...t,
    bbox: t.bbox ? { ...t.bbox } : t.bbox,
    votes: Array.isArray(t.votes) ? t.votes.map((v) => ({ ...v })) : t.votes,
  };
}

export class Tracker {
  /**
   * @param {{ iouThreshold?: number, maxMissed?: number }} [opts]
   */
  constructor(opts = {}) {
    this.iouThreshold = opts.iouThreshold ?? 0.3;
    this.maxMissed = opts.maxMissed ?? 5;
    this.tracks = new Map(); // trackId -> track
    this.counter = 0;
    this.frameSeq = 0;
  }

  reset() {
    this.tracks.clear();
    this.frameSeq = 0;
  }

  /** @returns {object[]} aktif track'ler (kopya) */
  active() {
    return [...this.tracks.values()].map(cloneTrack);
  }

  /**
   * @param {Array<{label:string, score:number, bbox?:object, kind?:string}>} detections
   *        yalnızca bbox'lı (detector/demo) algılamalar takip edilir; classifier girmemeli.
   * @returns {{ tracks: object[], ended: object[] }}
   */
  update(detections = []) {
    this.frameSeq += 1;
    const frameId = this.frameSeq;
    const dets = detections.filter((d) => d && d.kind !== 'classifier' && d.bbox);
    const existing = [...this.tracks.values()];

    // Aday eşleşmeleri IoU'ya göre azalan sırayla kur (açgözlü atama)
    const candidates = [];
    for (const track of existing) {
      for (let di = 0; di < dets.length; di++) {
        const det = dets[di];
        const overlap = iou(track.bbox, det.bbox);
        const sameLabel = track.label === det.label;
        if (overlap >= this.iouThreshold && (sameLabel || overlap >= CROSS_LABEL_IOU)) {
          candidates.push({ track, detIndex: di, overlap });
        }
      }
    }
    candidates.sort((a, b) => b.overlap - a.overlap);

    const usedTracks = new Set();
    const usedDets = new Set();
    for (const cand of candidates) {
      if (usedTracks.has(cand.track.trackId) || usedDets.has(cand.detIndex)) continue;
      usedTracks.add(cand.track.trackId);
      usedDets.add(cand.detIndex);
      const det = dets[cand.detIndex];
      // Etiket oylaması + güven yumuşatma (v13): tek karelik savrulma etiketi/güveni zıplatmaz
      cand.track.votes.push({ label: det.label, score: det.score });
      if (cand.track.votes.length > VOTE_WINDOW) {
        cand.track.votes.splice(0, cand.track.votes.length - VOTE_WINDOW);
      }
      cand.track.label = majorityLabel(cand.track.votes);
      cand.track.bbox = { ...det.bbox };
      cand.track.score = cand.track.score * (1 - SCORE_ALPHA) + det.score * SCORE_ALPHA;
      cand.track.lastSeenFrame = frameId;
      cand.track.hits += 1;
      cand.track.misses = 0;
      cand.track.streak += 1; // kare başına en fazla 1 (OM-030)
    }

    // Eşleşmeyen mevcut track'ler: kaçırma sayacı
    const ended = [];
    for (const track of existing) {
      if (usedTracks.has(track.trackId)) continue;
      track.misses += 1;
      track.streak = 0;
      if (track.misses > this.maxMissed) {
        this.tracks.delete(track.trackId);
        ended.push(cloneTrack(track));
      }
    }

    // Eşleşmeyen algılamalar: yeni track (aynı sınıftan ikinci nesne dahil)
    for (let di = 0; di < dets.length; di++) {
      if (usedDets.has(di)) continue;
      const det = dets[di];
      this.counter += 1;
      globalCounter += 1;
      const trackId = `trk-${this.counter}-${globalCounter}`;
      this.tracks.set(trackId, {
        trackId,
        label: det.label,
        votes: [{ label: det.label, score: det.score }],
        bbox: { ...det.bbox },
        score: det.score,
        kind: det.kind || 'detector',
        firstSeenFrame: frameId,
        lastSeenFrame: frameId,
        hits: 1,
        misses: 0,
        streak: 1,
      });
    }
    return { tracks: this.active(), ended };
  }

  /** Doğrulama tetiklenebilir mi? Karar track bazındadır, sınıf sayacına bakılmaz (OM-030). */
  isVerificationReady(trackId, requiredStreak = 3) {
    const t = this.tracks.get(trackId);
    return Boolean(t && t.streak >= requiredStreak && t.misses === 0);
  }
}
