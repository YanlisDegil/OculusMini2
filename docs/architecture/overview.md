# V2 Mimari Genel Bakış (§118-126)

```
apps/web/            PWA istemcisi (tek UI; Android de bunu paketler)
apps/android/        Capacitor yapılandırması (paket içeriği README'de)
packages/core/       Ortak domain: detection, tracker, scheduler, memory,
                     intent, face, consent, pairing, cloudgate, crypto,
                     config, errors, labels, redact, rate-limit
services/api/        Yerel API (Node http, SQLite) /v1/*
firmware/esp32/      ESP32 BLE firmware TASLAK (derlenmedi)
hardware/            dimensions.json (tek ölçü kaynağı), case.scad, BOM, pinout
scripts/             fetch-models, check-secrets, check-dims, benchmark, dev
docs/                PRD, ADR, güvenlik, model kartları, raporlar
```

## Akış

1. **Kaynak adaptörü** (yerel kamera / IP / WebRTC köprüsü / simülasyon) bir kare sağlar.
2. **Algılayıcı adaptörü** (YOLO11n yerel model veya simülasyon) `packages/core` biçiminde algılama üretir.
3. **Tracker** her nesneye kalıcı `trackId` verir; **ScanLoop** backpressure ile çalışır ve gerçek hızı ölçer.
4. **Memory** doğrulanmış track'leri (streak ≥ 3, track başına bir kez) kaydeder.
5. **Intent** Türkçe soruları yerel algılama/hafıza/yardım olarak yönlendirir.
6. **Cloudgate** kare gönderimini yalnızca açık izin + açık kullanıcı eylemiyle açar;
   VLM önerisi track+frame'e bağlı "ikinci görüş" olarak uygulanır.

## API sözleşmesi özeti (/v1)

| Uç | Yöntem | Açıklama |
|---|---|---|
| `/v1/health` | GET | Kimlik doğrulamasız sağlık |
| `/v1/status` | GET | Sürüm + yetenekler (token) |
| `/v1/pairing/tickets` | POST | Tek kullanımlık köprü bileti üret |
| `/v1/pairing/verify` | POST | Bileti tüket, köprü oturumu al |
| `/v1/bridge/:room/messages` | GET/POST | Sinyalizasyon (oturum tokenı) |
| `/v1/memory`, `/v1/memory/search`, `/v1/memory/:id` | GET/POST/DELETE | Nesne hafızası |
| `/v1/scans`, `/v1/scans/:id` | POST/GET | Doğrulanmış tarama kaydı |
| `/v1/consents`, `/v1/consents/:id` | GET/POST/DELETE | İzin kayıtları (iptal profili siler) |
| `/v1/people`, `/v1/people/match`, `/v1/people/:id` | GET/POST/DELETE | Şifreli izinli kişiler |
| `/v1/assistant/ask` | POST | Yerel hafızaya dayalı yanıt |
| `/v1/settings` | GET/PUT | Doğrulanmış yapılandırma (gizlisiz) |
| `/v1/cloud/analyze` | POST | Kapılı bulut incelemesi (sunucu anahtarı) |

Hata biçimi: `{ error: { code, userMessageKey, userMessage (tr), retryable, traceId, safeDetails? } }` (§126).

## Bağımlılık yönü

`apps/web → packages/core ← services/api` ; `firmware` bağımsızdır (protokol `ble_protocol.h` + ADR-0006).
UI iş kuralı taşımaz; kurallar çekirdekte tek kopyadır ve birim testlidir.
