# Lane prompts anchor validation — 2026-12

Tanggal audit: 2026-12-17  
HEAD yang divalidasi: `50779a054c20a8a761c72d3e30633f7f14b08d7c`  
Branch/worktree: `x/validate-lane-prompts-anchors`  
Scope: validation-only terhadap 17 prompt di `lane-prompts/post-migration/`; tidak ada perubahan pada prompt atau implementation.

## Ringkasan eksekutif

Semua 17 lane prompt ada dan termachine-check terhadap HEAD. Validator mengekstrak **853 referensi** total: **479 referensi `file:line`**, sisanya file-only, directory, shorthand, template/artifact path, dan glob. Dari 479 anchor baris, **478 valid dalam rentang file** dan **1 out-of-range**. Hanya **tiga kelompok temuan substantif** yang perlu masuk input sequencing/update prompt:

1. **Lane 08 — anchor browser-QA benar-benar bergeser karena drift test setelah grounding.** `tests/browser-qa/run.ts:605-607` sekarang menunjuk blank/function boundary; kode UTC-vs-Jakarta yang dimaksud sekarang mulai di line 608. Ini satu-satunya anchor `file:line` yang terbukti stale karena file berubah setelah grounding prompt.
2. **Lane 13 — range probe melampaui EOF.** `tests/adversarial-round17-probe.test.ts:239-256` tidak valid karena file hanya 253 baris. Isi probe CSV/DDE memang mulai di line 239 dan masih ada sampai EOF; ini authoring/range inaccuracy yang sudah ada sejak probe ditambahkan, bukan drift implementation.
3. **Lane 11 — dua file scope/evidence tidak ada dan tidak pernah ada pada baseline prompt.** `src/lib/exact-money.ts` dan `src/db/runtime-schema-contract.ts` absent baik di HEAD maupun di parent penambahan prompt (`748586d6c42868c5ba478ea02358ccbc11a1ce26`). Keduanya harus diperlakukan sebagai incorrect file reference, bukan planned target, kecuali Patrick memutuskan nama target baru secara eksplisit.

Tidak ada bukti drift implementation yang membuat anchor source menjadi stale: untuk grounding commit eksplisit/inferred yang relevan, `git diff <grounding>..HEAD -- src scripts package.json package-lock.json` kosong. Satu-satunya drift anchor yang dikonfirmasi berada di `tests/browser-qa/run.ts`.

## Metode dan hubungan dengan audit sebelumnya

Audit ini tidak menduplikat audit konsistensi dokumen umum. Ia membangun di atas `docs-consistency-audit-r2/r3-2026-12.md` dan `docs-drift-audit-2026-12.md`, lalu mempersempit scope ke validasi mekanis anchor: setiap referensi `file:line`, file path, shorthand path, glob/template path, dan command/CLI di prompt diverifikasi terhadap HEAD.

Deliverable machine:

- validator reusable: `ops/lane-prompts-anchor-validation-2026-12/validate-lane-prompt-anchors.mjs`;
- matrix machine-generated: `ops/lane-prompts-anchor-validation-2026-12/anchor-validation-matrix.md`;
- hasil lengkap machine-readable: `ops/lane-prompts-anchor-validation-2026-12/anchor-validation-results.json`.

Validator menangani:

- `path/file.ts:12`, `:12-34`, daftar comma seperti `:207,301`;
- continuation backtick seperti `` `:142-145` `` yang mewarisi file eksplisit sebelumnya, termasuk kelompok bullet multi-line;
- natural-language anchor seperti “line 23” dan “sekitar 609-720”;
- open-ended anchor seperti `:180+` sebagai start-line plus excerpt tambahan;
- shorthand basename seperti `KasirScreen.tsx` dan `run-drills.ts`, dengan contextual-directory inheritance atau basename resolution deterministic;
- glob dan template artifact path seperti `<uuid>.manifest.v2.json`.

Semantic check di matrix adalah **heuristic lexical**, bukan verdict akhir: validator membandingkan identifier backtick pada kalimat prompt dengan isi window target. Semua baris `semantic-mismatch` diadjudikasi manual; mayoritas false positive karena satu kalimat memuat beberapa anchor atau membahas identifier yang memang belum ada sebagai desain masa depan.

Grounding commit dibaca dari prompt bila eksplisit. Untuk prompt tanpa commit eksplisit, validator menginfer parent dari commit yang pertama menambahkan file prompt. Ini penting terutama untuk lane 11: parent penambahannya adalah `748586d6c42868c5ba478ea02358ccbc11a1ce26`, sama dengan baseline lane 12–14.

## Matrix hasil per prompt

| Prompt | `file:line` refs | Range valid | Out-of-range | Missing refs machine | Command invalid machine | Verdict audit |
|---|---:|---:|---:|---:|---:|---|
| 01-payment-drawer-exact-only.md | 0 | 0 | 0 | 0 | 0 | Tidak ada anchor baris; file-only refs valid; exposure drift rendah. |
| 02-movement-posting-exact-only.md | 0 | 0 | 0 | 0 | 0 | Sama; tidak ada temuan anchor. |
| 03-accounting-read-models-exact-only.md | 0 | 0 | 0 | 0 | 0 | Sama; tidak ada temuan anchor. |
| 04-sales-returns-exact-only.md | 0 | 0 | 0 | 0 | 0 | Sama; tidak ada temuan anchor. |
| 05-receivable-reminders-exact-only.md | 0 | 0 | 0 | 0 | 0 | Sama; tidak ada temuan anchor. |
| 06-schema-migration-compat-prune.md | 0 | 0 | 0 | 0 | 0 | Sama; tidak ada temuan anchor. |
| 07-static-guard-zero-baseline-closeout.md | 0 | 0 | 0 | 0 | 0 | Sama; tidak ada temuan anchor. |
| 08-business-date-timezone.md | 82 | 82 | 0 | 1 | 0 | **1 stale drift anchor** di browser-QA; missing `business-date.ts` adalah planned target. |
| 09-input-validation-hardening.md | 46 | 46 | 0 | 1 | 0 | Tidak ada stale; missing `unicode-input.ts` adalah planned helper. |
| 10-concurrency-race-fixes.md | 61 | 61 | 0 | 0 | 0 | Tidak ada stale; semantic mismatches adalah desain `checkoutId`/future wording. |
| 11-scale-cost-evidence-fix.md | 23 | 23 | 0 | 4 | 0 | **2 incorrect file refs** (`exact-money.ts`, `runtime-schema-contract.ts`); script/artifact repair missing lainnya planned. |
| 12-retention-enospc-reconciliation.md | 7 | 7 | 0 | 1 | 3 | Tidak ada stale anchor; command `retention-reconcile` memang CLI baru yang belum ada. Precondition lane 11 stale adalah carry-forward docs-consistency, bukan file anchor. |
| 13-edge-adversarial-batch.md | 43 | 42 | **1** | 3 | 0 | **1 out-of-range probe anchor**; helper `calendar-date`/`business-date`/`csv-text` planned. |
| 14-adapter-observability.md | 45 | 45 | 0 | 3 | 0 | Tidak ada stale; diagnostic helper/failure artifact adalah planned output. |
| 15-backup-orphan-reconciliation.md | 54 | 54 | 0 | 9 | 3 | Tidak ada stale; module/test/command orphan reconciliation memang deliverable baru. |
| 16-r18-security-batch.md | 47 | 47 | 0 | 1 | 0 | Tidak ada stale; `csv-text.ts` explicitly future target lane 13. |
| 17-operator-error-clarity.md | 71 | 71 | 0 | 2 | 0 | Tidak ada stale; `operator-error-contract.ts` explicitly optional helper baru. |

Total machine command occurrences: **60**. Selain 6 command future di lane 12/15, semua command yang diperiksa valid terhadap `package.json`, file script yang direferensikan, atau backup CLI surface saat HEAD.

## Temuan terkonfirmasi

### LP-ANCHOR-01 — Lane 08: anchor browser-QA bergeser oleh perubahan test setelah grounding

Prompt: `lane-prompts/post-migration/08-business-date-timezone.md:212`  
Anchor: `tests/browser-qa/run.ts:605-607`  
Grounding lane 08: `caeba6041f1636e9d79ea11df66ec547c31d3d7f`

Pada grounding, line 605–607 memang berisi awal `piutangDueDaysForH7()` dan juxtaposition UTC/Jakarta. Setelah commit test tambahan, current HEAD bergeser tiga baris:

- current `tests/browser-qa/run.ts:605-607` adalah blank lines/function boundary;
- helper `piutangDueDaysForH7()` sekarang mulai di line 608;
- `utcTransactionDate` dan Jakarta `businessDate` berada di line 609–612.

Verdict: **stale karena drift test**, severity rendah tetapi nyata. Prompt sendiri sudah menyatakan nomor baris adalah anchor investigasi, bukan kontrak immutable, jadi implementer masih dapat menemukan fungsi lewat nama. Untuk sequencing update nanti, anchor sebaiknya diubah menjadi sekitar `tests/browser-qa/run.ts:608-615` atau dibuat function-anchor saja.

### LP-ANCHOR-02 — Lane 13: range probe adversarial melebihi EOF

Prompt: `lane-prompts/post-migration/13-edge-adversarial-batch.md:222`  
Anchor: `tests/adversarial-round17-probe.test.ts:239-256`

Current file berhenti di line 253. Pada baseline `748586d6c42868c5ba478ea02358ccbc11a1ce26` file juga sudah 253 baris, jadi ini **bukan drift**. Test CSV/DDE yang dimaksud tetap ada dan mulai di line 239; klaim semantic pokok tidak hilang.

Verdict: **authoring/range inaccuracy**, severity rendah. Range yang akurat saat ini adalah `239-253` atau lebih baik merujuk nama test/case daripada range panjang.

### LP-ANCHOR-03 — Lane 11: dua path scope/evidence tidak ada

Prompt: `lane-prompts/post-migration/11-scale-cost-evidence-fix.md:28,31`

1. `src/lib/exact-money.ts` disebut seolah helper existing yang boleh disentuh “bila conversion/format helper existing memang harus dipakai ulang atau diperkuat”. File tersebut tidak ada di HEAD dan tidak ada pada baseline parent prompt (`748586d6c42868c5ba478ea02358ccbc11a1ce26`). Helper exact yang nyata antara lain `src/lib/exact-number.ts` dan `src/lib/exact-values.ts`.
2. `src/db/runtime-schema-contract.ts` dimasukkan dalam daftar file `src/db` untuk wiring/readiness/provenance checks. File tersebut juga tidak ada di HEAD maupun baseline. Tidak ada file bernama sama atau analog langsung yang jelas; scope file existing yang relevan tetap `src/db/backup-lane-schema.ts`, migration/cutover files, dan contract artifact files yang disebut terpisah.

Verdict: **incorrect file references sejak authoring**, bukan future target dan bukan drift. Sequencing update perlu mengganti dengan path nyata atau meminta owner decision bila maksudnya adalah membuat modul baru.

## Missing references yang bukan stale

Machine menandai 25 missing/unresolved/template entries. Setelah adjudikasi, selain temuan di atas, missing entries dominan adalah planned target atau artifact output:

- lane 08: `src/lib/business-date.ts` — explicitly “Implementasikan satu modul authority, misalnya”; nama file bahkan boleh disesuaikan;
- lane 09: `src/lib/unicode-input.ts` — helper baru yang diminta;
- lane 11: `scripts/plan-movement-cost-owner-corrections.ts` dan `movement_cost_owner_corrections.json` — script/artifact workflow baru; berbeda dari dua incorrect existing refs di LP-ANCHOR-03;
- lane 12/15: `.manifest.v2.json`, `.manifest.json`, `.ksbrpkg/...` — template artifact names, bukan literal file paths;
- lane 13/16: `src/lib/calendar-date.ts`, `src/lib/csv-text.ts`, conditional `src/lib/business-date.ts` — shared helper masa depan;
- lane 14: `src/lib/drill-diagnostic.ts` optional helper baru dan `exact_money_drill_command_failure.json` artifact failure yang harus ditulis implementation;
- lane 15: `src/backup/orphan-reconciliation.ts`, optional `src/backup/backup-root.ts`, dan `tests/backup-orphan-reconciliation.test.ts` — eksplisit deliverable baru;
- lane 17: `src/server/operator-error-contract.ts` — eksplisit optional helper baru.

Karena itu missing-existence saja tidak boleh dijadikan verdict stale untuk lane prompt yang memang berisi implementation plan.

## Command/CLI validation

Enam command invalid machine semuanya adalah future CLI contract:

- lane 12 lines 122/125/128: `node src/backup/cli.ts retention-reconcile ...`;
- lane 15 lines 228/241/247: `node src/backup/cli.ts orphan-reconcile ...`.

Current `src/backup/cli.ts` memang belum memiliki subcommand tersebut. Ini bukan stale evidence karena prompt lane 12/15 secara eksplisit mendesain CLI owner-facing baru. Namun operator/runbook examples **tidak executable sebelum lane implementasi selesai**; sequencing harus menjaga urutan itu.

Command lain yang diverifikasi dan valid antara lain `npm run verify`, `npm test`, `npm run check:exact-money-static`, `node scripts/check-exact-money-static.ts`, `node scripts/write-exact-money-static-baseline.ts ...`, `node --test ...`, `git rev-parse HEAD`, dan contoh `rg` yang executable-nya tersedia di environment ini.

## Semantic-mismatch adjudication

Ada 53 lexical `semantic-mismatch` pada run final. Tidak satu pun yang menjadi temuan stale tambahan setelah review manual. Penyebab umum:

1. satu kalimat memuat banyak anchor sehingga identifier backtick tidak selalu berada pada setiap target anchor;
2. prompt membahas identifier yang memang belum ada sebagai target desain, misalnya `checkoutId`, `movement_cost_owner_corrections`, `auth.device.secret_rotated`, `manual_owner_required`, `failureReason`, atau `errorMessage`;
3. prompt memakai nama kolom SQL/snake-case sementara source line memakai camelCase dimensions atau runtime variable;
4. prompt deliberately menyebut absence/negative evidence, misalnya helper tidak punya case atau validator belum membaca diagnostic payload;
5. approximate/natural-language refs memang dimaksudkan sebagai investigasi, bukan exact immutable contract.

Contoh adjudikasi penting:

- lane 10 `checkoutId` tidak ada di current source, tetapi lane itu memang meminta penambahan `checkoutId`; absence tidak membuat anchor `kasir-model.ts`/`KasirScreen.tsx` salah;
- lane 14 `run-drills.ts:680` berada di dalam `runContinuity()` yang dimulai line 665; anchor valid meskipun token `runContinuity` tidak muncul persis di line 680;
- lane 17 `BackupScreen.tsx:188-193` memang menunjuk drill/verify action tanpa proactive drill blocker; lexical mismatch tidak berarti anchor salah;
- lane 15 refs ke `local-paths.ts`, `protected-service.ts`, dan `attachment-artifact-provider.ts` menunjuk primitive/layout yang disebut prompt; token masa depan seperti classification names memang belum ada.

## Carry-forward non-anchor consistency issue

`docs-consistency-audit-r3-2026-12.md` sudah menemukan bahwa precondition lane 12 line 5 stale karena menyatakan tidak ada file lane 11, padahal `11-scale-cost-evidence-fix.md` sekarang ada. Audit ini mengonfirmasi fakta itu masih benar, tetapi tidak menghitungnya sebagai anchor `file:line` baru dan tidak menduplikat review konsistensi umum. Item tersebut tetap harus masuk sequencing update.

## Rekomendasi sequencing/update prompt

1. **Lane 08:** update anchor browser-QA menjadi function-anchor atau current range sekitar `tests/browser-qa/run.ts:608-615`; tambahkan catatan bahwa test file dapat bergeser.
2. **Lane 13:** koreksi range probe `tests/adversarial-round17-probe.test.ts:239-256` menjadi `239-253` atau nama test.
3. **Lane 11:** ganti `src/lib/exact-money.ts` dengan helper exact nyata (`src/lib/exact-number.ts`/`src/lib/exact-values.ts`) atau nyatakan explicitly bila modul baru dimaksud; hapus/ganti `src/db/runtime-schema-contract.ts` dengan contract file nyata atau owner-approved target baru.
4. **Lane 12:** perbaiki precondition lane 11 sebagai bagian update sequencing; jangan memperlakukan `retention-reconcile` executable sebelum implementation lane 12 selesai.
5. **Lane 15:** pertahankan `orphan-reconcile` sebagai desain future surface, tetapi tandai jelas dalam operator instructions bahwa command belum ada sampai lane selesai.
6. Untuk semua prompt: prefer function/test-name anchors atau short ranges. Range panjang dan continuation multi-line valid sekarang tetapi lebih rapuh terhadap insertion kecil.

## Verification audit

Validator dijalankan ulang pada HEAD `50779a054c20a8a761c72d3e30633f7f14b08d7c` dan menghasilkan matrix/results final. `npm run verify` dijalankan sebagai gate repo terpisah; hasilnya dicatat dalam laporan akhir lane, bukan sebagai bukti bahwa prompt telah diubah (prompt memang tidak diubah).
