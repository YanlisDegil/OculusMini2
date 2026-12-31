# Performans ve Ölçüm (§143-154)

## Dürüstlük kuralı

Bu belgede iki ölçüm türü **karıştırılmaz**:

1. **Sentetik (bu makine):** `node scripts/benchmark.mjs` — saf JS hesap yükü.
2. **Cihaz ölçümü:** Gerçek telefon/kart üzerinde kamera + model + pil/ısı ile.

"0,5 saniyede bir tarama" gibi vaatler yalnızca cihaz ölçümü hedefi tutturursa UI'da gösterilir.
Uygulamanın Tanılama bölümü **ölçülen** tamamlanan tarama/sn, p50/p95 süre ve atlanan
kare sayılarını gösterir (OM-008 düzeltmesi).

## Sentetik sonuçlar (31 Ara 2026, sandbox CPU)

```
tracker 5 nesne x 600 kare: ~10 ms
yolo postprocess [84x8400] (1 aday): ~6 ms
scheduler: completed~20/500ms, fps~40 (hedef 25ms), maxConcurrent=1
```

Not: Bu değerler cihaz tarama hızını temsil etmez; yalnızca döngü ve postprocess
maliyetinin üst sınır algısını verir. Kesin değerler `docs/test-report.md` içindeki
koşu çıktısında saklanır.

## Cihaz benchmark prosedürü (yapılacak)

1. Referans cihazı ve sürümleri kaydedin (telefon modeli, Android, tarayıcı/APK, aydınlatma, çözünürlük).
2. Tanılama bölümünden 60 sn ölçün: ölçülen tarama/sn, p50/p95 çıkarım, RAM (cihaz araçları), sıcaklık.
3. Nesne yoğunluğu testi: 1 / 5 / 10 aynı sınıf nesne ile kare başına track sayısı.
4. Pil: 15 dk sürekli taramada % düşüş; ısınma davranışı ve adaptif kademe tepkisi.
5. Sonuçları bu dosyaya tarih + cihaz bilgisiyle ekleyin; hedefe ulaşılamayan hücreyi boş bırakmayın, "ölçülmedi" yazın.

## Hedef değerler (cihazda doğrulanacak)

| Metrik | Hedef | Durum |
|---|---|---|
| Ölçülen tarama hızı | ≥ 1 sn'de 1 (orta sınıf telefonda) | Ölçülmedi |
| p95 çıkarım süresi | < 400 ms | Ölçülmedi |
| Eşzamanlı iş | 1 (üst üste binme yok) | Sentetikte doğrulandı |
| Pil (15 dk) | <%5 kayıp (hedef) | Ölçülmedi |
