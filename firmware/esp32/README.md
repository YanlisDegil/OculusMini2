# Oculus Mini 2 — ESP32 Firmware

**Durum: TASLAK — derlenmedi, fiziksel kolyede test edilmedi.** Bu klasördeki kod,
protokol ve modül sınırlarını göstermek için yazıldı; çalışan firmware olduğu
iddia edilmez. Gerçek kart (XIAO ESP32-S3 Sense olduğu varsayılıyor) ve kamera
pin haritası datasheet ile doğrulanmadan kullanılmamalıdır.

## İçerik

| Dosya | Açıklama |
|---|---|
| `platformio.ini` | PlatformIO/Arduino yapılandırması (hedef kart: seeed_xiao_esp32s3) |
| `include/ble_protocol.h` | BLE GATT servis/karakteristik UUID'leri ve paket biçimi |
| `src/main.cpp` | BLE sunucu, pil telemetrisi, düğme (debounce), komut doğrulaması (sürüm+CRC) |

## Protokol özeti

- BLE yalnızca kontrol/telemetri taşır; video Wi-Fi katmanındadır (ADR-0006).
- Her komut paketi: `[sürüm=1][tip][yük][CRC8]`. Hatalı sürüm/CRC reddedilir ve ACK ile bildirilir.
- Karakteristikler: pil (%), cihaz bilgisi, kamera durumu, düğme olayı, komut (yazma+ACK), eşleştirme token'ı (yalnızca yazma).

## Derleme (hedef ortamda)

```bash
cd firmware/esp32
pio run            # PlatformIO kurulu olmalı
pio run -t upload  # cihaz bağlıyken
```

## Kalan iş (§131-133, §142)

- [ ] Gerçek pin haritası + `esp_camera_init` entegrasyonu (XIAO datasheet)
- [ ] Wi-Fi JPEG/MJPEG akış sunucusu ve eşleştirme koruması
- [ ] Watchdog, düşük pil ve ağ kaybı davranışları
- [ ] Web istemcisi ile uçtan uca BLE bağlantı/kopma testi (fiziksel cihaz)

İstemci tarafında web uygulaması şu an yalnızca standart pil servisini okur;
özel kolye servisi web tarafında henüz tanımlı değildir (yetenek matrisi:
`docs/known-limitations.md`).
