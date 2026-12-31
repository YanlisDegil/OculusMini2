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

## Üst katman — `apps/web/v2-enhance.js` (sürüm 2.0.0-enhance.1)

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
   hafifletmesi). Kabuk içi `innerHTML` kullanımları izlenmeye devam eder.
4. **APK↓ bağlantısı** V2 deposunun releases sayfasına yönlendirilir.
5. **Durum kartı:** Gizlilik ekranına yerel model (vendor) mevcudiyetini
   dürüstçe gösteren kart ekler.

## Birebir olmayan, V2'de korunan dosyalar

- `manifest.json` — V2'nin PNG ikon setine sahip sürümü korundu (V1'deki tek
  `icon.svg`'li sürüm yerine). Görsel fark üretmez; kurulum ikonu için gerekli.
- `sw.js` — V2 servis işçisi (kabuk sürüm v5); `./icon.svg` kabuk listesine
  eklendi. V1 `app.js`'i `./sw.js` kaydettiği için uyumludur.
- `src/adapters.js`, `packages/core/`, `services/api/` — V2 çekirdeği; üst
  katman `routeIntent`/`ObjectMemory`/`scrubFakePrecision`ı buradan kullanır.

## Bilinen gerilemeler (birebir kopyanın sonucu — bilinçli kabul edildi)

| Sorun | Durum |
|---|---|
| Modeller CDN'den yükleniyor (çevrimdışı kilit yok) | Katman vendor mevcudiyetini gösterir; algılama bağlantısı sıradaki adım |
| `innerHTML` ile liste üretimi (OM-005) | Dinamik düğüm sanitizasyonu eklendi; kabuk içi kullanımlar duruyor |
| Gemini anahtar alanı tarayıcıda (OM-003) | Hafıza soruları artık yerel beyinde; alan hâlâ V1 kabuğunda |
| APK↓ düğmesi V1 release'ine işaret ediyordu | **Düzeltildi:** V2 releases sayfasına yönlendirildi |
| "% güven" ve bbox'tan mesafe gösterimleri (OM-011/022) | **Düzeltildi:** katman metinleri temizler |
| 44px dokunma hedefleri, `:focus-visible` ve azaltılmış hareket yok | Üst katman CSS düzeltmesi sıradaki adım |

## Not

V1 deposunda kök `LICENSE` bulunmuyor; tasarım ve ikon, kullanıcının açık
isteğiyle kendi projesi olan V1'den birebir alındı. V2 kodu AGPL-3.0 lisanslıdır
(bkz. ADR-0002). V1 deposuna hiçbir yazma yapılmadı.
