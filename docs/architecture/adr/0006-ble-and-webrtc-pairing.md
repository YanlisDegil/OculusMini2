# ADR-0006 — BLE protokolü ve WebRTC köprü eşleşmesi

- **Tarih:** 2026-12-31
- **Durum:** Kabul edildi (firmware taslak; fiziksel doğrulama beklemede)

## BLE kararı

- Özel GATT servisi UUID'leri `firmware/esp32/include/ble_protocol.h` içinde tek kaynaktır; paketler sürüm+CRC8 taşır.
- Video BLE ile taşınmaz. Kontrol/telemetri: pil, cihaz bilgisi, kamera durumu, düğme olayı, komut/ACK, eşleştirme token'ı (yalnızca yazma).
- Web istemcisi bu sürümde yalnızca standart pil servisini okur; UI bunu "kolye tamamen bağlı" diye sunmaz — durumlar ayrı gösterilir (OM-021 düzeltmesi).

## WebRTC köprü kararı

- 4 haneli oda etiketi yalnızca insan-etiketidir, kimlik değildir.
- Erişim: 32 baytlık rasgele, tek kullanımlık, 2 dakikalık bilet → doğrulamada 10 dakikalık oturum token'ı. Bilet veritabanında yalnızca SHA-256 özetiyle tutulur.
- Sinyalizasyon API üzerinden röle edilir; Peer kimliği ile eşleşme bileti birbirinden ayrıdır (OM-002).

## Sonuçlar

Her iki protokol de kâğıt üzerinde tanımlı ve (köprü) API testleriyle doğrulanmıştır; ESP32 tarafı derleme/cihaz testi bekler (§142).
