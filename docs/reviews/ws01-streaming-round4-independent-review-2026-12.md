# Independent review round-4 — WS-01 streaming contract — 2026-12

Tanggal review: 2026-12-18
Reviewer: independent git-aware read-only reviewer
Verdict: **READY-INTEGRATE**

Verdict ini adalah penilaian contract-integration untuk delta documentation-only round-4. Ia **bukan** owner decision, **bukan** klaim implementation-ready, **bukan** production GO, dan tidak membuka freeze implementation.

## 1. Evidence base exact

Review ini tidak memakai main worktree sebagai evidence semantic. Evidence utama dibaca dari object git exact berikut:

| object | exact identity |
|---|---|
| branch under review | `x/plan-ws01-streaming-contract` |
| linear range yang diminta | `96af696f7a5471d3f7eada58406c4351d31db3ed..af0f2c63ce4f8cfdd72750754455999d175eaa24` |
| base commit | `96af696f7a5471d3f7eada58406c4351d31db3ed` |
| tip commit | `af0f2c63ce4f8cfdd72750754455999d175eaa24` |
| commit count pada range | `1` |
| ancestry check | base adalah ancestor tip (`git merge-base --is-ancestor` exit `0`) |
| blob lama `docs/ops/em6-streaming-redesign-2026-12.md` | `192e38df06d76c54685d9155216475db55a52278` |
| blob baru `docs/ops/em6-streaming-redesign-2026-12.md` | `a34379476cd24fbdfca8423de10c2d990a16d04e` |
| blob lama `docs/ops/ws01-scale-cost-fix-design-2026-12.md` | `0f0434f9666375f0f1d92843a37bcc3ba023dca4` |
| blob baru `docs/ops/ws01-scale-cost-fix-design-2026-12.md` | `50cc3e53f3ba1a664c7f87d3f25c27deb1d16c9a` |
| blob lama `docs/reviews/ws01-streaming-contract-r1-2026-12.md` | `8d0a385fb37a1465a7dd8e580883e921e46ac29f` |
| blob baru `docs/reviews/ws01-streaming-contract-r1-2026-12.md` | `e4b8cda6514b67434313b586c18b37f27b86acbe` |
| canonical round-3 review pada `integrate/keeper` | `3312979822803b4f6c05930cf600846d36c2e402` |
| read-only source `src/db/exact-money-conversion.ts` pada tip | `57bf7864517be21fcb164b93dbdcdf3f6ebdf8f3` |

Nomor baris di bawah merujuk blob baru pada tip `af0f2c63ce4f8cfdd72750754455999d175eaa24`, kecuali saat secara eksplisit merujuk review round-3 atau source read-only.

## 2. Scope check dan diffcheck exact

Saya tidak menjalankan full `npm run verify`, sesuai batas review. Saya menjalankan inspection sempit berikut pada range linear yang diminta:

```text
git diff --name-only 96af696f7a5471d3f7eada58406c4351d31db3ed af0f2c63ce4f8cfdd72750754455999d175eaa24
```

Output exact:

```text
docs/ops/em6-streaming-redesign-2026-12.md
docs/ops/ws01-scale-cost-fix-design-2026-12.md
docs/reviews/ws01-streaming-contract-r1-2026-12.md
```

Konsekuensi scope:

1. Hanya tiga dokumen kontrak/desain berubah.
2. Tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json` pada delta ini.
3. `git rev-list --count 96af696f7a5471d3f7eada58406c4351d31db3ed..af0f2c63ce4f8cfdd72750754455999d175eaa24` adalah `1`; delta yang dinilai memang linear dan tidak mencampur lane lain.
4. `git diff --check 96af696f7a5471d3f7eada58406c4351d31db3ed af0f2c63ce4f8cfdd72750754455999d175eaa24` exit `0`.

## 3. Penutupan blocker quantity round-3

### 3.1 Blocker round-3 yang diuji

Review round-3 canonical menyatakan satu blocker integration: discovery/validation masih memperlakukan `qty_scaled IS NULL` sebagai quantity evidence hilang dan memakai `qty_scaled IS NOT NULL` sebagai proxy discovery/sign eligibility. Round-3 mengaitkan itu dengan source conversion actual: untuk `movements.qty -> qty_scaled`, exact column null adalah keadaan normal pre-migration bila legacy `movements.qty` dapat dikonversi deterministic.

Source read-only pada tip tetap mendukung premis tersebut:

- `src/db/exact-money-conversion.ts` blob `57bf7864517be21fcb164b93dbdcdf3f6ebdf8f3` line 42 memetakan `movements.qty` ke target `qty_scaled` dengan `existingExactColumn: 'qty_scaled'`.
- Blob yang sama lines 351-357 mengevaluasi legacy lebih dulu dan, bila existing exact value null/absent, mengembalikan outcome legacy. Dengan demikian `qty_scaled IS NULL` bukan bukti quantity hilang; ia adalah input normal conversion.

### 3.2 Bukti penutupan di round-4

Blocker itu tertutup pada level kontrak round-4.

1. **Discovery tidak lagi memakai proxy `qty_scaled IS NOT NULL`.** Design blob `50cc3e53f3ba1a664c7f87d3f25c27deb1d16c9a` lines 232-238 mengubah query menjadi:

   ```sql
   SELECT id, type, item_id, qty, from_loc, to_loc, unit_cost, qty_scaled, unit_cost_minor, reversal_of, ref_id
   FROM movements
   WHERE unit_cost_minor IS NOT NULL
      OR unit_cost IS NOT NULL
   ORDER BY id
   ```

   Line 240 menyatakan secara eksplisit bahwa filter memasukkan semua exact-existing cost rows dan semua legacy cost evidence rows **tanpa** memakai `qty_scaled IS NOT NULL` sebagai proxy. Ini adalah superset discovery yang diminta round-3 untuk cost repair.

2. **Tiga state quantity sekarang exact.** Kontrak r1 blob `e4b8cda6514b67434313b586c18b37f27b86acbe` lines 407-414 mendefinisikan `quantity_exact_existing`, `quantity_legacy_convertible`, dan `quantity_missing_or_unconvertible`. Design lines 242-250 selaras. `qty_scaled IS NULL` dengan baseline legacy `qty` outcome `converted` secara eksplisit adalah `quantity_legacy_convertible`, bukan missing evidence.

3. **`effectiveQtyUnits` adalah existing-or-baseline-conversion.** Kontrak r1 lines 415-419 memberi derivation deterministic: physical `qty_scaled` valid bigint/int64/nonzero dipakai bila ada; bila `qty_scaled IS NULL`, exact units hasil deterministic baseline conversion legacy `movements.qty` dipakai; otherwise tidak ada `effectiveQtyUnits`. Lines 421-426 mendefinisikan quantity usable predicate exact dan mewajibkan bigint exact, bukan `Number`/float.

4. **Exact-existing quantity conflict tetap fail-closed.** Kontrak r1 lines 421-426 mensyaratkan `quantity_exact_existing` usable hanya bila full baseline quantity outcome `already_exact`. Exact-existing dengan legacy conflict/malformed/zero/out-of-range tidak repair-eligible. Ini konsisten dengan evaluator source lines 351-363, di mana dirty/conflicting dual evidence menghasilkan `rejected` dan migration memang harus fail closed.

5. **Missing/unconvertible fail-closed.** Kontrak r1 lines 413, 419, 423-426, dan 431-433 membuat quantity missing, unsupported, overscale, int64 overflow, malformed, zero, atau conflicted menjadi quantity unusable/outside-lane. Scan pipeline lines 601-604 mengulang bahwa row seperti itu tetap ordinary conversion `rejected` dan correction tidak boleh ada.

6. **Validation dan scan memakai model yang sama.** Semantic validation membaca minimum `id`, `item_id`, `type`, `qty`, `qty_scaled`, `unit_cost`, `unit_cost_minor`, `from_loc`, `to_loc`, `ref_id`, dan `reversal_of` dengan bigint read mode pada lines 379-385. Scan movement membaca gate fields yang sama saat artifact present pada lines 598-604. EM6 cross-surface lines 427-432 juga menyebut fields dan quantity gate yang sama.

Kesimpulan untuk fokus utama (1): **blocker quantity round-3 benar-benar tertutup pada contract level.**

## 4. Penilaian sembilan fokus review

| No | Fokus | Penilaian |
|---:|---|---|
| 1 | Discovery tanpa proxy `qty_scaled IS NOT NULL`; tiga state; `effectiveQtyUnits`; unconvertible/missing fail-closed | **PASS.** Evidence section 3.2. Tidak ada sisa predicate discovery yang mengecualikan null exact qty. |
| 2 | Regression exact-existing guard precedence 2 tetap menang atas dirty/overscale/conflict dan same-value correction | **PASS.** Kontrak r1 lines 395-405 mempertahankan precedence 2 physical `unit_cost_minor IS NOT NULL` sebagai terminal `movement_already_exact` sebelum eligibility/staging/use-accounting/overwrite. Line 405 tetap menyatakan guard menang walaupun correction value sama dengan exact existing. Round-4 tidak melemahkan ordering itu. |
| 3 | Ordinary null-exact `converted/null_preserved` tidak owner-corrected | **PASS.** Precedence 3 pada lines 400 dan ordering classification lines 430-431 mengecualikan ordinary conversion dari owner-correction domain. Scan lines 601-602 memakai baseline outcome dan tidak melakukan lookup. Design integration lines 323-328 selaras. |
| 4 | Sign/shape sale/adjust/transfer/reversal memakai effective quantity konsisten di validation dan scan | **PASS contract-level.** Validation section 4.2 lines 434-439 menilai sale outbound dan negative adjust dengan `effectiveQtyUnits < 0`, positive adjust dengan `effectiveQtyUnits > 0`, transfer out/in berlawanan sign, dan reversal menurut source/shape sah. Scan order invariant line 439 dan pipeline lines 598-604 menunjuk kembali section yang sama. Replay design lines 266-292 memakai `effectiveQtyUnits(row)` untuk quantity arithmetic. |
| 5 | Scan lookup/assertAllUsed/staging tidak membuka overwrite exact evidence | **PASS.** Scan lines 598-605 melakukan exact-presence guard sebelum lookup; correction lookup hanya untuk null-exact baseline cost `rejected` + quantity usable + eligible; `assertAllUsed()` tetap setelah conversion scan dan sebelum staging/archive/final write. Staging lines 641-648 mempertahankan physical exact-existing sebagai authority immutable dan melarang correction-path writeback pada row exact-existing. |
| 6 | EM6 cross-surface selaras | **PASS.** EM6 blob `a34379476cd24fbdfca8423de10c2d990a16d04e` line 347 membatasi lookup/writeback pada null-exact dengan quantity usable dan tetap mempertahankan immutable exact-existing guard. Lines 427-432 menambah deterministic gate fields dan menjelaskan null `qty_scaled` sebagai pre-migration normal. Line 459 membatasi workspace `owner_corrections` pada target null-exact dengan quantity usable. Tidak ditemukan ketidakselarasan dengan r1. |
| 7 | Vector T34/T35 cukup | **PASS untuk regression contract round-3.** T34/`scan-effective-legacy-quantity-v1` pada kontrak r1 line 759 dan design line 427 secara exact mencakup row null-exact sale dengan `qty_scaled IS NULL`, legacy `qty=-1.5` convertible menjadi `effectiveQtyUnits=-1500000`, dirty cost scale-3, discovery, validation/scan effective quantity, dan expected correction `unitCostMinor='1000'`. T35/`validation-rejects-unconvertible-quantity-v1` pada line 760 dan design line 428 mencakup quantity scale-7 unconvertible pada target scale-6 serta fail-closed `movement_not_cost_repair_candidate`/`quantity_missing_or_unconvertible`. Negative contract line 793 menambah larangan menolak convertible null exact qty hanya karena exact column null dan mencakup malformed/conflicted/overscale quantity. Ini cukup sebagai minimum contract vector; bukan bukti runtime implementation. |
| 8 | Tidak ada label int64 salah atau type-confusion baru | **PASS.** Label first-unrepresentable tetap benar pada line 754: `9007199254740993` adalah `Number.MAX_SAFE_INTEGER + 2`. Semantic lookup line 382 meminta bigint read mode untuk integer columns. Quantity derivation lines 415-426 dan replay design line 292 menyatakan bigint exact serta melarang `Number`/float pada quantity path. Saya tidak menemukan type-confusion baru. |
| 9 | Tidak ada kontradiksi/dead refs/machine ambiguity baru | **PASS pada delta round-4.** Istilah `null-exact` sekarang didefinisikan eksplisit sebagai `unit_cost_minor IS NULL` dan tidak menyiratkan apa pun tentang `qty_scaled` pada lines 384 dan 405. Quantity state labels masuk consistency inventory lines 861-864. Cross-surface EM6/design/r1 selaras. Saya tidak menemukan dead reference atau kontradiksi baru dalam linear diff. |

## 5. Blocker numbered

Tidak ada blocker integration yang ditemukan pada evidence round-4.

| No | Blocker | Severity | Status |
|---:|---|---|---|
| — | tidak ada | — | — |

## 6. Bagian yang benar

1. **Discovery cost repair sekarang superset nyata.** Predicate `unit_cost_minor IS NOT NULL OR unit_cost IS NOT NULL` pada design lines 232-240 menemukan exact-existing dan null-exact legacy cost evidence tanpa bergantung pada exact quantity presence.
2. **Quantity-evidence model sekarang membedakan exact-existing, legacy-convertible, dan missing/unconvertible.** Ini menutup kesalahan semantic utama round-3.
3. **Physical exact-existing cost guard tidak regresi.** Precedence 2 tetap terminal `movement_already_exact`, termasuk untuk dirty/overscale/conflict dan same-value correction.
4. **Ordinary conversion tetap ordinary.** Null-exact baseline cost `converted` atau `null_preserved` tidak dikoreksi owner dan scan tidak melakukan lookup.
5. **Quantity gate diterapkan sebelum correction path.** Lookup hanya untuk null-exact baseline cost `rejected` dengan quantity usable dan eligibility bisnis valid; missing/unconvertible quantity tetap ordinary failure/fail-closed.
6. **Sign/shape memakai effective quantity di validation, scan, dan replay.** Tidak ada sisa eligibility baru yang memakai presence `qty_scaled` mentah sebagai sign.
7. **Scan/staging/use-accounting tidak membuka overwrite exact evidence.** `assertAllUsed()` tetap post-scan/pre-staging, dan staging corrected hanya sah untuk physical null-exact rows.
8. **EM6 streaming/memory posture tidak berubah.** Tidak ada total `ReadonlyMap` production path baru; workspace/accessor tetap streaming dan indexed.
9. **Vector minimum baru menutup regression blocker.** T34 adalah positive legacy-convertible quantity vector yang sebelumnya hilang; T35 adalah negative unconvertible quantity vector.
10. **Dokumentasi verification round-4 jujur.** R1 verification note lines 881-884 sekarang menyatakan evidence `npm run verify` adalah evidence round-3 pada commit `96af696...` dan round-4 hanya memakai exact file-scope inspection plus `git diff --check`; tidak ada klaim verification implementation palsu.

## 7. Observasi non-blocking

1. Round-3 mencatat satu NUL byte literal pada chain-domain inventory di kontrak r1. Kondisi itu masih ada pada line 866 dan tetap bukan blocker semantic karena line-chain hashing sebelumnya sudah menjelaskan maksud byte NUL; namun future cleanup sebaiknya menuliskannya sebagai escape eksplisit agar tooling text tidak menganggap file binary. Ini observasi lama, bukan regression round-4.
2. READY-INTEGRATE di sini tidak menyatakan test T34/T35 sudah ada atau pass di implementation. Ia hanya menyatakan vector contract cukup exact sebagai requirement. Implementation tetap wajib membuktikan vectors, negative tests, crash/resume, workspace tamper, dan use-accounting behavior sebelum owner gate/production decision apa pun.
3. Review ini tidak menilai implementation code karena delta memang docs-only dan freeze-surface implementation tidak berubah.

## 8. Required correction order

Tidak ada koreksi kontrak yang wajib dilakukan sebelum integrasi delta round-4 menurut evidence ini.

Urutan yang benar setelah integrasi, tanpa menjadikannya blocker contract round-4:

1. Integrasikan candidate amendment docs melalui mekanisme lane/owner yang berlaku.
2. Implementasikan streaming validator/accessor, scan/plan/verify/seal, EM6 integration, dan vector T34/T35 exact sesuai kontrak.
3. Jalankan verification implementation penuh pada lane implementation ketika implementation benar-benar dibuat; jangan memakai review docs-only ini sebagai bukti runtime.
4. Owner gate tetap diperlukan. Tidak ada production GO dari dokumen ini.

## 9. Keputusan review

**Verdict exact: READY-INTEGRATE.**

Delta linear `96af696f7a5471d3f7eada58406c4351d31db3ed..af0f2c63ce4f8cfdd72750754455999d175eaa24` menutup blocker quantity round-3 tanpa membuka regression pada exact-existing guard, ordinary conversion separation, scan/staging immutability, EM6 cross-surface alignment, int64 labeling, atau machine naming consistency. Review ini tidak mengedit kontrak, tidak mengimplementasikan perbaikan, tidak merge, tidak push, tidak membuka freeze, tidak membuat owner decision, dan tidak memberi production GO.
