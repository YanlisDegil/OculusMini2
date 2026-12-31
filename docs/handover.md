# Devir Notu — V1'den V2'ye (§001 ilk teslim)

- **Denetim tarihi:** 31 Aralık 2026
- **V1 referans:** `cengizcaglar973-sys/Oculus-Mini` @ `23d6636282c20ddc52fc52f88af9c1bd09602041` (salt okunur; bu oturumda yalnızca klonlanıp okundu, yazılmadı)
- **V2 depo:** `YanlisDegil/OculusMini2` (bu depo)

## V1/V2 ayrımı

V1: tarayıcı istemcisi (`docs/`, 1294 satır app.js) + Python/SQLite sunucusu ve ayrı
mobil istemci (`mobile_app/`, 855+657 satır) + CAD kasası + 2 workflow. İki istemcinin
davranışı ayrışmıştı; APK yalnızca docs kopyasını paketliyor, sunucu dahil değildi.

V2: tek ürün — `apps/web` PWA (Android de bunu paketler), ortak `packages/core`,
`/v1` sözleşmeli yerel API (`services/api`), firmware/hardware taslakları, tam test ve dokümantasyon.

## İlk 10 teknik risk ve karşılıkları

| # | Risk (OM) | V2 durumu |
|---|---|---|
| 1 | Onaysız otomatik bulut gönderimi (OM-001, P0) | Kapı kapalı + açık eylem şartı; testli |
| 2 | 4 haneli WebRTC kodu (OM-002, P0) | Tek kullanımlık süreli bilet + oturum; testli |
| 3 | API anahtarı localStorage'da (OM-003, P0) | Sunucu env; istemci saklamaz; testli |
| 4 | Yüz şablonları düz metin (OM-004, P0) | AES-GCM + izin kaydı + silme doğrulaması; testli |
| 5 | Mobil XSS (OM-005, P0) | textContent-only; statik testli |
| 6 | API'de kimlik doğrulama yok (OM-006, P0) | Token + loopback fail-closed; testli |
| 7 | SQLite'da düz hassas veri (OM-007, P1) | Alan şifreleme; anahtarsız kayıt reddi; testli |
| 8 | Sahte bbox + mesafe (OM-010/011, P1) | Kural çekirdekte yasak; testli |
| 9 | Aynı sınıf tek track (OM-009/030, P1) | trackId bazlı takip; testli |
| 10 | 500 ms "garantisi" (OM-008, P1) | Backpressure + ölçülen hız gösterimi; testli |

## V1 dosya haritası → V2 kararı

| V1 dosyası | Karar | V2 karşılığı |
|---|---|---|
| `docs/app.js`, `docs/index.html`, `styles.css` | Yeniden yaz | `apps/web` (9 bölüm, erişilebilir) |
| `docs/sw.js`, `docs/manifest.json` | Yeniden yaz | `apps/web/sw.js`, `manifest.json` (ikonlar gerçekten var) |
| `mobile_app/server.py` | Yeniden yaz (güvenli) | `services/api` (Node, /v1, şifreli SQLite) |
| `mobile_app/static/*` | Kaldır | Tek istemci: `apps/web` |
| `hardware/3d_case/*.scad`, STL betiği | Yeniden yaz (tek ölçü kaynağı ile) | `hardware/dimensions.json` + `case.scad` (STL üretilmedi) |
| `.github/workflows/*` | Yeniden yaz | `ci.yml`, `pages.yml`, `android.yml` |
| `docs/audit/index.html` | Referans (koru-okur) | Bulgular bu repoda test ve ADR'lerle karşılanır |

## Çalışma sınırları (bu oturumda doğrulanamayanlar)

Gerçek telefon/kamera/BLE/ESP32 donanımı, ekran okuyucu, pil/ısı, 3B baskı ve imzalı
APK yayın süreci **doğrulanmadı**; her biri `docs/known-limitations.md` ve
`docs/test-report.md` içinde açıkça işaretlidir. Kod okumak, çalışan ürün kanıtı değildir.
