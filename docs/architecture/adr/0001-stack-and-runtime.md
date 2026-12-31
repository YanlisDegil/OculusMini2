# ADR-0001 — Uygulama yığını: sıfır-bağımlılık Node + tarayıcı ESM

- **Tarih:** 2026-12-31
- **Durum:** Kabul edildi

## Bağlam

V1'de iki ayrışmış istemci (docs + mobile_app) ve APK'ya dahil olmayan Python sunucu vardı (§006, OM-020/027). V2 tek ürün davranışı, tek domain çekirdeği ve tek API sözleşmesi gerektirir.

## Karar

- Ortak çekirdek `packages/core` saf ES modülüdür (tarayıcı + Node'da aynı kod).
- Web uygulaması derlemesiz ESM + importmap kullanır; model/çalışma zamanı dosyaları `vendor/` altına sabit hash ile indirilir.
- API, Node 22 standart kitaplıklarıyla yazıldı (`node:http`, `node:sqlite`, `node:crypto`); harici npm bağımlılığı yoktur.
- Android, aynı web paketini Capacitor ile sarar.

## Alternatifler ve neden seçilmedi

- **React/Vite + TypeScript:** Daha olgun ekosistem; ancak bu seferde derleme adımı, kilit dosyası bakımı ve model paketleme karmaşıklığı artardı. Çekirdek zaten modüler olduğundan ileride TypeScript'e geçiş mümkündür (geri dönüş maliyeti: orta).
- **Python API'yi koruma:** V1'in iki istemcili ayrışmasını sürdürür; OM-006/007 düzeltmeleri Python'da da mümkündü ancak tek dil çekirdeği bu sürümde daha tutarlı bulundu.

## Sonuçlar

- `npm test` kurulum gerektirmeden çalışır; CI hızlıdır.
- `node:sqlite` deneysel işaretlidir (Node 22 ExperimentalWarning) — sürüm sabitlemesi gerekir.
