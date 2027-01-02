# Test Raporu

## 2026-12-31 (güncelleme 16) — Katman v15: kırpma yeniden sınıflandırma + MobileNet çapraz doğrulama

- Madde 3: `cropCanvasFor` + `reclassifyCrops` — küçük/kararsız algılamalarda bölge kırpılıp büyütülür, kırpımdaki güçlü etiket farkı etiketi düzeltir (en çok 2/kare; oran kontrolüyle çelişen düzeltme uygulanmaz).
- Madde 2: `crossCheckBlocked` — kayda aday track'lerin bölgesi MobileNet ile denetlenir; sınıflandırıcı ≥ %55 ile farklı Türkçe etikete işaret ederse kayıt o turda ertelenir ve günlüğe yazılır (track başına 4 sn önbellek).
- Katman `2.0.0-enhance.15`; servis işçisi kabuk v19. Davranış cihazda doğrulanacak; başarısızlık özgün sonucu korur.

## 2026-12-31 (güncelleme 15) — Katman v14: oran kontrolü, model seçimi, kadans, ses, günlük

- Kullanıcı geri bildirimiyle: (1) en-boy oranı kontrolü eklendi (`aspectPlausible` + birim test; kapıya "sörf tahtası" gibi şeklen imkânsız etiketler elenir), (4) model seçimi — varsayılan hızlı YOLO11n, YOLO11s varsa seçilebilir ve yoksa 11n'e düşülür, (11) tarama 5 ms tabanla başlar, gerçek kadans durum satırında gösterilir, ısınmada aralık uzar, (6 yerine) ses iyileştirildi — en iyi Türkçe ses seçimi + cümle cümle okuma, (12) tanılama günlüğü indirme.
- Ertelenenler: MobileNet çapraz doğrulama ve kırpma-yeniden sınıflandırma (sonraki katman), titreşim (beklemede). Reddedilenler: periyodik sahne özeti, konum hafızası, ağ göstergesi.
- Katman `2.0.0-enhance.14`; servis işçisi kabuk v18. Toplam test 79.

## 2026-12-31 (güncelleme 14) — Katman v13: algoritma (etiket oylaması, kutu biçimi düzeltmesi)

- Tracker: son 6 gözlemde puan-ağırlıklı etiket oylaması + EWMA güven (α=0,45); farklı etiket IoU ≥ 0,45 ile aynı track'e bağlanabilir, çoğunluk etiketi belirler. 2 yeni birim testi (toplam 78).
- Bulunan hata düzeltildi: `suppressOverlaps` ve `captureAnnotatedFrame` kutuyu dizi sanıyordu; çekirdek normalize `{x,y,w,h}` ürettiğinden bastırma hiç çalışmıyor, kaydedilen kareye kutu yakılmıyordu. Artık çekirdek `iou` + nesne biçimi kullanılıyor.
- Katman `2.0.0-enhance.13`; servis işçisi kabuk v17.

## 2026-12-31 (güncelleme 13) — Katman v12: görsel cila

- Katman kartı: degrade + `backdrop-filter` cam efekti, degrade başlık, gölgeli degrade birincil düğmeler, hap biçimli tanılama satırları; açık temada karşılıkları tanımlı.
- Algılama kutuları: yuvarlak köşe (`roundRectPath`), ışıklı gölge, etiket hapında güven yüzdesi; kaydedilen kareye de aynı biçim yansır.
- Kabuk düzeni/ekranları değişmedi (kullanıcı isteğiyle cila yalnızca katmana). Katman `2.0.0-enhance.12`; servis işçisi kabuk v16.

## 2026-12-31 (güncelleme 12) — Katman v11: yanlış etiket azaltma (saha geri bildirimi)

- Saha geri bildirimi: kapı "buzdolabı + sörf tahtası", şarj aleti "lavabo", saat "fare" olarak tanındı.
- Düzeltme: çakışan kutularda IoU ≥ 0,5 ise en güvenileni kalıyor (`suppressOverlaps`); kayıt/duyuru asgari güveni 0,45 (kullanıcı kaydırıcısı esas), anlatım 0,35 altı etiket kullanmıyor. Kutular görüntüde 0,25 eşiğiyle sürüyor.
- Katman `2.0.0-enhance.11`; servis işçisi kabuk v15. Gerçek sahnede yeniden denenmesi kullanıcının cihazında doğrulanacak.

## 2026-12-31 (güncelleme 11) — Katman v10: adaptif yüzde, damgalı indirme adı

- Durum satırı adaptif tarama artışını yüzde gösterir (`(adaptif +%N)`); profil aralığı taban alınır.
- İndirilen kare adı zaman damgalı: `om2-kare-YYYYMMDD-HHMMSS.jpg`.
- Katman `2.0.0-enhance.10`; servis işçisi kabuk v14.

## 2026-12-31 (güncelleme 10) — Katman v9: kareye zaman damgası

- `captureAnnotatedFrame` artık karenin sol altına yerel tarih/saat damgası (`stampText`) yakıyor; yalnızca yerel indirmede.
- Katman `2.0.0-enhance.9`; servis işçisi kabuk v13.

## 2026-12-31 (güncelleme 9) — Katman v8: STT dili cihaz dilinde

- Kabuk `startVoiceListening`: `rec.lang` sabit `tr-TR` yerine `navigator.language || "tr-TR"`; kabuk hash'i testte güncellendi (görünüm birebir).
- Katman sürümü `2.0.0-enhance.8`; servis işçisi kabuk v12.

## 2026-12-31 (güncelleme 8) — Katman v7: kutulu kare kaydetme

- `captureAnnotatedFrame`: indirilen/onizlenen kareye güncel algılama kutuları, Türkçe etiket ve güven yüzdesi yakılıyor; kutu sayısı tanılama günlüğüne yazılıyor.
- Yakma yalnızca yerel indirme içindir; sunucuya giden izinli kare kutusuz kalmaya devam eder (OM-001).
- v6 canlı doğrulaması: enhance.6 Pages'ta yayınlandı, CI + Pages koşuları başarılı.

## 2026-12-31 (güncelleme 7) — Katman v6: STT köprüsü, adaptif tarama, kare kaydetme

- V1 `askQuestion` sarıldı: mikrofonla sorulan sorular da önce yerel beyinden geçiyor (yanıtlanamazsa V1 akışı); eller-serbest dinleme döngüsü korunuyor.
- Adaptif tarama: kare süresi EWMA ile ölçülür; profil aralığının çok üstündeyse aralık uzatılır (en çok 2,5 sn), rahatsa kısaltılır; durum satırı gösterir.
- Kare kaydetme: düğmeyle son kare kartta önizlenir ve indirilebilir (yalnızca açık eylem; oturumda kalır).
- Open-vocab npm yoklaması (31 Ara): `@ultralytics/yolo` dışında doğrulanabilir web ağırlığı taşıyan paket bulunamadı; adaylar RKNN/Uygulama-içi biçimlerinde. Bu yüzden uygulama ertelendi (bkz. open-vocab değerlendirmesi).

## 2026-12-31 (güncelleme 6) — Katman v5: duyurular, günlük, eşik kaydırıcısı, tema

- Onaylanan nesneler artık duyuruluyor (balon + isteğe bağlı ses; karttan kapatılabilir) ve tanılama günlüğüne yazılıyor.
- Kart: eşik kaydırıcısı (profil üstü geçersiz kılma + sıfırlama), açık tema seçeneği, PWA "Ana Ekrana Ekle" düğmesi, son 12 olaylık günlük.
- `adapters.js`: OffscreenCanvas olmayan tarayıcılarda canvas yedeği (Safari uyumu).
- Sürüm 2.1.0; README canlı site + katman durumuyla güncellendi.

## 2026-12-31 (güncelleme 5) — Katman v4: kabuk güvenlik düzeltmesi + sunucu köprüsü

- Kabuk `app.js`: 5 `innerHTML` noktası DOM API'sine çevrildi (kamera seçici, toggle düğmesi, nesne/kişi listeleri; Sil düğmeleri addEventListener) — OM-005 kabukta da kapandı; statik test artık kabuk dosyalarını da kapsıyor. Yüz model URL'si `./vendor/models`.
- Kabuk `index.html`: face-api/coco-ssd/mobilenet/peerjs CDN etiketleri yerel `vendor/` dosyalarına alındı; 4 yeni vendor girdisi pinli SHA-256 ile eklendi (hash'ler npm tarball'larından sandbox'ta hesaplandı; nihai indirme doğrulaması CI'da). Katman, kitaplık yüklenemezse aynı sürümü CDN'den yedekler.
- `extractSettingsSecret` çekirdeğe taşındı + birim testli; enhance bunu kullanıyor.
- Sunucu köprüsü: karttan adres/token (yalnızca oturum), bilinmeyen soru → `/v1/assistant/ask`, düğmeyle izinli kare → `/v1/cloud/analyze` (OM-001). Sunucu yoksa/aksa V1 akışı sürer.
- Profiller (Hızlı/Dengeli/Tasarruf), IP kamera görselinde yerel YOLO, kadraj konumu cümleleri, konuşma hızı, tek seferlik karşılama balonu.
- Wake Lock zaten V1 kabuğunda var (chkBackgroundMode) — dokunulmadı.

## 2026-12-31 (güncelleme 4) — Katman v3: anahtar koruması, yerel sahne, a11y CSS

- Gemini anahtarı kalıcı ayarlardan (`anikolye_settings_v1`) oturum belleğine taşınıyor; yazmalar ayıklanıyor, okumalar geçici enjekte ediliyor — V1 akışı oturum boyu çalışır, anahtar diskte kalmaz (OM-003 hafifletmesi; tam çözüm sunucu).
- Sanitizasyona V1'in Sil düğmeleri için dar istisna (`deleteObject/Person`) eklendi; SVG `<script>` ve `xlink:href` de temizleniyor.
- Yerel YOLO açıkken sahne soruları (`scene.describe`) katmanın track'lerinden çevrimdışı yanıtlanıyor.
- Erişilebilirlik: `:focus-visible` halkası, 48px dokunma hedefleri, `prefers-reduced-motion` — katman `<style>` ile, kabuk değişmeden.
- Açık kelime hazinesi değerlendirildi (`docs/open-vocab-evaluation.md`): pinli ağırlık + CI doğrulaması olmadan uygulanmayacak.

## 2026-12-31 (güncelleme 3) — Katman v2: yerel YOLO algılama, eşik 0,25, etiket genişletme

- Çekirdek `confidenceThreshold` varsayılanı **0,45 → 0,25**; adapter ve YOLO postprocess varsayılanları aynı değere çekildi (testle sabitli).
- `v2-enhance.js` v2: vendor YOLO11n (ORT) ile kutulu yerel algılama, `#om2Overlay` canvas'ı, Tracker streak ≥2 onayıyla V1 deposuna kayıt, "Şimdi Tara" yerel yolu, ölçülen hız kartı. Vendor yoksa dürüst hata durumu; V1 akışı bozulmaz.
- MobileNet (alpha 1.0) kutusuz üst etiketi: 1000 ImageNet sınıfından Türkçe kısa sözlük + köpek ırkları indirgemesi; eşleşmeyen sınıf bildirilmez (OM-010).
- `LABEL_ALIASES_TR` eklendi (telefon→cep telefonu, koltuk→kanepe, fincan→bardak...); COCO dışı nesnelere sınıf uydurulmaz.
- `sw.js` kabuk v6 (`./v2-enhance.js` listede). Tarayıcı içi canlı algılama fiziksel cihazda doğrulanmalıdır.

## 2026-12-31 (güncelleme 2) — Üst katman v1: yerel beyin + hata düzeltmeleri

- `apps/web/v2-enhance.js` eklendi (sürüm `2.0.0-enhance.1`); `index.html`'e tek satırlık modül etiketi dışında kabuk dosyaları baytı baytına aynı kaldı (yeni index hash'i testte sabitli).
- Yerel beyin: `routeIntent` + `ObjectMemory`, V1'in `anikolye_objects_v1` deposunu okur; hafıza/yardım/kişi soruları internetsiz yanıtlanır, sahne/anlaşılmayan sorular V1'e bırakılır.
- `scrubFakePrecision` çekirdeğe eklendi (OM-011/022) ve birim testlerle kilitlendi; dinamik düğüm sanitizasyonu ve APK→V2 yönlendirmesi katmanda.
- Tarayıcı etkileşimi fiziksel cihazda ayrıca doğrulanmalıdır (sandbox'ta tarayıcı yok).

## 2026-12-31 (güncelleme) — V1 kabuğu birebir geçirildi

- Kullanıcı isteğiyle `apps/web/{index.html,styles.css,app.js,icon.svg}` V1 `docs/` dosyalarıyla **baytı baytına aynı** kopyalandı; `cmp` ve SHA-256 ile doğrulandı (sabitler `docs/design.md`'de).
- Önceki "rafine edilmiş" sürüm bu kayıtla geçersizdir; V1'in bilinen sorunları (CDN, `innerHTML`, tarayıcıda anahtar alanı) kabukta aynen mevcuttur — üst katman düzeltmeleri ayrıca planlandı (`docs/design.md`).
- `manifest.json` (V2 PNG ikon seti) ve `sw.js` (v5) korundu; statik testler birebirlik ve V2 katman temizliği için güncellendi.

## 2026-12-31 — Arayüz, V1 ana site düzenine geçirildi (önceki kayıt)

- `apps/web/{index.html,styles.css,app.js}` V1 ana sitesinin 5 ekranlı düzenine göre yeniden yazıldı ve rafine edildi (bkz. `docs/design.md`).
- `npm test`: **71/71 geçti** (yeni düzen için güncellenen statik test dahil).
- `check-secrets.mjs`: temiz.
- Yerel önizleme sunucusunda sayfa + varlıklar 200 doğrulandı; fiziksel kamerada canlı tarama bu sandbox ortamında doğrulanamadığı için **kullanıcı cihazında bakılması gerekir**.

## Daha önceki doğrulama (merge edilmiş sürüm) (§155-166, §173)

**Koşu tarihi:** 31 Aralık 2026 · **Ortam:** sandbox (Node v22.22.3, Linux) · **Komut:** `npm test`

## Sonuç özeti

```
# tests 71
# pass 71
# fail 0
```

71 testin dağılımı: çekirdek domain (tracker, detection, yolo postprocess, scheduler,
memory, intent, face+consent, pairing+cloudgate, config/errors/crypto, labels),
API (auth, CRUD, şifreleme, köprü, bulut kapısı, hız sınırı), web statik denetimleri
(XSS yok, manifest, erişilebilirlik tabanı).

## Betik kapıları

| Kontrol | Komut | Sonuç |
|---|---|---|
| Gizli değer taraması | `node scripts/check-secrets.mjs` | Temiz |
| Kasa ölçü tutarlılığı | `node scripts/check-dims.mjs` | Tutarlı (nominal) |
| Sentetik benchmark | `node scripts/benchmark.mjs` | tracker 5×600 kare ~9 ms; postprocess ~8 ms; scheduler maxConcurrent=1 |
| Model getirme | `node scripts/fetch-models.mjs` | Sandbox'ta 10/11 dosya indirildi + hash doğrulandı; `yolo11n.onnx` bu ortamda indirilemedi (ağ sınırı). **GitHub Actions CI koşusunda (31 Ara 2026, main) tüm dosyalar indirildi ve hash'ler doğrulandı — yeşil.** |

## Canlı duman testi (yerel önizleme sunucusu)

- `GET /` → 200 (sayfa, importmap doğru tanımlı)
- `GET /v1/health`, `/v1/status` → 200
- Statik dosyalar (app.js, çekirdek, vendor modelleri, ikonlar, sw.js) → 200
- API: hafıza kaydı yazıldı → asistan sorgusu doğru niyet + Türkçe yanıt + "şu anda orada olduğu anlamına gelmez" uyarısıyla cevap verdi.

## Doğrulanmadı (bilerek işaretli — §009)

- [ ] YOLO11n çıkarımı gerçek fotoğrafta (model dosyası ortamda yok; CI fetch adımı bekler)
- [ ] Gerçek telefon kamerası, BLE, ESP32 firmware, pil/ısı, 3B baskı
- [ ] TalkBack/VoiceOver ve kullanıcı testleri
- [ ] Android APK derlemesi ve cihaz kurulumu
- [ ] Yüz eşiği FAR/FRR kalibrasyonu

Bu liste boşaltılmadan ürün "fiziksel olarak doğrulandı" diye sunulamaz.
