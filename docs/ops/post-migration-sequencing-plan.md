# Post-Migration Sequencing Plan — exact-money dan hardening operasional

Tanggal validasi: 2026-12-17 UTC  
HEAD validasi awal: `8b3e52c2cdb80a75fe4bf5672e576d0363ed9afb`; amendemen wave-5/6 berbasis HEAD `94a3f89d4a5a6f1e4ce52bfb4cce10ecf0ea0e8a`  
Sifat dokumen: master execution plan read-only/planning. Dokumen ini tidak mengubah implementation surface dan tidak mengeksekusi lane.

Amendemen R2: gate pre-migration sekarang dikuasai oleh `docs/ops/pre-migration-program-r2-2026-12.md`. Batch 0 lama tidak lagi cukup karena production migration juga menunggu EM6 streaming redesign, implementasi archive-cutoff, dan rehearsal-at-scale memakai copy produksi nyata.

## 1. Keputusan sequencing utama

1. **Lane 11 adalah blocker pre-migration pertama, tetapi bukan satu-satunya blocker.** Walaupun berada di `lane-prompts/post-migration/`, promptnya secara eksplisit menyatakan bug cost-evidence harus diperbaiki **sebelum production exact-money migration dimulai** atau paling lambat sebelum evidence EM-6 production di-seal. Program R2 menempatkannya sebagai WS-01 pada critical path, lalu menambahkan WS-02 EM6 streaming/chunked redesign, WS-03 archive-cutoff implementation, WS-04 rehearsal-at-scale copy produksi, dan WS-05 runbook final sebelum Batch M. Jika produksi sudah `user_version=905` dan EM-10 `retired`, lane 11 tidak boleh diterapkan retroaktif; stop dan eskalasi sebagai owner incident/decision.
2. **Runtime static-debt cleanup harus mendahului schema prune.** Jawaban atas pertanyaan “schema before static-debt?” adalah **tidak** untuk program ini. Urutan yang aman adalah consumers runtime exact-only dulu (`01`–`05`), baru schema/migration compatibility authority (`06`), lalu static-guard closeout (`07`). Menghapus/reclassify compatibility schema sebelum runtime consumers bersih dapat memutus recovery/replay atau menyisakan runtime yang masih membaca kolom retired.
3. **Input-validation idealnya mendahului concurrency.** Ini bukan hard dependency semantik di semua kasus, tetapi menjadi recommended hard sequencing karena:
   - `09` menstabilkan primitive validation/boundary input dan schema hygiene;
   - `10` mengubah transaction boundary, approval consume markers, `/api/sales`, dan schema additive `905 -> 906`;
   - `10` sendiri memerintahkan implementer membaca/menghormati parser dan boundary dari `09` bila lane itu ada;
   - `13` kemudian harus memakai primitive `09` dan struktur transaction baru `10`, bukan membuat duplikat atau mengembalikan stale-read pattern.
4. **Lane 08 adalah high-risk cross-cutting authority.** Business date/timezone mengubah economic recognition di POS, piutang, accounting, inventory, retur, drawer, report, dan nomor dokumen. Jangan menjalankannya bersama exact-only cleanup. Rekomendasi: setelah `07`, sebelum `09`.
5. **Feature extraction dari unmerged branches bukan bagian nomor 01–17.** Tiga residual — cashier credit UI, fraud detail/digest/policy/redaction surface, dan WhatsApp reminder privacy — harus dijadikan lane prompt tersendiri hanya setelah correctness/core hardening stabil. Snapshot branch lama adalah behavioral checklist, bukan implementation source.

## 2. Sumber yang dibangun, bukan diduplikasi

Dokumen ini membangun di atas audit/review berikut:

- `docs/ops/pre-migration-program-r2-2026-12.md` — master gate R2 untuk lane 11, EM6 streaming, archive-cutoff, rehearsal-at-scale, dan owner GO sebelum Batch M.
- `docs/reviews/static-debt-payoff-plan-2026-12.md` — cluster 66 static-debt entries dan urutan runtime-before-schema.
- `docs/reviews/em10-legacy-columns-wide-2026-12.md` — audit object retired EM10.
- `docs/ops/exact-money-production-migration-runbook.md` — final valid state schema `905`, EM-10 retired, smoke/backup final.
- `docs/reviews/adversarial-round16-2026-12.md`, `docs/reviews/adversarial-round17-2026-12.md`, `docs/reviews/adversarial-round18-2026-12.md`, dan `docs/reviews/adversarial-round19-2026-12.md` — input-validation/adversarial findings yang masih open characterization atau belum dispositioned.
- `docs/reviews/edge-case-findings-r5-2026-12.md` — bug control-floor R5-01 yang belum punya lane.
- `docs/reviews/power-loss-validation-2026-12.md` dan `docs/reviews/owner-packet-evidence-update-2026-12.md` — orphan plaintext backup, late-stage kill boundary, dan owner decision D6.
- `docs/reviews/concurrency-race-audit-2026-12.md` dan probe executable concurrency.
- `docs/reviews/backup-retention-validation-2026-12.md`, migration dry-run reviews, backup/restore reviews — basis lane 12 dan 14.
- `docs/reviews/unmerged-branches-audit-2026-12.md` — residual extraction cashier credit UI, fraud surface, WhatsApp privacy.
- Tujuh belas lane prompt di `lane-prompts/post-migration/01`–`17`.

Tidak ada review sequencing setara yang sudah menutup kebutuhan master dependency/conflict/batching ini; dokumen ini melengkapi payoff plan, bukan menggandakan audit defect.

## 3. Inventory lane, risk, dan status dependency

Program R2 menambahkan workstream pre-migration yang **bukan lane post-migration** tetapi menguasai kapan Batch M boleh mulai:

| Workstream R2 | Scope utama | Priority | Ordering terhadap Batch M |
|---|---|---:|---|
| WS-01 / lane 11 | exact movement cost prevention + repair evidence EM-6/EM-7 | **P0** | pertama pada critical path implementation; wajib sebelum evidence migration production sealed |
| WS-02 EM6 streaming | streaming/chunked EM6, memory bounded, resume-safe | **P0** | setelah WS-01 dan sebelum implementation/archive integration final |
| WS-03 archive-cutoff | copy-forward archive, opening baseline, signed boundary manifest, reporting bridge | **P0** | implementation integration setelah WS-02 cukup stabil; wajib sebelum rehearsal final |
| WS-04 rehearsal-at-scale | end-to-end rehearsal pada copy produksi nyata | **P0 final gate** | setelah WS-01/02/03 candidate freeze; wajib sebelum owner GO |
| WS-05 final runbook | regenerasi runbook/window/owner packet dari evidence final | high operability | setelah rehearsal, sebelum production window |

Tabel berikut tetap inventory lane post-migration dan extraction; tidak ada lane di tabel ini yang boleh mulai implementation hanya karena pre-migration sedang berjalan.

| Lane | Scope utama | Risk/severity | Dependency keras dari prompt | Catatan sequencing |
|---|---|---:|---|---|
| 11 scale-cost evidence | exact movement cost prevention + repair evidence EM-6/EM-7 | **P0 / high** | harus sebelum production migration/evidence EM-6 sealed | dipromosikan formal sebagai WS-01 dalam program R2; blocker pertama, bukan lane pasca-migrasi biasa |
| 01 payment drawer | `src/payments.ts` exact-only | high | migration production final | sebelum 04/06; jangan paralel-write dengan 02 |
| 02 movement posting | `posting`, `sale-posting`, opname exact-only | high | migration production final | sebelum 04/06; ideal sebelum 03 |
| 03 accounting read-models | accounting/catalog/drawer read exact-only | medium-high | migration final; ideal setelah 02 | sebelum 06 |
| 04 sales returns | return/reversal exact-only | high | 01 + 02 | sebelum 06 |
| 05 receivable reminders | outbox amount exact-only | medium | migration final | sebelum 06 |
| 06 schema compatibility prune | schema/migration authority legacy REAL | very high | 01–05 + owner replayability decision | input wajib ke 07 |
| 07 static guard closeout | scanner/baseline zero justified | medium | semua cluster lanes / output 06 | gate akhir static-debt |
| 08 business date timezone | satu authority business date server/location | high | production final; 01–07 selesai/dijadwalkan eksplisit | jadikan hard setelah 07 untuk mengurangi blast radius |
| 09 input validation | discount approval, Unicode/customer/item, notes/search/schema boundary | high security/data integrity | production final; 01–08 selesai atau owner override | rekomendasi sebelum 10 |
| 10 concurrency race | checkout identity, transaction boundary, approval markers, sales-return settlement | very high correctness/security | 01–08; owner decisions API/schema/ADR; authority schema dari 06 | setelah 09; sebelum 13 bila mengubah shared transaction structure |
| 13 edge adversarial batch | calendar date, drawer replay binding, int64 guards, CSV/formula, ledger refs, fraud rolling window | high security/correctness | 01–08; dedup/reuse 09/10 bila ada | rekomendasi setelah 09+10 |
| 12 retention ENOSPC | owner-initiated retention reconciliation + disk preflight | high destructive/evidence boundary | production final; 01–10 selesai atau owner nonblocking | serial terhadap 14 karena backup overlap |
| 14 adapter observability | drill/migration diagnostic propagation | medium-high operability | migration final + freeze dibuka | independen secara semantic; konflik file dengan 12/15 |
| 15 backup orphan reconciliation | deteksi, scan, reconcile, secure-delete orphan plaintext backup | **high security/data hygiene** | migration final + freeze dibuka | serial dengan 12/14 karena backup root, `protected-service`, CLI, startup detection, dan harness power-loss overlap |
| 16 R18 security batch | aggregate overflow piutang, transactional device-secret rotation, CSV BOM delta | **high security/correctness** | lane 13 untuk shared CSV helper/task 3; task 1–2 independen | completion penuh setelah 13; jangan paralel-write dengan 13 atau 17 pada HTTP/client surface |
| 17 operator error clarity | taxonomy error operator, exact-zero stock ordering, transport/client error clarity | **high operability/correctness** | lane 14 AO-05..08 harus dibaca/di-honor; end-to-end backup diagnostic menunggu/integrasi 14 | setelah 14 untuk claim backup diagnostic end-to-end; jangan duplikat reason selection lane 14 |
| EX-WA WA privacy | privacy gate `piutang.reminder.view` vs `customer.read` | high privacy, scope kecil | belum ada prompt; bergantung keputusan owner | setelah 05/09; ideal sebelum feature UI besar |
| EX-CR cashier credit UI | cashier credit sale form end-to-end | high product/correctness | belum ada prompt; depend strongly pada 01,08,09,10 | extraction high priority tetapi implementation besar |
| EX-FR fraud surface | detail/digest/policy/redaction API+UI | medium-high security/ops | belum ada prompt; depend pada fraud semantics 13 | jangan memakai patch scrap lama |

## 4. Dependency graph

Garis solid adalah precondition keras atau konsekuensi langsung prompt. Garis titik adalah ordering planner yang direkomendasikan untuk mengurangi risk/conflict.

```mermaid
flowchart TD
  L11[WS-01 / 11 scale-cost evidence hotfix] --> EM6S[WS-02 EM6 streaming/chunked redesign]
  EM6S --> ARC[WS-03 archive-cutoff copy-forward]
  ARC --> REH[WS-04 rehearsal-at-scale copy produksi]
  REH --> RUNBOOK[WS-05 final runbook + owner sign-off]
  RUNBOOK --> MIG["Batch M production exact-money migration selesai<br/>schema/version final sesuai R2 + EM10 retired + backup final"]
  MIG --> L01[01 payment drawer]
  MIG --> L02[02 movement posting]
  MIG --> L05[05 receivable reminders]
  MIG --> L14[14 adapter observability]

  L01 --> L04[04 sales returns]
  L02 --> L04
  L02 --> L03[03 accounting read models]
  L01 --> L06[06 schema compatibility prune]
  L02 --> L06
  L03 --> L06
  L04 --> L06
  L05 --> L06
  L06 --> L07[07 static guard closeout]
  L07 --> L08[08 business date timezone]
  L08 --> L09[09 input validation]
  L09 --> L10[10 concurrency race fixes]
  L10 --> L13[13 edge adversarial batch]
  L10 --> L12[12 retention ENOSPC reconciliation]
  MIG --> L15[15 backup orphan reconciliation]
  L13 --> L16[16 R18 security batch]
  L14[14 adapter observability] --> L17[17 operator error clarity]

  L09 -. reused primitives .-> L13
  L13 -. fraud semantics v2 .-> XFR[EX-FR fraud surface]
  L09 -. customer/input boundary .-> XWA[EX-WA WhatsApp privacy]
  L05 -. reminder exact outbox .-> XWA
  L08 -. business date/due semantics .-> XCR[EX-CR cashier credit UI]
  L09 -. validation/approval boundary .-> XCR
  L10 -. checkout identity/idempotency .-> XCR
```

Catatan penting graph:

- Jalur `WS-01 -> WS-02 -> WS-03 -> WS-04 -> WS-05 -> Batch M` adalah critical path pre-migration dari program R2. Archive-cutoff tidak menghapus kebutuhan EM6 streaming karena hot dataset 13 bulan saja dapat berada di atas skala fixture yang sudah terbukti gagal.
- `14` tidak memiliki dependency semantic pada `01`–`13`, tetapi tidak boleh paralel-write dengan `12` karena overlap backup/drill surface.
- `12` hanya mensyaratkan `01`–`10` selesai **atau** owner menyatakan tidak menghalangi. Rekomendasi plan: tunggu `10`, lalu jalankan paralel dengan `13` bila parallel dispatch disetujui.
- `13` secara prompt hanya berkata “jika `09`/`10` sudah selesai/aktif, hormati outputnya”. Master plan mengubahnya menjadi recommended order `09 -> 10 -> 13` karena overlap file dan primitive reuse.
- `15` tidak menunggu output implementation `12`/`14`; ordering terhadap keduanya adalah conflict sequencing pada backup surface, bukan semantic dependency.
- `16` task R18-03 memiliki dependency nyata pada shared CSV helper lane 13. Task R18-01/R18-02 dapat independen, tetapi lane tidak boleh diklaim selesai penuh sebelum integrasi lane 13.
- `17` bukan duplikasi lane 14. Ia mengonsumsi diagnostic/reason output lane 14 dan memperbaiki transport/UI taxonomy; karena itu claim end-to-end backup diagnostic harus setelah lane 14 atau integration commit yang jelas.

## 5. Conflict matrix file bersama

Tabel ini adalah matrix konflik praktis berdasarkan ownership yang dideklarasikan prompt plus titik defect yang dinamai eksplisit. Untuk extraction lanes (`EX-*`) sifatnya proyeksi karena prompt resmi belum ada. Semua row berarti **jangan paralel-write** tanpa integrator/owner explicit, meskipun tidak setiap lane pasti mengedit setiap file dalam grup.

| File/permukaan bersama | Lane yang menyentuh | Aturan konflik |
|---|---|---|
| `scripts/exact-money-static-baseline.json`, static writer/checker | 01,02,03,04,05,06,07 | semua serial; baseline regenerate hanya lewat writer resmi setelah implementation bersih |
| `src/payments.ts` | 01,08,09,10 | 01 menang dulu; 08/09/10 tidak paralel |
| `src/posting.ts` | 02,08,11 | 11 pre-migration; 02 post-migration; 08 setelah closeout |
| `src/accounting/sale-posting.ts` | 02,08 | serial |
| `src/accounting/read-models.ts` | 03,08,13 | serial |
| `src/accounting/drawer-reconciliation.ts` | 03,08,13 | serial |
| `src/sales-returns/service.ts` | 04,08,10,13 | 04 exact-only dulu; 10 transaction refactor; 13 guard sesudahnya |
| `src/sales-returns/reversal.ts` | 04,08,10 | serial |
| `src/receivable-reminders/store.ts` | 05, EX-WA (terutama tests/direct-row assertion) | 05 exact-only dulu |
| `src/receivable-reminders/service.ts` / `engine.ts` | 08,EX-WA | privacy extraction setelah keputusan permission; jangan parallel dengan business-date resolver |
| `src/receivables/receivable-service.ts` | 08,16,EX-CR | serial; EX-CR memakai exposure server-side current |
| `src/receivables/read-models.ts` / `src/server/receivables-routes.ts` | 08,13,EX-WA,EX-CR | serial; open-items/contact/date boundary beririsan |
| `src/server/http.ts` | 08,09,10,11,13,16,17,EX-WA,EX-CR,EX-FR | conflict hub utama; hindari paralel implementation |
| `src/db/schema.ts` | 06,09,10 | 06 authority; 09/10 schema evolution harus serial dan owner-approved |
| runtime/backup-lane schema contract | 06,10,11 | schema awareness additive harus serial |
| `src/db/exact-money-em7-migration.ts` dan migration authority | 06,11 | 11 pre-migration; 06 post-migration; jangan campur window |
| `src/identity/approvals.ts` | 09,10 | 09 validation boundary dulu; 10 marker/consume redesign kemudian |
| `src/customer-credit/service.ts` dan customer routes/client | 08,09,13,EX-CR | EX-CR menunggu hardening dasar |
| `src/accounting/journal-service.ts` | 08,10,13 | serial |
| `src/client/screens/kasir*` | 10,EX-CR | EX-CR tidak boleh mulai sebelum checkout identity/idempotency stabil |
| `src/client/screens/customer/CreditEvaluationPanel.tsx` | 08,EX-CR | EX-CR reuse contract current, bukan snapshot lama |
| `src/fraud/refund-rules.ts` / `src/fraud/policy.ts` | 13,EX-FR | 13 mengubah semantics rolling window/rule version; EX-FR setelahnya |
| fraud read/API/client surface | EX-FR, potensi overlap wiring 13 | prompt EX-FR harus rebase pada output 13 |
| `src/server/report-csv.ts` / shared CSV helper | 13,16, potensi EX-FR/export lanes | ekstrak satu pure helper; jangan copy implementasi ketiga |
| `src/backup/retention*.ts`, `src/backup/cli.ts`, retention/orphan harness | 12,15 | owner-initiated destructive-boundary surface; tidak ada lane lain saat aktif |
| `src/backup/protected-service.ts` | 12,14,15 | overlap nyata ops track; jangan paralel-write |
| `src/backup/service.ts` / `restore-drill.ts` | 14,17 | lane 14 scoped diagnostics; lane 17 hanya transport/UI error clarity dan tidak mengambil AO-05..08 |
| `src/server/index.ts` startup/backup-root wiring | 14,15 | startup detection/resolution overlap; serial ops track |
| `src/receivables/allocation.ts`, `payment-journal.ts` | 16 | lane 16 scoped aggregate guard |
| `src/identity/device-service.ts`, session/device registry, device admin client | 16,17 | lane 16 transactional rotation; lane 17 error taxonomy dapat menyentuh transport/client yang sama |
| `src/db/exact-money-operator-entrypoint.ts` | 11,14 | 11 pre-migration; 14 post-migration diagnostics |
| drill adapter/runner/evidence/preflight/runbook | 14, sebagian 11/12 docs-ops | Appendix A byte-copy harus disinkronkan atomic dalam lane 14 |
| permission registry / navigation / client API wiring | EX-WA,EX-CR,EX-FR, sebagian 09/10 | extraction lanes serial atau wiring dipisah eksplisit |

## 6. Batching aman untuk parallel dispatch

`AGENTS.md` menetapkan implementation serial. Karena itu batch paralel di bawah adalah **opsi hanya bila Patrick secara eksplisit mengizinkan parallel lanes**. Default konservatif tetap serial.

### Batch 0 — program pre-migration R2

Batch 0 bukan lagi `11` sendirian. Urutan implementation conservatif mengikuti `docs/ops/pre-migration-program-r2-2026-12.md`:

```text
11/WS-01 scale-cost evidence fix
-> WS-02 EM6 streaming/chunked redesign
-> WS-03 archive-cutoff implementation
-> WS-04 rehearsal-at-scale copy produksi
-> WS-05 final runbook + owner packet
```

- `11/WS-01` pertama karena cost semantics mengubah scan/staging EM6 dan repair artifact. Tidak ada parallel-write dengan WS-02.
- `WS-02` wajib karena EM6 current gagal deterministic pada 100k/250k dan fatal OOM pada 500k; production sekitar 2,9 juta sales tidak punya completion finite pada implementation lama.
- `WS-03` wajib karena monolithic window invalid; copy-forward archive-cutoff menjadi path default yang harus dibuktikan, bukan kontingensi dokumen saja.
- `WS-04` adalah final gate: rehearsal end-to-end memakai copy produksi nyata, bukan hanya fixture synthetic.
- `WS-05` meregenerasi runbook minute-by-minute dari evidence final sebelum owner diminta GO.
- Gate keluar: production migration boleh dijadwalkan hanya setelah gate G0–G7 program R2 pass dan owner menandatangani GO tertulis.

### Batch M — migration production

Bukan lane implementation repo. Batch M hanya boleh mulai setelah seluruh Batch 0/WS-01–WS-05 selesai dan owner GO tertulis ada. End-state yang masih harus dibuktikan sebelum lane post-migration dibuka: schema/version final yang disetujui program R2 (current baseline lama memakai `905`, tetapi archive-cutoff dapat membutuhkan additive genesis/baseline schema decision), EM-10 retired atau superseded oleh final migration authority yang owner-approved, smoke pass, backup protected final diverifikasi, freeze implementation dibuka sesuai scope lane.

### Batch A — exact-only/static debt, strict serial

Urutan rekomendasi risk-adjusted:

`01 -> 02 -> 04 -> 03 -> 05 -> 06 -> 07`

Alasan bukan sekadar numerik:

1. `01` membersihkan POS/payment/drawer authority yang dibutuhkan returns.
2. `02` membersihkan movement/inventory valuation yang dibutuhkan returns dan read models.
3. `04` high-risk consumer dari dua authority itu.
4. `03` kemudian read/decision models atas write shape final.
5. `05` localized outbox cleanup sebelum schema prune.
6. `06` owner-decision schema/migration compatibility prune.
7. `07` final zero/justified static baseline.

Tidak ada paralel implementation yang benar-benar aman di batch ini karena shared baseline, financial interfaces, dan regenerasi static guard. Read-only review/exploration boleh paralel; write implementation tidak.

### Batch B — core correctness hardening, strict serial

`08 -> 09 -> 10`

- `08` membuat satu authority business date/timezone.
- `09` memakai date/business boundary stabil dan membangun input validation primitives.
- `10` memakai boundary validation stabil sebelum transaction/idempotency/schema `906` refactor.

### Batch C — parallel option setelah 10

Bila owner mengizinkan dua track:

- Track core: `13`, lalu `16` setelah CSV helper/output `13` tersedia.
- Track ops: `15` dan `12` hanya bila `14` sudah selesai atau belum aktif; jika `14` sedang aktif, tunggu.

`12`/`15` dan `13`/`16` sebagian besar disjoint secara implementation utama (`backup/*` versus validation/fraud/sales/accounting/identity), tetapi `16` tetap bergantung pada output `13` untuk completion CSV. Dokumentasi ops tetap harus koordinasi nama file/section.

### Batch D — ops observability

`14` dapat ditarik lebih awal sebagai ops track setelah migration final dan setelah `07`, paralel dengan `08/09/10`, karena surface-nya drill/backup/operator evidence. Syarat:

- tidak aktif bersamaan dengan `12` atau `15`;
- tidak menyentuh migration semantic/trust/precondition;
- integrator memastikan perubahan runbook Appendix A/adapter byte-copy tidak bertabrakan dengan docs lane lain.

Jika memakai batch C/D paralel maksimal, pola yang aman adalah:

```text
setelah 07:
  core:  08 -> 09 -> 10 -> 13 -> 16
  ops:   14 -> 15 -> (tunggu 10 selesai) -> 12
join setelah 16+12+14+15, lalu 17
```

### Batch E — extraction lanes dari unmerged audit

Tulis prompt resmi dulu; jangan eksekusi dari scrap branch.

Urutan recommended:

1. **EX-WA WhatsApp privacy hardening** — kecil, privacy-sensitive, current leak/permission-boundary decision. Setelah `05` dan `09`; dapat sebelum/parallel dengan sebagian `13` hanya bila tidak menyentuh `server/http` yang sama, tetapi rekomendasi konservatif setelah join batch D.
2. **EX-CR cashier credit sale UI** — absent capability paling besar dan high priority menurut unmerged audit. Setelah `01`, `08`, `09`, `10`; ideal setelah EX-WA agar permission/customer-contact boundary sudah diputuskan.
3. **EX-FR fraud detail/digest/policy/redaction surface** — setelah `13` karena fraud refund-frequency semantics berubah ke rolling window/rule v2. Boleh diprioritaskan sebelum EX-CR bila owner menilai security operations lebih mendesak; keduanya tidak saling bergantung tetapi wiring `server/http`, permissions, navigation, dan client API membuat paralel tidak aman tanpa pemisahan integration.

## 7. Rekomendasi execution order end-to-end

### Mode strict serial (default sesuai AGENTS)

```text
11/WS-01 -> WS-02 -> WS-03 -> WS-04 -> WS-05 -> owner GO tertulis
-> Batch M production migration
-> 01 -> 02 -> 04 -> 03 -> 05 -> 06 -> 07
-> 08 -> 09 -> 10 -> 13 -> 15 -> 12 -> 14 -> 16 -> 17
-> EX-WA prompt+implementation
-> EX-CR prompt+implementation
-> EX-FR prompt+implementation
```

Catatan: `15` ditempatkan sebelum `12` karena residue plaintext sensitif dan pre-create guard bernilai risk-reduction tinggi; `12`/`14` yang belum dieksekusi wajib rebase pada outputnya. `14` boleh dipindah sebelum `12` bila operator pain drill diagnostics lebih mendesak; jangan paralelkan lane backup mana pun. `16` menunggu output `13` untuk completion penuh, dan `17` menunggu/integrasi `14` sebelum claim backup diagnostic end-to-end.

### Mode parallel owner-approved (maksimum aman)

```text
pre-migration tetap serial sebagai implementation:
11/WS-01 -> WS-02 -> WS-03 integration -> WS-04 frozen-candidate rehearsal -> WS-05 -> owner GO tertulis
-> Batch M production migration
-> 01 -> 02 -> 04 -> 03 -> 05 -> 06 -> 07
-> fork:
   core: 08 -> 09 -> 10 -> 13 -> 16
   ops:  14 -> 15 -> wait(10) -> 12
-> join -> 17
-> EX-WA
-> EX-CR atau EX-FR serial sesuai prioritas owner
-> lane extraction sisanya
```

Mode ini menghemat waktu tanpa overlap implementation utama **setelah Batch M**. Selama pre-migration, yang boleh paralel hanya profiling, design/read-only work, oracle/fixture preparation, dan rehearsal checklist sesuai program R2; write implementation WS-01/WS-02/WS-03 tetap serial karena overlap EM6/migration surface. Risiko integrasi yang tersisa: docs/runbook, permission wiring, test fixtures, dan line-drift pada prompt. Mitigasi: setiap lane rebase serial melalui integrator, `npm run verify` pada final merged state, bukan hanya branch lane.

### Perubahan priority/ordering akibat program R2

| Lane/group | Perubahan R2 | Ordering final |
|---|---|---|
| `11` | dipromosikan formal dari blocker out-of-order menjadi WS-01 critical path | sebelum WS-02 dan sebelum evidence migration production sealed |
| EM6 streaming redesign | dimasukkan sebagai WS-02 P0 walaupun bukan lane 01–17 | setelah WS-01, sebelum archive integration dan Batch M |
| Archive-cutoff | naik dari desain kontingensi menjadi WS-03 implementation pre-migration | sebelum WS-04 rehearsal final |
| Rehearsal-at-scale copy produksi | menjadi WS-04 final gate | sebelum WS-05 runbook final, owner GO, dan Batch M |
| `01`–`07` | tidak berubah ordering internal; start tertunda; scope lane 06/07 wajib direanchor bila final schema authority berubah karena archive-cutoff | hanya setelah Batch M benar-benar selesai |
| `08`–`10`, `13`, `16`, `17` | tidak ditarik lebih awal | ordering lama setelah batch exact-only/static-debt |
| `12`/`15` | tidak dipromosikan formal oleh R2, tetapi copy hygiene selama WS-04 wajib secara operasional | tetap post-migration kecuali owner membuat keputusan reprioritas terpisah |
| `14` | tidak dipromosikan formal; instrumentation migration menjadi bagian WS-02–WS-04 | tetap post-migration closeout/diagnostics |
| EX-WA/EX-CR/EX-FR | tetap deferred | setelah core correctness sesuai rekomendasi lama |

## 8. Keputusan khusus dependency questions

### Apakah schema work harus sebelum static-debt?

Tidak. Untuk lane 01–07, schema/migration compatibility prune (`06`) adalah **penutup**, bukan pembuka:

- runtime consumers exact-only harus dibersihkan dulu;
- owner harus memutuskan replayability schema legacy v25;
- controlled projection `stock_balance_projection.qty REAL` harus direclassify/redesign eksplisit, bukan ikut deletion massal;
- baru `07` menutup scanner/baseline.

Pengecualian: lane 09/10 dapat menambah schema evolution baru pasca-905, tetapi itu bukan prune compatibility lama. Semua schema evolution harus mengikuti authority/keputusan lane 06.

### Apakah input-validation harus sebelum concurrency?

Recommended yes, terutama dalam repo ini:

- `09` membangun validation primitives dan boundary input;
- `10` mengubah parser `/api/sales` dengan `checkoutId` required dan mengubah approval validation markers;
- jika `10` duluan, lane itu berisiko membangun di atas input contracts yang kemudian berubah oleh `09`;
- jika `09` duluan, `10` dapat memposisikan validation authoritative di dalam transaction boundary baru tanpa rework.

Namun jangan menyatakan hard dependency absolut untuk semua finding: discount approval validation `09` dan logical checkout identity `10` secara teknis orthogonal. Ordering ini adalah risk/conflict sequencing, bukan proof semantic dependency.

## 9. Integrasi temuan unmerged-branches audit

| Candidate | Nilai residual current | Jangan lakukan | Sequencing recommendation |
|---|---|---|---|
| cashier credit UI (`backup/scraps-feat-kasir-credit-ui`) | absent user-facing capability: customer selection, advisory evaluation server-side, due-date policy/override, approval, exact financing-vs-tender math, browser QA | jangan cherry-pick/rebase patch lama; security-incompatible karena client-supplied `openDocuments` dan pre-exact cart model | prompt baru setelah 01/08/09/10; high product priority |
| fraud surface (`backup/scraps-feat-antifraud-api` + UI) | detail/digest/policy endpoints, redaction-aware detail, grouping/filter/deep links, immutable/detective copy | jangan memakai disposition/permission lama; jangan expose cost/list price sebelum owner gate AF-G3 | prompt baru setelah 13; tulis ulang pada `reviewed|false-positive|escalated`, `fraud.scan`, policy lineage current |
| WhatsApp privacy (`x/feat-reminder-wa-r2`) | privacy gate `piutang.reminder.view` vs `customer.read` masih absent; optional direct immutable-row assertion follow-up | jangan merge utuh; lima dari enam commit superseded dan UX/field current berbeda | prompt kecil setelah 05/09; prioritaskan sebelum feature besar karena privacy boundary current |

Urutan extraction audit asli menaruh cashier credit UI pertama karena nilai produk. Master plan tetap menghormati priority itu, tetapi menempatkan EX-WA lebih dulu sebagai quick security/privacy hardening yang kecil. Owner dapat menukar EX-CR/EX-FR sesuai prioritas; keduanya tetap setelah core correctness.

### Temuan wave-5 yang belum punya lane implementation

Overlap teknis dengan lane lama **tidak** dihitung sebagai coverage. Owner/integrator harus memilih eksplisit: amend lane yang ada, buat lane baru, atau accepted-risk tertulis.

| Finding | Evidence | Status sequencing current |
|---|---|---|
| R19-01 clock rollback/business-date/audit ordering | `docs/reviews/adversarial-round19-2026-12.md` | belum ada lane; lane08 overlap business-date tetapi tidak menyelesaikan monotonic audit/evidence ordering |
| R19-02 removable-media copy failure tidak teraudit | same | belum ada lane; lane15 overlap backup surface tetapi bukan copy-failure audit evidence |
| R19-03 ESC/POS-like control bytes | same | belum ada lane; lane09 overlap input validation tetapi belum ada print-profile/control-byte decision |
| R19-04 movement note 1 MB | same | belum ada lane; lane09 overlap boundary tetapi tidak menjadwalkan note/storage-growth fix ini |
| R19-05 finite raksasa mencapai SQLite binding error | same | belum ada lane; perlu domain numeric-boundary decision, tidak cukup overlap implisit lane09/13 |
| R5-01 same-actor recount opname variance non-zero | `docs/reviews/edge-case-findings-r5-2026-12.md` | belum ada lane; segregation-of-duties opname dan kemungkinan exception `same_actor_recount` memerlukan owner decision eksplisit |

Temuan ini sengaja tidak dimasukkan ke execution order sebagai lane implementation karena belum ada prompt/owner decision. Jangan menganggap lane 15–17 menutupnya tanpa amendemen eksplisit.


## 10. Validasi ulang referensi `file:line`

Validasi machine current untuk seluruh 17 prompt dirangkum di `docs/reviews/lane-prompts-anchor-validation-2026-12.md` pada HEAD `50779a054c20a8a761c72d3e30633f7f14b08d7c`: 853 referensi diekstrak, 479 referensi `file:line`, 478 berada dalam rentang file, dan 1 out-of-range. Tidak ada bukti drift implementation pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`; drift anchor yang dikonfirmasi berada di test/browser-QA.

Tiga kelompok koreksi yang harus dibawa saat prompt dieksekusi/direvisi:

| Prompt | Masalah | Correct/disposition anchor |
|---|---|---|
| `08-business-date-timezone.md` | `tests/browser-qa/run.ts:605-607` bergeser; sekarang blank/function boundary | gunakan sekitar `tests/browser-qa/run.ts:608-615` atau function anchor `piutangDueDaysForH7` |
| `13-edge-adversarial-batch.md` | `tests/adversarial-round17-probe.test.ts:239-256` melampaui EOF | gunakan `tests/adversarial-round17-probe.test.ts:239-253` atau nama test/case |
| `11-scale-cost-evidence-fix.md` | `src/lib/exact-money.ts` dan `src/db/runtime-schema-contract.ts` tidak ada sejak authoring | ganti dengan path nyata atau minta owner decision bila maksudnya modul baru |

Lane 15–17 sudah masuk matrix validator dan tidak memiliki stale anchor terkonfirmasi; missing refs mereka adalah module/test/command planned atau future target yang diberi label eksplisit. Precondition lane 12 tentang lane 11 dikoreksi terpisah oleh lane docs-consistency-r4.

Nomor baris prompt adalah anchor investigasi, bukan kontrak immutable. Implementer wajib re-check `git rev-parse HEAD` dan anchor sebelum implementation.

## 11. Gate eksekusi lintas-lane

Sebelum dispatch lane implementation manapun:

1. Untuk lane post-migration, Batch M program R2 harus benar-benar selesai; untuk lane pre-migration, posisi lane harus cocok dengan critical path WS-01–WS-05 dan tidak melompat gate.
2. Freeze dibuka eksplisit untuk lane itu; implementation bug baru yang ditemukan di luar scope didokumentasikan, bukan diam-diam di-fix.
3. Owner decisions tercatat: decisions pre-migration R2 (copy produksi, cutoff, archive access, digest strategy, rollback/window), replayability lane 06, schema/API decisions lane 10, privacy permission EX-WA, AF-G3 untuk fraud cost/list visibility, dan product decisions copy/normalisasi WA bila relevan.
4. Prompt lane diperbarui atau minimal lane report menyebut dua koreksi line anchor di atas.
5. Tidak ada dua write lanes aktif pada file conflict matrix kecuali Patrick secara eksplisit menerima integrator-managed parallelism.
6. Setiap lane berhenti di ownership gate Patrick; tidak ada push/merge tanpa instruksi owner.
7. Verifikasi lane: focused red-green tests, lalu `npm run verify`; untuk lane migrasi/backup juga rehearsal/harness artifacts yang diminta promptnya.
8. Setelah join paralel, integrator wajib menjalankan `npm run verify` pada merged result, karena verify per-branch tidak membuktikan kombinasi lane.

## 12. Residual planning risk

- Nomor lane tidak sama dengan urutan eksekusi; lane 11 hanyalah WS-01 dari beberapa blocker pre-migration. EM6 streaming, archive-cutoff, rehearsal-at-scale, dan final runbook sekarang mendominasi critical path sebelum Batch M.
- Beberapa prompt grounding berbasis commit lama (`cda1bab...`, `748586d...`) sedangkan HEAD validasi ini `8b3e52c...`; line drift akan terus terjadi setelah merge lane pertama. Semua anchor lane 01–17 wajib direvalidasi ulang setelah implementation pre-migration karena migration surface berubah besar.
- Static baseline regeneration adalah shared-resource bottleneck bahkan bila implementation files disjoint.
- Owner decisions adalah critical path; dispatch paralel tanpa decisions akan berhenti di gate dan membuang window.
- Extraction lanes belum memiliki prompt resmi. Jangan dispatch implementation dari ringkasan ini saja; buat prompt penuh yang mengacu audit unmerged, current API/spec, dan anti-cherry-pick constraints.
