# Posting engine provisional controls

Status: **proposed — pending Patrick ownership gate**, 2026-11-30.

## Context

Adversarial review menemukan validasi posting awal bisa ditembus melalui NaN, adjustment oleh kasir, reversal yang membuat stok negatif, actor yang tidak tersimpan, retry non-idempotent, dan cost evidence yang lemah.

## Implementasi sementara yang sekarang diuji

- Semua posting berjalan dalam `BEGIN IMMEDIATE` dan request envelope `posting_requests` sehingga retry dengan key+payload yang sama mengembalikan hasil awal.
- `movements.actor_id` menyimpan actor yang diberikan service; autentikasi nyata belum ada.
- Adjustment memerlukan admin atau permission `inventory_adjust` plus note.
- Reversal admin-only, unik per movement lewat partial unique index, dan tidak boleh membuat stok negatif kecuali policy eksplisit mengizinkan.
- Sale menyimpan `unit_cost` saat posting; positive adjustment wajib `unitCost`; unvalued stock membuat sale/transfer/negative adjust ditolak.
- Discount, qty, price, id, actor, dan policy divalidasi runtime, bukan hanya TypeScript.

## Pertanyaan yang HARUS diputuskan Patrick sebelum merge/fase berikutnya

1. Cost basis final: moving average seperti implementasi sementara, latest cost, FIFO layers, atau AVG ala Ketoko?
2. Negative stock: block total, admin override, atau pengecualian tertentu?
3. Discount cap: global, per role, atau per item? Berapa nilai awal?
4. Rounding rupiah untuk diskon persen: round/floor/ceil dan kapan?

## Residual yang disadari

- Multi-line sale/basket belum ada; sale sekarang satu line per call.
- Transaction header formal belum ada; transfer memakai shared `ref_id`.
- Money masih `REAL` di movement metadata; harus dimigrasi ke integer rupiah/basis-point sebelum laporan keuangan final.
- Opening stock/migration data lama butuh jalur valuasi eksplisit.
