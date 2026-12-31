# Bilinen Sınırlamalar (§172)

Bu liste gizlenmez; her madde ürün iddialarının sınırını çizer.

## Algılama ve doğruluk

- Fiziksel mesafe **ölçülmez**. Konum yalnızca kadraj içinde anlatılır (sol/orta/sağ).
- YOLO11n bu ortamda gerçek fotoğraflar üzerinde uçtan uca ölçülmedi: postprocess sentetik fixture'larla, kurulum betiği npm modelleriyle doğrulandı; GitHub release indirmesi sandbox ağ sınırı nedeniyle bu oturumda çalıştırılamadı. CI fetch adımı ve gerçek cihaz testi bekler.
- Yüz eşleştirme eşiği (0,6) kalibre edilmedi; FAR/FRR ölçümü yoktur. Skor olasılık değildir.
- Sınıflandırma modeli kullanılmaz; kullanılmadığı için "görüntüde olası sınıf" akışı da yoktur.

## Platform

- Web Bluetooth yalnızca standart pil servisini okur; kolye özel GATT servisi web tarafında henüz yoktur.
- ESP32 firmware'i taslaktır: derlenmedi, kamera akışı ve BLE uçtan uca testi yapılmadı.
- Android APK bu repoda derlenemedi; Capacitor yapılandırması ve CI workflow'u hazır, doğrulama CI/cihazda.
- IP kamera kaynağı CORS ve ağ erişimine bağlıdır; desteklenmeyen adresler anlaşılır hata verir.
- Arka plan tarama iddiası yoktur; Wake Lock/background garantisi verilmez (§200).

## Güvenlik ve gizlilik

- API, tek token'lı yerel modeldir; çok kullanıcılı kimlik/rol sistemi yoktur.
- Şifreleme anahtarı kaybolursa şifreli yüz profilleri okunamaz (kasıtlı fail-closed).
- `node:sqlite` deneysel API'dir; Node 22 ile sınırlı tutulur.

## Erişilebilirlik

- Gerçek ekran okuyucu (TalkBack/VoiceOver), gerçek cihaz ve kullanıcı testleri yapılmadı; statik denetimler ve yapılandırma hazırdır (§069/165).

## Donanım kasası

- Ölçüler tek kaynaktadır ancak datasheet/fiziksel baskı ile doğrulanmadı; STL üretilmedi (§134-139).
