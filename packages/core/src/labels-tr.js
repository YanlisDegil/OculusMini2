/**
 * @file COCO 80 sınıfı İngilizce etiketi -> Türkçe karşılık (Devre §081).
 * Sınıflandırma modeli çıktıları bu sözlükten geçmeden kullanıcıya duyurulmaz.
 */

export const COCO_LABELS_TR = Object.freeze({
  person: 'kişi', bicycle: 'bisiklet', car: 'araba', motorcycle: 'motosiklet',
  airplane: 'uçak', bus: 'otobüs', train: 'tren', truck: 'kamyon', boat: 'tekne',
  'traffic light': 'trafik ışığı', 'fire hydrant': 'yangın musluğu', 'stop sign': 'dur tabelası',
  'parking meter': 'otopark sayacı', bench: 'bank', bird: 'kuş', cat: 'kedi', dog: 'köpek',
  horse: 'at', sheep: 'koyun', cow: 'inek', elephant: 'fil', bear: 'ayı', zebra: 'zebra',
  giraffe: 'zürafa', backpack: 'sırt çantası', umbrella: 'şemsiye', handbag: 'el çantası',
  tie: 'kravat', suitcase: 'bavul', frisbee: 'frizbi', skis: 'kayak', snowboard: 'snowboard',
  'sports ball': 'spor topu', kite: 'uçurtma', 'baseball bat': 'beyzbol sopası',
  'baseball glove': 'beyzbol eldiveni', skateboard: 'kaykay', surfboard: 'sörf tahtası',
  'tennis racket': 'tenis raketi', bottle: 'şişe', 'wine glass': 'şarap kadehi',
  cup: 'bardak', fork: 'çatal', knife: 'bıçak', spoon: 'kaşık', bowl: 'kâse',
  banana: 'muz', apple: 'elma', sandwich: 'sandviç', orange: 'portakal',
  broccoli: 'brokoli', carrot: 'havuç', 'hot dog': 'sosisli sandviç',
  pizza: 'pizza', donut: 'donat', cake: 'kek', chair: 'sandalye', couch: 'kanepe',
  'potted plant': 'saksılı bitki', bed: 'yatak', 'dining table': 'yemek masası',
  toilet: 'tuvalet', tv: 'televizyon', laptop: 'dizüstü bilgisayar', mouse: 'fare',
  remote: 'kumanda', keyboard: 'klavye', 'cell phone': 'cep telefonu', microwave: 'mikrodalga',
  oven: 'fırın', toaster: 'ekmek kızartma makinesi', sink: 'lavabo', refrigerator: 'buzdolabı',
  book: 'kitap', clock: 'saat', vase: 'vazo', scissors: 'makas', 'teddy bear': 'oyuncak ayı',
  'hair drier': 'saç kurutma makinesi', toothbrush: 'diş fırçası',
});

export const COCO_LABELS_EN = Object.freeze(Object.keys(COCO_LABELS_TR));

/**
 * Günlük eşanlamlılar: kullanıcının söylediği sözcük, algılayıcının bildiği
 * kanonik etikete bağlanır. Anahtarlar `normalizeLabelTr` çıktısı biçimindedir.
 * COCO'da karşılığı olmayan nesneler (anahtar, gözlük, kalem...) buraya
 * eklenemez; uydurma sınıf üretilmez.
 */
export const LABEL_ALIASES_TR = Object.freeze({
  telefon: 'cep telefonu',
  'mobil telefon': 'cep telefonu',
  koltuk: 'kanepe',
  berjer: 'kanepe',
  'su bardagi': 'bardak',
  fincan: 'bardak',
  kupa: 'bardak',
  defter: 'kitap',
  dizustu: 'dizüstü bilgisayar',
  'pelus oyuncak': 'oyuncak ayı',
});

/** Türkçe küçük harf + aksan katlama: "ANAHTAR" / "anahtar" / "Anahtar" aynı anahtara iner. */
export function normalizeLabelTr(text) {
  if (typeof text !== 'string') return '';
  return text
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g')
    .replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u')
    .trim().replace(/\s+/g, ' ');
}

/** İngilizce COCO etiketini Türkçeye çevirir; bilinmeyen etiket olduğu gibi (küçük harf) döner. */
export function toTurkishLabel(enLabel) {
  if (typeof enLabel !== 'string') return '';
  return COCO_LABELS_TR[enLabel] || enLabel.toLocaleLowerCase('tr-TR');
}

/**
 * Kullanıcı sorgusunu (örn. "anahtar") bilinen etiketlerle karşılaştırır.
 * @returns {string|null} eşleşen Türkçe etiket veya null
 */
export function matchTurkishLabel(query, knownTrLabels = []) {
  const q = normalizeLabelTr(query);
  if (!q) return null;
  for (const label of knownTrLabels) {
    if (normalizeLabelTr(label) === q) return label;
  }
  // Eşanlamlı çözümlemesi: "telefon" → "cep telefonu" (yalnızca bilinen etikete)
  const aliasKeys = [q, ...Object.keys(LABEL_ALIASES_TR).filter((k) => q.startsWith(k) && q.length - k.length <= 3)];
  for (const key of aliasKeys) {
    const target = LABEL_ALIASES_TR[key];
    if (!target) continue;
    const hit = knownTrLabels.find((l) => normalizeLabelTr(l) === normalizeLabelTr(target));
    if (hit) return hit;
  }
  // Ek toleransı: "anahtarlar", "anahtarı" gibi. Ayrıca Türkçe yumuşamalar
  // (gözlük->gözlüğü, kitap->kitabı) nedeniyle ortak önek üzerinden eşler.
  for (const label of knownTrLabels) {
    const n = normalizeLabelTr(label);
    if (q.startsWith(n) && q.length - n.length <= 3) return label;
    let common = 0;
    while (common < q.length && common < n.length && q[common] === n[common]) common++;
    if (Math.abs(q.length - n.length) <= 3 && common >= Math.min(q.length, n.length) - 2 && common >= 3) {
      return label;
    }
  }
  return null;
}
