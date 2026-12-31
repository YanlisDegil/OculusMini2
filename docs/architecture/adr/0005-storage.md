# ADR-0005 — Depolama: web IndexedDB + API SQLite (alan bazlı şifreleme)

- **Tarih:** 2026-12-31
- **Durum:** Kabul edildi

## Karar

- **Web (yerel mod):** Nesne hafızası IndexedDB; hassas olmayan ayarlar localStorage (yalnızca ayar — anahtar/token asla); yüz profilleri şifreli blob'lar.
- **API (yerel sunucu):** SQLite (`node:sqlite`), `PRAGMA user_version` ile şema sürümü, indeksler (etiket, son görülme). Yüz tanımlayıcıları AES-256-GCM alan şifrelemesiyle; anahtar kaybında veri okunamaz (kurtarma stratejisi: anahtarı `.env` dışında yedeklemeyen kullanıcı profilleri yeniden kaydedilir — API anahtarı gibi gizliler zaten saklanmaz).
- Saklama politikası: varsayılan 90 gün + 500 kayıt; süre/kapasite aşımında en eski kayıt düşer ve politika UI'da görünürdür.
- Dışa/içe aktarma: schema=1 JSON; alan dönüşümü `docs/migration-v1-v2.md` içindedir.

## Sonuçlar

Migration ve export/import testleri `memory.test` + API testleriyle kapsanır. Tek kullanıcılı yerel API için JSON store yerine SQLite seçildi çünkü sorgu/indeks ve stdlib desteği hazırdı.
