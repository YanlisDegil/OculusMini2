# Tasarım Soy Ağacı — V1'den V2'ye (birebir kopya + üst katman)

Kullanıcının açık isteğiyle (31 Ara 2026: "Birebir aynısını geçir dedim sana")
arayüz kabuğu, V1 ana sitesinin (`cengizcaglar973-sys/Oculus-Mini`, `docs/` klasörü)
dosyalarından **baytı baytına aynı** kopyalandı. Tek istisna: `index.html`'e
görsel fark üretmeyen tek satırlık katman yükleyici etiketi eklendi
(`<script type="module" src="./v2-enhance.js">`). Kabuk dosyaları hash
sabitleriyle test altında kilitlidir (`packages/core/test/web-static.test.js`).

## Birebir kopyalanan dosyalar (V1 `docs/` → V2 `apps/web/`)

| Dosya | SHA-256 |
|---|---|
| `index.html` | `99891710acda9a2f532dbd928c054c16e39aab13e646846342abeadf0d9b811f` (+ katman etiketi) |
| `styles.css` | `3c405a1b5e1e38e878c556d5ca8bdda1edf60412d7e0d204a90bf1d849a02d64` |
| `app.js` | `072067b834e88d897f10d9a14abeaaadb1fb68bc1f309d41cb7b4407fe141eaa` |
| `icon.svg` | `75f10c5d4ba5cc7564bfec175bc827abaf0c524756a4a682c660de77f9354079` |

## Üst katman — `apps/web/v2-enhance.js` (sürüm 2.0.0-enhance.3)

Kabuğa dokunmadan, DOM üzerinden çalışan katman:

1. **Yerel beyin:** Asistan'daki "X nerede / en son ne zaman görüldü?", yardım
   ve kişi sorularını çekirdek `routeIntent` + V1 nesne deposu
   (`anikolye_objects_v1`) üzerinden **internetsiz** yanıtlar. Canlı sahne ve
   anlaşılmayan sorular V1 akışına bırakılır (uydurma yok).
2. **Sahte hassasiyet temizliği:** Ekrana yazılan "%92 güven" ve kutudan
   türetilen metre mesafelerini kaldırır (`scrubFakePrecision`, OM-011/022).
   Pil yüzdesi gibi gerçek ölçümlere dokunmaz.
3. **Dinamik düğüm sanitizasyonu:** Sonradan eklenen öğelerden olay
   yöneticisi niteliklerini ve `javascript:` adreslerini söker (OM-005
   hafifletmesi). V1'in kendi Sil düğmelerinin (`deleteObject(...)`)
   kalıbına istisna tanınır; SVG içi `<script>` de sökülür.
4. **APK↓ bağlantısı** V2 deposunun releases sayfasına yönlendirilir.
5. **Durum kartı:** Gizlilik ekranına yerel model mevcudiyetini ve anahtar
   durumunu dürüstçe gösteren kart ekler.
6. **Yerel YOLO algılama:** Vendor'daki YOLO11n + ORT ile kutulu algılama;
   güven eşiği çekirdek config'den gelir (**0,25**). Kutular katmana ait
   `#om2Overlay` canvas'ına çizilir; V1 canvas'ı yerel modda gizlenir.
   Tracker streak'i ≥2 olan nesneler V1 deposuna kaydedilir. "Şimdi Tara"
   yerel modda katmana gider; ölçülen hız kartta gösterilir.
7. **MobileNet kutusuz etiketi:** YOLO kutu bulamazsa alpha 1.0
   MobileNet (1000 ImageNet sınıfı) üst etiketi Türkçe kısa karşılığıyla
   **kutusuz** bildirir (sınıflandırıcıya sahte kutu üretilmez, OM-010).
8. **Anahtar koruması (v3):** V1'in kalıcı ayar deposundaki Gemini anahtarı
   oturum belleğine alınır; yazmalar ayıklanır, okumalar geçici enjekte
   edilir. Anahtar diskte kalıcı olmaz, sayfa kapanınca silinir (OM-003).
9. **Yerel sahne anlatımı (v3):** Yerel YOLO açıkken "Önümde ne var?" sorusu
   katmanın kendi track'lerinden çevrimdışı yanıtlanır.
10. **Erişilebilirlik CSS'i (v3):** Odak halkası (`:focus-visible`), 48px
    dokunma hedefleri ve `prefers-reduced-motion` desteği katman tarafından
    eklenir; kabuk `styles.css`'i değişmez.

## Birebir olmayan, V2'de korunan dosyalar

- `manifest.json` — V2'nin PNG ikon setine sahip sürümü korundu (V1'deki tek
  `icon.svg`'li sürüm yerine). Görsel fark üretmez; kurulum ikonu için gerekli.
- `sw.js` — V2 servis işçisi (kabuk sürüm v7; `./v2-enhance.js` kabukta).
- `src/adapters.js`, `packages/core/`, `services/api/` — V2 çekirdeği; üst
  katman bunları kullanır.

## Bilinen gerilemeler (birebir kopyanın sonucu — bilinçli kabul edildi)

| Sorun | Durum |
|---|---|
| Modeller CDN'den yükleniyor (çevrimdışı kilit yok) | Yerel YOLO (vendor) eklendi; V1'in CDN akışı kabukta duruyor, yerel mod karttan açılır |
| `innerHTML` ile liste üretimi (OM-005) | Dinamik düğüm sanitizasyonu + Sil istisnası eklendi; kabuk içi kullanımların tam düzeltmesi kabuk değişikliği gerektirir (hash politikası) |
| Gemini anahtar alanı tarayıcıda (OM-003) | **Hafifletildi:** anahtar kalıcı depodan oturum belleğine alındı; tam çözüm sunucuda tutmak (statik Pages'ta sunucu yok) |
| APK↓ düğmesi V1 release'ine işaret ediyordu | **Düzeltildi:** V2 releases sayfasına yönlendirildi |
| "% güven" ve bbox'tan mesafe gösterimleri (OM-011/022) | **Düzeltildi:** katman metinleri temizler |
| 44px dokunma hedefleri, `:focus-visible` ve azaltılmış hareket yok | **Düzeltildi (katman CSS'i):** 48px hedefler, odak halkası, azaltılmış hareket |

## Not

V1 deposunda kök `LICENSE` bulunmuyor; tasarım ve ikon, kullanıcının açık
isteğiyle kendi projesi olan V1'den birebir alındı. V2 kodu AGPL-3.0 lisanslıdır
(bkz. ADR-0002). V1 deposuna hiçbir yazma yapılmadı.
