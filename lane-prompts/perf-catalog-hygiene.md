Kamu lane implementasi perf/catalog-hygiene untuk repo KasirSendiri (POS offline-first, node:sqlite, TypeScript ESM).

## Tugas
Implementasikan rekomendasi **P2-5** dari `docs/reviews/performance-index-analysis-2026-12.md` (baca bagian P2-5 + evidence product search/kartu stok):

1. Index hygiene: `items_name_idx ON items(name)` dan `movements_item_id_idx ON movements(item_id, id)`. Migration production: gunakan **v22** saja (v20/v21/v23 dipakai lane lain). Sertakan regression EXPLAIN test.
2. Client-side product search: buat `Map` dari `sku.toLowerCase()` (dan/atau key search yang relevan — baca dulu kode search kasir client yang sekarang) ke item saat bootstrap berubah, menggantikan scan linear per input. Ini bagian terpenting lane ini — worst-case miss p50 1,419 ms menjadi lookup O(1).
3. Hardening kartu stok sesuai dokumen bila ada yang executable tanpa menyentuh write path movements (write path adalah domain lane lain — kamu hanya boleh menambah index + membaca).

## Batasan keras
- Kerja HANYA di worktree branch ini. Dilarang push/merge/rebase/PR.
- **Commit adalah deliverable wajib**.
- Jangan menyentuh: movement posting write path, receivables, accounting reports, fraud findings. Domainmu: index migration + client search/lookup + kartu stok read hardening.
- UI berubah → lifecycle repo mewajibkan frontend-ui-engineering + anti-slop review sebelum merge; karena perubahanmu behavioral-internal (bukan visual), cukup pastikan tidak ada regresi render/UX sama sekali — search harus terasa identik selain lebih cepat.
- TDD red-green-refactor: test correctness search (hasil identik untuk fixture, case folding, partial match semantics sesuai behavior sekarang) dulu. Behavioral compatibility adalah constraint utama — jangan mengubah ranking/hasil yang user lihat kecuali memang bug yang terdokumentasi.

## Verifikasi wajib
- `npm run verify` hijau penuh.
- Evidence kecil di `docs/reviews/perf-p2-5-evidence.md`: EXPLAIN untuk index baru + timing search miss worst-case before/after.

## Laporan akhir
Ringkas bahasa Indonesia: perubahan, file, verify, before/after, keputusan owner tersisa.
