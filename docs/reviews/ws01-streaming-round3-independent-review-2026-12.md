# Independent review round-3 — WS-01 streaming contract — 2026-12

Tanggal review: 2026-12-18
Reviewer: independent git-aware read-only reviewer
Verdict: **NEEDS-CHANGES**

## 1. Evidence base exact

Review ini tidak memakai main worktree sebagai evidence semantic. Evidence utama dibaca dari blob/diff git exact berikut:

| object | exact identity |
|---|---|
| base yang diminta | `ff20b4f2e5fd006b4bbeca05a0d9dc4248f34cb4` |
| branch under review | `x/plan-ws01-streaming-contract` |
| tip yang diminta | `96af696f7a5471d3f7eada58406c4351d31db3ed` |
| merge-base `ff20b4f` ↔ tip | `039f11c1c6f3874a7947405c2fa7f2a7695455e0` |
| blob `docs/ops/ws01-scale-cost-fix-design-2026-12.md` | `0f0434f9666375f0f1d92843a37bcc3ba023dca4` |
| blob `docs/reviews/ws01-streaming-contract-r1-2026-12.md` | `8d0a385fb37a1465a7dd8e580883e921e46ac29f` |
| blob `docs/ops/em6-streaming-redesign-2026-12.md` | `192e38df06d76c54685d9155216475db55a52278` |
| blob read-only `src/db/exact-money-conversion.ts` | `57bf7864517be21fcb164b93dbdcdf3f6ebdf8f3` |

Semua nomor baris di bawah merujuk blob target `x/plan-ws01-streaming-contract` di atas, bukan checkout lain.

## 2. Kesimpulan utama

1. **Post-merge blocker B1 exact-existing tertutup secara semantic contract.** Kontrak sekarang menetapkan physical exact-presence guard `unit_cost_minor IS NOT NULL` sebelum eligibility, scan lookup, staging writeback, dan use-accounting owner-correction. Guard ini juga menang atas baseline `rejected` yang disebabkan legacy dirty/overscale/conflict.
2. **Namun integrasi belum layak karena ada blocker residual/newly-identified pada scan discovery dan quantity-evidence model.** Kontrak masih memperlakukan `qty_scaled IS NULL` sebagai “quantity evidence hilang” dan memakai `qty_scaled` sebagai syarat discovery/sign eligibility. Pada source conversion actual, `qty_scaled IS NULL` justru adalah keadaan normal row legacy yang akan dikonversi EM6 dari `movements.qty`. Akibatnya scan bukan superset dan artifact generator/validator dapat melewatkan row historis null-exact yang cost-nya dirty tetapi quantity legacy-nya convertible exact. Itu adalah row domain utama migrasi, sehingga kontrak belum menjamin coverage production repair.
3. Scope/freeze/diffcheck virtual integration bersih: hanya tiga dokumen berubah, freeze-surface implementation nol, `git diff --check` pada virtual merge bersih. Temuan di atas adalah semantic blocker, bukan masalah mekanik diff.

## 3. Status post-merge blocker B1

### 3.1 B1 yang diuji

B1 post-merge tercatat di `conveyor-status.md` base/review context: eligibility owner-correction dapat menimpa row physical `unit_cost_minor IS NOT NULL` bila baseline conversion `rejected`; kontrak belum mendefinisikan precedence exact-existing guard vs baseline outcome. Source read-only membenarkan bahaya itu:

- `src/db/exact-money-conversion.ts` blob `57bf786...` lines 351-357: `evaluateLegacyValue` mengevaluasi legacy, lalu mengembalikan outcome legacy langsung bila legacy `rejected`, bahkan ketika `existingExactValue` non-null.
- Blob yang sama lines 338-363: conflict dual evidence menghasilkan `rejected`; exact-existing dengan legacy dirty/conflict karena itu dapat tampak sebagai baseline `rejected` bila tidak ada guard physical.

### 3.2 Bukti penutupan B1 di tip `96af696`

Penutupan ada di ketiga surface kontrak:

1. **Validation precedence.** Kontrak r1 blob `8d0a385...` lines 379-385 mensyaratkan semantic validation indexed: row ada, item cocok, lalu physical exact-presence guard berjalan **sebelum correction eligibility**; `movements.unit_cost_minor IS NOT NULL` terminal `movement_already_exact` walaupun baseline legacy conversion `rejected` karena dirty/overscale/conflict. Hanya null-exact row yang masuk repair-candidate classification.
2. **Machine-readable precedence.** Blob yang sama lines 394-403 memberi precedence table: physical exact-presence berada di precedence 2, terminal `movement_already_exact`, dan menghentikan owner-correction path sebelum eligibility, staging write, use-accounting owner-correction, atau overwrite apa pun. Line 403 menegaskan guard menang walaupun correction value kebetulan sama dengan exact existing; line 414 menegaskan physical exact-existing tidak pernah sampai artifact targeting rule.
3. **Baseline-first untuk null-exact saja.** Blob yang sama lines 405-415 menetapkan baseline conversion/classification hanya setelah exact-presence guard null. Null-exact baseline `converted`/`null_preserved` bukan domain correction; null-exact baseline `rejected` necessary but not sufficient; scan order invariant line 415 mewajibkan exact-presence-guard-first lalu baseline-first.
4. **EM6 scan ordering.** Blob yang sama lines 574-581: ingestion selesai sebelum scan; scan menjalankan physical exact-presence guard sebelum baseline conversion; exact-existing tidak pernah lookup/writeback; null-exact baseline `converted`/`null_preserved` tidak lookup; hanya null-exact baseline `rejected` + eligible yang memakai correction; `assertAllUsed()` berjalan sebelum staging/archive/final write.
5. **Staging immutability.** Blob yang sama lines 621-622: `conversion_status='owner_corrected'` hanya untuk null-exact row; exact-existing baseline `already_exact` memakai physical `unit_cost_minor` existing; exact-existing baseline `rejected` tidak masuk success staging path.
6. **Desain WS-01 selaras.** Design blob `0f0434f...` lines 201-203 menetapkan physical exact-presence guard sebagai precedence tertinggi; lines 312-319 mengulang guard pada scan/staging EM6; line 415/T33 meminta test exact-existing dirty/overscale/conflict terminal `movement_already_exact` dan tidak dianggap unused karena validation gagal sebelum scan/use-accounting.
7. **Discovery surface ikut dikoreksi untuk exact-existing.** Design blob `0f0434f...` lines 233-240 mengubah discovery predicate menjadi `unit_cost_minor IS NOT NULL OR (unit_cost IS NOT NULL AND qty_scaled IS NOT NULL)`, sehingga exact-existing dirty ikut terlihat; line 244 mengklasifikasikannya sebagai `exact_existing_evidence_present`, bukan correction.
8. **EM6 cross-surface selaras.** EM6 blob `192e38d...` line 347 menyatakan guard yang sama cross-surface: correction lookup/writeback hanya sah untuk null-exact; row `unit_cost_minor IS NOT NULL` immutable exact-existing evidence, artifact target terminal invalid `movement_already_exact`, dan scan/staging tidak boleh menimpanya walaupun legacy baseline dirty/overscale/conflict menghasilkan `rejected`. Line 459 membatasi workspace `owner_corrections` pada target null-exact yang lolos validation.
9. **Vector negative exact.** Kontrak r1 blob `8d0a385...` line 734 memiliki `validation-rejects-exact-existing-dirty-v1`; line 756 meminta exact-existing dirty/overscale/conflict dan even-same-value correction terminal `movement_already_exact` tanpa overwrite.

**Kesimpulan B1:** tertutup pada level kontrak round-3. Saya tidak menemukan path kontrak lain di mana correction masih boleh overwrite exact evidence: validation, scan, staging, workspace, EM6 cross-surface, dan use-accounting semuanya diberi guard yang sama.

## 4. Blocker integration

### Blocker 1 — scan discovery/validation masih salah memperlakukan `qty_scaled IS NULL` sebagai evidence hilang, padahal itu adalah input normal konversi EM6

**Severity: integration-blocking semantic defect.**

Evidence exact:

1. Design blob `0f0434f...` lines 232-238 memberi discovery query:

   ```sql
   SELECT id, type, item_id, qty, unit_cost, qty_scaled, unit_cost_minor, reversal_of, ref_id
   FROM movements
   WHERE unit_cost_minor IS NOT NULL
      OR (unit_cost IS NOT NULL AND qty_scaled IS NOT NULL)
   ORDER BY id
   ```

   Untuk null-exact row, query hanya menemukan row bila `qty_scaled` sudah non-null.

2. Design blob yang sama line 249 mengklasifikasikan `qty_scaled IS NULL` sebagai `quantity evidence hilang — blocker terpisah` dan menyuruh tool berhenti.

3. Kontrak r1 blob `8d0a385...` lines 410-413 memakai `qty_scaled` untuk eligibility/sign/shape: `sale` eligible hanya outbound negative dengan `qty_scaled < 0`; negative `adjust` memakai shape yang sama; reversal/type/pair transfer juga dinilai dari shape sign/location. Tidak ada fallback ke exact quantity hasil baseline conversion legacy `qty`.

4. Source conversion actual membuktikan model itu tidak cocok dengan EM6. `src/db/exact-money-conversion.ts` blob `57bf786...` line 42 mendefinisikan conversion column `movements.qty` dengan `targetColumn: 'qty_scaled'` dan `existingExactColumn: 'qty_scaled'`. Line 43 melakukan hal yang sama untuk `movements.unit_cost` → `unit_cost_minor`. Lines 351-353 menetapkan bahwa bila existing exact value null, evaluator mengembalikan hasil evaluasi legacy. Dengan demikian `qty_scaled IS NULL` bukan bukti quantity hilang; itu adalah keadaan awal normal row legacy yang memang akan diisi melalui conversion EM6 bila legacy `qty` convertible.

Mengapa ini blocking:

- Produksi exact-migration mencakup row historis yang belum memiliki exact columns. Null `qty_scaled` adalah expected pre-migration state, bukan anomali terminal.
- Dirty cost dapat terjadi pada row historis yang quantity legacy-nya convertible exact. Row seperti itu adalah target inti owner-cost repair: cost conversion `unit_cost` `rejected`, sedangkan quantity conversion `qty` dapat menghasilkan exact qty secara deterministic.
- Discovery query saat ini tidak menemukan row itu untuk null-exact cost, jadi scan bukan “heuristic superset” seperti klaim design line 240. Validator/generator juga tidak mempunyai exact rule untuk menilai sign memakai effective quantity hasil conversion.
- Jika artifact tidak dapat mencakup kelas row tersebut, EM6 tetap fail-closed pada production data yang seharusnya menjadi alasan artifact ini ada. Kontrak karena itu belum implementation-ready/ratifiable sebagai repair contract lengkap.

Perbaikan minimum yang dibutuhkan sebelum integrasi/ratification:

1. Pisahkan tiga keadaan secara eksplisit: (a) exact qty sudah ada, (b) exact qty null tetapi legacy `qty` baseline-convertible, dan (c) quantity benar-benar unconvertible/missing.
2. Discovery query harus menjadi superset nyata untuk cost repair, misalnya menemukan semua `unit_cost_minor IS NOT NULL OR unit_cost IS NOT NULL`, lalu classification deterministic mengevaluasi quantity; jangan memakai `qty_scaled IS NOT NULL` sebagai proxy evidence.
3. Eligibility sign/shape harus memakai **effective exact quantity**: existing `qty_scaled` bila ada, atau exact units hasil baseline deterministic conversion legacy `qty` bila null. Quantity yang baseline-nya `rejected`/missing barulah ineligible/outside-lane.
4. Test matrix/vector harus mencakup row null-exact dengan `qty_scaled IS NULL`, legacy `qty` convertible, legacy `unit_cost` dirty/overscale: row harus ditemukan, dinilai dengan effective quantity, dan dapat menjadi repair candidate bila business eligibility lain lolos.

## 5. Penilaian fokus round-3 lainnya

| Fokus | Penilaian |
|---|---|
| Precedence physical `unit_cost_minor IS NOT NULL` → `movement_already_exact` sebelum eligibility/staging/use-accounting | **PASS contract-level.** Evidence section 3.2; precedence table kontrak r1 lines 394-403 dan scan/staging lines 574-581/621-622 exact. |
| Interaksi baseline-first `converted`/`null_preserved`/`rejected` | **PASS untuk null-exact setelah guard.** Lines 405-415 dan 577-580 benar memisahkan ordinary conversion dari owner-correction. Namun lihat Blocker 1 untuk quantity baseline yang belum dimodelkan. |
| Exact-existing dirty/overscale/conflict | **PASS.** Terminal `movement_already_exact`; tidak owner-override; exact-existing baseline `rejected` tetap ordinary failure/fail-closed. |
| Scan discovery query | **FAIL — Blocker 1.** Query sudah benar memasukkan exact-existing, tetapi masih bukan superset karena memfilter null-exact rows pada `qty_scaled IS NOT NULL` dan salah memaknai null exact qty. |
| EM6 cross-surface | **PASS untuk B1.** EM6 line 347, 432, 459, 605, 989-1048 selaras dengan guard dan taxonomy. |
| `correction_unused` taxonomy | **PASS.** Kontrak r1 lines 658-669 menjadikannya terminal `owner_correction_use_accounting_failed` setelah conversion scan dan sebelum staging/archive/final write; `reportHash=null`, `archive=null`, raw validation error tidak escape. EM6 lines 989-1048 memberi envelope exact. |
| Checkpoint/chain behavior | **PASS pada crash/resume contract-level.** Lines 519-546 mendefinisikan schema, initial chain hash, update chain, checkpoint hash, atomic batch; lines 548-568 mendefinisikan transaction ownership/state machine/resume. Saya tidak menemukan contradictions yang membatalkan integrasi pada axis ini. |
| Vector int64 rename `artifact-int64-first-unrepresentable-v1` | **PASS.** Line 730 memakai nama first-unrepresentable dan benar menyatakan `9007199254740993 = Number.MAX_SAFE_INTEGER + 2` sebagai positive integer pertama yang tidak representable exact sebagai JS `Number`; line 766 menambah ordering negative exact. |
| Correction masih bisa overwrite exact evidence lewat path lain? | **Tidak ditemukan pada kontrak.** Validation, scan, staging, workspace, EM6 cross-surface, dan vector negative semuanya menutup. Jawaban ini dibatasi contract-level; implementation nanti tetap wajib membuktikan T33/vector negative. |

## 6. Scope, freeze, dan diffcheck

### 6.1 Commit-scoped scope

Tip `96af696` berisi satu commit docs-only dengan tiga file:

- `docs/ops/em6-streaming-redesign-2026-12.md`
- `docs/ops/ws01-scale-cost-fix-design-2026-12.md`
- `docs/reviews/ws01-streaming-contract-r1-2026-12.md`

Tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json` pada commit tersebut. Kontrak tetap candidate amendment; ia tidak membuka freeze, tidak meratifikasi XG-03/C-11, tidak mengizinkan WS-02 dispatch, tidak memutuskan owner gate, dan tidak memberi production GO. Ini konsisten dengan kontrak r1 lines 784-791.

### 6.2 Raw requested diff versus integration-relevant diff

`git diff ff20b4f..x/plan-ws01-streaming-contract` **bukan** integration delta yang bersih karena `ff20b4f` bukan ancestor tip; merge-base adalah `039f11c`. Raw diff karena itu menunjukkan 34 file berubah dengan banyak deletion/reversal dari lane integrasi lain, dan `git diff --check ff20b4f..x/plan-ws01-streaming-contract` exit `2` akibat trailing whitespace pada reverse-applied `docs/ops/owner-execution-playbook.md`, bukan pada delta WS-01 round-3.

Untuk menilai integrasi tanpa mengubah worktree/refs, saya memakai virtual merge inspection:

```text
git merge-tree --write-tree ff20b4f x/plan-ws01-streaming-contract
exit=0
tree=f84f3ba07445c85f258d9d67aa7bfd8920163865
```

Diff `ff20b4f` → virtual tree `f84f3ba07445c85f258d9d67aa7bfd8920163865`:

```text
docs/ops/em6-streaming-redesign-2026-12.md         |  4 +-
docs/ops/ws01-scale-cost-fix-design-2026-12.md     | 28 +++++-----
docs/reviews/ws01-streaming-contract-r1-2026-12.md | 63 ++++++++++++++--------
3 files changed, 58 insertions(+), 37 deletions(-)
```

Pada virtual merge itu:

- `git diff --check` exit `0`;
- freeze-surface diff untuk `src/`, `scripts/`, `package.json`, `package-lock.json` kosong;
- tidak ada konflik merge-tree (`exit=0`).

Jadi raw diff noisy bukan blocker integrasi; semantic Blocker 1 adalah alasan verdict.

## 7. Observasi non-blocking

1. Blob kontrak r1 berisi satu NUL byte literal pada consistency inventory line 835 di dalam string chain domain. Line 525 sudah menjelaskan maksud `\0` dan hash `9f4e667d5c983bd2439658cb3f095b78bf9a55f0793888415e03a7fd57b6fd34` memang cocok dengan domain plus NUL byte, jadi ini bukan ambiguity semantic dan bukan blocker baru. Namun raw control character membuat file terdeteksi sebagai binary oleh sebagian tooling (`rg` memperingatkan NUL). Sebaiknya remediation berikutnya menuliskannya sebagai escape eksplisit `U+0000`/hex byte, bukan byte literal.
2. Kontrak r1 lines 837-853 mencatat `npm run verify` hijau dari lane remediation. Sesuai instruksi review ini, saya **tidak** menjalankan ulang full `npm verify`; evidence itu saya perlakukan sebagai klaim dokumentasi lane, bukan verification independen round-3. Untuk docs-only delta ini saya menjalankan inspection git/diffcheck sempit yang dilaporkan di section 6.
3. Negative test workspace tamper/chain (kontrak r1 lines 757-764) tetap wajib dibuktikan implementation. Pada level dokumen, atomicity/checkpoint/chain sudah cukup exact untuk crash/resume; review ini tidak mengklaim bukti runtime karena memang belum ada implementation.

## 8. Keputusan review

**Verdict: NEEDS-CHANGES.**

B1 exact-existing **tertutup** dan vector int64 **benar**. Tetapi branch belum boleh diintegrasikan sebagai candidate amendment bersih karena Blocker 1 pada discovery/quantity-evidence membuat repair coverage production tidak terbukti dan secara kontraktual dapat mengecualikan row historis yang justru merupakan input normal EM6.

Review ini tidak mengedit kontrak, tidak mengimplementasikan perbaikan, tidak merge, tidak push, tidak membuka freeze, tidak membuat owner decision, dan tidak memberi production GO.
