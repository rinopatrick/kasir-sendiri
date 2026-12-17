# Adversarial review index

Indeks ini adalah lifecycle map untuk seluruh adversarial review exact-money/integration batch. Dokumen review adalah evidence historis dan tidak di-rewrite; status di bawah menentukan dokumen mana yang boleh dibaca sebagai gate terbaru.

**Aturan baca cepat:** jangan mengutip verdict round 7–14 sebagai current production gate. Round 15-final adalah review adversarial migration terakhir yang sudah **CLOSED untuk scope migration gate** pada frozen implementation baseline, tetapi closure itu tidak berarti production GO. Scaling validation terbaru di [migration-scaling-curve-2026-12.md](migration-scaling-curve-2026-12.md) adalah hard blocker tambahan: chain monolitik EM-6..EM-10 gagal deterministic/fatal pada 100k–500k sales dan tidak feasible untuk produksi ±2,9 juta sales, sehingga runbook monolitik `superseded / pending-r2-program`. Owner decision/fisik/window tetap wajib untuk arsitektur pengganti, dan round 16–20 adalah characterization probe yang lebih baru dengan temuan `FAIL`/`MIXED` yang **belum** ter-disposition. Triase scaling + round 16–20 sebelum memakai index ini sebagai bukti risk acceptance current.

| Urutan | Dokumen | Tanggal audit | Status lifecycle | Superseded oleh / catatan |
|---|---|---:|---|---|
| Batch awal | [adversarial-review-2026-12-batch.md](adversarial-review-2026-12-batch.md) | 2026-12-08 | **SUPERSEDED** | [Round 2](adversarial-review-2026-12-round2.md) |
| Round 2 | [adversarial-review-2026-12-round2.md](adversarial-review-2026-12-round2.md) | 2026-12-08 | **SUPERSEDED** | [Round 3](adversarial-review-2026-12-round3.md) |
| Round 3 | [adversarial-review-2026-12-round3.md](adversarial-review-2026-12-round3.md) | 2026-12-08 | **SUPERSEDED** | [Round 4](adversarial-review-2026-12-round4.md) |
| Round 4 | [adversarial-review-2026-12-round4.md](adversarial-review-2026-12-round4.md) | 2026-12-09 | **SUPERSEDED** | [Round 5](adversarial-review-2026-12-round5.md) |
| Round 5 | [adversarial-review-2026-12-round5.md](adversarial-review-2026-12-round5.md) | 2026-12 travel-period batch | **SUPERSEDED** | [Round 6](adversarial-review-round6-2026-12.md) |
| Round 6 | [adversarial-review-round6-2026-12.md](adversarial-review-round6-2026-12.md) | 2026-12-13 | **SUPERSEDED** | [Round 7](adversarial-review-round7-2026-12.md) |
| Round 7 | [adversarial-review-round7-2026-12.md](adversarial-review-round7-2026-12.md) | 2026-12-13 | **SUPERSEDED** | [Round 8](adversarial-review-round8-2026-12.md) |
| Round 8 | [adversarial-review-round8-2026-12.md](adversarial-review-round8-2026-12.md) | not stated | **SUPERSEDED** | [Round 9](adversarial-review-round9-2026-12.md) |
| Round 9 | [adversarial-review-round9-2026-12.md](adversarial-review-round9-2026-12.md) | 2026-12 | **SUPERSEDED** | [Round 10](adversarial-review-round10-2026-12.md) |
| Round 10 | [adversarial-review-round10-2026-12.md](adversarial-review-round10-2026-12.md) | 2026-12-13 | **SUPERSEDED** | [Round 11](adversarial-review-round11-2026-12.md) |
| Round 11 | [adversarial-review-round11-2026-12.md](adversarial-review-round11-2026-12.md) | 2026-12-13 | **SUPERSEDED** | [Round 12](adversarial-review-round12-2026-12.md) |
| Round 12 | [adversarial-review-round12-2026-12.md](adversarial-review-round12-2026-12.md) | 2026-12-13 | **SUPERSEDED** | [Round 13](adversarial-review-round13-2026-12.md) |
| Round 13 | [adversarial-review-round13-2026-12.md](adversarial-review-round13-2026-12.md) | 2026-12-14 UTC | **SUPERSEDED** | Digantikan oleh round 14; closure bypass pasca `trigger-hardening` + `replay-single-use-r3` diverifikasi di round 14 closure report. |
| Round 14 closure verification | [adversarial-review-round14-2026-12.md](adversarial-review-round14-2026-12.md) | 2026-12-14 UTC | **PARTIAL / HISTORICAL** | Membuktikan clone replay dan trigger-drop consistent forgery round 13 fail-closed dalam signing boundary. Bukan gate lengkap karena audit paralel menemukan key-substitution bypass. Positive-chain drift di dalamnya sudah difix oleh `1cfbccb`/merge `030cb7b`. |
| Round 14 key-substitution audit | [adversarial-review-round14-key-substitution-2026-12.md](adversarial-review-round14-key-substitution-2026-12.md) | 2026-12-14 | **SUPERSEDED** | F1 critical pada base integrasi `e44ca7e` sudah difix dan regression trust-anchor key substitution tercatat CLOSED di round 15-final. F2 positive-chain drift historical; runbook produksi sudah diregenerasi. |
| Round 15 server enforcement | [adversarial-review-round15-2026-12.md](adversarial-review-round15-2026-12.md) | 2026-12 | **SUPERSEDED** | Digantikan oleh [round 15-final](adversarial-round15-final-2026-12.md). Verdict awal NO-GO dengan 2 OPEN/44 CLOSED; temuan trust-anchor dan rate-limit user-switching dievaluasi ulang di lane final/fix. |
| Round 15 final | [adversarial-round15-final-2026-12.md](adversarial-round15-final-2026-12.md) | 2026-12 | **CLOSED — scoped migration-gate disposition** | Verdict asli NO-GO dengan 5 OPEN/15 CLOSED. Pada frozen HEAD `762dc17`, semua 20 attack cases CLOSED/dispositioned untuk migration gate menurut [runbook produksi](../ops/exact-money-production-migration-runbook.md); probe permanen 7/7 pass. Ini closure scope round15 saja, bukan production GO dan bukan disposition round16/17. |
| Round 16 | [adversarial-round16-2026-12.md](adversarial-round16-2026-12.md) | 2026-12 | **OPEN CHARACTERIZATION — belum dispositioned** | Probe executable pass 9/9, tetapi verdict keamanan memuat `FAIL` untuk approval intake diskon 101% serta `MIXED` Unicode/control dan long-input boundaries. Migration-gate relevance: **undetermined** sampai triage/disposition eksplisit. |
| Round 17 | [adversarial-round17-2026-12.md](adversarial-round17-2026-12.md) | 2026-12 | **OPEN CHARACTERIZATION — belum dispositioned** | Probe executable pass 9/9, tetapi verdict keamanan memuat `FAIL` refund exact-overflow dan fraud fixed-window timing serta `MIXED` ledger control-reference dan CSV whitespace-formula escaping. Migration-gate relevance: **undetermined** sampai triage/disposition eksplisit. |
| Round 18 | [adversarial-round18-2026-12.md](adversarial-round18-2026-12.md) | 2026-12 | **OPEN CHARACTERIZATION — lane coverage direncanakan, belum closed** | Probe executable pass 6/6, tetapi verdict memuat `FAIL` aggregate overflow piutang dan CSV BOM serta `MIXED` device-secret rotation/session continuity. [Lane 16](../../lane-prompts/post-migration/16-r18-security-batch.md) adalah target implementation untuk R18-01..03; ini bukan disposition/closure. Migration-gate relevance tetap undetermined sampai lane selesai atau owner memutuskan accepted risk. |
| Round 19 | [adversarial-round19-2026-12.md](adversarial-round19-2026-12.md) | 2026-12 | **OPEN CHARACTERIZATION — belum ada lane** | Probe executable pass 6/6, tetapi verdict memuat empat `FAIL` dan satu `MIXED` untuk clock/audit ordering, removable-media copy audit, control bytes, long input, dan numeric boundary. Overlap lane 08/09/12/15/17 tidak dihitung sebagai coverage; lihat disposition notes di bawah. |
| Round 20 | [adversarial-round20-2026-12.md](adversarial-round20-2026-12.md) | 2026-12 | **OPEN CHARACTERIZATION — triage needed** | Probe executable pass 5/5. R20-01 supply-chain post-install integrity adalah `FAIL` hardening low; R20-02 env control plane `MIXED` low/info; symlink, path traversal, dan prototype-pollution boundaries PASS. Belum ada lane/disposition; jangan membaca PASS probe sebagai closure risiko residual. |

## Disposition notes wave characterization baru

Matrix ini adalah inbound reference minimum, bukan rewrite evidence historis dan bukan owner risk acceptance. Status berubah hanya setelah implementation lane merge atau owner decision tertulis.

| Finding | Evidence/severity | Target lane / dedup eksplisit | Status |
|---|---|---|---|
| R18-01 aggregate overflow piutang | round18, medium | lane 16 task 1 | **PLANNED — belum closed** |
| R18-02 device-secret rotation/session continuity | round18, mixed/medium-hardening | lane 16 task 2 | **PLANNED — belum closed** |
| R18-03 Unicode/double-BOM CSV | round18, low-medium | lane 16 task 3 di atas helper lane 13 | **PLANNED — belum closed** |
| R19-01 clock rollback/business-date/audit ordering | round19, fail medium | belum ada lane; lane08 overlap business-date tetapi tidak mencakup monotonic audit/evidence ordering | **OPEN — lane/amend/accepted-risk decision needed** |
| R19-02 removable-media copy failure tidak teraudit | round19, fail medium | belum ada lane; lane15 backup orphan hygiene bukan copy-failure audit evidence | **OPEN — lane/amend/accepted-risk decision needed** |
| R19-03 ESC/POS-like control bytes | round19, fail latent low/medium | belum ada lane; lane09 overlap input validation tetapi belum ada print-profile decision | **OPEN — lane/amend/accepted-risk decision needed** |
| R19-04 movement note 1 MB | round19, fail medium | belum ada lane; lane09 belum menjadwalkan storage-growth/note fix ini | **OPEN — lane/amend/accepted-risk decision needed** |
| R19-05 finite raksasa/SQLite binding error | round19, mixed low/medium | belum ada lane; perlu numeric domain-boundary decision | **OPEN — lane/amend/accepted-risk decision needed** |
| R5-01 same-actor recount opname variance non-zero | edge r5, control-floor segregation-of-duties | belum ada lane; lane17 operator-error clarity bukan kontrol opname | **OPEN — owner decision untuk exception `same_actor_recount`/strict rejection needed** |

## Wave-5/6 review dan audit non-adversarial

Bagian ini index lifecycle minimal untuk review wave-5/6 yang bukan adversarial rounds. Dokumen tetap evidence lane-time; status di sini hanya menunjukkan apakah ada tindakan lanjutan current.

| Dokumen | Ringkasan/status evidence | Disposition current |
|---|---|---|
| [owner-packet-evidence-update-2026-12.md](owner-packet-evidence-update-2026-12.md) | Owner packet diperbarui dari timing realistic 3k/100k, EM-9 path constraint, dan power-loss deviations. | **APPLIED** ke owner packet; playbook sekarang diselaraskan terpisah di lane docs-consistency-r4. |
| [backup-longitudinal-2026-12.md](backup-longitudinal-2026-12.md) | PASS tujuh siklus backup-verify-restore longitudinal pada fixture disposable. | Evidence operational-smoke, bukan kapasitas toko besar dan bukan closure orphan plaintext/late-stage power-loss. |
| [test-quality-meta-2026-12.md](test-quality-meta-2026-12.md) | Suite kuat tetapi ada semantic inversion characterization probes dan harness lifecycle/watchdog gap. | **OPEN META**; jangan membaca green suite sebagai disposition verdict `FAIL`/`MIXED`. |
| [edge-case-findings-r5-2026-12.md](edge-case-findings-r5-2026-12.md) | Lima seam hijau; satu bug implementation R5-01. | **OPEN untuk R5-01** sesuai matrix di atas. |
| [edge-case-findings-r6-2026-12.md](edge-case-findings-r6-2026-12.md) | Tidak ada bug implementation baru; dua observasi hardening/product boundary. | **PASS dengan observasi**; single-session policy dan WhatsApp link-length budget adalah product/security decision bila owner menginginkannya. |
| [dependency-security-audit-2026-12.md](dependency-security-audit-2026-12.md) | 0 CVE npm diketahui; lockfile pinned/integrity lengkap; DS-01..DS-05 open governance risks. | **OPEN GOVERNANCE** untuk install-script policy, runtime exact-pinning, cadence, maintenance, dan audit gate. |
| [lane-prompts-anchor-validation-2026-12.md](lane-prompts-anchor-validation-2026-12.md) | 17 prompts termachine-check; 853 refs; tiga kelompok temuan anchor/path. | **INPUT SEQUENCING**; sequencing plan sudah memuat ringkasan koreksi, prompt implementation tetap wajib re-check anchor saat dibuka. |
| [docs-consistency-audit-r4-2026-12.md](docs-consistency-audit-r4-2026-12.md) | Audit consistency round 4 menemukan kontradiksi playbook/packet, orphan lifecycle, stale sequencing/index, supersession, dan precondition lane12. | **BEING FIXED** oleh lane `fix-docs-consistency-r4`; ringkasan closure ada di [docs-consistency-r4-fixes-2026-12.md](docs-consistency-r4-fixes-2026-12.md). |

## Aturan test count

Angka seperti 1895/1900/1901/1911/1913 adalah **lane-time evidence** pada merge order masing-masing, bukan invariant current. Gate current adalah `npm run verify` exit 0 dan `fail 0`; jangan memakai exact count historis sebagai proof current.
