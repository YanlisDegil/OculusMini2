# ADR-0003 — Yüz tanıma: yalnızca yerel, izinli, şifreli; olasılık iddiasız

- **Tarih:** 2026-12-31
- **Durum:** Kabul edildi

## Karar

- Yüz tanıma varsayılan **kapalıdır**. Profil ancak kayıtlı izin (kişi, amaç, tarih) ile oluşturulur.
- Kayıt çok örneklidir (varsayılan 3 kaliteli örnek); tek örnek yalnızca "sınırlı güvenilirlik" işaretli ve açık tercihle kabul edilir.
- Tanımlayıcılar buluta/macihaza düz metin yazılmaz: web'de AES-256-GCM (anahtar IndexedDB'de extractable olmayan CryptoKey), API'de alan bazlı AES-GCM (anahtar yoksa kayıt reddi).
- Eşleşme sonucu bir **olasılık/yüzde değildir**; Öklid uzaklığı + eşik döner. FAR/FRR ölçülmeden doğruluk iddiası yapılmaz.
- Tanınmayan kişiye isim tahmini yapılmaz.

## Alternatifler

- Bulut yüz servisi: mahremiyet ve maliyet nedeniyle reddedildi.
- V1 davranışı (düz localStorage + `%` olasılık): OM-004/022 bulgularıyla reddedildi.

## Sonuçlar

- Kullanıcı testi ve eşik kalibrasyonu için etiketli fixture seti hâlâ gerekir (§158); bu sürüm kural ve depolama katmanını kapatır, ölçümü kapatmaz.
