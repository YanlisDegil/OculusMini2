# Oculus Mini 2

Kamera ile çevredeki nesneleri algılayıp **kısa Türkçe sesli açıklamalar** sunan,
yalnızca açık izinle eklenmiş tanıdık kişileri **cihaz içinde** eşleştiren ve eşyaların
**en son ne zaman görüldüğünü** hatırlatan, yerel öncelikli yardımcı sistem.

> **Tıbbi tanı/tedavi cihazı değildir.** Beyaz baston, rehber köpek, refakatçi veya
> profesyonel destek yerine geçmez. Yol güvenliği ve kesin kimlik hükmü vermez;
> "son görüldü" bilgisi nesnenin şu anda orada olduğu anlamına gelmez.

V1 referansı (salt okunur): [cengizcaglar973-sys/Oculus-Mini](https://github.com/cengizcaglar973-sys/Oculus-Mini)

## Hızlı başlangıç

Yeni geliştirici kurulumu (§168):

```bash
git clone https://github.com/YanlisDegil/OculusMini2.git
cd OculusMini2

# 1) Modelleri sabit hash ile indir (vendor/ altına; ~35 MB)
node scripts/fetch-models.mjs

# 2) Testleri çalıştır (kurulum gerekmez, Node >= 22)
npm test

# 3) Geliştirme sunucusu: web http://localhost:5173 + API (loopback)
npm run dev
```

Tarayıcıda `http://localhost:5173` adresini açın. Kamera iznini verin, **Taramayı Başlat**'a
basın. Model dosyaları yoksa uygulama bunu dürüstçe söyler ve isterseniz simülasyon
algılayıcıyla akışı deneyebilirsiniz.

Sihirli not: `fetch-models` bu makinede YOLO dosyasını indiremezse (ağ kısıtı), betik
diğer dosyaları yine de indirir ve eksik olanı açıkça raporlar.

**Canlı site:** <https://yanlisdegil.github.io/OculusMini2/apps/web/index.html>
Arayüz V1 ana sitesinin görünümüyle birebirdir; üstünde V2 katmanı çalışır:
yerel beyin (hafıza soruları çevrimdışı), yerel YOLO11n algılama (Gizlilik
ekranından açılır; eşik 0,25 ve profiller karttadır), kutusuz MobileNet etiketi,
tanılama günlüğü ve isteğe bağlı yerel sunucu köprüsü. Ayrıntı: `docs/design.md`.

## Yetenek matrisi (§007 — dürüst durum)

| Özellik | Durum | Not |
|---|---|---|
| Yerel kamera + nesne algılama (YOLO11n) | Var (kod) / cihazda doğrulanmadı | Model ilk taramada yüklenir |
| Çoklu nesne takibi (trackId) | Var — testli | Aynı sınıf ayrı izlenir |
| Nesne hafızası + "son görüldü" | Var — testli | Zone yalnızca kayıtlıysa söylenir |
| Türkçe sesli yanıt (TTS) | Var (tarayıcıya bağlı) | tr-TR ses yoksa sistem sesi |
| Sesli soru (STT) | Kısmi | SpeechRecognition varsa; yoksa yazarak sorun |
| Yüz tanıma (izinli kişiler) | Var (motor+kapı) / kalibrasyon yok | Yüzdesiz eşleşme, şifreli kayıt |
| Telefon köprüsü (WebRTC) | Var (API testli) | Biletli eşleşme gerekir |
| Bulut ikinci görüşü | Var (kapılı) | Sunucuda anahtar yoksa dürüstçe kapalı |
| BLE kolye pil servisi | Kısmi | Yalnızca standart pil; özel protokol beklemede |
| ESP32 kolye firmware | Taslak | Derlenmedi, donanımla test edilmedi |
| Android APK | Yapılandırma hazır | CI/cihaz doğrulaması beklemede |
| Çevrimdışı PWA | Var (kabuk + vendor önbellek) | Model ilk indikten sonra |

## Mimari

```
apps/web       Tek PWA istemcisi (V1 ana site düzeni: Kamera, Asistan, Nesneler,
               Kişiler, Gizlilik — bkz. docs/design.md)
packages/core  Ortak domain çekirdeği (tracker, memory, intent, face,
               pairing, cloudgate, crypto...) — tek kopya iş kuralları
services/api   Yerel API /v1 (Node, SQLite, token + loopback, şifreli alanlar)
firmware/esp32 BLE protokol taslağı (derlenmedi)
hardware/      Tek ölçü kaynağı dimensions.json + parametrik CAD
docs/          PRD, ADR, tehdit modeli, model kartları, raporlar
scripts/       fetch-models, check-secrets, check-dims, benchmark, dev
```

Detay: `docs/architecture/overview.md` · Kararlar: `docs/architecture/adr/`

## Güvenlik ve gizlilik ilkeleri

- **Privacy by default:** Bulut kapalı, kişi tanıma kapalı, telemetri yok.
- Kareler ancak açık izin + açık eylemle buluta gider; tarama sırasında **otomatik gönderim yoktur**.
- API anahtarları yalnızca sunucu ortam değişkeninden okunur; istemci bundle'ında anahtar bulunmaz.
- Yüz tanımlayıcıları AES-256-GCM ile şifreli saklanır; izin iptali profili siler.
- Köprüde 4 haneli oda kodu yetki vermez; tek kullanımlık süreli bilet gerekir.
- Sınıflandırma konum uydurmaz; metre cinsinden mesafe ve yüzde "doğruluk" üretilmez.

## Komutlar

| Komut | Açıklama |
|---|---|
| `npm test` | Çekirdek + API + web statik testleri (71 test) |
| `node scripts/fetch-models.mjs` | Modelleri hash doğrulamalı indir |
| `node scripts/fetch-models.mjs --check` | Yalnızca model varlığı/hash kontrolü |
| `node scripts/check-secrets.mjs` | Gizli değer taraması (release kapısı) |
| `node scripts/check-dims.mjs` | Kasa ölçü tutarlılığı |
| `node scripts/benchmark.mjs` | Sentetik ölçüm (cihaz benchmarkı değildir) |
| `npm run dev` | Web + API geliştirme sunucusu (yalnızca yerelde) |
| `npm run api` | Yalnızca API sunucusu |

## Lisans

Depo kodu **AGPL-3.0-only** (bkz. `LICENSE`). Bu lisans, nesne algılayıcı
ağırlıklarının (YOLO11n, Ultralytics) AGPL-3.0 olması nedeniyle seçildi;
ayrıntılar ve diğer model lisansları için `docs/models/model-cards.md` ve ADR-0002.
