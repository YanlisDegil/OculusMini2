# Gizlilik Rehberi (§104-111, §171)

## Varsayılanlar

| Alan | Varsayılan | Nerede tutulur |
|---|---|---|
| Bulut yapay zekâsı | **Kapalı** | Açılsa bile kare yalnızca düğme eylemiyle gider |
| Kişi tanıma | **Kapalı** | Açılsa bile yalnızca izinli, şifreli, yerel profiller |
| Telemetri | Yok | Tanılama kayıtları cihazdan çıkmaz |
| API anahtarı (istemci) | Saklanmaz | Yalnızca oturum belleği; üretimde sunucu env |

## Hangi veri cihazdan çıkar?

- **Hiçbiri (varsayılan):** Kamera kareleri, hafıza kayıtları ve yüz tanımlayıcıları cihazda kalır.
- **Köprü açıkken:** Kamera görüntüsü WebRTC ile eşleşmiş cihaza gider (biletli, süreli).
- **Bulut incelemesi açılırsa:** Yalnızca düğmeye bastığınız kare, yapılandırılmış sunucudaki sağlayıcıya gider. Önce Gizlilik bölümünde iznin açık olması gerekir.

## Saklama ve silme

- Nesne hafızası: ayarlanabilir süre (varsayılan 90 gün) + kapasite sınırı; dolunca en eski kayıt düşer.
- Yüz profilleri: izni iptal ettiğiniz anda profil ve tanımlayıcıları silinir ve silindiği doğrulanır.
- "Tüm verilerimi sil" (Gizlilik bölümü): hafıza, izin kayıtları, profiller ve yerel ayarlar silinir.
- Dışa aktarma (JSON) yalnızca kendi cihazınızda üretilir; yüz tanımlayıcıları dışa aktarım dosyasına **girmez**.

## İzin kayıtları

Her izin; kişi, amaç ve tarih bilgisini taşır ve Gizlilik bölümünde listelenir. İzin geri alınabilir; geçmiş kayıt iptal durumu ile görünür kalır.
