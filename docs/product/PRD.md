# Oculus Mini 2 — Ürün Gereksinimleri Belgesi (PRD)

Sürüm geçmişi: v2.0.0 (ilk V2 seferi). Her gereksinim benzersiz ID taşır; kod, test ve
dokümantasyon bu ID'lere bağlanabilir (§041).

## Amaç ve sınırlar (§002)

Oculus Mini 2, kamera ile çevredeki nesneleri algılayıp kısa Türkçe sesli açıklamalar
sunan, yalnızca açık izinle eklenmiş tanıdık kişileri cihaz içinde eşleştiren ve
eşyaların **en son ne zaman görüldüğünü** hatırlatan giyilebilir yardımcı sistemdir.
**Tıbbi tanı/tedavi cihazı değildir**; beyaz baston, rehber köpek, refakatçi veya
profesyonel destek yerine geçmez. Yol güvenliği ve kesin kimlik hükmü kapsam dışındadır.

## Hedef kullanıcılar (§042)

Üç profil için bkz. `docs/product/users.md` (az gören/görme engelli kullanıcı; hafıza
desteği isteyen kullanıcı; kurulumda yardımcı yakın).

## Gereksinimler ve izlenebilirlik

| ID | Gereksinim | Bileşen | Kanıt (test/doküman) |
|---|---|---|---|
| REQ-PRIV-01 | Kareler kullanıcı işlemi + açık izin olmadan buluta gönderilmez (§109) | `packages/core/src/cloudgate.js` | `cloudgate.test` (OM-001) |
| REQ-PRIV-02 | Bulut önerisi trackId+frameId'ye bağlı, ikinci görüş olarak işaretli (§080) | `cloudgate.js` | `cloudgate.test` (OM-012) |
| REQ-PRIV-03 | API anahtarları istemcide/bundle'da olmaz; yalnızca sunucu ortamından okunur (§108) | `services/api/server.js` | `api.test` ayarlar; `check-secrets` |
| REQ-PRIV-04 | Yüz verisi varsayılan kapalı, izin kayıtlı, şifreli, silinebilir (§105-107) | `face.js`, `consent.js`, `crypto.js`, API store, web `SecureProfileStore` | `face-consent.test`, `api.test` (OM-004/007) |
| REQ-PRIV-05 | Köprüde 4 haneli kod yetki vermez; tek kullanımlık süreli bilet gerekir (§114) | `pairing.js`, API `/v1/pairing/*` | `pairing-cloudgate.test`, `api.test` (OM-002) |
| REQ-PRIV-06 | Yerel API loopback varsayılanı + token + hız/boyut sınırı (§111) | `services/api/server.js` | `api.test` (OM-006) |
| REQ-ACC-01 | Sınıflandırma konum uydurmaz; mesafe iddiası üretilmez (§071/082) | `detection.js` | `detection.test` (OM-010/011) |
| REQ-ACC-02 | Aynı sınıf nesneler ayrı trackId ile izlenir; streak track bazında (§073/076) | `tracker.js` | `tracker.test` (OM-009/030) |
| REQ-ACC-03 | Tarama döngüsü backpressure uygular; ölçülen hız gösterilir (§087) | `scheduler.js` | `scheduler.test` (OM-008) |
| REQ-MEM-01 | "Son görüldü" ≠ "şu anda orada"; zone uydurulmaz (§092-094) | `memory.js` | `memory.test` (OM-026) |
| REQ-MEM-02 | Saklama: süre+kapasite politikası, dışa/içe aktarma (§110/195-196) | `memory.js`, web Hafıza bölümü | `memory.test` |
| REQ-AST-01 | Türkçe niyet yönlendirici; anlaşılmayanda netleştirme (§097/102) | `intent.js` | `intent.test` |
| REQ-FACE-01 | Yüzde "doğruluk olasılığı" sunulmaz; kalite kapısı + çok örnek (§106/158) | `face.js` | `face-consent.test` (OM-022/029) |
| REQ-SEC-01 | XSS: metinler textContent ile; inline handler yok (§113) | `apps/web` | `web-static.test` (OM-005) |
| REQ-PERF-01 | Hız/çıktı dürüst ölçümü; sentetik ve cihaz ölçümü ayrılır (§143-154) | `scripts/benchmark.mjs`, Tanılama | `docs/performance.md` |
| REQ-PLAT-01 | Web/PWA ve API aynı çekirdeği kullanır; tek API sözleşmesi (§118-126) | `packages/core`, `/v1/*` | `api.test` sözleşme; ADR-0001/0005 |

## Kapsam (§044)

**İçinde:** kamera tarama + yerel nesne algılama, Türkçe açıklama, son-görülme hafızası,
Türkçe sesli yanıt/soru, yerel veri yönetimi, izinli cihaz eşleştirme, temel pil telemetrisi (tarayıcı destekliyorsa), PWA çevrimdışı kabuk.

**Dışında:** tıbbi teşhis, yol geçiş güvenliği, doğrulanmamış mesafe talimatı, otomatik
kişi gözetimi, arka planda sınırsız tarama iddiası, fiziksel kolye firmware (taslak; bkz. `firmware/esp32`).

## Ölçülebilir hedefler

- Birim/API testleri temiz checkout'ta tek komutla yeşil (`npm test`).
- Tarayıcıda ölçülen tarama hızı Tanılama'da gerçek değerle gösterilir; hedef aralık iddiası ölçüme dayanır.
- Gizli değer taraması ve ölçü tutarlılığı CI kapısından geçer.

## Riskler

Bkz. `docs/security/threat-model.md` ve `docs/known-limitations.md`.
