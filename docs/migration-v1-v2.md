# V1 → V2 Geçiş Rehberi (§177)

V1 deposu (`cengizcaglar973-sys/Oculus-Mini`) salt okunur referanstır; V2 ona hiç yazmaz.
V1 verisi varsayılan olarak **otomatik taşınmaz**. Taşıma yalnızca kullanıcı isterse ve
kullanıcı önizlemeyi onaylarsa yapılır; geri alma = V2'deki içe aktarılanları silmek
(V1 verisi zaten dokunulmamış olur).

## Alan eşlemesi

| V1 kaynağı | V1 alanı | V2 karşılığı | Not |
|---|---|---|---|
| `docs/app.js` localStorage nesneleri | label, confidence, ts, source, thumb | `ObjectMemory` kaydı (schema 1) | Küçük resim taşınmaz (bilinçli karar; mahremiyet) |
| `mobile_app/server.py` SQLite `object_memory` | label, environment, ts | Aynı kayıt; `environment="canli kamera"` ise zone = null | "canli kamera" oda bilgisi değildir (OM-026) |
| Kişi kayıtları (localStorage / SQLite) | name, vector, photo | **Taşınmaz** | Yüz tanımlayıcıları yeniden izinle, cihazda yeniden kaydedilir |
| Ayarlar (localStorage) | offline_mode vb. | V2 config (doğrulanmış aralıklar) | API anahtarı taşınmaz; sunucuda yeniden tanımlanır |
| MediaPipe/face-api modelleri (V1 CDN) | — | `vendor/` altında hash'li yerel modeller | `node scripts/fetch-models.mjs` |

## Adımlar

1. V1 uygulamasında Nesne Hafızasını JSON olarak dışa aktarın (V1 sürümünüzde yoksa
   kayıtları elle listeleyin; V2 içe aktarımı schema 1 bekler).
2. V2'de Nesne Hafızası → İçe Aktar ile dosyayı seçin; önizleme sayısını görün.
3. Yapılandırma: `.env.example` dosyasını `.env` olarak kopyalayın, token ve veri
   anahtarını üretin (komutlar dosyadadır).
4. Kişileri yeniden eklemek için her kişiyle yeni izin akışını izleyin.

## Geri alma

V2'deki kayıtları "Tümünü Sil" ile temizleyin; V1 verisi bu süreçte hiç değişmez.
