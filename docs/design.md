# Tasarım Soy Ağacı — V1'den V2'ye (birebir kopya)

Kullanıcının açık isteğiyle (31 Ara 2026: "Birebir aynısını geçir dedim sana")
arayüz kabuğu, V1 ana sitesinin (`cengizcaglar973-sys/Oculus-Mini`, `docs/` klasörü)
dosyalarından **baytı baytına aynı** kopyalandı. Değişiklik yapılmadı; ayrıca
hash sabitleriyle test altında kilitlidir (`packages/core/test/web-static.test.js`).

## Birebir kopyalanan dosyalar (V1 `docs/` → V2 `apps/web/`)

| Dosya | SHA-256 |
|---|---|
| `index.html` | `8bdc828f25c4a91731d7f9037f9e178f233930d9e3fbb645f877e571c96d15ee` |
| `styles.css` | `3c405a1b5e1e38e878c556d5ca8bdda1edf60412d7e0d204a90bf1d849a02d64` |
| `app.js` | `072067b834e88d897f10d9a14abeaaadb1fb68bc1f309d41cb7b4407fe141eaa` |
| `icon.svg` | `75f10c5d4ba5cc7564bfec175bc827abaf0c524756a4a682c660de77f9354079` |

Kendi kendine doğrulama: `cmp /tmp/v1ref/docs/<dosya> apps/web/<dosya>` → fark yok.

## Birebir olmayan, V2'de korunan dosyalar

- `manifest.json` — V2'nin PNG ikon setine sahip sürümü korundu (V1'deki tek
  `icon.svg`'li sürüm yerine). Görsel fark üretmez; kurulum ikonu için gerekli.
- `sw.js` — V2 servis işçisi (kabuk sürüm v5); `./icon.svg` kabuk listesine
  eklendi. V1 `app.js`'i `./sw.js` kaydettiği için uyumludur.
- `src/adapters.js`, `packages/core/`, `services/api/` — V2'nin kendi katmanı
  repoda hazır bekliyor. Birebir kabuk bunları şu an kullanmıyor; **"üstüne
  ekleme" katmanı** bu dosyalar üzerinden, kabuk dosyalarına dokunmadan gelecek.

## Bilinen gerilemeler (birebir kopyanın sonucu — bilinçli kabul edildi)

V1 kodu aynen geldiği için aşağıdaki sorunlar kabukta mevcuttur. Bunlar
kullanıcı isteğiyle bilerek geri alındı; düzeltmeler üst katmanda yapılacak:

| Sorun | V1'de karşılığı | Üst katman planı |
|---|---|---|
| Modeller CDN'den yükleniyor (çevrimdışı kilit yok) | jsdelivr/unpkg scriptleri | Yerel `vendor/` dosyalarına geçiş |
| `innerHTML` ile liste üretimi (OM-005) | `app.js` satır 328, 389, 424, 1149, 1160 | textContent-only render katmanı |
| Gemini anahtar alanı tarayıcıda (OM-003) | Gizlilik ekranı alanı | Anahtarı sunucuya taşıma |
| APK↓ düğmesi V1 release'ine işaret ediyor | `index.html` satır 25 | V2 Android builds çıktısına bağlama |
| 44px dokunma hedefleri, `:focus-visible` ve azaltılmış hareket yok | `styles.css` | Üst katman CSS düzeltmesi |
| "% güven" ve bbox'tan mesafe gösterimleri (OM-011/022) | `app.js` | Etiket düzeltmeleri |

## Not

V1 deposunda kök `LICENSE` bulunmuyor; tasarım ve ikon, kullanıcının açık
isteğiyle kendi projesi olan V1'den birebir alındı. V2 kodu AGPL-3.0 lisanslıdır
(bkz. ADR-0002). V1 deposuna hiçbir yazma yapılmadı.
