# Tasarım Soy Ağacı — V1'den V2'ye (görünüm birebir + güvenlik düzeltmeleri)

Arayüz kabuğu V1 ana sitesinden (`cengizcaglar973-sys/Oculus-Mini`, `docs/`)
alındı. **Görünüm birebirdir** (aynı HTML yapısı/CSS). Kullanıcının 31 Ara 2026
onayıyla ("aklına gelen tüm yükseltmeleri yap") kabuk kodunda güvenlik
düzeltmeleri yapıldı; dosyalar hash sabitleriyle test altındadır
(`packages/core/test/web-static.test.js`).

## Kabuk dosyalarının durumu

| Dosya | Durum |
|---|---|
| `index.html` | V1 ile aynı yapı; CDN scriptleri yerel `vendor/` dosyalarına alındı, tek satırlık `v2-enhance.js` etiketi |
| `styles.css` | V1 ile **baytı baytına aynı** |
| `app.js` | V1 ile aynı akış/görünüm; 5 `innerHTML` noktası DOM API'sine çevrildi (OM-005 kapandı), yüz modeli URL'si `./vendor/models` |
| `icon.svg` | V1 ile **baytı baytına aynı** |

Pinli hash'ler: index `e3482bb7…0ca4`, app `e94afc9d…019f6`,
styles `3c405a1b…02d64`, icon `75f10c5d…4079` (tam değerler testte).

## Üst katman — `apps/web/v2-enhance.js` (sürüm 2.0.0-enhance.4)

1. **Yerel beyin:** hafıza/yardım/kişi sorularını çekirdek `routeIntent` +
   V1 nesne deposu üzerinden internetsiz yanıtlar.
2. **Sahte hassasiyet temizliği:** "%92 güven" ve kutudan metre mesafesi
   metinlerini kaldırır; pil yüzdesine dokunmaz (OM-011/022).
3. **Dinamik düğüm sanitizasyonu:** sonradan eklenen öğelerden olay
   yöneticisi niteliklerini/`javascript:` adreslerini söker (kabuk artık
   innerHTML üretmediği için ikinci hat).
4. **APK↓ bağlantısı** V2 deposunun releases sayfasına yönlendirilir.
5. **Durum kartı:** model mevcudiyeti, anahtar durumu, profiller.
6. **Yerel YOLO algılama:** vendor YOLO11n + ORT, eşik config'den (0,25),
   `#om2Overlay` canvas'ı, streak onayıyla V1 deposuna kayıt, ölçülen hız.
   Cihaz + IP kamera görselinde çalışır. "Şimdi Tara" yerel modda katmana gider.
7. **MobileNet kutusuz etiketi:** alpha 1.0, 1000 sınıf, Türkçe kısa sözlük.
8. **Anahtar koruması:** V1'in kalıcı ayarındaki Gemini anahtarı oturum
   belleğine alınır (ayıklama çekirdekte `extractSettingsSecret`, testli).
9. **Yerel sahne anlatımı:** kadraj konumu (sol/orta/sağ) dahil.
10. **Erişilebilirlik CSS'i:** odak halkası, 48px hedefler, azaltılmış hareket.
11. **Sunucu köprüsü (v4):** adres/token yalnızca oturum belleğinde;
    bilinmeyen sorular `services/api`'ye gider, kare yalnızca düğmeyle
    ve izin bayraklarıyla sunucuya gider (OM-001). Token yoksa sunucu
    kendi politikasıyla reddeder.
12. **Tarama profilleri (v4):** Hızlı/Dengeli/Tasarruf (aralık + eşik).
13. **Konuşma hızı + karşılama balonu (v4).**
14. **CDN yedeği (v4):** vendor kitaplıklarından biri yüklenemezse aynı
    sürüm CDN'den yedeklenir; site kilitlenmez.
15. **Onay duyurusu (v5):** streak onayıyla kaydedilen nesneler sohbette
    "Görüldü: X" balonuyla duyurulur (sesli okunabilir; karttan kapatılır).
16. **Tanılama günlüğü (v5):** son 12 olay kartta listelenir (bu oturum).
17. **Eşik kaydırıcısı (v5):** profil üstü geçersiz kılma (0,10–0,60) +
    "Sıfırla"; etkin eşik durum satırlarında gösterilir.
18. **Açık tema + PWA kurulumu (v5):** `body.om2-light` değişken üzerine
    yazımı; `beforeinstallprompt` yakalanır, düğme yalnızca kurulabilirse görünür.
19. **Sesli soru köprüsü (v6):** V1'in `askQuestion` işlevi sarılır; mikrofonla
    sorulan sorular da önce yerel beyinden geçer, yanıtlanamazsa V1 akışı sürer.
20. **Adaptif tarama (v6):** ölçülen kare süresi (EWMA) profil aralığını
    aşarsa aralık otomatik uzar/kısalır (450 ms–2,5 sn); durum satırı gösterir.
21. **Kare kaydetme (v6):** düğmeyle son kare önizlenir/indirilir; kare
    yalnızca açık eylemle alınır, oturum dışında saklanmaz.
22. **Kutulu kare (v7):** indirilen kareye güncel algılama kutuları ile
    Türkçe etiket ve güven yüzdesi yakılır (`captureAnnotatedFrame`).
    Yakma yalnızca yerel indirme içindir; sunucuya giden kare kutusuzdur.
23. **STT dili (v8):** konuşma tanıma dili sabit `tr-TR` yerine cihaz
    dili (`navigator.language`, yedek `tr-TR`); yanıt sesi Türkçe kalır.
24. **Zaman damgası (v9):** kutulu kareye tarih/saat damgası yakılır;
    kaydedilen görüntü kendi başına kanıtlanabilir olur.
25. **Adaptif yüzde + damgalı ad (v10):** durum satırı adaptif aralığın
    profil üzerine artışını yüzde gösterir (`+%N`); indirilen kare adı
    `om2-kare-YYYYMMDD-HHMMSS.jpg` biçiminde zaman damgalıdır.
26. **Yanlış etiket azaltma (v11):** aynı bölgeye binen kutularda IoU ≥ 0,5
    ise yalnızca en güvenileni kalır (`suppressOverlaps`); kayıt/duyuru
    asgari güveni 0,45 (kaydırıcı geçersiz kılması esas alınır), canlı
    anlatım 0,35 altı etiketleri kullanmaz. Saha geri bildirimi: kapı →
    "buzdolabı + sörf tahtası", şarj aleti → "lavabo", saat → "fare".
27. **Görsel cila (v12):** katman kartı cam efektli degrade olur; düğmeler
    degrade + gölgeli, tanılama satırları hap biçiminde, algılama kutuları
    yuvarlak köşeli/parlak gölgeli ve yüzdeli çizilir. Kabuk ekranları ve
    düzeni değişmez; cila yalnızca katman öğelerine uygulanır.
28. **Etiket oylaması + güven yumuşatma (v13):** tracker her track için son
    6 gözlemi tutar; etiket puan-ağırlıklı çoğunlukla sabitlenir, güven
    EWMA (α=0,45) ile yumuşar. Ayrıca kutu biçimi düzeltmesi: çakışma
    bastırma ve kareye kutu yakma artık çekirdeğin normalize `{x,y,w,h}`
    kutularını kullanır (önceki dizi varsayımı bastırmayı sessizce devre
    dışı bırakıyordu; kare yakma kutusuz kaydediyordu).
29. **Oran kontrolü + model + kadans + ses + günlük (v14):** sınıf bazlı
    en-boy oranı akıl kontrolü (`aspectPlausible`, kare oranıyla düzeltilir);
    model seçimi kartta, varsayılan hızlı YOLO11n, YOLO11s dosyası yoksa
    11n'e düşülür; tarama 5 ms tabanla başlar (gerçek kadans durum
    satırında ölçülerek gösterilir, ısınmada aralık 2,5 sn'ye uzayabilir);
    TTS en iyi Türkçe sesi seçip cümle cümle okur; tanılama günlüğü
    `.txt` indirilebilir.
30. **Kırpma + çapraz doğrulama (v15):** küçük/kararsız algılamaların bölgesi
    kırpılıp büyütülerek yeniden çıkarım yapılır (`reclassifyCrops`, kare
    başına en çok 2); kayda aday track'lerin bölgesi MobileNet ile
    denetlenir, güçlü uyumsuzlukta kayıt ertelenir (`crossCheckBlocked`).
    İki adım da başarısızsa özgün sonuç korunur; kutular etkilenmez.

## Bilinen gerilemeler / sınırlar

| Konu | Durum |
|---|---|
| Kabuk `innerHTML` (OM-005) | **Düzeltildi** (DOM API; test kabuğu da kapsar) |
| CDN kitaplıkları | **Yerelleştirildi** (vendor, pinli hash); yüklenemezse CDN yedeği |
| COCO/MobileNet ağırlıkları | Hâlâ uzak sunucudan iner (yerel YOLO çevrimdışı yoldur) |
| Gemini anahtarı tarayıcıda (OM-003) | Kalıcı depoda değil, oturum belleğinde; sunucu köprüsü v4'te |
| "% güven" / bbox mesafesi (OM-011/022) | Temizleniyor; kabuk artık nesne listesinde yüzde basmıyor |
| Dokunma hedefi / odak / hareket | Katman CSS'i ile düzeltildi |
| Open-vocab sınıflar | Değerlendirildi (`docs/open-vocab-evaluation.md`); ağırlık pinleri sandbox'ta doğrulanamadığı için uygulanmadı |

## Birebir olmayan, V2'de korunan dosyalar

- `manifest.json` — V2 PNG ikon seti. Görsel fark üretmez.
- `sw.js` — V2 servis işçisi (kabuk sürüm v19).
- `src/adapters.js`, `packages/core/`, `services/api/` — V2 çekirdeği + API.

## Not

V1 deposunda kök `LICENSE` bulunmuyor; tasarım ve ikon, kullanıcının açık
isteğiyle kendi projesi olan V1'den alındı. V2 kodu AGPL-3.0 lisanslıdır
(bkz. ADR-0002). V1 deposuna hiçbir yazma yapılmadı.
