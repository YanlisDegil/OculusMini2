# ADR-0002 — Nesne algılayıcı: YOLO11n ONNX, yerel ve hash-doğrulamalı

- **Tarih:** 2026-12-31
- **Durum:** Kabul edildi (lisans etkisi ile)

## Bağlam

V1; COCO-SSD (detection, bbox'lı), MobileNet (classification, bbox'suz) ve face-api kullanıyordu. Sınıflandırmaya sahte bbox eklenmesi (OM-010) ve mesafe uydurma (OM-011) ana doğruluk hatalarıydı. Modeller CDN'den yükleniyor ve service worker kapsamı dışındaydı (OM-013).

## Karar

- Algılayıcı **YOLO11n ONNX** (`yolo11n.onnx`, 640 giriş, 80 COCO sınıfı, çıktı [1,84,8400]).
- Model ve onnxruntime-web dosyaları `scripts/fetch-models.mjs` ile **sabit SHA-256** doğrulamasıyla `apps/web/vendor/` altına indirilir; git'e model binary'si girmez, hash sabiti repodadır.
- Postprocess (letterbox geri çevirme + sınıf bazlı NMS) `packages/core/src/yolo-postprocess.js` içindedir ve sentetik fixture testleriyle pinlenir.
- Sınıflandırma modeli ürün davranışında kullanılmaz; kullanılsa bile bbox üretemez (`detection.js`).

## Lisans etkisi

YOLO11 ağırlıkları **AGPL-3.0**'dır (Ultralytics). Bu nedenle depo **AGPL-3.0-only** lisanslanmıştır. Face/tensorflow kısımları MIT/Apache-2.0 olup AGPL ile uyumludur. Model değişimi istenirse algılayıcı adaptörü değiştirilir; çekirdek etkilenmez.

## Sonuçlar

- Çevrimdışı ilk yükleme sonrası model PWA vendor önbelleğindedir; eksik model dürüstçe bildirilir.
- Bu geliştirme ortamında GitHub release indirme yolu sandbox proxy sınırı nedeniyle doğrulanamadı; hash sabiti GitHub API'sinden alındı ve fetch betiği diğer 10 dosyada (npm tarball'ları) uçtan uca çalıştırıldı. CI'da fetch adımı kanıtı tamamlar (§090).
