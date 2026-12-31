/**
 * @file Türkçe niyet yönlendirici (Devre §097, §102).
 * Anlaşılmayan soruda uydurma cevap verilmez; clarifying soru sorulur.
 * Yanıt kaynağı (yerel algılama / hafıza / bilgi) her zaman işaretlenir.
 */
import { matchTurkishLabel, normalizeLabelTr, COCO_LABELS_TR } from './labels-tr.js';
import { formatLastSeen } from './memory.js';
import { formatSceneSummary } from './detection.js';

const STOPWORDS = new Set(['ne', 'nere', 'nerede', 'gordun', 'gorur', 'mu', 'mü', 'mi', 'mı',
  'benim', 'ben)', 'en', 'son', 'kez', 'ne', 'var', 'miydi', 'bulur', 'musun', 'misin',
  'kac', 'tane', 'gorunuyor', 'gorunuyordu', 'bana', 'soyle', 'lutfen']);

/** Soru metninden nesne adayı sözcükleri kabaca ayıklar. */
function candidateWords(text) {
  return normalizeLabelTr(text)
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

/**
 * @param {string} text kullanıcı sorusu
 * @param {{ memory?: object, tracks?: Array<{labelTr:string, bbox?:object}>, capabilities?: object }} ctx
 * @returns {{ intent: string, source: string, reply: string, data?: object }}
 */
export function routeIntent(text, ctx = {}) {
  const t = normalizeLabelTr(text || '');
  const memory = ctx.memory || null;
  const knownLabels = memory ? memory.knownLabels() : [];
  const allLabels = [...new Set([...knownLabels, ...Object.values(COCO_LABELS_TR)])];
  const words = candidateWords(text || '');

  const findLabel = () => {
    for (const w of words) {
      const m = matchTurkishLabel(w, allLabels);
      if (m) return m;
    }
    // İki sözcüklü etiketler ("cep telefonu", "yemek masası")
    const joined = words.join(' ');
    for (const label of allLabels) {
      if (joined.includes(normalizeLabelTr(label))) return label;
    }
    return null;
  };

  // 1) Son görülme sorusu
  if (/(nere|gordun|goruldu|en son|kayip|bulur)/.test(t) && memory) {
    // Bilinen etikette eşleşme yoksa ilk aday sözcüğü kullan: "kayıt yok" demek,
    // soruyu yanıtsız bırakmaktan dürüsttür (§102).
    const label = findLabel() || words[0] || null;
    if (label) {
      const entry = memory.lastSeen(label);
      if (entry) {
        return { intent: 'memory.lastSeen', source: 'yerel hafıza', reply: formatLastSeen(entry), data: { entry } };
      }
      return {
        intent: 'memory.lastSeen', source: 'yerel hafıza',
        reply: `${label} kaydı hafızada yok. Bu oturumda kamera görüntüsünde gördüğüm bir kayıt bulunmuyor.`,
        data: { entry: null },
      };
    }
  }

  // 2) Canlı sahne sorusu
  if (/(ne var|cevremde|goruntude|onumde|gorunuyor|kac tane)/.test(t)) {
    const tracks = ctx.tracks || [];
    return {
      intent: 'scene.describe', source: 'yerel algılama',
      reply: formatSceneSummary(tracks), data: { tracks },
    };
  }

  // 3) Yardım / yetenek sorusu (dürüst yetenek listesi)
  if (/(yardim|nasil calisir|neler yapabilirsin)/.test(t)) {
    const caps = ctx.capabilities || {};
    const lines = [
      'Şunları yapabilirim:',
      '- Kamera görüntüsündeki nesneleri sayıp konumunu (görüntü içinde) söyleyebilirim.',
      '- Bir nesneyi en son ne zaman gördüğümü hafızadan söyleyebilirim.',
    ];
    if (!caps.detector) lines.push('- Nesne algılama modeli şu an yüklü değil; bu nedenle canlı sahne sorularına cevap veremem.');
    if (!caps.cloudAi) lines.push('- Bulut yapay zekâsı kapalı; kareler cihazdan dışarı gönderilmiyor.');
    lines.push('Kişileri yalnızca önceden izin vererek eklediyseniz tanıyabilirim; tanımadığım kişiye isim söylemem.');
    return { intent: 'help', source: 'yerel bilgi', reply: lines.join('\n') };
  }

  // 4) Kişi sorusu: tanımadığını uydurmaz
  if (/(\bkim\b|taniyor musun|bu kisi)/.test(t)) {
    return {
      intent: 'person.unknown', source: 'yerel bilgi',
      reply: 'Kişi tanıma varsayılan olarak kapalıdır. İzin vererek eklediğiniz kayıtlı kişiler dışında kimseyi tanıyamam ve isim tahmini yapmam.',
    };
  }

  // 5) Anlaşılmadı: uydurma yok, netleştirme sor
  return {
    intent: 'unknown', source: 'yerel bilgi',
    reply: 'Sorunuzu tam anlayamadım. Örneğin "Anahtarı en son ne zaman gördün?" veya "Görüntüde ne var?" diye sorabilirsiniz.',
  };
}
