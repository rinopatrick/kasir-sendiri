# 0016 — IDR display formatting decision

Status: decided by owner delegation (2026-12, Patrick: "lakukan yang paling akurat aja").

## Pertanyaan

Dari `exact-money-migration-plan.md` open decision #10: apakah IDR minor scale 2 selalu menampilkan dua desimal di accounting, sementara cashier/retail UI menyembunyikan trailing `,00`?

## Keputusan

1. **Canonical money adalah scale-2 minor (sen). Display tidak pernah boleh menghilangkan informasi sen non-zero.**
2. **Accounting/backoffice/ledger/journal/piutang/audit**: selalu dua desimal fixed (`Rp15.000,00`) lewat `rupiahAccountingMinor`. Fixed scale menjaga scanability kolom dan konsisten dengan konvensi dokumen keuangan Indonesia.
3. **Cashier/retail UI**: trailing `,00` disembunyikan (`Rp15.000`), tetapi sen non-zero SELALU tampil dua digit (`Rp15.000,53`, `Rp15.000,50`). Menyembunyikan `,00` tidak pernah misrepresentasi karena nol tidak membawa informasi.
4. **Formatting harus exact string-based** dari integer minor string — tidak pernah lewat `Number`, sehingga nilai di atas `Number.MAX_SAFE_INTEGER` tetap akurat (`rupiahExactMinor`).
5. Tanda negatif di depan prefix: `-Rp15.000` (baseline existing).
6. Input malformed (leading zero, exponent, desimal, whitespace, `-0`) ditolak throw — fail-closed, konsisten dengan parser canonical `exact-values.ts`.

## Implementasi

- `src/client/format.ts`: `rupiahExactMinor(minor, {fixedScale})`, `rupiahAccountingMinor(minor)`.
- Legacy `rupiah(number)` memakai exact path untuk safe integer (semua data legacy scale-0), fallback Intl hanya untuk non-integer transitional.
- Rewiring screen-by-screen ke minor strings adalah bagian client transition slice exact-money migration, bukan decision ini.

## Konsekuensi

- Sen memang tidak beredar sebagai uang fisik, tetapi canonical scale-2 dipertahankan karena discount/percent menghasilkan sen dan accounting memerlukan exactness; display mengikuti data, bukan sebaliknya.
- Golden CSV/export accounting memakai minor string eksplisit; display formatting tidak mempengaruhi wire/storage format.
