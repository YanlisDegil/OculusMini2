# Açık Kelime Hazinesi (Open-Vocab) Değerlendirmesi

Durum: **değerlendirildi, henüz uygulanmadı** (katman v3). COCO-dışı nesneler
(anahtar, gözlük, kalem, cüzdan...) için metinle sorgulanabilen algılayıcılar
incelendi; uygulama öncesi sandbox dışı doğrulama (ağırlık indirme + cihaz
benchmark) gerektiği için bu turda koda bağlanmadı.

## Adaylar

| Model | Biçim | Boyut (yaklaşık) | Notlar |
|---|---|---|---|
| YOLO-World v2 (s/m) | ONNX + ORT Web | ~15–45 MB | Metin istemleriyle çalışır; mobil tarayıcıda hız riskli |
| OWLv2 (Google) | transformers.js / ONNX | ~150 MB+ | Tarayıcı için ağır; ilk indirme uzun |
| Grounding DINO | ONNX | ~600 MB+ | Uygun değil (cihaz içi yardımcı için fazla büyük) |

## Uygulama ölçütleri (sırayla)

1. Ağırlık `scripts/fetch-models.mjs`'e **pinli SHA-256** ile eklenir; CI
   indirme + hash doğrulaması yeşil olmadan kod bağlanmaz.
2. Adapter (`apps/web/src/adapters.js`) içine `OpenVocabDetector` —
   yoksa `ModelMissingError` ile dürüst durum; V1/yerel YOLO akışı bozulmaz.
3. Türkçe istem listesi: kullanıcı sözcükleri `labels-tr.js` eşanlamlılarıyla
   İngilizce istemlere çevrilir; sonuç etiketi kullanıcı sözcüğüyle söylenir.
4. Kabul ölçütü: orta seviye telefonda ≥2 kare/sn ölçülen hız ve 20 MB altı
   ilk indirme (sonrası önbellek). Ölçülemeyen hız "gerçek zamanlı" diye
   sunulmaz.

## Ara çözüm (uygulamada)

COCO 80 sınıf + MobileNet 1000 sınıf kutusuz etiketi + eşanlamlı sözlük
şu an çalışıyor; açık kelime hazinesi bunların üstüne yalnızca eksik
sınıflar için eklenmeli.

## npm yoklaması (31 Ara 2026)

`registry.npmjs.org` araması (`yolo-world`, `yolov8-world`, `yolo11`):
doğrulanabilir tek-dosya ONNX ağırlığı taşıyan web paketi bulunamadı.
Listelenen adaylar RKNN (gömülü) ya da uygulama/çalışma zamanı paketleri.
Bu yüzden pinli ağırlık yolu, GitHub release indirmesinin CI'da
denenmesiyle açılacak; o zamana dek sınıf uydurma yapılmaz.
