# Oculus Mini 2 — Donanım Kasası

## Tek ölçü kaynağı (§134, OM-024)

Tüm ölçüler **`dimensions.json`** dosyasında tanımlıdır. V1'de README (48×66×17,5 mm)
ile CAD/STL (50,5×69×18,2 mm) farklı değerler veriyordu; V2'de CAD değerleri
geçici nominal olarak alındı ve her yerde bu dosyadan türetilmesi zorunludur:

```bash
node scripts/check-dims.mjs   # dimensions.json <-> case.scad tutarlılığı
```

> Bu değerler datasheet ve fiziksel baskı ölçümü ile doğrulanmadan nihai sayılmaz.

## Dosyalar

| Dosya | Açıklama |
|---|---|
| `dimensions.json` | Tek kaynak nominal ölçüler (kasa, pil, kamera, hoparlör, düğme, USB-C) |
| `case.scad` | Parametrik OpenSCAD; kamera/hoparlör/düğme/USB-C açıklıkları gerçek Boolean delik |
| `BOM.md` | Malzeme listesi (çoğu satır "doğrulanacak") |
| `pinout.md` | Pin bağlantı taslağı (datasheet ile doldurulacak) |

## Doğrulama durumu (§138-142)

- [ ] STL üretimi (OpenSCAD veya slicer) — bu repoda STL üretilmedi
- [ ] Mesh watertight/manifold kontrolü ve slicer önizlemesi
- [ ] Fiziksel baskı toleransı ve elektroniklerin kasaya oturması
- [ ] Pil bölmesi, ısı ve şarj davranışı (uzman gözden geçirmesiyle)
- [ ] Ağırlık/ergonomi denemesi, dokunsal düğme bulunabilirliği

Hiçbiri bu oturumda yapılmadı; simülasyon/çizim sonucu bu listede "test edildi"
olarak işaretlenmez (§009).
