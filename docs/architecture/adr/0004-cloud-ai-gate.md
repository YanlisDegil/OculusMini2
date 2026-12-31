# ADR-0004 — Yerel/bulut ayrımı ve VLM ikinci görüş kapısı

- **Tarih:** 2026-12-31
- **Durum:** Kabul edildi

## Karar

- Varsayılan çalışma **yerel**: algılama, hafıza ve asistan internetsiz çalışır.
- Kare buluta ancak (1) bulut izni açık VE (2) kullanıcı o kare için açık işlem yaptıysa gider. Otomatik tarama döngüsü asla gönderim yapmaz. Gönderim anında görünür gösterge zorunludur.
- VLM yanıtı yapılandırılmış JSON şemasıyla doğrulanır; izinli etiket listesi dışında ve şema dışı yanıt reddedilir.
- Düzeltme bir **trackId + frameId** çiftine bağlanır ve süreliyidir; sınıf genelinde uygulanmaz. Sonuç "ikinci görüş önerisi" olarak işaretlenir, kesin gerçek gibi sunulmaz.
- Bulut anahtarı yalnızca API sunucusunda ortam değişkeniyle tutulur; istemci bundle'ında anahtar bulunmaz.

## Sonuç

OM-001 (onaysız gönderim) ve OM-012 (sınıf geneli yeniden adlandırma) kök nedenleriyle kapatılır; kapı `cloudgate.js` + API testleriyle pinlenir.
