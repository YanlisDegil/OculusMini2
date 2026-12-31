# Tehdit Modeli (STRIDE özeti) (§116)

| Varlık | Tehdit | Etki | Azaltım (bu sürüm) | Kanıt |
|---|---|---|---|---|
| Kamera karesi | Onaysız buluta gönderim (OM-001) | Yüksek | Kapı: izin + açık eylem; otomatik gönderim yasak; gösterge | `cloudgate.test`, API testi |
| WebRTC akışı | 4 haneli kodla yetkisiz izleme (OM-002) | Kritik | Tek kullanımlık süreli bilet, oturum token'ı, özet saklama | `pairing.test`, API testi |
| API anahtarı | localStorage/bundle içinde sızıntı (OM-003) | Yüksek | Anahtar yalnızca sunucu env; istemci oturum belleği (dev) | API ayar testi, `check-secrets` |
| Yüz şablonları | Düz depolama ve sızıntı (OM-004/007) | Yüksek | AES-256-GCM alan şifreleme; anahtarsız kayıt reddi; izin iptalinde silme | `crypto.test`, API DB testi |
| Yerel API | Kimlik doğrulamasız uçlar (OM-006) | Yüksek | Bearer token (sabit zamanlı), loopback varsayılanı, fail-closed bind, hız/boyut sınırı | `api.test` |
| Web UI | XSS ile veri çalma (OM-005) | Yüksek | textContent-only render, inline handler yok, CSP için içerik politikası önerisi* | `web-static.test` |
| Model dosyaları | Bozuk/değiştirilmiş model (OM-013) | Orta | Sabit SHA-256 doğrulaması; hash uyumsuzsa reddetme | `fetch-models` çıktısı |
| BLE | Sahte komut/cihaz | Orta | Sürüm+CRC8 paket doğrulaması; özel servis UUID'leri | `ble_protocol.h` (cihaz testi beklemede) |
| Kayıtlar/loglar | Hassas veri loglanması | Orta | Log karartma (anahtar/vektör/görüntü alanları) | `redact.test` |
| Yanlış bilgi | Sahte bbox/mesafe/olasılık (OM-010/011/022) | Yüksek (güvenlik dolaylı) | Çekirdek kuralları: classifier'da bbox yok, metre yok, yüzde yok | `detection.test`, `face.test` |

\* Not: CSP üstbilgisi statik sunumda ayrıca tanımlanmalıdır; uygulama kodu şu an
içerik üreten tek nokta olmadığından XSS yüzeyi textContent disipliniyle kapatılır.

## Açık riskler

- Fiziksel cihaz testleri yapılmadı; BLE/WebRTC gerçek cihaz kanıtı bekler.
- Yüz eşiği kalibrasyonu (FAR/FRR) etiketli veri ile yapılmadı; yüzde iddiası bu nedenle yoktur.
- `node:sqlite` deneysel API'dir; Node sürümü CI'da sabitlenir.
