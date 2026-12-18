# Audit owner packet surface R1 — 2026-12

Tanggal: 2026-12
Lane: `audit-owner-packet-surface-r1`
Base/HEAD terverifikasi saat dispatch: `ff20b4f2e5fd006b4bbeca05a0d9dc4248f34cb4`
Status: **audit read-only docs-only; bukan owner approval; bukan implementation-ready claim; bukan production GO**
Scope write lane: hanya file ini. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, `package-lock.json`, atau dokumen lain.

## 0. Verdict eksekutif

**Verdict: OWNER SURFACE INCOMPLETE / BLOCKED untuk implementation dispatch.**

`XG-01..XG-28` pada `docs/reviews/owner-packet-r4-2026-12.md` adalah canonical spine yang jelas dan jauh lebih baik daripada surface legacy: ia punya satu nomor gate per concern utama, kelas gate, blocking stage, consequence, evidence required, closure fields, dan witness/paraf. Tetapi audit ini menemukan bahwa spine tersebut **belum menjadi satu canonical home lengkap untuk semua keputusan owner yang dibutuhkan**, dan belum cukup machine-checkable untuk dipakai sebagai extraction contract final.

Kesimpulan utama:

1. **Canonical spine ada, tetapi coverage tidak lengkap.** WS-00/G0 production-copy governance, WS-04 opening/scope/mode decisions, tujuh EM7+ supplemental adjudications, dan beberapa owner decisions yang sudah diratifikasi pada ADR 0017/0019/0020 belum terintegrasi dalam register canonical.
2. **Legacy D1–D6 migration memang VOID pada worksheet/playbook current, tetapi tidak VOID pada semua owner-facing surface.** `docs/ops/production-readiness-final-report-2026-12.md` masih menyuruh owner mengambil/menandatangani D1–D6 dan memilih cutoff 6/13/24 bulan. Ini langsung bertentangan dengan routing R4 dan analisis cutoff current.
3. **Routing XG-16/17/22/23/25/28 koheren pada level semantic, tetapi belum closure-ready.** XG-16/17/23 dirutekan benar ke R4, namun sub-opsi detail artifact-CAS hanya masuk free-text; XG-22/25/28 bertumpu pada artifact/evidence masa depan; XG-28 sendiri benar sebagai satu-satunya GO tetapi bergantung pada upstream yang belum lengkap.
4. **Ada authority blur dua arah.** Beberapa gate meminta owner “meratifikasi” hal yang sebenarnya penilaian evidence teknis/binary correctness (misalnya XG-03/XG-26/XG-27). Sebaliknya, beberapa design docs menyisakan pilihan arsitektural/schema yang seharusnya design-authoritative sebagai owner decision (misalnya exact-lineage §11.3 dan sebagian EM7+ supplemental).
5. **Mesin tidak dapat mengekstrak keputusan composite secara unik.** `chosenOptionId` tunggal tidak cukup untuk XG-20 yang explicitly multi-axis, untuk XG-16/17/23 yang menyembunyikan sub-opsi dalam free-text, untuk XG-21 yang membundel OD-1..OD-6, dan untuk numeric thresholds yang tersebar. `chosenOptionDigestSha256` juga belum punya canonicalization exact atas byte opsi.
6. **D-series IDs tidak namespaced.** `D1..D6` pada owner packet legacy, `D1..D8` pada ADR exact-money, `D1..D9` internal WS-01 design, dan usulan ditarik `D7/D7a/D8/D9/D9a` pada artifact-CAS adalah namespace berbeda. Bare references seperti `D3/XG-25` berbahaya karena D3 dapat berarti signing custody legacy atau posting idempotency ADR 0017.

Audit ini tidak memutuskan satu pun gate. Tidak ada angka threshold, cutoff production, custody posture, retention duration, atau production GO yang dipilih di sini.

## 1. Metode dan corpus evidence

Audit dilakukan read-only pada HEAD dispatch. Tidak ada `npm run verify` penuh karena parent lane melakukan verification serial; ini sesuai instruksi lane. Pemeriksaan yang dilakukan:

1. membaca `docs/reviews/owner-packet-r4-2026-12.md` lengkap, termasuk caveat header, schema closure, XG-01..XG-28, dan penutup;
2. membaca canonical register `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` §6 dan matrix/caveat terkait;
3. membaca owner-facing legacy/current surfaces: `docs/ops/README.md`, `docs/ops/owner-decision-packet-2026-12.md`, `docs/ops/owner-decision-worksheet-2026-12.md`, `docs/ops/owner-execution-playbook.md`, dan `docs/ops/production-readiness-final-report-2026-12.md`;
4. membaca contract/design docs yang memperkenalkan owner-open parameters: WS-01 scale-cost, EM6 streaming R3, archive-cutoff boundary/baseline §15, copy-forward §19, federated reporting bridge + amendments R3, exact-lineage migration, EM7+ scale redesign §11–12, WS-04 production-copy rehearsal, production-copy governance, signing trust custody, artifact CAS/retention, backup key custody, backup operations runbook, dan pre-migration program R2;
5. membaca ADR owner decisions yang sudah approved: `docs/decisions/0017-exact-money-migration-execution-owner-decisions.md`, `docs/decisions/0019-backup-restore-owner-decisions-consolidated.md`, dan `docs/decisions/0020-exact-money-serial-lock-owner-window-identity.md`;
6. melakukan lexical census untuk pola `XG-`, `ODG-`, `OG-FB-`, `OD-`, `G-R3`, `D1..D9`, cutoff lama, dan direct owner instructions;
7. membandingkan status drift yang sudah dicatat pada `docs/reviews/migration-docs-drift-2026-12.md` dengan state current.

Batas metode: audit ini menilai **surface keputusan dan routing**, bukan kebenaran desain teknis artifact-by-artifact. Bila sebuah contract teknis menyatakan evidence belum ada, audit ini tidak menganggap evidence itu ada.

## 2. Rubric status inventory

Status pada inventory berikut bukan klaim readiness. Tiga label dapat digabung karena mengukur hal berbeda:

- **OPEN** — canonical question cukup koheren untuk dijawab owner secara tertulis, walau evidence penutupnya mungkin baru ada nanti.
- **BLOCKED** — gate tidak dapat ditutup valid sekarang karena evidence/artifact/upstream amendment belum ada, atau struktur pertanyaan tidak cukup atomic/machine-checkable.
- **DESIGN-DEFAULT-NOT-RATIFIED** — ada rekomendasi/default desain yang relevan implementasi tetapi belum menjadi keputusan owner. Ini bukan keputusan; implementer tidak boleh memperlakukannya sebagai approval.

Dua lifecycle marker tambahan dipakai agar inventory tidak memaksa keputusan lama menjadi seolah undecided:

- **APPROVED-PRECEDENT** — keputusan sudah approved pada ADR/record owner sebelumnya; yang masih terbuka hanyalah integrasi/supersession mapping ke register R4, bukan fakta bahwa owner pernah memutuskan.
- **VOID** — alias/usulan yang sudah ditarik atau non-executable; tidak boleh diisi.

`Canonical owner` berarti pihak yang berwenang menutup keputusan pada surface itu. `OWNER` berarti owner/program; `OWNER+technical evidence` berarti owner dapat menerima/menolak evidence, tetapi tidak boleh menggantikan verification teknis.

## 3. Inventory canonical XG-01..XG-28

| Gate | Canonical home | Canonical owner | Status audit | Catatan completeness/machine-checkability |
|---|---|---|---|---|
| XG-01 freeze/sequencing per lane | R4 worksheet XG-01 | OWNER | **BLOCKED** | Pertanyaan dasar koheren, tetapi lane checkboxes tidak mencakup WS-00/WS-04/WS-05 dan EM7+ supplemental belum ada; tidak dapat dianggap dispatch map lengkap. |
| XG-02 WS-01 cost approval | R4 worksheet XG-02 + WS-01 §2/§7/§8 | OWNER | **OPEN + DESIGN-DEFAULT-NOT-RATIFIED** | Policy exact moving-average dan rehearsal ulang jelas. Namun per-row `manual_owner_required` tidak punya canonical artifact path untuk input-cost facts; lihat C-12. |
| XG-03 WS-01 streaming/count/hash/accessor | R4 worksheet XG-03 + WS-01 streaming contract | OWNER+technical evidence | **BLOCKED** | Implementation/evidence belum ada. Secara authority ini sebagian technical verification, bukan owner policy; owner hanya boleh accept/reject evidence, bukan menyatakan conformance. |
| XG-04 EM6 R3 ratification | R4 worksheet XG-04 + EM6 amendments R3 | OWNER | **OPEN + DESIGN-DEFAULT-NOT-RATIFIED** | Owner dapat meratifikasi package design, tetapi implementasi tetap conditional pada XG-03/XG-01. |
| XG-05 writer-stop evidence | R4 worksheet XG-05 + EM6 evidence-boundary contract | OWNER+OP-EVIDENCE | **BLOCKED** | Evidence operational belum ada. Boundary non-cryptographic harus dipahami owner; penilaian evidence tetap teknis. |
| XG-06 EM6 retention/relocation/cleanup | R4 worksheet XG-06 + artifact-CAS §11/§13 | OWNER+OP-EVIDENCE | **BLOCKED** | Supplemental EM6 staging/lineage retention masih menunggu amendment EM7+. Relocation/cleanup detail hanya decision-support, belum structured closure. |
| XG-07 numeric final-lock/WAL/window thresholds | R4 worksheet XG-07 + WS-04 §8 | OWNER | **BLOCKED** | Measurement 100k–1M dan production-copy rehearsal belum ada; angka tidak boleh diisi sebelum evidence. |
| XG-08 inventory cost semantics / ODG-COST-01 | R4 worksheet XG-08 + boundary §15 | OWNER | **OPEN + DESIGN-DEFAULT-NOT-RATIFIED** | Dua opsi jelas; A adalah default teknis kompatibel HEAD tetapi belum owner decision. |
| XG-09 returnable-sale / ODG-RET-01 | R4 worksheet XG-09 + boundary §7.7/§15 | OWNER | **OPEN** | Empat mode jelas; tidak ada default aman yang boleh dipakai tanpa owner. |
| XG-10 active opname / ODG-OPN-01 | R4 worksheet XG-10 + boundary §7.6/§15 | OWNER | **OPEN + DESIGN-DEFAULT-NOT-RATIFIED** | A disebut preferred operational precondition; tetap harus owner pilih. |
| XG-11 cash session / ODG-CASH-01 | R4 worksheet XG-11 + boundary §7.5/§15 | OWNER | **OPEN + DESIGN-DEFAULT-NOT-RATIFIED** | A preferred; C secara eksplisit berisi owner acceptance atas loss detail. |
| XG-12 fraud scan / ODG-FRD-01 | R4 worksheet XG-12 + boundary §8/§15 | OWNER | **OPEN + DESIGN-DEFAULT-NOT-RATIFIED** | A adalah evidence paling sederhana menurut desain; tetap bukan owner decision. |
| XG-13 clearing tail / ODG-CLR-01 | R4 worksheet XG-13 + boundary §7.3/§15 | OWNER | **OPEN + DESIGN-DEFAULT-NOT-RATIFIED** | B adalah default correctness-compatible; owner tetap harus memilih. |
| XG-14 auth sessions/pairing disposition | R4 worksheet XG-14 + copy-forward decision 1 | OWNER | **OPEN + DESIGN-DEFAULT-NOT-RATIFIED** | A/no-copy adalah default desain tetapi worksheet benar menegaskan default tidak otomatis sah. |
| XG-15 backup key epochs/config post-cutover | R4 worksheet XG-15 + copy-forward decision 2 | OWNER | **OPEN** | Pertanyaan reuse/rotate/mixed jelas; harus direkonsiliasi dengan ADR 0019 backup/recovery-key architecture yang sudah approved. |
| XG-16 artifact root/path ceiling/filesystem | R4 worksheet XG-16 + artifact-CAS §3/§14 | OWNER+OP-EVIDENCE | **BLOCKED + DESIGN-DEFAULT-NOT-RATIFIED** | Semantic routing benar, tetapi R4 hanya menangkap A/B/C + roots/path ceiling free-text; sub-opsi O16-A/B/C/D tidak machine-addressable. Probe/evidence belum ada. |
| XG-17 retention/encryption/destruction copies/evidence | R4 worksheet XG-17 + artifact-CAS §10/§14 + governance WS-00 | OWNER+OP-EVIDENCE | **BLOCKED** | Policy shape A/B/C ada, tetapi matrix MIN-R/MAX-R/encryption/destruction hanya free-text; WS-00 punya default/form terpisah yang belum dinyatakan subordinate/superseded. |
| XG-18 cutoff/freeze/closure-inflation | R4 worksheet XG-18 + WS-04 measurement contract | OWNER | **BLOCKED + DESIGN-DEFAULT-NOT-RATIFIED** | 14 hari adalah titik awal measurement, bukan default production. Numeric closure-inflation, freeze budget, dan exact cutoff kosong menunggu rehearsal. Direct in-place fallback masih supplemental EM7+. |
| XG-19 runtime ownership/idempotency/highwater/first-write | R4 worksheet XG-19 + exact-lineage design | OWNER+IMPL-GATE | **BLOCKED** | Owner dapat authorize remediation, tetapi exact-lineage §11.3 masih menyebut runtime ownership/remediation model XG-19 open; first-write proof belum ada. |
| XG-20 temporal malformed/postdated + attachment access | R4 worksheet XG-20 + copy-forward decision 12 | OWNER | **OPEN** | Pertanyaan bisnis jelas, tetapi explicitly dua sumbu: satu temporal A/B/C dan satu attachment D/E/F. Schema closure hanya punya satu `chosenOptionId`/`chosenOptionDigestSha256`. |
| XG-21 federated OD-1..OD-6/R3 | R4 worksheet XG-21 + federated bridge/amendments R3 | OWNER | **BLOCKED** | Bundle besar: product semantics, timezone, export authority, ownership/backdate, quarantine, CAS, retrospective state, application order, dan E0 equality. Tidak atomic; owner tidak bisa menyetujui sebagian secara machine-checkable. |
| XG-22 exact DB mutation/lineage authorization | R4 worksheet XG-22 + exact-lineage design | OWNER+IMPL-GATE | **OPEN** | Authorization question jelas, tetapi exact-lineage §11.3 masih membuka schema target/version, sequencing, enforcement decomposition, numeric thresholds, dan cutover. XG-22 bukan persetujuan semua sub-hal itu. |
| XG-23 CAS/backup operational acceptance | R4 worksheet XG-23 + artifact-CAS §5–§9/§14 | OWNER+OP-EVIDENCE | **BLOCKED + DESIGN-DEFAULT-NOT-RATIFIED** | Routing benar tetapi R4 menyederhanakan banyak sumbu: quorum, write model, degraded policy, verification depth, restore window, drill cadence. Numeric restore window belum boleh diisi sebelum measurement. |
| XG-24 UI provenance labels/copy acceptance | R4 worksheet XG-24 + federated OG-FB-08 | OWNER | **BLOCKED** | UI implementation/copy regression belum ada. Owner dapat memilih scope UI nanti, tetapi acceptance copy bergantung artifact UI. |
| XG-25 signing key custody/fingerprint/witness/rotation | R4 worksheet XG-25 + signing trust custody contract | OWNER+OP-EVIDENCE | **OPEN + DESIGN-DEFAULT-NOT-RATIFIED** | Custody posture adalah owner decision yang sah. Namun referensi `D3/XG-25` ambiguous dan harus direkonsiliasi dengan ADR 0019 signing/authenticity architecture. |
| XG-26 upstream artifact implementation-complete | R4 worksheet XG-26 + WS-03 artifact matrix | OWNER+technical evidence | **BLOCKED** | Artifact registry final masih pending menurut worksheet sendiri; evidence artifact belum ada. Ini mostly machine/technical completeness verdict, bukan owner preference. |
| XG-27 WS-04 production-copy rehearsal PASS | R4 worksheet XG-27 + WS-04 design | OWNER+technical evidence | **BLOCKED** | Rehearsal belum terjadi; WS-04 opening/scope/mode authorization belum punya canonical XG home. Lane hanya boleh melaporkan evidence-complete/incomplete. |
| XG-28 final production migration/cutover GO | R4 worksheet XG-28 | OWNER/program | **BLOCKED** | Form final benar: hanya XG-28 yang GO. Tetapi sekarang blocked total karena XG-01..XG-27/evidence/runbook final belum ada. |

### 3.1 Penilaian inventory

Tidak ada XG yang saat ini dapat dinyatakan `CLOSED`. Semua tetap `UNDECIDED` pada worksheet current. Itu benar dan aman. Masalahnya bukan bahwa gates masih kosong; masalahnya adalah beberapa gate **tidak dapat diisi secara unik/measurement-bound** walaupun owner bersedia mengisi sekarang.

## 4. Inventory owner decisions di luar XG-01..XG-28

| Decision surface | Canonical home saat ini | Owner | Status audit | Masalah |
|---|---|---|---|---|
| WS-00/G0 copy production access: personnel, devices, storage, encryption, copy count, access transfer, retention/destruction, incident contacts, remote access, AI/cloud use, deviations | `docs/ops/production-copy-governance-2026-12.md` §14–§16 forms PCG-00-A/B/C; program R2 WS-00/G0 | OWNER | **BLOCKED** | Ini adalah decision surface migration nyata tetapi tidak dinomori XG. Sebagian overlap XG-16/XG-17/XG-23/XG-27 tanpa rule precedence atau digest binding. |
| WS-04 authorization/opening/sequencing rehearsal | WS-04 preconditions; tidak ada XG explicit | OWNER/program | **BLOCKED** | WS-04 §2 menyatakan owner decision upstream harus content-bound dan run manifest memuat owner decision refs, tetapi XG-01 tidak memiliki checkbox WS-04. XG-27 hanya menilai evidence setelah rehearsal, bukan authorizing rehearsal dimulai. |
| WS-04 production copy scope: database-only vs database+external bytes | governance + WS-04 | OWNER | **BLOCKED** | Scope copy byte-exact menentukan artifact/evidence shape, tetapi tidak ada XG canonical yang menanyakannya. |
| WS-04 migration chain scope: full EM7–EM10 vs selection-aware equivalent + operational continuation inclusion | WS-04 §2 precondition 10 | OWNER/program | **BLOCKED** | Tidak ada XG. Ini memengaruhi rehearsal validity dan XG-27 interpretation. |
| WS-04 migration mode explicit `copyforward_archive_cutoff` vs fallback | WS-04 §2 precondition 11 + EM7+ §7.1 | OWNER/program | **BLOCKED** | XG-18 memiliki fallback option, tetapi mode rehearsal yang sah adalah input precondition; direct in-place fallback masih supplemental undecided. |
| EM7+ supplemental 7 adjudications | belum ada; worksheet R4 menyebut amendment `EM7+ supplemental gates` forthcoming | OWNER/design split belum ditetapkan | **BLOCKED** | R4 jujur menyatakan incomplete, tetapi amendment belum ada. Tidak ada dispatch lane EM7+ yang sah sebagai complete authorization. |
| WS-01 manual input-cost facts `manual_owner_required` | WS-01 scan classification; tidak ada artifact format untuk keputusan manual input fact | OWNER | **BLOCKED** | Artifact `movement_cost_owner_corrections` hanya menerima `moving_average_replay` untuk system-derived rows; purchase/positive adjust invalid tidak eligible. Jika production punya rows seperti itu, tidak ada canonical machine-checkable path untuk owner memasukkan fact yang sah. |
| Archive access/latency/retention/restore cadence broad business access | program R2 §10 item 4; sebagian XG-17/21/23 | OWNER | **BLOCKED** | XG-17/23 membahas migration evidence/CAS, bukan full business archive access policy, actors, latency acceptance, dan operational archive usage. |
| Rollback restore-only/replay writes post-cutover | ADR 0017 D8 sudah approved; program R2 §10 item 8 masih meminta rollback decision; XG-28 hanya evidence rollback drill | OWNER | **APPROVED-PRECEDENT** | Keputusan approved sudah ada, tetapi tidak dimasukkan ke precedence/register R4. Tidak jelas apakah owner perlu re-ratify atau cukup reference ADR. |
| Exact-money execution mode/window/single writer | ADR 0017 D7 + ADR 0020 | OWNER | **APPROVED-PRECEDENT** | Sudah approved, tetapi tidak dimap ke XG-01/XG-18/XG-28. Program/worksheet tidak menyatakan apakah keputusan ini tetap binding pada copy-forward architecture. |
| Backup/restore architecture, media floor, RPO, attachment bytes, authenticity/custody | ADR 0019 + backup runbooks | OWNER | **APPROVED-PRECEDENT** | Sudah approved, tetapi berinteraksi langsung dengan XG-15/17/23/25. Tidak ada conflict register atau incorporation-by-reference exact. |
| WhatsApp reminder legacy D4 | legacy owner packet residue | OWNER | **OPEN** | R4 benar tidak memigrasikannya; tetap perlu lifecycle owner-facing surface agar tidak tertukar dengan migration D-series. |
| POS draft residual risk legacy D5 | legacy owner packet residue | OWNER | **OPEN** | Sama: non-migration, jangan dimigrasikan ke XG, tetapi harus dinamai unik. |
| Routine USB/hardware/power drill legacy D6 residue | backup operations runbook + legacy worksheet residue | OWNER | **OPEN** | Migration bagian dipetakan ke XG-17/23/27; routine operational bagian tetap di luar XG. Split ini benar tetapi belum diberi ID unik. |
| Artifact-CAS withdrawn D7/D7a/D8/D9/D9a | artifact-CAS §14 | n/a | **VOID** | Contract explicitly menarik usulan ini. Mereka tidak boleh diisi. Masih harus disebut dalam lexicon agar thread lama tidak dihidupkan kembali. |

## 5. Jawaban langsung atas pertanyaan audit

### 5.1 Apakah semua keputusan owner yang dibutuhkan sudah punya satu canonical home?

**Belum.**

Yang sudah benar: R4 adalah canonical home untuk XG-01..XG-28, dan artifact-CAS §14 secara eksplisit menyatakan XG-16/XG-17/XG-23 diisi di R4, bukan worksheet legacy.

Yang belum benar:

1. WS-00/G0 forms masih merupakan owner decision surface migration di luar XG, tanpa incorporation/precedence contract.
2. WS-04 opening/scope/mode/chain-scope decisions tidak punya XG sama sekali.
3. Tujuh EM7+ supplemental gates deliberately menunggu amendment yang belum ada.
4. ADR 0017/0019/0020 berisi keputusan owner approved yang masih berpotensi binding tetapi tidak diintegrasikan ke register.
5. WS-01 `manual_owner_required` tidak punya canonical decision artifact untuk input facts.
6. Beberapa program R2 §10 owner decisions hanya ter-cover sebagian oleh XG.

Karena itu tidak ada satu inventory authoritative yang dapat menjawab “semua owner decisions yang dibutuhkan” pada HEAD ini.

### 5.2 Apakah legacy D1–D6 benar-benar VOID/non-authoritative?

**Untuk migration pada worksheet/playbook current: ya, secara formal. Pada seluruh owner-facing surface: belum.**

Evidence positif:

- R4 header menyatakan worksheet ini menggantikan worksheet D1–D6 lama untuk migration dan melarang worksheet lama dipakai sebagai ratification R4.
- Legacy worksheet mempunyai routing notice dan bagian D2 isian ditandai VOID/non-executable historical reference.
- Owner execution playbook annex D1–D6 ditandai void/superseded untuk migration dan mengarahkan keputusan migration ke XG.
- Artifact-CAS §14 menarik usulan D7/D7a/D8/D9/D9a dan menyatakannya historical alias non-canonical.

Evidence negatif yang menggagalkan klaim “benar-benar VOID”:

- `production-readiness-final-report-2026-12.md` masih owner-facing “final report” dan checklist-nya menyuruh owner mengambil D1 trust boundary, D2 jalur migrasi, D3 signing-key custody, D4 WhatsApp, D5 POS draft, D6 USB/drill, lalu menandatangani ringkasan D1–D6.
- Checklist yang sama masih menyuruh cutoff 6/13/24 bulan, padahal owner packet/current analysis/hardening menolak opsi itu dan memakai 14 hari sebagai titik awal measurement, dengan 30 hari hanya ceiling alternatif.
- Legacy worksheet sendiri masih menyisakan kontradiksi internal: notice dan section-level VOID sudah kuat, tetapi `Ringkasan keputusan owner` masih memuat baris isian/paraf untuk D1, D2, D2a–D2d, D3, dan D6, lalu `Pernyataan akhir owner` masih meminta signature/witness global atas formulir. Walaupun header melarang mengisi bagian migration, bentuk akhirnya masih mengundang tanda tangan atas surface VOID.
- `migration-docs-drift-2026-12.md` sudah menemukan masalah readiness/packet sebagai SV-01/SV-05 dan merekomendasikan amendment; pada HEAD audit ini rekomendasi itu belum terlihat diterapkan pada readiness report, dan ringkasan akhir legacy worksheet juga belum dipisah.

Jadi, legacy migration D1–D6 void **di dalam packet R4**, tetapi masih authoritative-looking **di readiness report** dan masih imperfectly void **pada ringkasan akhir legacy worksheet**. Itu cukup untuk membuat owner menandatangani surface yang salah.

### 5.3 Apakah routing XG-16/17/22/23/25/28 koheren?

**Semantic direction: umumnya koheren. Closure execution: belum.**

- **XG-16:** routing artifact-CAS → R4 eksplisit dan benar. Tetapi detail root layout/drive/long-path/filesystem hanya decision-support yang harus ditulis manual dalam free-text. Tidak ada field terstruktur untuk O16-A/B/C/D.
- **XG-17:** routing benar, tetapi duplikasi/overlap dengan WS-00 forms dan defaults retention tidak terselesaikan. Matrix dua sumbu MIN-R/MAX-R tidak machine-addressable.
- **XG-22:** authorization gate jelas, tetapi exact-lineage §11.3 masih membuka schema target/version/sequencing/enforcement decomposition. XG-22 tidak boleh diperlakukan sebagai ratifikasi semua detail teknis itu.
- **XG-23:** routing benar, tetapi satu R4 entry menampung banyak independent axes: quorum/independence, write model, degraded behavior, verification interval/depth, restoreWindowMinutes, drill cadence. Artifact-CAS §14.2 sendiri mengakui R4 tidak memuat kolom measurement ref per angka.
- **XG-25:** pertanyaan custody memang owner decision, tetapi nama `D3/XG-25` ambiguous. Approved ADR 0019 sudah memilih asymmetric signature keypair terpisah + owner-controlled write-protected/offsite catalog; interaksinya dengan pilihan custody XG-25 belum dimap.
- **XG-28:** secara desain ini routing paling sehat. Hanya XG-28 yang GO, dan tidak ada rekomendasi GO. Namun saat ini seluruh upstream incomplete sehingga gate ini belum dapat dipakai.

### 5.4 Apakah owner diminta memutus hal yang design-authoritative, atau sebaliknya?

**Ya, dua arah.**

Owner diminta menilai hal yang seharusnya technical/evidence verdict:

1. XG-03 meminta owner meratifikasi bahwa WS-01 streaming/count/hash/accessor “sudah memenuhi” contract. Ini seharusnya verifier/oracle verdict; owner hanya menerima atau menolak evidence.
2. XG-26 meminta owner meratifikasi artifact inventory implementation-complete. Kehadiran/hash/schema artifacts adalah machine-verifiable; owner tidak boleh menjadi pengganti artifact registry.
3. XG-27 meminta owner menerima rehearsal evidence sebagai PASS. Lane/contract sendiri menyatakan lane hanya melaporkan evidence-complete/incomplete; correctness PASS harus dibuktikan oracle/harness, sedangkan owner menilai acceptance/risk.
4. XG-05 sebagian adalah evaluasi evidence writer-stop/fence. Owner perlu memahami dan menerima operational boundary, tetapi bukti teknis harus machine/witness verdict.

Sebaliknya, hal yang seharusnya design-authoritative dibiarkan sebagai owner choice atau tidak dipisahkan:

1. Exact-lineage §11.3 membuka schema target/version final, sequencing terhadap lane lain, apakah enforcement refactor besar satu lane atau bertahap. Ini arsitektur/implementation planning, bukan business risk posture.
2. EM7+ supplemental mencampur architecture resmi shadow-target/blue-green, evidence cadence, artifact/format names, schema/publication strategy, direct fallback, downtime policy, dan retention staging. Beberapa adalah owner risk/business decisions, tetapi artifact names/schema strategy umumnya design/versioning authority.
3. XG-21 memaksa owner meratifikasi paket semantic teknis seperti `E0:=T0econUtc`, application order physical/versioned, projection model, dan quarantine algebra dalam satu bundle. Owner harus memutuskan acceptable business outcome/reporting requirement, bukan menjadi authority algebra teknis.

### 5.5 Apakah ada orphan IDs, duplicate/conflicting defaults, dead references, atau keputusan tidak machine-checkable?

**Ya, semuanya ada dalam berbagai tingkat.**

Ringkas:

- **Orphan/missing home:** WS-04 decisions, EM7+ supplemental, WS-01 manual input facts, WS-00/G0 integration, archive business access policy.
- **Duplicate/conflicting defaults:** WS-00 retention/destruction/copy governance vs XG-17/23; program R2 rollback decision vs approved ADR 0017 D8; readiness report cutoff options vs current 14-day measurement posture.
- **Dead-by-design reference:** amendment `EM7+ supplemental gates` disebut forthcoming dan memang belum ada. Ini bukan broken link accidental, tetapi tetap blocker dispatch.
- **Ambiguous IDs:** D-series tidak namespaced; `OD-1..OD-6` federated tidak sama dengan `ODG-*`; `OG-FB-*` adalah residual gates, bukan keputusan final; XG-20 multi-axis tidak cocok dengan single chosen option.
- **Tidak machine-checkable penuh:** composite free-text sub-opsi, numeric thresholds tanpa measurement refs, canonical digest tidak terdefinisi byte-exact, `evidenceEnvironment` tunggal untuk evidence campuran, dan closure schema tidak mengikat artifact registry version.

## 6. Contradiction dan defect register

Severity: **severe** berarti dapat menyebabkan owner menandatangani hal yang salah/ incomplete atau dispatch tidak sah; **high** berarti closure tidak machine-checkable/ambiguous; **medium** berarti governance/lexicon risk yang harus dikoreksi sebelum dipakai luas.

### C-01 severe — readiness report masih authoritative-looking tetapi bertentangan dengan R4

`production-readiness-final-report-2026-12.md` masih menyuruh owner mengambil D1–D6 dan cutoff 6/13/24 bulan. Ini bertentangan dengan R4 VOID routing dan cutoff-current. Walaupun dokumen itu point-in-time, judul dan checklist owner membuatnya tampak live.

**Koreksi:** tambahkan banner/supersession notice paling atas: point-in-time, D1–D6 migration VOID, cutoff instruction superseded, semua migration decisions hanya R4/XG; regenerate di WS-05. Jangan rewrite evidence historis di body.

### C-02 severe — WS-00/G0 decision surface tidak terintegrasi dengan XG

Production-copy governance memiliki 12 owner decisions dan forms PCG-00-A/B/C. Program R2 G0 menjadikannya gate pertama. R4 tidak memetakan forms itu sebagai operational instance subordinate to XG-16/17/23/27, sehingga ada dua surfaces yang dapat diisi independent dan saling tidak digest-bound.

**Koreksi:** buat mapping exact: XG-16/17 menetapkan policy class; PCG-00-A/B/C adalah operational instance yang wajib menyebut `decisionRef`/`decisionDigestSha256` XG terkait, bukan authority terpisah.

### C-03 severe — WS-04 authorization/scope/mode decisions orphan

WS-04 precondition mewajibkan owner decision refs, migration chain scope, dan migration mode explicit. Tetapi XG-01 lane checkboxes tidak mencakup WS-04, dan tidak ada gate lain yang menanyakan apakah rehearsal boleh dibuka, apa scope copy, chain scope, serta mode migration.

**Koreksi:** amendment R4 harus menambah gate canonical baru (misalnya XG-29/XG-30) atau memperluas XG-01/XG-27 secara versioned. Jangan menyelundupkan keputusan ini di free-text XG-27.

### C-04 severe — EM7+ supplemental amendment tidak ada

R4 secara jujur menyatakan incomplete dan menunggu amendment `EM7+ supplemental gates`. Tetapi sampai amendment itu ada, surface bukan complete authorization. Dead reference ini deliberate, namun tetap blocker.

**Koreksi:** tulis amendment versioned yang memecah tujuh item menjadi owner-business vs design-authoritative decisions. Setelah itu update canonical register, bukan hanya menambah catatan informal.

### C-05 severe — approved ADR decisions tidak masuk precedence/register

ADR 0017 D7/D8, ADR 0019, dan ADR 0020 adalah owner-approved decisions yang masih relevan: maintenance window/single writer, backup-restore-only rollback, backup architecture/media/authenticity, dan serial lock identity. R4 tidak menyatakan apakah mereka tetap binding, superseded, atau harus re-ratified untuk copy-forward architecture.

**Koreksi:** buat `ratified owner decisions register` yang memuat decision ID namespaced, status, scope, expiry, supersession, dan relasi ke XG. Jangan meminta owner memutus ulang tanpa menyebut keputusan lama.

### C-06 severe — D-series namespace collision

`D1–D6` owner packet legacy, `D1–D8` ADR 0017, `D1–D9` internal WS-01, dan withdrawn artifact-CAS `D7/D7a/D8/D9/D9a` bukan namespace sama. `D3/XG-25` pada signing custody dapat dibaca sebagai legacy owner packet D3, padahal ADR 0017 D3 adalah posting idempotency.

**Koreksi:** tetapkan prefix unik, misalnya `OP-D1..D6` untuk legacy owner-packet, `EMX-D1..D8` untuk ADR 0017, `WS01-D1..D9` untuk design internal, dan larang bare `D<n>` pada dokumen live.

### C-07 high — XG-21 composite dan tidak atomic

XG-21 membungkus OD-1..OD-6/R3 plus banyak semantics dalam satu A/B/C. Owner tidak dapat machine-checkably menyetujui timezone tetapi meminta amendment pada CAS, misalnya. Ini juga mencampur business reporting acceptance dan algebra teknis.

**Koreksi:** pecah menjadi sub-decisions ber-ID stabil atau buat structured bundle manifest dengan per-item `status`, digest, amendment requirement, dan owner acceptance.

### C-08 high — XG-16/17/23 sub-opsi tidak machine-addressable

Artifact-CAS menyediakan detail O16/O17/O23 yang kaya, tetapi R4 hanya memiliki free-text. Pilihan A R4 dapat menyembunyikan banyak independent choices: root layout, drive, long-path, filesystem, CAS shape, encryption depth, quorum independence, write model, degraded policy, verification depth, restore window, drill cadence.

**Koreksi:** perluas closure schema dengan `structuredAnswers` per decision axis, masing-masing `axisId`, `chosenOptionId`, digest, measurementRef. Free-text hanya annotation, bukan carrier keputusan.

### C-09 high — XG-20 explicitly multi-axis tetapi schema single-choice

XG-20 menyatakan owner boleh memilih satu temporal A/B/C dan satu attachment D/E/F. Schema closure hanya `chosenOptionId` tunggal. Tidak ada encoding canonical untuk pair seperti `temporal=A;attachment=E`.

**Koreksi:** tambahkan multi-select/pair encoding canonical atau pecah XG-20 menjadi dua gates/subgates. Digest harus atas structured pair, bukan prose bebas.

### C-10 high — numeric decisions tidak measurement-bound pada schema

Artifact-CAS §14.2 mengakui R4 tidak memuat kolom measurement ref per angka. Ini berlaku juga XG-07/XG-18. Owner dapat menulis angka tanpa binding ke measurement rehearsal, dan closure schema tidak menolaknya.

**Koreksi:** setiap numeric field wajib punya `measurementArtifactRef`, `measurementDigestSha256`, `measurementEnvironment`, dan `measurementObservedAtUtc`; closure invalid bila absent.

### C-11 high — owner/technical authority blur pada XG-03/XG-05/XG-26/XG-27

Packet penjelas §0 sudah mencoba membatasi masalah ini: gate `IMPL-GATE`/`PROD-GATE` dicatat agar owner dapat meratifikasi atau menolak **evidence**, bukan menggantikan implementer/verifier. Namun worksheet itu sendiri masih memakai satu closure owner untuk technical conformance/evidence verdict. Misalnya XG-03 menyatakan contract “sudah memenuhi”, XG-26 “implementation-complete”, dan XG-27 “PASS”. Tanpa field verdict teknis terpisah, signature owner tetap dapat terbaca sebagai pengganti machine verification.

**Koreksi:** pisahkan dua field: `technicalVerdict` (machine/oracle/lane evidence) dan `ownerDisposition` (accept/reject/request remediation/accept risk). Owner tidak pernah mengisi technical verdict; owner hanya menerima, menolak, atau meminta remediation atas verdict yang sudah diverifikasi.

### C-12 high — WS-01 `manual_owner_required` tidak punya canonical remediation path

WS-01 benar menolak mengarang input-cost facts. Tetapi artifact `movement_cost_owner_corrections` hanya untuk `moving_average_replay` system-derived rows; purchase/positive adjust invalid adalah `manual_owner_required` dan tidak eligible. Tidak ada artifact/schema lane untuk owner memasukkan fact input manual secara audited.

**Koreksi:** desain amendment harus menambah artifact type/schema explicit untuk manual input facts, atau menyatakan rows seperti itu permanent migration blockers yang memerlukan business correction lane terpisah. Jangan diam-diam memakai artifact replay untuk hal yang ineligible.

### C-13 high — digest canonicalization belum exact

`chosenOptionDigestSha256` dan `decisionDigestSha256` menyebut “canonical text” tetapi tidak mendefinisikan byte input: apakah heading markdown disertakan, whitespace/checkbox, Unicode normalization, line ending, trailing newline, opsi amendment, atau structured subanswers.

**Koreksi:** definisikan canonicalization version, misalnya `xg-option-digest-v1`, dengan byte exact UTF-8, line-ending, inclusion rules, stable option IDs, dan golden vectors. Publikasikan digest expected untuk opsi fixed agar verifier tidak menghitung ulang teks ambiguous.

### C-14 high — `evidenceEnvironment` tunggal tidak cukup untuk evidence campuran

Satu gate dapat bergantung pada fixture proof, rehearsal measurement, production-copy artifact, dan production witness sekaligus. Satu enum tunggal memaksa owner memilih environment yang tidak mewakili evidence set.

**Koreksi:** buat `artifactRefs` structured object per artifact yang masing-masing memiliki `environment`, `artifactClass`, `schemaVersion`, `contentId`, `measurement?`, dan `witnessTranscriptId`.

### C-15 medium — boundary ODG IDs dan copy-forward decision numbers hanya aliased informal

R4 memetakan XG-08..XG-13 ke ODG-COST/RET/OPN/CASH/FRD/CLR dan XG-14..XG-20 ke copy-forward owner decisions 1..12. Ini berguna, tetapi tidak ada alias table machine-readable dengan digest/status. XG-18 menggabung decisions 5+11; XG-19 menggabung decision 6 + OG-FB-02/06.

**Koreksi:** buat alias registry versioned yang menyatakan many-to-one/one-to-many exact, bukan hanya prose sumber/mapping.

### C-16 medium — archive business access policy tidak sama dengan migration evidence retention

Program R2 §10 meminta archive access actors, latency, retention, restore drill cadence. XG-17/23 membahas evidence/CAS migration. Bisnis archive access post-cutover (siapa boleh query, latency yang dapat diterima, operational retention) belum punya rumah explicit.

**Koreksi:** tentukan apakah ini bagian XG-21/XG-23 atau gate baru; jangan menganggap evidence retention sama dengan business archive access policy.

### C-17 medium — rekomendasi/default desain tersebar tanpa status ratification registry

Banyak gates benar menyebut rekomendasi non-binding. Tetapi tidak ada register tunggal yang menyatakan default mana yang sudah/belum diratifikasi. Implementer dapat membaca design doc dan menganggap “default teknis” sebagai approval.

**Koreksi:** buat design-default register: default ID, source doc, exact text, status `NOT-RATIFIED`, gate yang dapat meratifikasi, dan larangan implementasi sebelum ratification bila safety-critical.

### C-18 medium — beberapa keputusan design-authoritative masih ditampilkan sebagai owner-open

Exact-lineage §11.3 dan EM7+ supplemental mencampur schema/version/artifact naming/enforcement decomposition dengan owner policy. Owner harus memutuskan risk, downtime, access, retention, dan GO; design authority harus memutuskan/schema-version artifact formats dengan owner hanya ratifying compatibility/impact bila perlu.

**Koreksi:** pada amendment EM7+, beri kolom `authorityClass`: OWNER-BUSINESS, OWNER-RISK-ACCEPTANCE, DESIGN-AUTHORITATIVE, TECHNICAL-VERDICT. Hanya dua pertama yang masuk owner worksheet sebagai pilihan.

### C-19 high — ringkasan/pernyataan akhir legacy worksheet masih meminta signature atas rows VOID

Section-level VOID pada legacy worksheet sudah kuat, tetapi `Ringkasan keputusan owner` masih menampilkan rows D1, D2, D2a–D2d, D3, dan D6 dengan kolom isi singkat/tanggal/paraf. `Pernyataan akhir owner` kemudian meminta owner menyatakan bahwa ia membaca dan memilih “seluruh keputusan di formulir ini”, dengan syarat migration lama. Ini bukan dead reference; ini adalah active form geometry yang bertentangan dengan notice VOID.

**Koreksi:** pisahkan form menjadi dua bagian machine-obvious: (1) historical migration sections yang disegel `VOID/non-executable` tanpa rows ringkasan/paraf, dan (2) residue non-migration D4/D5/D6-routine dengan ringkasan/final statement khusus non-migration. Jangan mengandalkan prose notice saja.

## 7. Machine-checkability assessment

Schema `xg-decision-closure-v1` adalah langkah maju: enum/status/witness/binding/evidence completeness eksplisit, dan R4 sendiri konservatif menyatakan yang machine-checkable sekarang hanya struktur, kekosongan closure fields, checkbox ratification, dan conformance enum. Klaim itu akurat.

Namun schema belum cukup untuk extraction final karena:

1. **Atomicity:** beberapa gates multi-axis atau bundle.
2. **Digest:** canonical byte input belum exact.
3. **Structured evidence:** artifact refs/digests adalah string datar, bukan array/object typed.
4. **Measurement binding:** numeric fields tidak wajib menunjuk measurement artifact.
5. **Registry binding:** `decisionBinding` free-text, padahal harus mengikat artifact registry version/content digest.
6. **Authority separation:** tidak membedakan technical verdict dari owner disposition.
7. **Ratified precedent:** tidak ada mekanisme reference keputusan approved lama yang masih berlaku.

Kesimpulan machine-checkability: **parsial, aman sebagai template manual, tetapi belum valid sebagai machine extraction contract final**. Jangan membangun verifier yang memperlakukan closure R4 current sebagai sufficient condition untuk signing/production.

## 8. Exact correction plan

Urutan koreksi ini sengaja docs/governance-first. Tidak satu pun mengharuskan implementation dibuka.

### CP-01 — Amend owner-facing stale readiness surface

File target masa depan: `docs/ops/production-readiness-final-report-2026-12.md`.

Exact correction:

1. tambahkan notice paling atas bahwa dokumen adalah point-in-time aggregate sampai tanggal/HEAD historis;
2. nyatakan checklist D1–D6 migration **VOID for migration** dan bukan form yang boleh ditandatangani;
3. nyatakan instruksi cutoff 6/13/24 bulan superseded; canonical posture adalah XG-18 measurement-then-decide;
4. arahkan semua migration decisions ke R4/XG-01..XG-28 plus amendment berikutnya;
5. jangan mengubah evidence historis di body; cukup lifecycle banner dan cross-link.

Acceptance: lexical scan tidak menemukan imperative owner aktif “Ambil/Putuskan/Tandatangani D1–D6” tanpa qualifier VOID/superseded pada readiness report.

### CP-02 — Buat canonical owner-decision register versioned

File target masa depan: amendment/register baru di `docs/reviews/` atau `docs/ops/` sesuai governance owner.

Isi minimum per row:

- namespaced decision ID;
- canonical home file/section;
- authorityClass (`OWNER-BUSINESS`, `OWNER-RISK-ACCEPTANCE`, `DESIGN-AUTHORITATIVE`, `TECHNICAL-VERDICT`);
- status (`UNDECIDED`, `DECIDED`, `APPROVED-PRECEDENT`, `AMENDMENT_REQUIRED`, `VOID`, `SUPERSEDED`);
- decisionRef/digest bila decided;
- scope/environment/expiry/binding;
- blocking stage;
- upstream artifact/evidence refs;
- supersededBy/supersedes;
- aliases historis.

Acceptance: setiap XG, WS-00/WS-04 owner decision, EM7+ supplemental, ADR precedent, dan legacy residue muncul tepat satu kali sebagai row canonical; aliases hanya pointer.

### CP-03 — Integrasikan WS-00/G0 sebagai operational instance, bukan authority kedua

Exact correction:

1. tetapkan XG-16/XG-17 sebagai policy authority untuk storage/retention/encryption/destruction migration;
2. jadikan PCG-00-A/B/C instance form yang wajib menyalin `decisionRef` + digest XG terkait;
3. hapus atau turunkan default WS-00 yang berpotensi konflik menjadi proposed default non-binding;
4. tambahkan matrix mapping untuk copy access personnel/devices/media/copy count/incident contacts/remote access/AI/data handling — sebagian mungkin memerlukan gate baru karena bukan XG-16/17 murni.

Acceptance: tidak ada retention/destruction/copy count yang dapat diisi di PCG tanpa reference valid ke XG/amendment.

### CP-04 — Tambahkan canonical gates untuk WS-04 opening/scope/mode/chain-scope

Jangan mengisi keputusan. Tambahkan struktur saja melalui amendment.

Minimum decisions yang harus dinomori:

1. authorization membuka WS-04 production-copy rehearsal;
2. scope copy production: database-only vs database+external bytes;
3. chain scope: full EM7–EM10 pada copy vs selection-aware equivalent exact;
4. apakah operational continuation exact-genesis/first-write proof masuk scope rehearsal;
5. migration mode explicit (`copyforward_archive_cutoff` pada contract current; fallback hanya setelah amendment);
6. witness/operator roster rehearsal dan no-GO/abort authority bila tidak sudah covered.

Acceptance: XG-27 evidence acceptance dapat mereferensikan authorization IDs ini; XG-01 bukan satu-satunya tempat implicit.

### CP-05 — Tulis amendment `EM7+ supplemental gates` sebelum dispatch EM7+ mana pun

Pecah tujuh item existing menjadi authority classes:

- owner-business/risk: downtime/multi-window policy, direct fallback retained atau tidak sebagai business contingency, staging/lineage retention bila mempengaruhi evidence retention;
- design-authoritative: shadow-target/blue-green architecture, artifact/format names, schema inventory/publication strategy, evidence cadence shape teknis — dengan owner hanya diminta ratify impact/risk bila perlu.

Setiap row harus mendapat ID canonical, closure schema, dependency artifact, dan consequence. Setelah amendment merged, update R4/canonical register versioned.

### CP-06 — Rekonsiliasi approved ADR 0017/0019/0020

Exact correction:

1. tetapkan apakah ADR 0017 D7/D8 tetap binding pada copy-forward architecture, superseded sebagian, atau perlu re-ratification;
2. map ADR 0019 backup/media/authenticity decisions ke XG-15/17/23/25;
3. map ADR 0020 serial lock/window identity ke XG-01/18/28;
4. bila ada konflik, tulis conflict register dan jangan implementasi sampai owner/program memilih resolution;
5. jangan menyembunyikan precedent approved di free-text.

Acceptance: register menunjukkan status exact setiap approved decision; tidak ada program R2 item yang meminta ulang keputusan tanpa menyebut precedent.

### CP-07 — Namespace semua decision IDs

Exact correction:

- legacy owner packet: `OP-D1..OP-D6` atau label lain yang jelas;
- ADR exact-money: `EMX-D1..EMX-D8`;
- WS-01 internal design: `WS01-D1..WS01-D9` dan beri catatan design-internal, bukan owner gate;
- artifact-CAS withdrawn: `CAS-WITHDRAWN-D7/D7a/D8/D9/D9a`, status VOID;
- federated `OD-1..OD-6`, boundary `ODG-*`, residual `OG-FB-*`, canonical `XG-*` diberi lexicon exact.

Acceptance: dokumen live tidak memakai bare `D3`, `D7`, atau `lane 19` sebagai referensi authoritative.

### CP-08 — Pecah composite gates dan tambahkan structured answers

Minimum amendment schema:

1. XG-20 menjadi dua axis/gates: temporal policy dan attachment access;
2. XG-21 menjadi structured per-OD bundle atau gates terpisah;
3. XG-16/17/23 mendapat `structuredAnswers` untuk O16/O17/O23 axes;
4. numeric fields mendapat measurement refs/digests;
5. `chosenOptionDigestSha256` dihitung atas canonical structured representation, bukan markdown prose ambiguous.

Acceptance: verifier dapat menolak closure bila axis wajib kosong, option unknown, digest mismatch, atau numeric tanpa measurement ref.

### CP-09 — Pisahkan technical verdict dari owner disposition

Exact correction untuk XG-03/XG-05/XG-26/XG-27 dan pola serupa:

- tambahkan `technicalVerdict` yang hanya dapat dihasilkan oracle/verifier/lane evidence;
- tambahkan `ownerDisposition` (`ACCEPT`, `REJECT`, `REQUEST_REMEDIATION`, `ACCEPT_RISK_EXPLICIT`, `NO_GO`);
- closure memerlukan keduanya bila gate berjenis evidence acceptance;
- owner tidak pernah menyatakan conformance artifact/hash/schema.

Acceptance: signature owner tidak dapat mengubah `evidence-incomplete` menjadi complete.

### CP-10 — Tutup atau formalisasi WS-01 manual input-cost path

Exact correction:

1. tentukan artifact/schema baru untuk manual input-cost facts yang audited dan owner-certified; atau
2. nyatakan explicitly bahwa rows `manual_owner_required` adalah hard migration blocker tanpa automatic path dan memerlukan business correction process di luar migration tool;
3. update XG-02 agar menyebut path ini dan tidak memberi kesan artifact replay menyelesaikan semua dirty rows.

Acceptance: scan classification memiliki terminal disposition machine-checkable untuk setiap class; tidak ada row yang permanen tanpa route.

### CP-11 — Definisikan digest/canonical closure v2

Exact correction:

1. buat canonicalization spec `xg-option-digest-v1`/closure v2 dengan byte exact UTF-8, newline rules, Unicode non-normalization, key ordering untuk structured object, inclusion/exclusion heading, dan trailing newline;
2. publikasikan expected digest untuk fixed options pada worksheet amendment;
3. sediakan golden vectors;
4. version-bump closure schema, jangan silent mutate v1.

Acceptance: dua verifier independen menghitung digest sama untuk fixture decisions dan menolak satu-byte mutation.

### CP-12 — Bangun single lifecycle index untuk owner-facing documents

Exact correction:

- tandai docs sebagai `LIVE-CANONICAL`, `LIVE-OPERATIONAL-NONMIGRATION`, `POINT-IN-TIME`, `HISTORICAL-EVIDENCE`, `VOID-FOR-MIGRATION`, atau `SUPERSEDED`;
- readiness report, legacy worksheet/playbook, owner packet explainer, R4 worksheet, WS-00 forms, dan runbook final masa depan harus masuk index;
- index harus menyebut apa yang boleh ditandatangani owner hari ini.

Acceptance: owner/operator dapat menjawab dari satu halaman: “form mana yang sah untuk keputusan X?”

### CP-13 — Pisahkan legacy worksheet menjadi VOID migration archive dan non-migration residue form

File target masa depan: `docs/ops/owner-decision-worksheet-2026-12.md` atau successor versioned.

Exact correction:

1. hapus/segel rows D1, D2, D2a–D2d, D3, dan migration-part D6 dari `Ringkasan keputusan owner`; jangan menyediakan paraf untuk surface VOID;
2. buat ringkasan dan pernyataan akhir khusus residue non-migration (`D4`, `D5`, routine non-migration part of `D6`) yang tidak menyebut migration/cutoff/unfreeze/GO;
3. bila historical migration sections dipertahankan untuk konteks, tampilkan sebagai read-only archive tanpa checkbox/signature fields yang tampak executable;
4. beri unique namespace untuk residue decisions agar tidak collision dengan ADR/design D-series.

Acceptance: lexical/form inspection tidak menemukan blank signature/paraf path yang dapat dimaknai sebagai ratification migration D1–D6.

## 9. Hal yang sudah benar dan harus dipertahankan

1. R4 tidak berpura-pura lengkap: caveat EM7+, artifact registry, ADV disposition, dan evidence absence sudah eksplisit.
2. Hanya XG-28 yang dapat production GO; semua gate lain bukan GO.
3. `Rekomendasi desain` secara konsisten diberi label non-binding pada worksheet.
4. Worksheet mewajibkan `BELUM ADA EVIDENCE` dan tidak mengubah absent artifact menjadi ada.
5. Artifact-CAS §14 menarik usulan legacy D7–D9a dan melarang worksheet legacy dipakai untuk XG-16/17/23.
6. WS-04 memisahkan measurement murni dari controlled-write diagnostics dan menyatakan numeric owner thresholds tidak boleh diisi sebelum measurement.
7. Boundary design benar menolak klaim semantic boolean informal dalam manifest; owner decision refs harus recomputable/digest-bound.

## 10. Batas dan non-klaim

- Audit ini tidak memilih cutoff, freeze budget, retention duration, root path, custody method, quorum, restore window, fallback mode, atau production GO.
- Audit ini tidak membuktikan WS-01/WS-02/WS-03/WS-04 implementation ada atau benar.
- Audit ini tidak menilai ulang correctness teknis federated/copy-forward/boundary artifact-by-artifact; ia menilai owner decision surface dan closure coherence.
- Audit ini tidak menjalankan `npm run verify` sesuai instruksi parent lane.
- Tidak ada implementation freeze yang dibuka oleh dokumen ini.

## 11. Verdict akhir audit

Owner packet R4 adalah **canonical spine yang diperlukan tetapi belum sufficient**. Ia aman sebagai worksheet kosong karena tidak mengklaim evidence/GO, tetapi **belum aman sebagai satu-satunya surface untuk dispatch implementation** karena:

1. ada owner decisions nyata di luar XG tanpa canonical integration;
2. readiness report stale masih dapat mengarahkan signature legacy;
3. approved owner precedents tidak ter-register;
4. beberapa decisions composite/free-text tidak machine-checkable;
5. authority owner vs technical/design belum dipisah cukup tegas.

Karena itu verdict tetap: **OWNER SURFACE INCOMPLETE / BLOCKED untuk implementation dispatch**. Production migration tetap **NO-GO** secara default sampai koreksi CP-01..CP-13 atau amendment equivalent versioned dilakukan, evidence implementation/rehearsal nyata ada, dan owner memilih GO hanya pada gate final canonical.
