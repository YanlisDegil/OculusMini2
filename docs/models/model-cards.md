# Model Kartları (§070, §090, §170)

## 1) YOLO11n — nesne algılama (detection)

| Alan | Değer |
|---|---|
| Tür | Nesne algılama (sınıf + bounding box) |
| Girdi | 640×640 letterbox görüntü (CHW float) |
| Çıktı | [1, 84, 8400]: xywh + 80 sınıf skoru |
| Sınıflar | COCO 80 (Türkçe karşılıklar: `packages/core/src/labels-tr.js`) |
| Dosya | `yolo11n.onnx` (10.930.182 bayt) |
| SHA-256 | `634279b40c07c6391472c51ad45b81ebc48706a9a1fe72dd3396322acd0c053b` |
| Kaynak | `https://github.com/ultralytics/assets/releases/download/v8.3.0/yolo11n.onnx` |
| Lisans | **AGPL-3.0 (Ultralytics ağırlıkları)** — depo lisansı bu yüzden AGPL-3.0-only |
| Çalışma zamanı | onnxruntime-web 1.21.0 (WASM, MIT) |
| Sınırlamalar | Mesafe üretmez; kadraj içi konum söyler. Düşük ışık/uzak nesnederecall düşer; cihaz ölçümü yapılmadı |

## 2) face-api (vladmandic fork 1.7.15) — yüz algılama + 128-D gömme

| Alan | Değer |
|---|---|
| Modeller | `tiny_face_detector` (algılama), `face_landmark_68` (noktalar), `face_recognition` (128-D embedding) |
| Girdi | Kamera karesi (tarayıcıda) |
| Çıktı | Yüz kutusu + 128 boyutlu tanımlayıcı vektörü |
| Lisans | MIT (kod ve modeller), TFJS Apache-2.0 |
| Hash'ler | `scripts/fetch-models.mjs` manifestinde sabit |
| Sınırlamalar | Uzaklık bir **olasılık değildir**; FAR/FRR kalibrasyonu yapılmadı, yüzde iddiası yok. Tek örnek kayıt sınırlı işaretlidir |

## 3) Simülasyon algılayıcı — model DEĞİLDİR

Yalnızca UI/akış testleri içindir. Ürettiği kutular hareketli test desenidir,
her ekranda "SİMÜLASYON" etiketi taşır ve hafıza kayıtlarında kaynak
`simülasyon (test)` olarak işaretlenir. Gerçek algılama kanıtı olarak kullanılamaz.

## Model kurulumu

```bash
node scripts/fetch-models.mjs        # indirir + hash doğrular (vendor/)
node scripts/fetch-models.mjs --check # yalnızca doğrulama
```

İlk indirme tamamlanmadan uygulama "çevrimdışı hazır" demez (§089).
