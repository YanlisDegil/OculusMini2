# Kullanıcı Profilleri ve Senaryo Kartları (§042)

## Profil A — Az gören / görme engelli kullanıcı

- **İhtiyaç:** Çevresindeki nesneleri hızlı, kısa ve güvenilir Türkçe sesli bilgilerle öğrenmek; büyük ve net kontroller.
- **Teknoloji deneyimi:** Değişken; sesli akış birincildir, ekran ikincildir.
- **Mahremiyet:** Görüntüsünün/sesinin dışarı çıkması konusunda hassas; bulut kapalı varsayılanı önemlidir.
- **Senaryo:** "Görüntüde ne var?" → "Görüntüde 2 sandalye, 1 bardak görünüyor." Konum yalnızca kadraj içinde söylenir; mesafe söylenmez.

## Profil B — Hafıza desteği isteyen kullanıcı

- **İhtiyaç:** Eşyaların en son ne zaman görüldüğünü hatırlamak; sakin, tekrar edilebilir bilgi.
- **Teknoloji deneyimi:** Düşük-orta; az adım, geri çıkışı olan akışlar ister.
- **Mahremiyet:** Kayıtların yalnızca kendi cihazında kalmasını ister; silme tek dokunuşla olmalı.
- **Senaryo:** "Anahtarı en son ne zaman gördün?" → Zone kayıtlıysa bölge+saat; değilse "oda bilgisi kayıtlı değil" dürüst cümlesi.

## Profil C — Kurulumda yardımcı yakın

- **İhtiyaç:** Kamerayı, modeli ve izinleri kurmak; kişinin yüz kaydını onun onayıyla yapmak; sorun çıkınca tanılama bilgisini okumak.
- **Teknoloji deneyimi:** Yüksek; teknik detay Tanılama bölümünde ikincil olarak sunulur.
- **Mahremiyet:** Yakınının verisini kendi adına genişletmez; her yüz kaydı kişinin amacını ve izin kaydını taşır.
- **Senaryo:** Yakınını eklerken amacı yazar, onay kutusunu işaretler, 3 örnek yakalar; sonra kaydı ve izni tek dokunuşla silebildiğini görür.

## Test planı notu (§165)

Her profil için TalkBack/VoiceOver, büyük yazı, yakınlaştırma ve Türkçe ses akışları
ayrı ayrı denenmelidir; bu oturumda gerçek ekran okuyucu/fiziksel cihaz testi yapılmadı
(bkz. `docs/test-report.md` "doğrulanmadı" bölümü).
