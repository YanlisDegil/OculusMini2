# Görev Listesi ve Durum (§178)

Her iş; değişen dosyalar, test ve kalan risk ile kapanır. "UI bitti" yerine çalışan senaryo yazılır.

## Tamamlandı (kod + test kanıtlı)

- [x] Arayüz kabuğu V1 ana sitesinden **birebir** geçirildi (SHA-256 sabitli) — bkz. `docs/design.md`
- [x] Üst katman v1: yerel beyin (hafıza soruları çevrimdışı), sahte hassasiyet temizliği, dinamik düğüm sanitizasyonu, V2 APK bağlantısı, vendor durum kartı — bkz. `docs/design.md`
- [x] Üst katman v2: yerel YOLO11n algılama (vendor, eşik 0,25), tracker+streak kayıt, MobileNet kutusuz etiketi, günlük eşanlamlı etiketler
- [x] Üst katman v3: Gemini anahtarı kalıcı depodan oturum belleğine, yerel sahne anlatımı, Sil istisnalı sanitizasyon, erişilebilirlik CSS'i (odak halkası, 48px hedefler, azaltılmış hareket)
- [x] Açık kelime hazinesi değerlendirmesi — bkz. `docs/open-vocab-evaluation.md`
- [x] Üst katman v4: kabuk `innerHTML` tam düzeltmesi (görünüm birebir), CDN kitaplıkları yerelleştirildi (pinli hash + CDN yedeği), sunucu köprüsü (`services/api` soru + izinli kare), tarama profilleri, IP kamerada yerel YOLO, kadraj konumu anlatımı, konuşma hızı, karşılama balonu
- [x] Katman v5: onaylanan nesne duyurusu, tanılama günlüğü, eşik kaydırıcısı, açık tema, PWA kurulum düğmesi, Safari OffscreenCanvas yedeği; sürüm 2.1.0
- [x] Katman v6: STT soruları yerel beyne bağlandı (askQuestion sarmalama), adaptif tarama aralığı (ölçülen kare süresi), son kare kaydetme/önizleme/indirme
- [x] Katman v7: kaydedilen kareye algılama kutuları + Türkçe etiket/güven yakma (yalnızca yerel indirme; bulut karesi kutusuz kalır)
- [x] Katman v8: STT tanıma dili cihaz dilinde (kabuk `rec.lang = navigator.language || "tr-TR"`; yanıt sesi Türkçe)
- [x] Katman v9: kaydedilen (kutulu) kareye tarih/saat damgası
- [x] Katman v10: adaptif aralık artış yüzdesi durum satırında; zaman damgalı kare indirme adı
- [x] Katman v11: yanlış etiket azaltma — çakışan kutu bastırma (IoU ≥ 0,5), kayıt güven tabanı 0,45, anlatımda 0,35 altı filtre (saha geri bildirimi sonrası)
- [x] Katman v12: görsel cila — cam efektli degrade kart, degrade düğmeler, yuvarlak köşeli/yüzdeli kutular (kabuk düzeni aynı)
- [x] Katman v13: algoritma — tracker'da puan-ağırlıklı etiket oylaması + EWMA güven; kutu biçimi hatası düzeltildi (çakışma bastırma + kutulu kare yakma artık gerçekten çalışıyor)
- [x] Katman v14: en-boy oranı kontrolü; model seçimi (varsayılan hızlı 11n, 11s varsa); tarama 5 ms taban + ölçülen kadans; Türkçe ses seçimi + cümleli okuma; tanılama günlüğü indirme
- [x] Katman v15: kırp-yakınlaştır yeniden sınıflandırma + MobileNet çapraz doğrulama (kayıt erteleme)
- [ ] Sonraki iyileştirme adayları: YOLO11s ağırlıklarını pinli hash ile pakete ekleme, köprü (telefon) karesinde yerel YOLO zamanlama ölçümü, kişiler listesini dışa aktarma (kullanıcı isterse), titreşim geri bildirimi (kullanıcı beklemeye aldı), kare önizlemede kutu sayısını gösterme
- [ ] Open-vocab uygulama: ağırlık pinleri sandbox dışı doğrulanıp CI'da yeşil olduktan sonra adapter + karttan açma
- [ ] YOLO11s model seçeneği (pinli ağırlık doğrulaması sonrası)

- [x] Ortak çekirdek: detection/tracker/scheduler/memory/intent/face/consent/pairing/cloudgate/crypto/config/errors (§119) — `packages/core/test`
- [x] OM-001..030 düzeltmelerini pinleyen regresyon testleri (71 test) — `npm test`
- [x] Yerel API /v1: loopback+token, şifreli SQLite, köprü biletleri, kapılı bulut ucu — `services/api/test`
- [x] PWA istemcisi 9 bölüm, erişilebilirlik tabanı, simülasyon/YOLO adaptörleri, IndexedDB hafıza, şifreli profiller — canlı önizlemede açıldı
- [x] Model getirme (hash'li) + gizli taraması + ölçü tutarlılığı betikleri — çalıştırıldı
- [x] Dokümantasyon: PRD, ADR 0001-0006, tehdit modeli, gizlilik, model kartları, geçiş, sınırlamalar

## Bekliyor (engellenen / doğrulama gerekli)

- [ ] YOLO11n ucuzdan uca çıkarımı (CI fetch + gerçek fotoğraf) — `scripts/fetch-models.mjs` CI'da
- [ ] Gerçek telefon kamera/BLE ölçümleri (§144-154) — cihaz yok
- [ ] ESP32 firmware derleme + pin kalibrasyonu (§131-133) — donanım yok
- [ ] Kasa STL üretimi + mesh doğrulama + baskı denemesi (§138) — üretim araçları yok
- [ ] Android debug APK derleme + cihaz kurulumu (§164/166) — CI/cihaz
- [ ] Yüz eşiği FAR/FRR kalibrasyonu (§158) — etiketli veri seti gerekli
- [ ] TalkBack/VoiceOver kullanıcı testleri (§165) — cihaz + profil katılımcıları

## Sıradaki somut adım

1. CI'da `fetch-models` + testlerin yeşil olduğunu doğrulayın (ilk workflow koşusu).
2. GitHub Pages'e ilk dağıtımı yapıp canlı adreste kamera akışını deneyin.
3. Referans telefon seçip `docs/performance.md` prosedürünü doldurun.
