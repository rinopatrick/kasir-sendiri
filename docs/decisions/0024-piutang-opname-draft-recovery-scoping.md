# 0024 — Piutang and opname draft recovery scoping

Tanggal: 2026-12-15

## Konteks

Audit `docs/reviews/pos-disconnect-resilience-2026-12.md` skenario 4 membuktikan dua data-loss client-side: catatan follow-up piutang yang belum submit hilang saat refresh, dan qty/catatan hitung opname yang belum ditekan `Simpan` hilang saat refresh. Keputusan `docs/decisions/0023-pos-cart-draft-recovery-scoping.md` sudah menetapkan pola durable draft POS: scope ketat, payload fail-closed, restore banner eksplisit, dan server tetap otoritas.

## Keputusan

1. **Draft follow-up piutang scoped per `(userId, deviceId, locationId)`.** Form tidak punya shift kasir, jadi lokasi kerja adalah scope operasional terkecil yang tersedia. Draft tidak pernah berpindah otomatis antar-user, device, atau lokasi. Ketika scope lokasi berubah, form memuat draft milik scope baru atau kosong; draft scope lama tetap tersimpan di key lama.
2. **Isi draft piutang diminimalkan.** Hanya `invoiceId`, `outcome`, `promiseDate`, `note`, metadata scope, versi schema, dan `savedAt`. Payload corrupt, schema/version mismatch, atau scope embedded berbeda dihapus fail-closed. Submit sukses dan aksi `Hapus draft` membersihkan key. Endpoint follow-up belum punya idempotency key, jadi draft ini hanya recovery input; ia tidak mengklaim menyelesaikan ambiguity submit-in-flight piutang.
3. **Draft opname scoped per `(userId, deviceId, locationId, sessionId)`.** Session opname adalah unit kerja otoritatif yang lebih sempit daripada shift. Draft hanya menyimpan input per-line yang belum server-side: qty mentah, catatan hitung, konfirmasi nol, idempotency key submit line, metadata versi, dan `savedAt`.
4. **Resolusi konflik opname: server snapshot wins, never merge.** Setiap line draft menyimpan `sessionVersion`, `lineVersion`, dan `serverCountedQty` yang terlihat saat input ditulis. Restore hanya boleh mengisi input bila semua fakta ini masih sama persis pada detail server terbaru: sesi masih `counting`, line masih ada dan belum `posted`, `sessionVersion` sama, `lineVersion` sama, dan `(server line countedQty ?? null)` sama dengan baseline draft. Bila salah satu berbeda, draft line itu dianggap basi, tidak dipulihkan, dan dibuang dari payload lokal saat sinkronisasi berikutnya. Ini sengaja konservatif: request yang response-nya hilang tetapi ternyata sudah server-side akan terlihat sebagai server newer dan tidak di-restore sebagai input lama; hitungan tersebut sudah aman di server. Bila request memang belum commit, fakta server tidak berubah sehingga draft dan idempotency key yang sama dipulihkan untuk retry.
5. **Save sukses opname menghapus draft line lebih dulu.** Setelah server mengakui `Simpan`, input lokal dibersihkan dan durable line draft dihapus sebelum detail refresh. Input yang memang belum disimpan pada line lain tetap dipulihkan dari storage.
6. **Recovery tidak silent.** Kedua layar memakai banner `draft-recovery-banner` yang sama dengan kasir, `role="status"`, copy “Draft piutang/opname dipulihkan”, serta aksi eksplisit `Lanjutkan draft` dan `Hapus draft`. Banner opname juga memberi tahu jumlah draft basi yang tidak dipulihkan karena server lebih baru.
7. **Storage best-effort.** Kegagalan localStorage tidak memblokir follow-up atau count. Data lokal diminimalkan tetapi tidak dienkripsi, dengan model ancaman sama seperti `docs/decisions/0023-pos-cart-draft-recovery-scoping.md`.

## Konsekuensi

- User lain atau device lain tidak dapat mewarisi catatan piutang/qty opname meski memakai browser profile yang sama.
- Restore opname tidak pernah menimpa fakta server; ia hanya mengisi ulang input client bila server membuktikan tidak ada mutation baru pada baseline line tersebut.
- Draft piutang tidak menyelesaikan duplikasi submit-in-flight karena kontrak endpoint belum idempotent. Itu memerlukan keputusan/server contract terpisah dan sengaja tidak diklaim dalam lane client ini.
