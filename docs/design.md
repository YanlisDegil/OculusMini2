# Tasarım Soy Ağacı — V1'den V2'ye

Kullanıcının isteğiyle arayüz, V1 ana sitesinin (`cengizcaglar973-sys/Oculus-Mini`, `docs/` klasörü) ekran düzeni temel alınarak **birebir sayılabilecek sadakatle** yeniden kuruldu; üzerine V2 özellikleri aynı görsel dilin içinde eklendi.

## Birebir alınanlar (V1 → V2)

- 5 ekran yapısı ve alt gezinme: **Kamera, Asistan, Nesneler, Kişiler, Gizlilik** (masaüstünde ≥900px yan menü düzeni dahil).
- Renk paleti ve tipografi: koyu lacivert zemin (`#0b1220`), mavi birincil (`#0ea5e9`), amber vurgu (`#f59e0b`), kartlar ve 4:3 kamera kutusu.
- Üst bar: marka ikonu + durum noktası + başlık/alt başlık; **A+ (büyük yazı)** ve **◐ (yüksek kontrast)** düğmeleri.
- Ana ekran akışı: kaynak sekmeleri (Cihaz Kamerası / Telefon / ESP32-IP), kamera kutusu, büyük başlat düğmesi, BLE düğmesi, "Şimdi Tara" ve "Konuşmaya Başla" eylemleri, canlı algılama + pil kartı.
- Asistan: hızlı komut ızgarası (aynı 4 komut), sohbet balonları, izin kutusu deseni.
- Nesneler/Kişiler/Gizlilik ekranlarının kart ve liste düzenleri; tıbbi uyarı bandı metni.

## Bilerek kopyalanmayanlar (güvenlik/doğruluk düzeltmeleri korunur)

| V1 davranışı | V2 karşılığı |
|---|---|
| CDN scriptleri (face-api/coCO/mobilenet/peerjs) | Yerel `vendor/` dosyaları, sabit hash (OM-013/019) |
| Gemini anahtarı tarayıcıda | Anahtar yalnızca sunucu ortamında; kare izni kutudan sorulur (OM-001/003) |
| 4 haneli oda kodu ile eşleşme | Tek kullanımlık süreli bilet; kod yalnızca etikettir (OM-002) |
| "0,5 saniyede bir tarama" iddiası | Ölçülen hız ekranda gösterilir (OM-008) |
| MobileNet'e sahte kutu + bbox'tan mesafe | Yalnızca gerçek detection; metre üretilmez (OM-010/011) |
| innerHTML ile liste üretimi | textContent-only render (OM-005) |
| APK düğmesi V1 release'ine bağlı | Kaldırıldı; V2 Android builds workflow çıktısına bağlanır |
| Yüzde "güven" gösterimi | Uzaklık + eşik; olasılık iddiası yok (OM-022) |

## V1 üzerine eklenenler

- **Simülasyon** kaynak sekmesi ve algılayıcı seçimi (test amaçlı, etiketli).
- Üst bar **＋** (ana ekrana ekle / paylaş) düğmesi.
- Nesneler ekranında arama, el ile kayıt, dışa/içe aktarma.
- Kişilerde ana açma/kapama düğmesi, izin amacı alanı, tek-örnek sınırlı seçeneği, şifreli saklama.
- Gizlilik ekranında: konuşma hızı, tarama aralığı, güven eşiği, saklama süresi, cihaz/API kartı, izin kayıtları, tanılama kartı, ekranı açık tutma (Wake Lock), gerçek çevrimdışı anahtarı.
- Erişilebilirlik: içerik atlama bağlantısı, canlı bölge duyuruları, odak halkaları, azaltılmış hareket desteği, 56px dokunma hedefleri.

## Not

V1 deposunda kök `LICENSE` bulunmuyor; tasarım ve ikon, kullanıcının açık isteğiyle kendi projesi olan V1'den temel alındı. V2 kodu AGPL-3.0 lisanslıdır (bkz. ADR-0002).
