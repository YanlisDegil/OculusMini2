# Oculus Mini 2 — Malzeme Listesi (BOM)

> **Durum:** Bu liste, V1 belgelerindeki tasarım niyetine dayanır. Parça numaraları
> gerçek kart/pil/hoparlör seçilip datasheet ile doğrulanmadan "kesin model"
> sayılmamalıdır (§130). "Doğrulanacak" işaretli satırlar satın alma öncesi
> ölçüm/kontrol gerektirir.

| # | Parça | Aday / niyet | Parça no. | Durum |
|---|---|---|---|---|
| 1 | Ana kart + kamera | Seeed XIAO ESP32-S3 Sense (OV2640 kamera dahil) | — | Doğrulanacak (V1 belgeleri bu kartı gösteriyor; repoda firmware yoktu) |
| 2 | Pil | 3,7 V Li-Po poşet hücre, koruma devreli | — | Doğrulanacak (kapasite/ölçü/kablo yolu; `dimensions.json`) |
| 3 | Şarj/koruma | USB-C girişli şarj + aşırı şarj/deşarj koruma devresi | — | Doğrulanacak |
| 4 | Hoparlör | Mini hoparlör Ø15 mm (aday) | — | Doğrulanacak (akustik test §136) |
| 5 | Düğme | Dokunsal (tactile) düğme | — | Doğrulanacak (konum/debounce §137) |
| 6 | Kasa | 3B baskı, 50,5×69×18,2 mm nominal (tek kaynak: `dimensions.json`) | — | Baskı toleransı doğrulanacak (§134-139) |
| 7 | Askı | Boyun askısı bağlantısı | — | Doğrulanacak (ergonomi §139) |

## Pil güvenliği notu (§135)

Pil ve koruma devresi parça kodu sabitlenmeden prototip kullanıcıya verilmez.
Hasarlı/şişmiş pil kullanılmaz. Şarj akımı ve sıcaklık davranışı üretici
sınırları içinde belgelenmelidir; giyilebilir kasada cilt temasına uygun
malzeme ve uzman gözden geçirmesi önerilir.
