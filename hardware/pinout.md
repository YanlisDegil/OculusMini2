# Oculus Mini 2 — Pin Bağlantı Taslağı

> **Durum: DOĞRULANMADI.** Aşağıdaki tablo bağlantı niyetini gösterir. Kesin
> GPIO numaraları XIAO ESP32-S3 Sense datasheet'i ve kamera modülü pin haritası
> ile doldurulacaktır; firmware'deki `TODO(datasheet)` işaretleri burayı izler.

| Sinyal | Bağlantı | GPIO | Durum |
|---|---|---|---|
| Kamera SCL/SDA (OV2640) | Kart üstü kamera modülü | — | Datasheet'ten doldurulacak |
| Kamera veri hatları (D0–D7) | Kart üstü kamera modülü | — | Datasheet'ten doldurulacak |
| Pil gerilim algılama | ADC giriş (bölücü dirençli) | — (§135 katsayı ölçülü) | Doğrulanacak |
| Dokunsal düğme | GPIO → GND (pull-up) | — | Doğrulanacak |
| Hoparlör | I2S/DAC çıkışı (kart desteğine göre) | — | Doğrulanacak (§136) |
| USB-C | Kart üstü USB-C (şarj + veri) | — | Kart yerleşimi doğrulanacak |
| Durum LED'i | GPIO (varsa) | — | İsteğe bağlı |

## Doğrulama adımları

1. Kartın resmi pin haritası ile kamera pimleri karşılaştırılır.
2. Pil bölücü katsayısı multimetre ile ölçülür, firmware sabitine işlenir.
3. Düğme ve hoparlör gerçek parçalarla lehimlenir; debounce ve ses seviyesi ölçülür.
4. Kasa buradaki yerleşimle birlikte baskıda denetlenir (`dimensions.json`).
