# Audit Invariant Inventaris — 2026-12

- **Lane:** `x/audit-inventory-invariants`
- **Base audit:** `c06090bfd742d0f9b19b1a00b0d7e13e4b86728f` (`origin/main` saat lane dimulai)
- **Tanggal:** 2026-12
- **Verdict ringkas:** **3/5 invariant PROTECTED**. Dua invariant lain saya klasifikasikan **VIOLATED pada kontrak end-to-end mode EM10**, walaupun mode baseline schema v24/exact-input membuktikan perilaku stok yang exact dan fail-closed.

Tidak ada file produksi `src/` yang diubah. Bukti executable baru adalah `tests/inventory-invariants-audit.test.ts` plus helper multiprocess `tests/helpers/inventory-oversell-race-child.ts`.

## Scope audit

Mode yang dinilai:

1. **Baseline schema v24** dengan write path exact-input (`qtyExact`/`exactInput`) dan policy default `allowNegativeStock:false`.
2. **EM10 retired exact-only runtime**, karena migrasi exact-money end-state ada di repo dan core purchase/sale/transfer sudah secara eksplisit diuji untuk mode itu.

Batasan penting:

- Negative-stock override yang eksplisit (`allowNegativeStock:true` + permission `inventory.negative_stock.override`) adalah fitur policy, bukan jalur normal/default; ia tidak saya hitung sebagai oversell accidental.
- Legacy transitional call tanpa `exactInput` masih memakai projection REAL untuk availability. Audit ini tidak membuktikan eksploit drift float konkret pada jalur itu; lihat residual risk.
- Probe race memakai dua proses Node nyata pada SQLite file-backed. Ini lebih kuat daripada race satu proses, tetapi tetap bukan klaim distributed multi-writer di luar SQLite.

## Ringkasan verdict

| # | Invariant | Verdict | Bukti executable utama |
|---:|---|---|---|
| 1 | Stock ledger dapat direkonsiliasi: qty sekarang = opening + sum(ledger) | **PROTECTED** | `IA-1` — purchase 10, transfer 2, sale 1.5 direkonsiliasi independen ke exact stock `6.500000` di lokasi 1 dan `2.000000` di lokasi 2; movement immutable. |
| 2 | Oversell / stok negatif lewat race atau alur normal | **PROTECTED (default policy)** | `IA-2` dan `IA-2R` — oversale/overtransfer 1 micro-unit ditolak tanpa row; dua proses berebut unit terakhir menghasilkan tepat satu sale movement dan exact stock akhir `0`. |
| 3 | Opname adjustment exact dan tidak bisa write-off tanpa audit trail | **VIOLATED untuk kontrak end-to-end EM10** | `IA-3` baseline **protected**; `IA-6` EM10 repro: writer opname masih insert kolom legacy `qty`/`unit_cost` yang sudah retired dan gagal `table movements has no column named qty`. |
| 4 | Transfer tidak dapat hilang in-transit / double-receive | **PROTECTED** | `IA-4` — transfer micro-unit adalah paired rows `-1`/`+1` scaled dalam satu posting, sum global nol; penolakan transfer tidak menyisakan half-movement. Tidak ada status in-transit menurut desain instant transfer. |
| 5 | Void/refund/return mengembalikan stok exact tanpa kebocoran | **VIOLATED untuk kontrak end-to-end EM10** | `IA-5` baseline **protected**; `IA-6` EM10 repro: return read model masih query `pa.amount` legacy dan gagal `no such column: pa.amount` sebelum refund dapat dievaluasi. |

**Cara menjalankan bukti:**

```sh
node --test tests/inventory-invariants-audit.test.ts
```

Hasil saat laporan ini ditulis: **8/8 test pass**. Perlu dicatat bahwa `IA-6` adalah probe repro pelanggaran: test itu membuktikan dan mengunci evidence bahwa path opname/refund saat ini tidak kompatibel dengan EM10. Ketika lane perbaikan EM10 dilakukan, probe tersebut harus diganti menjadi regression test yang menuntut perilaku benar, bukan sekadar mempertahankan repro.

## Detail per invariant

### 1. Stock ledger — PROTECTED

**Invariant.** Untuk setiap `(item, location)`, saldo exact sekarang harus dapat direkonstruksi dari opening awal probe (`0`) plus jumlah signed integer `qty_scaled` di immutable movement ledger.

**Bukti.** `tests/inventory-invariants-audit.test.ts:89` menulis purchase exact `10`, transfer exact `2` ke cabang, dan sale exact `1.5`. Harness lalu membaca semua rows `movements` secara independen, menerapkan konvensi qty negatif di `from_loc` dan qty positif di `to_loc`, lalu membandingkan hasilnya dengan `movement_stock_exact` serta worked example:

- lokasi 1: `10 - 2 - 1.5 = 6.5` => `6_500_000` micro-unit;
- lokasi 2: `2` => `2_000_000` micro-unit;
- semua movement audit memiliki `qty_scaled` non-null;
- `UPDATE`/`DELETE` terhadap `movements` ditolak trigger immutable.

Production mechanism yang relevan: exact availability memakai bigint `movement_stock_exact` dan fail-closed bila ada row tanpa exact evidence (`src/posting.ts:350-365`). Transfer menulis outbound/inbound exact dalam satu posting (`src/posting.ts:789-820`).

**Catatan residual.** `stock_balance_projection.qty` masih REAL dan trigger menjumlahkan compatibility float (`src/db/schema.ts:659-689`). Pada worked example kecil projection cocok dengan exact ledger, tetapi projection ini bukan authority exact. Saya tidak menemukan/membukukan eksploit drift konkret dalam scope waktu audit; tetap rekomendasikan exact integer projection/read model sebagai lane lanjutan.

### 2. Oversell — PROTECTED pada default policy

**Invariant.** Sale/transfer tidak boleh membuat exact stock lokasi negatif lewat input normal maupun race; failed attempt tidak boleh menulis partial movement.

**Bukti non-race.** `tests/inventory-invariants-audit.test.ts:105`:

- stok exact `1.000000`;
- sale `1.000001` exact ditolak `insufficient stock` dan count movements tidak berubah;
- transfer `1.000001` exact ditolak `insufficient stock` dan count movements tidak berubah;
- transfer valid yang diretry dengan key+payload sama adalah replay: movement ids sama dan hanya ada dua rows transfer.

**Bukti race di HEAD.** `tests/inventory-invariants-audit.test.ts:308` memakai helper `tests/helpers/inventory-oversell-race-child.ts`: dua proses Node berbagi SQLite file, memulai dari barrier file yang sama, dan masing-masing mencoba menjual qty exact `1` dengan idempotency key berbeda. Hasil:

- tepat satu proses exit sukses;
- proses lain fail-closed;
- database akhir memiliki tepat satu sale movement;
- exact stock akhir tepat `0`, tidak negatif.

Ini memverifikasi ulang klaim audit concurrency sebelumnya pada HEAD `c06090b`, sekarang dengan key berbeda dan input exact.

**Observasi tambahan.** Pada run repro, error loser dapat berupa `cost unknown: purchase movement with unit_cost required` daripada `insufficient stock`, karena valuation/cost calculation terjadi sebelum availability outcome terlihat. Ini tetap fail-closed dan tidak menghasilkan oversell, tetapi error-order tersebut buruk untuk diagnosa dan dapat menjadi oracle internal. Saya catat sebagai hardening issue, bukan invariant violation.

### 3. Opname — baseline PROTECTED, EM10 VIOLATED

**Baseline proof.** `tests/inventory-invariants-audit.test.ts:145` menjalankan lifecycle nyata opname:

1. book qty `10`, counted qty `9.000001`;
2. variance accepted oleh reviewer berbeda;
3. posting tanpa approval ditolak `approval_required` dan tidak menulis `inventory_adjustments`;
4. setelah one-time approval, posting menulis variance exact `-0.999999` sebagai `qty_scaled=-999999`;
5. `inventory_adjustments` tertaut ke `movement_id`, `journal_id`, `approval_id`, reason `selisih_opname`;
6. exact stock akhir `9.000001` (`9_000_001` scaled units);
7. update/delete `inventory_adjustments` ditolak immutable trigger.

Jadi pada baseline schema v24, selisih micro-unit tidak hilang dan write-off tidak dapat diposting tanpa approval/document/journal/audit trail.

**EM10 violation.** Writer opname `insertExactInventoryMovement` masih membangun INSERT dengan kolom legacy `qty` dan `unit_cost` (`src/opname/stock.ts:35-70`). Setelah EM10 retirement, kolom tersebut tidak ada. Probe `tests/inventory-invariants-audit.test.ts:276` mengeksekusi migrasi EM6-EM10 lalu memanggil writer adjustment; repro aktual:

```text
table movements has no column named qty
```

Akibatnya path posting adjustment opname tidak dapat berjalan pada runtime exact-only. Ini fail-closed (tidak ada corruption parsial), tetapi merupakan pelanggaran kontrak end-to-end invariant opname pada mode yang didukung repo.
Karena perbaikan menyentuh writer opname, test retirement, dan compatibility contract, saya dokumentasikan untuk lane lanjutan rather than mengubah produksi di lane audit ini.

### 4. Transfer — PROTECTED

**Invariant.** Unit transfer tidak boleh hilang di in-transit: tidak boleh berkurang dari asal tanpa pernah bertambah di tujuan, tidak boleh double-receive tanpa double-send, dan crash/failure tidak boleh menyisakan half transfer.

**Desain.** ADR transfer memang instant atomic: tidak ada draft/status in-transit. Implementasi `postTransfer` menulis dua movement dalam satu posting transaction:

- outbound: `qty_scaled=-qty`, affects `from_loc`;
- inbound: `qty_scaled=+qty`, affects `to_loc`.

**Bukti.** `tests/inventory-invariants-audit.test.ts:182` memakai qty minimum `0.000001`:

- paired rows tepat `-1` dan `+1` scaled unit;
- sum global pasangan transfer `0`;
- exact stock berubah dari `1.000000/0` menjadi `0.999999/0.000001`;
- transfer melebihi stok tujuan-balik ditolak dan jumlah movement tidak berubah, sehingga tidak ada outbound/inbound half;
- replay same-key pada test oversell tidak menduplikasi pair.

Logical duplicate dengan **key berbeda** masih dapat memposting transfer kedua; itu boundary idempotency key-scoped yang sama seperti sale, tetapi tetap tidak menciptakan “double-receive tanpa double-send”: setiap receive selalu punya send pasangan exact dalam transaksi yang sama.

### 5. Void/refund/return — baseline PROTECTED, EM10 VIOLATED

**Baseline proof.** `tests/inventory-invariants-audit.test.ts:207`:

- sale qty `1`, lalu return sellable `0.000001`;
- restock movement exact `qty_scaled=+1` ke lokasi sale;
- exact stock naik tepat satu micro-unit;
- overreturn berikutnya (`1.000000`, sehingga total `1.000001` dari original `1`) ditolak `return_qty_exceeded`;
- whole-return reversal menulis reversal movement exact `qty_scaled=-1` dan mengembalikan stock ke baseline after-sale, tidak lebih/kurang;
- void sale reversal (`IA-5B`) memulihkan exact micro-unit yang dijual, replay same-key tidak menduplikasi, dan second-key reversal ditolak `already reversed` sehingga stok tidak double-restore.

Return damaged sengaja tidak restock; itu disposition semantics, bukan leakage, karena stok damaged memang tidak kembali ke sellable inventory.

**EM10 violation.** Return path masih legacy-coupled di beberapa lapisan:

- restock insert menulis kolom `qty`/`unit_cost` legacy (`src/sales-returns/service.ts:193-195`);
- reversal insert juga menulis kolom legacy (`src/sales-returns/reversal.ts:117-120`);
- read model bahkan gagal lebih awal karena query payment allocation masih memakai `pa.amount` (`src/sales-returns/returnable.ts:45`) dan movement evidence memakai `row.qty` (`src/sales-returns/returnable.ts:93`).

Probe EM10 aktual berhenti pada:

```text
no such column: pa.amount
```

Jadi refund/return tidak dapat dievaluasi sama sekali pada runtime exact-only. Seperti opname, ini fail-closed tetapi melanggar kontrak end-to-end invariant refund pada mode EM10.

## Temuan untuk lane lanjutan

Prioritas tinggi:

1. **EM10 inventory-domain compatibility.** Port opname movement writer, sales-return create/reversal writer, returnable read model, refund allocation reads, transfer/history reads, dan stock summary/read models ke exact-only columns. Tambahkan regression runtime EM10 untuk opname dan refund, bukan hanya purchase/sale/transfer core.
2. **Race loser error ordering.** Pisahkan availability failure dari valuation failure sehingga oversell loser deterministik `insufficient stock`; audit apakah moving-average cost seharusnya memperlakukan negative sale rows sebagai costed stock.
3. **Exact quantity projection/read model.** Ganti atau lengkapi REAL `stock_balance_projection` dengan integer scaled projection authority dan expose exact quantity wire names setelah owner-approved naming. Saat ini exact authority digunakan saat write validation, tetapi presentation/projection masih compatibility REAL.
4. **Logical duplicate boundary.** Jika POS harus exactly-once untuk logical cart/transfer terlepas dari client-generated key, perlu domain fingerprint dedup terpisah. Ini sengaja tidak saya hitung violation stok karena kontrak server saat ini key-scoped dan previous audit sudah mendokumentasikannya.

## Verifikasi lokal

Perintah yang sudah dijalankan di worktree ini:

```text
node --test tests/inventory-invariants-audit.test.ts
# 8/8 pass

npm run typecheck
# pass

npm run verify
# pass; 1725/1725 tests pass
```

`npm ci` diperlukan sekali karena `node_modules` awalnya belum ada; install selesai dengan 0 vulnerabilities.
