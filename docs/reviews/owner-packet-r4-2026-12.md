# Owner Packet R4 — Canonical XG-01..28 Worksheet — 2026-12

> **Status: worksheet owner kosong. Implementation freeze tetap tertutup. Ini bukan owner approval, bukan klaim implementation-ready, dan bukan production GO.**
>
> Canonical index: `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` §6. Packet penjelas: `docs/ops/owner-decision-packet-2026-12.md`. Worksheet ini menggantikan worksheet D1–D6 lama untuk migration. Jangan mengisi worksheet lama sebagai ratification R4.
>
> **Post-merge semantic caveat:** XG-01..XG-28 adalah owner-decision surface canonical, bukan artifact registry lengkap dan bukan bukti technical contract sudah implementable. Jawaban “setuju” tidak mengubah artifact yang absent menjadi ada dan tidak meng-override cross-design contract/artifact registry/amendment R4. Technical precondition tambahan tetap blocking walau tidak berupa owner choice baru.
>
> **Exact lane reference rule:** nomor lane saja ambiguous. Referensi harus memakai filename exact. Lane lama yang dirujuk worksheet ini adalah `lane-prompts/post-migration/18-em6-streaming-fix.md`, `lane-prompts/post-migration/19-cutoff-security-implementation.md`, `lane-prompts/post-migration/19-federated-reporting-bridge.md`, `lane-prompts/post-migration/20-archive-boundary-baseline.md`, dan `lane-prompts/post-migration/21-copy-forward-engine.md`. Dua prompt berawalan `19` adalah lane berbeda; shorthand `lane 19` tidak valid.
>
> **EM7+ supplemental gates caveat:** worksheet ini canonical untuk XG-01..XG-28, tetapi **incomplete untuk implementation dispatch**. Integrated EM7+ surface memuat supplemental owner gates di luar XG-01..XG-28; gates itu sengaja tidak diputuskan dan tidak dinomori di sini. Sampai supplemental EM7+ gates dimasukkan lewat owner-packet amendment/canonical register versioned, tidak ada dispatch lane — termasuk lane 23 atau lane EM7+ mana pun — yang boleh menganggap worksheet ini otorisasi lengkap. Lane 23 tidak dead-end: routing-nya adalah amendment/canonical register berikutnya, bukan worksheet versi ini.

**Pemetaan supplemental EM7+ adjudications (undecided — bukan keputusan):** tabel ini mencegah dead-end tanpa memutuskan apa pun. Overlap XG hanya konteks, bukan jawaban. Setiap item menunggu owner-packet amendment versioned `EM7+ supplemental gates` (forthcoming; belum ada sebagai dokumen; bukan worksheet/packet round ini).

| Supplemental owner adjudication | Overlap konteks XG (bukan keputusan) | Routing canonical |
|---|---|---|
| shadow-target/blue-green architecture | XG-18/XG-28 konteks cutover | amendment `EM7+ supplemental gates` forthcoming — undecided |
| evidence cadence | XG-05/XG-06 konteks evidence operasional | amendment forthcoming — undecided |
| artifact/format names | XG-26 konteks artifact inventory | amendment forthcoming — undecided |
| schema/publication strategy | XG-22/XG-26 konteks artifact/authorization | amendment forthcoming — undecided |
| direct in-place fallback | XG-18/XG-28 konteks fallback/GO | amendment forthcoming — undecided |
| downtime/multi-window policy | XG-18/XG-27/XG-28 konteks window | amendment forthcoming — undecided |
| EM6 staging/lineage retention | XG-06 konteks retention EM6 | amendment forthcoming — undecided |
>
> **Completeness konservatif:** yang machine-checkable sekarang hanyalah (a) struktur dan kekosongan closure fields per gate, (b) status checkbox ratification, (c) conformance enum/schema pada isian bila sudah ada. Yang tetap pending dan tidak boleh diklaim lengkap: artifact registry R4 final, disposition ADV-01..ADV-19, supplemental EM7+ gates, dan keberadaan nyata evidence yang nanti dirujuk field. Tidak ada bagian worksheet ini yang menyatakan artifact/evidence sudah ada.

## Cara memakai worksheet

1. Owner menjawab langsung. Agent tidak boleh mengisi, memilih default, atau mewakili owner.
2. `Rekomendasi desain` adalah rekomendasi teknis non-binding. `Keputusan owner` hanya sah setelah owner menulis/menandatangani pilihan.
3. Bila evidence belum ada, tulis `BELUM ADA EVIDENCE`; jangan menganggap gate hijau.
4. Bila ingin opsi lain, tulis `AMENDMENT REQUIRED`; lane terkait STOP sampai amendment versioned ada.
5. `Blocking stage` adalah stage paling awal yang terhenti: `dispatch`, `implementation`, `rehearsal`, `cutover`, atau `GO`. Evidence operational dapat diminta ulang pada stage berikutnya.
6. Hanya XG-28 yang dapat menjadi production migration GO. Semua jawaban lain bukan GO.

## Decision closure field schema v1 untuk semua gate XG-01..XG-28

Schema `xg-decision-closure-v1` adalah extraction contract machine-checkable untuk worksheet owner — bukan implementasi database, bukan artifact registry, dan bukan bukti artifact/evidence ada. Ia menggantikan schema boundary-only `xg-boundary-closure-v1` dan berlaku konsisten untuk semua decision-class gate XG-01..XG-28, selaras dengan WS-03 C-12 (gate owner wajib mengutip canonical ID dan chosen option digest) dan ADV-18. R4 artifact registry tetap wajib dan terpisah; schema ini tidak menggantikannya. Satu gate hanya boleh dianggap `CLOSED` bila semua field terisi exact dan evidence yang dirujuk benar-benar ada.

- `decisionClosureVersion` — harus `xg-decision-closure-v1` sampai amendment versioned berikutnya.
- `decisionStatus` — salah satu `UNDECIDED`, `DECIDED`, atau `AMENDMENT_REQUIRED`. Nilai awal selalu `UNDECIDED` dan hanya owner yang boleh mengubahnya melalui ratification tertulis; nilai awal ini bukan jawaban owner.
- `chosenOptionId` — opsi exact yang dipilih owner.
- `chosenOptionDigestSha256` — digest canonical text opsi yang dipilih.
- `decisionRef` — referensi keputusan owner yang dapat dicari.
- `decisionDigestSha256` — digest canonical decision text/artifact keputusan.
- `artifactRefs` — daftar artifact evidence pendukung.
- `artifactDigestsSha256` — digest untuk setiap artifact evidence.
- `witnessTranscriptId` — id witness/custody transcript bila diminta gate.
- `ratifierName` / `ratifiedAtUtc` / `ratifiedTimezone` — identitas peratif, waktu UTC ISO-8601, dan timezone civilitas keputusan.
- `decisionScope` — lingkup exact yang dicakup keputusan (lane/environment/periode).
- `decisionExpiry` — batas berlaku keputusan, atau `NONE` bila tidak ada.
- `decisionBinding` — hal yang diikat keputusan: window/installation/owner/artifact digest/artifact registry version.
- `evidenceEnvironment` — salah satu `FIXTURE`, `REHEARSAL`, `PRODUCTION_COPY`, atau `PRODUCTION`.
- `closureState` — salah satu `OPEN`, `BLOCKED`, atau `CLOSED`.
- `closureEvidenceComplete` — salah satu `YES` atau `NO`; bila `NO`, state tidak boleh `CLOSED`.
- `blockingExceptions` — `NONE` atau daftar exception exact.
- `closedAtUtc` — timestamp UTC ISO-8601 saat closure ditandatangani; kosong bila belum closed.

Enum di atas adalah nilai yang boleh dipilih, bukan jawaban owner yang sudah terisi. Closure fields tidak membuat artifact/schema implementation menjadi sah; ia hanya membuat keputusan owner dapat diekstrak dan diaudit.

## Identitas packet

- Owner/decision authority: `________________________________`
- Lokasi/toko/installation: `________________________________`
- Tanggal mulai pengisian: `________________________________`
- Witness/custodian utama bila sudah ditentukan: `________________________________`
- Versi worksheet: `owner-packet-r4-2026-12 / XG-01..28`

---

## XG-01 — Pembukaan freeze implementation dan sequencing per lane

- Kelas: `OWNER`
- Blocking stage: `dispatch`
- Sumber/mapping: legacy D2c; exact lane prompts `18-em6-streaming-fix.md`, `19-cutoff-security-implementation.md`, `19-federated-reporting-bridge.md`, `20-archive-boundary-baseline.md`, `21-copy-forward-engine.md`; program R2

**Konteks:** kode production frozen. Owner dapat membuka freeze hanya per lane, dengan scope dan urutan tertulis. WS-01 mendahului WS-02. WS-03b/c/d/e boleh membangun fixture/contract/oracle hanya bila owner membuka scope itu. Izin satu lane tidak membuka lane lain.

**Pilihan owner dan consequence exact:**

- [ ] **A — buka freeze sempit untuk lane yang owner tulis eksplisit.** Consequence: hanya lane/scope tertulis boleh implementation serial; ini bukan production GO dan bukan izin fitur/refactor umum.
- [ ] **B — tahan freeze; tidak ada implementation.** Consequence: semua implementation STOP; migration tetap NO-GO tetapi tidak ada risiko perubahan kode baru.
- [ ] **C — ubah scope/urutan lewat amendment.** Consequence: lane terdampak STOP sampai amendment versioned dan written unfreeze baru ada.

**Consequence bila tidak dijawab:** tidak ada implementation yang sah; dispatch lane manapun STOP.

**Evidence required:** written unfreeze per lane berisi lane, scope file/module, larangan out-of-scope, branch/worktree bila ada, tanggal mulai/akhir, owner signature/witness; sequencing WS-01 → WS-02 serta scope WS-03b/c/d/e; pernyataan implementation serial.

**Rekomendasi desain (bukan keputusan owner):** unfreeze sempit, bukan freeze umum.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- Lane yang dibuka owner: [ ] WS-01  [ ] WS-02  [ ] WS-03b/c  [ ] WS-03d  [ ] WS-03e
- Batas scope exact: `________________________________________________`
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-01 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-02 — WS-01 exact moving-average cost approval

- Kelas: `OWNER`
- Blocking stage: `dispatch`
- Sumber/mapping: WS-01 §2/§3; legacy D2c bagian WS-01

**Konteks:** bug cost lama dapat membuat satu barang menolak penjualan exact berikutnya. WS-01 mengusulkan semua system-derived moving-average cost memakai exact integer authority, tanpa silent `unit_cost_minor NULL`, dan perbaikan historis lewat owner-correction artifact hash-locked, bukan edit database diam-diam.

**Pilihan owner dan consequence exact:**

- [ ] **A — setujui policy exact moving-average cost + unfreeze sempit WS-01 + rehearsal/runbook diulang.** Consequence: WS-01 boleh dikerjakan sesuai XG-01; rehearsal lama invalid karena migration semantics berubah; ini bukan izin WS-02.
- [ ] **B — tolak policy/perbaikan WS-01.** Consequence: WS-01 STOP; cost self-poisoning tetap blocker; migration production tetap NO-GO.
- [ ] **C — minta amendment policy.** Consequence: WS-01 STOP sampai amendment tertulis; implementer tidak boleh memilih variant cost sendiri.

**Consequence bila tidak dijawab:** WS-01 tidak boleh mulai; WS-02 dan downstream migration terblokir.

**Evidence required:** bukti precondition database `user_version` 25 atau eskalasi bila berbeda; bukti EM-6/EM-7 production belum pernah sealed atau incident-response decision bila sudah; owner decision ref untuk exact-cost policy, owner-correction artifact, dan pengulangan rehearsal/runbook.

**Rekomendasi desain (bukan keputusan owner):** gunakan exact integer authority di semua mode transisional; floating compatibility REAL bukan sumber kebenaran.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-02 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-03 — WS-01 streaming/count/hash/accessor contract sebelum coding WS-02

- Kelas: `IMPL-GATE`
- Blocking stage: `implementation`
- Sumber/mapping: EM6 R3-08; WS-01 §12.1 amended; G-R3-B

**Konteks:** artifact owner-correction dibatasi 1 MiB sebagai input budget, tetapi itu bukan izin memuat seluruh map ke memory. Interface production untuk WS-02 harus streaming/count/hash/accessor: count, artifact byte hash, validation-rules version, dan workspace lookup/index contract.

**Pilihan owner dan consequence exact:**

- [ ] **A — ratifikasi contract WS-01 sudah memenuhi streaming/count/hash/accessor.** Consequence: WS-02 coding boleh mulai hanya bila XG-01 dan XG-04 juga sah; ini bukan acceptance production.
- [ ] **B — tolak evidence contract / minta perbaikan.** Consequence: WS-02 coding tidak boleh mulai; WS-01 kembali ke implementation/amendment.
- [ ] **C — setujui versioning amendment berbeda.** Consequence: WS-02 tetap STOP sampai amendment versioned, compatibility matrix, dan golden vectors ada.

**Consequence bila tidak dijawab/evidence absent:** coding WS-02 dilarang. Jika production interface tetap `ReadonlyMap` total, lane WS-02 tidak boleh mulai.

**Evidence required:** amendment WS-01 tertulis dan hash/version; tests/golden proof streaming ingestion callback/accessor; evidence tidak ada `ReadonlyMap` total pada production path WS-02; count/hash/validation-rules version/lookup contract exact.

**Rekomendasi desain (bukan keputusan owner):** tidak ada opsi lebih longgar; contract ini precondition keras.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-03 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-04 — Ratifikasi EM6 R3 dan dispatch WS-02

- Kelas: `OWNER`
- Blocking stage: `dispatch`
- Sumber/mapping: EM6 G-R3-A/B; R3-01/R3-04/R3-08; legacy D2c bagian WS-02

**Konteks:** EM6 harus berubah dari pipeline monolitik menjadi streaming, chunked, resumable. Digest report v1 tetap byte-exact. Renewal tidak mengubah hash awal: `preconditionEvidenceHash` adalah initial scan-validation hash; current precondition/execution binding dicatat terpisah. Persistent fence membantu protokol EM6, tetapi writer-stop operasional tetap boundary non-cryptographic.

**Pilihan owner dan consequence exact:**

- [ ] **A — ratifikasi EM6 R3 termasuk renewal, fence/writer-stop boundary, sidecar/trust chain, dan WS-01 coupling.** Consequence: WS-02 boleh dispatch hanya dalam scope XG-01 dan setelah XG-03 terpenuhi; bukan production GO.
- [ ] **B — tolak EM6 R3.** Consequence: WS-02 tidak dispatch; migration chain tetap NO-GO karena monolitik current tidak feasible.
- [ ] **C — minta amendment EM6.** Consequence: WS-02 STOP sampai amendment versioned; digest v2/perubahan evidence-chain tidak boleh dipakai tanpa owner approval explicit.

**Consequence bila tidak dijawab:** dispatch WS-02 STOP; implementation streaming tidak sah.

**Evidence required:** owner decision ref untuk initial scan-validation checksum semantics; persistent fence + operational writer-stop boundary; archive sidecar/trust-chain layout; WS-01 streaming/count/hash/accessor coupling; pernyataan digest v1 byte-exact tetap atau amendment v2 terpisah.

**Rekomendasi desain (bukan keputusan owner):** initial scan-validation model dan digest v1 byte-exact dipilih desain untuk menjaga compatibility evidence chain.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-04 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-05 — Writer-stop dan deployment-controller evidence

- Kelas: `OP-EVIDENCE`
- Blocking stage: `implementation`
- Sumber/mapping: EM6 R3-04/G-R3-C

**Konteks:** fence file EM6 tidak dapat membuktikan tidak ada writer noncompliant. Owner/operator harus menyetujui prosedur writer-stop dan evidence inventory/deployment-controller. Evidence harus menunjukkan tidak ada writer aktif/berwenang dari pre-stop melalui crash gap/resume/final commit, ditambah data binding byte-equal dan fence/lock continuity.

**Pilihan owner dan consequence exact:**

- [ ] **A — setujui prosedur writer-stop dan bentuk evidence yang didaftarkan.** Consequence: procedure boleh dipakai dalam implementation/rehearsal; evidence aktual tetap wajib pada setiap run.
- [ ] **B — tolak prosedur/evidence inventory.** Consequence: EM6 run production-shaped tidak sah; missing evidence pada crash gap membuat quarantine mandatory.
- [ ] **C — minta amendment prosedur operasional.** Consequence: run tidak valid sampai prosedur baru tertulis dan evidence inverse-nya tersedia.

**Consequence bila tidak dijawab/evidence absent:** preflight/resume/pre-final tidak dapat diterima; bila crash gap tanpa evidence, state wajib quarantine.

**Evidence required:** writer inventory/deployment-controller serial evidence dari pre-stop sampai resume/final; data binding byte-equal; fence epoch/token continuity; deployment/lock/process evidence yang menyebut actor/process diagnostic tanpa secret.

**Rekomendasi desain (bukan keputusan owner):** tidak ada default yang menghapus kebutuhan evidence; cheap final checks bukan cryptographic freshness proof.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-05 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-06 — EM6 retention workspace/archive, evidence package, relocation, cleanup

- Kelas: `OWNER+OP-EVIDENCE`
- Blocking stage: `implementation`
- Sumber/mapping: EM6 G-R3-D/R3-02/R3-09

**Konteks:** setelah `final_committed`, trust anchor adalah immutable DB report + immutable streaming metadata + sealed archive, bukan workspace. Workspace diretain sampai evidence package final diverifikasi; setelah itu ia diagnostic besar dan hanya boleh dihapus lewat cleanup manual owner/operator-approved. Relocation post-commit dicatat pada `relocation-events.jsonl`; event itu audit chain-of-custody, bukan trust anchor.

**Pilihan owner dan consequence exact:**

- [ ] **A — setujui split retention: archive/evidence package dipertahankan; workspace diagnostic sampai package verified lalu cleanup manual terjadwal.** Consequence: cleanup workspace hanya setelah verification package/backup; archive retention tidak boleh digantikan workspace.
- [ ] **B — setujui policy lebih ketat/custom.** Consequence: policy custom harus menuliskan retention deadline, encryption, destruction, dan relocation rules per artifact family; tidak boleh lebih longgar dari evidence chain minimum.
- [ ] **C — tolak policy retention/relocation.** Consequence: evidence package tidak dapat diterima untuk merge acceptance lane; production-shaped run STOP/NO-GO.

**Consequence bila tidak dijawab/evidence absent:** merge acceptance EM6 terblokir; relocation/cleanup tidak sah dan evidence package tidak lengkap.

**Evidence required:** daftar sidecars evidence package (`manifest`, chunks, `input-inventory.json`, `conversion-spec.json`, `execution-contract.json`, relocation sidecar bila ada, backup/package verification); retention deadline dan cleanup actor untuk workspace/archive/evidence plaintext/encrypted forms; `relocation-events.jsonl` canonical fields; witness/approval cleanup manual.

**Rekomendasi desain (bukan keputusan owner):** split retention; exact duration tidak punya default desain.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- Retention workspace owner `________`; archive/evidence owner `________`; cleanup boleh terjadi `________`
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-06 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-07 — Numeric production thresholds final-lock, WAL, memory, rollback, window slack

- Kelas: `PROD-GATE+OWNER`
- Blocking stage: `cutover`
- Sumber/mapping: EM6 G-R3-E/R3-05/R3-06; copy-forward §13/§20.15

**Konteks:** tidak ada angka production yang sah hanya karena unit test pass. Owner harus menilai measurement 100k/250k/500k/1M plus production-copy rehearsal. Baseline desain memory: `--max-old-space-size=512`, peak heap di bawah 80% budget, RSS ceiling 1 GiB untuk scan/archive/verifier-only dan 2 GiB untuk process final transaction. Deviasi numeric harus owner-approved sebelum rerun, bukan retroactive justification.

**Pilihan owner dan consequence exact:**

- [ ] **A — ratifikasi numeric threshold berdasarkan measurement yang disajikan.** Consequence: cutover boleh dievaluasi melawan angka itu; ratifikasi threshold bukan GO; XG-27/XG-28 tetap wajib.
- [ ] **B — tolak measurement/minta rerun atau profiling.** Consequence: cutover tidak boleh dijadwalkan; lane harus memperbaiki/mengukur ulang; budget tidak boleh dinaikkan diam-diam.
- [ ] **C — tetapkan amendment numerik berbeda.** Consequence: angka baru berlaku hanya setelah owner menulis exact threshold dan evidence method/confidence; run lama tidak otomatis valid.

**Consequence bila tidak dijawab/evidence absent:** production cutover tidak boleh dijadwalkan; lane hanya boleh menyatakan measurement complete, bukan operasional feasible.

**Evidence required:** measurement 100k/250k/500k/1M dan production-copy rehearsal; final write-lock duration, per-table mutation/insert time, coverage/FK time, WAL bytes, checkpoint time, rollback time, commit-to-response gap, window slack; heapUsed/heapTotal/external/arrayBuffers/rss per phase; peak heap ratio 1M/500k dan boundedness analysis; disk/workspace/archive/WAL preflight; EXPLAIN/query-shape regression evidence.

**Rekomendasi desain (bukan keputusan owner):** baseline memory di atas; tidak ada production final-lock/window numeric default.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- Final write-lock threshold `________`; WAL/checkpoint/rollback threshold `________`; window slack `________`; memory/RSS ceiling bila berbeda `________`
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-07 secara tertulis. Paraf owner `________`; saksi `________`

---
## XG-08 — Inventory cost semantics lintas boundary

- Kelas: `OWNER`
- Blocking stage: `implementation`
- Sumber/mapping: boundary ODG-COST-01; baseline design

**Konteks:** baseline inventory pada `E0` harus tahu apakah moving-average cost adalah satu nilai company-wide yang di-decompose per lokasi, atau authority per lokasi. HEAD runtime kompatibel dengan company-wide + decomposition; per-location authority adalah semantic migration besar yang belum terimplementasi.

**Pilihan owner dan consequence exact:**

- [ ] **A — company-wide cost authority + per-location decomposition.** Consequence: baseline dan migration equations memakai satu company cost authority dengan kontribusi/decomposition lokasi; tidak membuka semantic migration tambahan.
- [ ] **B — per-location cost authority sebagai semantic migration eksplisit.** Consequence: write path, valuation, transfer, reversal, opname, reporting, migration equations, dan rehearsal harus diamendemen/diuji sebelum implementation production-shaped; lane terkait STOP sampai amendment ada.
- [ ] **C — tolak keduanya / minta desain baru.** Consequence: inventory baseline tidak dapat disegel; copy-forward dan production migration NO-GO.

**Consequence bila tidak dijawab:** STOP. Implementer tidak boleh memilih berdasarkan convenience; valuation/cost reports fail closed.

**Evidence required:** owner decision digest; semantic rule equation refs; fixture oracle untuk transfer/reversal/opname; bila B: amendment scope dan negative/positive test matrix; bila A: proof per-location decomposition konsisten dengan company authority.

**Rekomendasi desain (bukan keputusan owner):** desain menyatakan A technically compatible dengan HEAD; itu fakta desain, bukan pilihan owner.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-08 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-09 — Returnable-sale strategy lintas boundary

- Kelas: `OWNER`
- Blocking stage: `implementation`
- Sumber/mapping: boundary ODG-RET-01; copy-forward owner decision 7

**Konteks:** sale lama dapat masih valid untuk return setelah cutoff. Tanpa keputusan, return untuk sale pre-`E0` harus fail closed karena resolver/capsule/copy tidak tahu evidence mana yang authoritative.

**Pilihan owner dan consequence exact:**

- [ ] **A — `FEDERATED_OPERATIONAL_RESOLVER`.** Consequence: operational return boleh membaca archive projection read-only melalui resolver versioned; write-path capsule/authorization tetap exact; resolver wajib dibuktikan tidak diam-diam memakai hot-only data.
- [ ] **B — `SIGNED_RETURNABLE_CAPSULE`.** Consequence: return memakai capsule signed per sale; capsule harus berisi remaining qty/payment/journal/cost digest dan deterministic invalidation rule; mutasi archive tidak diperlukan.
- [ ] **C — `OWNER_MAX_RETURN_AGE`.** Consequence: owner menetapkan max return age dan effective date; sale di luar policy ditolak oleh enforcement/error contract; risiko bisnis/hukum menjadi owner decision tertulis.
- [ ] **D — `FULL_RETURNABLE_COPY`.** Consequence: semua returnable tail disalin; selector/count/byte inflation harus diukur dan owner menerima; desain menilai ini hampir selalu infeasible pada production scale dan bukan default.
- [ ] **E — tolak semua / NO-GO sementara.** Consequence: pre-`E0` returns fail closed; production migration NO-GO sampai strategi sah ada.

**Consequence bila tidak dijawab:** pre-`E0` returns fail closed dan production migration NO-GO.

**Evidence required:** untuk A: resolver version, read-only archive projection evidence, capsule/authorization write-path contract, negative proof hot-only mutation tidak terjadi. Untuk B: capsule schema version, per-sale remaining qty/payment/journal/cost digest, invalidation rule, artifact digest. Untuk C: policy content id, max age, effective date, owner digest, enforcement/error contract. Untuk D: selector digest, count/byte measurement, inflation proof, owner acceptance.

**Rekomendasi desain (bukan keputusan owner):** tidak ada default otomatis. `FULL_RETURNABLE_COPY` explicitly bukan default dan hampir selalu infeasible.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- Bila C: max return age `________`; effective date `________`
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-09 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-10 — Active opname yang melintasi cutoff

- Kelas: `OWNER`
- Blocking stage: `implementation`
- Sumber/mapping: boundary ODG-OPN-01; copy-forward owner decision 8

**Konteks:** opname aktif mempunyai count position pada domain movement highwater/ordinal `H0` yang tidak boleh direkonstruksi seolah-olah dari baseline `E0`. `H0` adalah movement highwater/ordinal domain opname — posisi dalam movement ordering pada saat count/session itu, **bukan waktu fisik** dan bukan freeze boundary `H`; cross-design memakai `H={H_T}` sebagai typed vector per table/domain, bukan scalar global. Owner harus memilih apakah opname ditutup sebelum freeze atau evidence delta/baseline khusus dibuat. Sampai amendment R4/state machine exact untuk opname lintas-cutoff merged, pilihan ini hanya disposition policy/evidence acceptance, bukan otorisasi implementasi state machine menurut interpretasi implementer.

**Pilihan owner dan consequence exact:**

- [ ] **A — close/cancel/reconcile semua active opname sebelum freeze.** Consequence: tidak ada active-opname tail; operational precondition harus dibuktikan sebelum boundary manifest signed.
- [ ] **B — signed per-session baseline pada `H0` plus delta/interim evidence.** Consequence: session boleh lintas boundary hanya dengan baseline per-session signed dan delta/interim evidence; implementasi/evidence tambahan wajib.
- [ ] **C — copy movement delta dan state yang dibutuhkan untuk rekonstruksi `H0`.** Consequence: copy volume bertambah; rekonstruksi harus oracle-tested; tidak boleh memakai baseline `E0` sebagai book qty pada `H0`.
- [ ] **D — quarantine migration/no-go.** Consequence: active opname menjadi blocker; production migration NO-GO sampai selesai/diputuskan ulang.

**Consequence bila tidak dijawab:** boundary manifest tidak boleh signed; active opname fail closed.

**Evidence required:** inventory active sessions dan disposition; closure/cancellation evidence atau signed session artifact; book-qty-at-`H0` equation; delta lineage; negative test bahwa baseline `E0` tidak dipakai untuk qty `H0`; witness/operator approval.

**Rekomendasi desain (bukan keputusan owner):** A adalah preferred operational precondition bila feasible; ini rekomendasi desain/operasional, bukan jawaban owner.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-10 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-11 — Cash session atomicity dan stale/open sessions

- Kelas: `OWNER`
- Blocking stage: `implementation`
- Sumber/mapping: boundary ODG-CASH-01; copy-forward owner decision 9

**Konteks:** cash session adalah grup atomic. Selector date-only partial invalid karena dapat memotong session dan merusak rekonsiliasi kas.

**Pilihan owner dan consequence exact:**

- [ ] **A — close/reconcile semua stale/open sessions sebelum freeze.** Consequence: tidak ada tail cash session; closure evidence wajib sebelum signing.
- [ ] **B — copy full atomic cash-session group.** Consequence: seluruh grup session disalin tanpa partial date selector; copy volume/lineage harus diukur dan diverifikasi.
- [ ] **C — session-grain signed baseline dengan decomposition per source type.** Consequence: detail operasional hilang sesuai batas artifact; owner harus menerima loss itu tertulis; baseline per session tetap signed.
- [ ] **D — quarantine migration/no-go.** Consequence: cash session tail menjadi blocker; production migration NO-GO.

**Consequence bila tidak dijawab:** boundary manifest tidak boleh signed; cash-session operations yang depend pada tail fail closed.

**Evidence required:** session inventory/age/status; chosen selector/session-grain artifact digest; decomposition cash/noncash/source-type bila C; reconciliation equation; negative test tidak ada partial date-only session copy; owner acceptance bila detail hilang.

**Rekomendasi desain (bukan keputusan owner):** A preferred bila feasible; C hanya dengan owner acceptance eksplisit atas kehilangan detail.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-11 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-12 — Fraud scan coverage dan archive tail

- Kelas: `OWNER`
- Blocking stage: `implementation`
- Sumber/mapping: boundary ODG-FRD-01; copy-forward owner decision 10

**Konteks:** fraud scan/checkpoint tidak boleh maju seolah tail arsip sudah diperiksa bila belum. `H` pada scan-to-`H` bukan scalar global; evidence harus menyatakan typed vector/checkpoint `{H_T}` atau coverage domain exact yang discan. Owner harus memilih scan final, quarantine tail, atau federated equivalence.

**Pilihan owner dan consequence exact:**

- [ ] **A — final complete scan-to-`H` sebelum seal plus copy unresolved findings/lineage.** Consequence: scan coverage paling kuat; freeze window dapat bertambah; unresolved findings tetap harus disalin/dipertahankan dengan lineage.
- [ ] **B — archive tail unscanned quarantined dengan owner acceptance tertulis plus post-cutover scan federation plan.** Consequence: operasi dapat lanjut hanya dengan quarantine eksplisit; laporan/scan yang menyentuh tail harus fail closed atau diberi status quarantine sampai scan federation selesai.
- [ ] **C — federated post-cutover scan equivalence sebagai mode utama.** Consequence: fixture equivalence proof wajib sebelum signing; bila proof gagal, mode ini tidak sah.
- [ ] **D — tolak semua / NO-GO.** Consequence: checkpoint tidak advance; production migration NO-GO.

**Consequence bila tidak dijawab:** checkpoint fraud tidak boleh advance; dependent scan/reporting fail closed.

**Evidence required:** scan coverage window/count/checkpoint digest; unresolved findings lineage; quarantine membership digest bila B; federated equivalence fixture/oracle proof bila C; owner acceptance untuk tail risk.

**Rekomendasi desain (bukan keputusan owner):** tidak ada default yang mengorbankan correctness; A paling sederhana secara evidence bila freeze budget memungkinkan.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-12 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-13 — Clearing unresolved tail

- Kelas: `OWNER`
- Blocking stage: `implementation`
- Sumber/mapping: boundary ODG-CLR-01

**Konteks:** unresolved clearing lots tidak boleh direduksi menjadi net saldo. Schema tidak membuktikan direct sale lineage, sehingga direct lineage tidak boleh diklaim.

**Pilihan owner dan consequence exact:**

- [ ] **A — settle/reconcile unresolved clearing tail sebelum freeze bila feasible.** Consequence: tail berkurang/ditutup; bukti settlement/reconciliation wajib sebelum signing.
- [ ] **B — signed unresolved-lot FIFO baseline.** Consequence: baseline correctness-compatible memakai lot FIFO signed; detail lot harus cukup untuk clearing setelah cutover.
- [ ] **C — copy additional settlement evidence rows untuk live/open lots sebagai supplement.** Consequence: copy volume naik; rows hanya supplement dan tidak menggantikan baseline.
- [ ] **D — owner exception/quarantine untuk lot anomalous.** Consequence: hanya lot yang owner tulis boleh exception/quarantine; dependent reports fail closed untuk lot itu.

**Consequence bila tidak dijawab:** unresolved clearing tail fail closed; boundary manifest tidak boleh signed.

**Evidence required:** unresolved lot inventory/count/age; signed FIFO baseline artifact/digest bila B; settlement evidence refs bila A/C; explicit exception list/digest bila D; negative proof net saldo alone tidak dipakai dan direct sale lineage tidak diklaim.

**Rekomendasi desain (bukan keputusan owner):** B adalah default correctness-compatible dalam desain; owner tetap harus memilih.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-13 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-14 — Auth sessions dan pairing codes copy disposition

- Kelas: `OWNER`
- Blocking stage: `implementation`
- Sumber/mapping: copy-forward owner decision 1; `NO_COPY_EPHEMERAL` classification

**Konteks:** active auth sessions dan pairing codes adalah secret-bearing/ephemeral operational state. Default desain adalah tidak copy dan memaksa re-auth/re-pairing setelah cutover.

**Pilihan owner dan consequence exact:**

- [ ] **A — tidak copy sessions/pairing codes; force re-auth/re-pairing.** Consequence: risiko transfer secret minimum; semua user/device harus login/pairing ulang; komunikasi operasional wajib.
- [ ] **B — copy sebagian/semua sessions atau pairing codes sebagai exception.** Consequence: continuity naik tetapi secret-bearing state ikut berpindah; memerlukan security design amendment, risk acceptance tertulis, dan exception manifest exact.
- [ ] **C — amendment custom per device/user/session class.** Consequence: matrix harus ditulis per class; apa pun yang tidak eksplisit tetap tidak copy; implementation tidak boleh menebak.

**Consequence bila tidak dijawab:** default aman desain tidak otomatis menjadi owner decision; planner harus fail closed/meminta keputusan sebelum copy plan production.

**Evidence required:** decision ref; classification matrix row; negative test tidak ada session/pairing copied bila A; exception manifest/security amendment bila B/C; rollout communication/reauth proof.

**Rekomendasi desain (bukan keputusan owner):** tidak copy/force re-auth adalah default desain.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-14 secara tertulis. Paraf owner `________`; saksi `________`

---
## XG-15 — Backup key epochs/config reuse versus rotation

- Kelas: `OWNER`
- Blocking stage: `implementation`
- Sumber/mapping: copy-forward owner decision 2

**Konteks:** backup key/config yang ada mungkin masih valid secara teknis, tetapi cutover adalah boundary operasional besar. Owner harus memutuskan apakah epoch/config lama dipakai ulang, dirotasi total, atau dicampur eksplisit.

**Pilihan owner dan consequence exact:**

- [ ] **A — rotate total post-cutover.** Consequence: chain backup baru dimulai dari genesis/epoch baru; key/custody rotation evidence wajib; archive backup lama tetap historical read-only.
- [ ] **B — reuse active/non-retired config/key epochs.** Consequence: continuity lebih sederhana tetapi boundary compromise/rotation tidak otomatis bersih; owner harus menandatangani reuse exact rows/config.
- [ ] **C — mixed explicit per key/config family.** Consequence: matrix family → reuse/rotate harus exact; apa pun yang tidak tertulis fail closed dan tidak boleh dipakai.

**Consequence bila tidak dijawab:** backup posture pasca-cutover tidak sah untuk production; backup/restore evidence tidak dapat diterima.

**Evidence required:** signed operator rows untuk `backup_key_epochs`/config yang relevan; custody attestation; rotation witness bila rotate; genesis/chain evidence baru; drill restore dengan key/config chosen.

**Rekomendasi desain (bukan keputusan owner):** tidak ada default desain; keputusan custody/rotasi adalah owner posture.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- Matrix reuse/rotate owner: `________________________________________________`
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-15 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-16 — Approved artifact root, path ceiling, filesystem behavior

- Kelas: `OWNER+OP-EVIDENCE`
- Blocking stage: `implementation`
- Sumber/mapping: copy-forward owner decision 3

**Konteks:** evidence/copy packages besar membutuhkan root path yang owner-approved. Di Windows full path harus diprobe end-to-end; desain memakai `<240` chars kecuali long-path mode terbukti end-to-end. Root pendek seperti `D:\ks-mig` adalah contoh mitigasi, bukan keputusan owner.

**Pilihan owner dan consequence exact:**

- [ ] **A — approve exact artifact roots dan path ceiling.** Consequence: planner/runbook boleh memakai root itu; preflight tetap wajib memprobe create/write/rename/delete serta deepest attachment path.
- [ ] **B — minta root/path policy berbeda.** Consequence: production-shaped run STOP sampai root baru tertulis dan probe pass.
- [ ] **C — tolak penyimpanan production copies pada mesin/media yang ditawarkan.** Consequence: rehearsal/cutover production-copy tidak dapat dilakukan; migration NO-GO sampai storage sah ada.

**Consequence bila tidak dijawab/evidence absent:** planner tidak punya root sah; run production-shaped STOP sebelum evidence pertama bila probe/path gagal.

**Evidence required:** exact roots per artifact family; canonical path inventory; worst-case full-path length; probe create/write/rename/delete; deepest attachment path; filesystem/ACL/encryption-at-rest behavior; operator witness.

**Rekomendasi desain (bukan keputusan owner):** pakai root pendek bila diperlukan; `<240` chars Windows kecuali long-path terbukti.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- Approved roots exact: `________________________________________________`
- Path ceiling owner: `________`
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-16 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-17 — Retention, encryption, destruction production copies/evidence

- Kelas: `OWNER+OP-EVIDENCE`
- Blocking stage: `implementation`
- Sumber/mapping: copy-forward owner decision 4; EM6 G-R3-D; legacy D6 bagian custody/cleanup

**Konteks:** rehearsal membutuhkan copy produksi nyata yang berisi data sensitif. Cross-design mengizinkan satu policy global atau policy per artifact family; walau satu global dipilih, family tetap harus dicatat terpisah.

**Pilihan owner dan consequence exact:**

- [ ] **A — satu global retention/encryption/destruction policy untuk semua production copies/evidence.** Consequence: satu rule berlaku, tetapi inventory tetap membedakan EM6 workspace/archive/sidecar, copy-forward workspace, fixture/copy DB, backup/export, dan logs/reports.
- [ ] **B — policy berbeda per artifact family.** Consequence: owner harus menulis matrix family → retention/encryption/destruction; lebih granular tetapi lebih kompleks diaudit.
- [ ] **C — tolak akses/copy produksi.** Consequence: production-copy rehearsal tidak dapat terjadi; XG-27 gagal dan production migration NO-GO.

**Consequence bila tidak dijawab/evidence absent:** copy produksi tidak boleh dibuat/dipakai; cleanup/destruction tidak sah; rehearsal tidak dapat diaccept.

**Evidence required:** inventory semua copy types; encryption-at-rest dan ACL owner; retention deadline; destruction method; secure-delete limitation pada SSD/COW filesystem; witness destruction; final disposition log.

**Rekomendasi desain (bukan keputusan owner):** tidak ada durasi default; desain hanya mensyaratkan plaintext tidak boleh dibiarkan tanpa policy.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- Matrix/ringkasan policy owner: `________________________________________________`
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-17 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-18 — Freeze/closeout budget, cutoff window, closure-inflation thresholds

- Kelas: `OWNER`
- Blocking stage: `rehearsal`
- Sumber/mapping: copy-forward owner decisions 5+11; legacy D2a/D2d

**Konteks:** 14 hari kalender adalah titik awal desain hot seed, bukan janji production. 30 hari hanya ceiling alternatif untuk diukur, bukan automatic. Open state/lineage closure tidak age-limited. Target tanggal produksi tidak sah sebelum rehearsal production-copy PASS.

**Pilihan owner dan consequence exact:**

- [ ] **A — `GO_14D` setelah measurement/rehearsal membuktikan closure 14 hari muat dalam budget owner.** Consequence: 14 hari boleh menjadi kandidat cutoff; final tanggal tetap menunggu XG-27/XG-28.
- [ ] **B — `RENEGOTIATE_WINDOW`.** Consequence: owner dan program harus memilih ulang cutoff/freeze budget berdasarkan evidence; tidak ada cutover sampai renegosiasi tertulis.
- [ ] **C — `FALLBACK_CHUNKED_FULL_MIGRATION`.** Consequence: archive-cutoff tidak dipakai sebagai jalur utama; program harus desain ulang chunked full migration; schedule dan evidence lama tidak otomatis berlaku.
- [ ] **D — `NO_GO`.** Consequence: migration production berhenti; data produksi tetap pada sistem lama; tidak ada cutover.

**Consequence bila tidak dijawab/evidence absent:** tidak ada cutoff/tanggal/freeze budget production; rehearsal tidak dapat dijadikan dasar cutover.

**Evidence required:** measurement production-copy untuk sales volume, movements, payment allocations, journal lines, attachments, audit events, open/partial receivables, clearing lots, open returns/refunds, open cash/opname sessions; 14-day dan up-to-30-day volumes; age histogram/closure tails; freeze duration, memory, disk, method/confidence; closure-inflation measurement digest.

**Rekomendasi desain (bukan keputusan owner):** mulai mengukur 14 hari; jangan otomatis memilih 30 hari. Tidak ada numeric closure-inflation default.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- Hot cutoff owner setelah evidence: `________` hari; target window/freeze budget `________________`; closure threshold exact `________________`
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-18 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-19 — Runtime ownership/remediation idempotency, rowid/highwater, first-write proof

- Kelas: `OWNER+IMPL-GATE`
- Blocking stage: `implementation`
- Sumber/mapping: copy-forward owner decision 6; federated OG-FB-02/06

**Konteks:** rowid/AUTOINCREMENT highwater, business unique keys, document numbering, global idempotency registry, dan movement ordinal allocator adalah risk tiers berbeda. Insert pertama pasca-cutover tidak boleh reuse archive IDs/keys/ordinals.

**Pilihan owner dan consequence exact:**

- [ ] **A — authorize remediation runtime service/allocator/idempotency sesuai design amendment.** Consequence: lane boleh membangun remediation dalam scope XG-01; production write tetap dilarang sampai first-write proof pass.
- [ ] **B — terima existing runtime service hanya bila proof cukup.** Consequence: tidak ada remediation baru, tetapi evidence harus membuktikan highwater/idempotency/allocator coverage; bila proof gagal, production write tetap STOP.
- [ ] **C — tolak remediation/evidence.** Consequence: first post-cutover write tidak boleh terjadi; production migration NO-GO.

**Consequence bila tidak dijawab/evidence absent:** write-path coverage tidak lengkap; first write post-cutover dilarang.

**Evidence required:** highwater manifest; global idempotency registry design/evidence; ordinal manifest `copyforward-movement-ordinal-manifest.v1` dengan highwater `N`; allocator first ordinal `N+1`; no reuse/gap/collision proof; write-path coverage matrix; concurrency/first-write test.

**Rekomendasi desain (bukan keputusan owner):** desain tidak menyatakan existing service cukup; itu harus dibuktikan.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-19 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-20 — Future/postdated/malformed business dates dan attachment access

- Kelas: `OWNER`
- Blocking stage: `implementation`
- Sumber/mapping: copy-forward owner decision 12; CF-TIME-1; federated consumption semantics

**Konteks:** CF-TIME-1: operational datetimes harus ISO-8601 dengan timezone; date-only dibandingkan sebagai calendar ordinals; malformed/missing-timezone/mixed grammar masuk `REJECT_QUARANTINED`. Future/postdated valid tidak dikoreksi, tetapi hanya dapat diterima bila semantics entity versioned mengizinkan. Attachment aktif yang menunjuk objek archive-only juga butuh strategi access.

**Pilihan owner dan consequence exact:**

- [ ] **A — terima postdated hanya untuk entity allowlist eksplisit; semua future lain quarantine.** Consequence: valid postdated pada allowlist menjadi `POSTDATED_ACCEPTED` sesuai semantics; entity lain fail/quarantine.
- [ ] **B — tidak terima future/postdated production sama sekali.** Consequence: semua future valid maupun malformed masuk quarantine/reject sesuai class; dapat memblokir data bisnis yang memang legal.
- [ ] **C — amendment custom per entity.** Consequence: matrix entity exact wajib; entity tidak tertulis fail closed.
- [ ] **D — untuk attachment archive-only, tarik target object sebagai `REFERENCE_COPY`.** Consequence: object tersedia read/copy reference; boundary manifest harus mencatat pilihan dan digest.
- [ ] **E — untuk attachment archive-only, jadikan operational resolver/federated evidence bridge hard dependency.** Consequence: GO bergantung pada resolver/bridge production-ready; bila belum ada, attachment access fail closed.
- [ ] **F — amendment custom attachment access.** Consequence: strategi harus exact; missing/ambiguous reference tetap fail closed.

Owner boleh memilih satu opsi temporal (A/B/C) dan satu opsi attachment (D/E/F).

**Consequence bila tidak dijawab/evidence absent:** malformed selalu quarantine; future/postdated dan archive-object attachment access yang ambiguous fail closed; production correctness tidak dapat dibuktikan.

**Evidence required:** temporal matrix version/digest; malformed/postdated counts; oracle fixtures ISO/date-only/mixed timezone/future; attachment inventory/resolution digest; negative tests missing/ambiguous reference fail closed; boundary manifest record.

**Rekomendasi desain (bukan keputusan owner):** malformed/missing timezone tidak pernah boleh diterima; tidak ada default untuk postdated/attachment strategy.

**Isian owner:** pilihan temporal `________`; pilihan attachment `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- Entity allowlist/matrix exact: `________________________________________________`
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-20 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-21 — Ratifikasi federated OD-1..OD-6/R3

- Kelas: `OWNER`
- Blocking stage: `implementation`
- Sumber/mapping: federated OG-FB-01; legacy D2b

**Konteks:** federated bridge menentukan bagaimana laporan menggabungkan archive immutable dan exact hot data tanpa raw SQL union. Isi ratification: historical as-of inventory/piutang final; timezone `Asia/Jakarta`; export authority generation-directory+registry; ownership physical/lineage untuk backdate/postdate; quarantine fail-universe conservative; projection CAS dua copy + restore/rebuild drill; retrospective economic state as known at query snapshot; application order physical/versioned per family; `E0:=T0econUtc`.

**Pilihan owner dan consequence exact:**

- [ ] **A — ratifikasi paket federated OD-1..OD-6/R3.** Consequence: WS-03e implementation boleh berjalan dalam scope XG-01; bridge production tetap butuh artifact/rehearsal evidence.
- [ ] **B — minta amendment semantic tertentu.** Consequence: WS-03e production-shaped implementation STOP pada bagian itu sampai amendment versioned; fixture contract harus diregenerasi bila semantic berubah.
- [ ] **C — tolak federated reporting.** Consequence: crossing reports tidak punya jalur correctness-approved; archive-cutoff tidak viable untuk production kecuali owner menandatangani outage amendment yang program default tolak.

**Consequence bila tidak dijawab:** semua WS-03e implementation terblokir; crossing report production fail closed.

**Evidence required:** owner decision refs, digest, chosen option, artifact refs, witness transcript id; semua masuk `ownerDecisionRefs[]` boundary manifest sebelum production signing.

**Rekomendasi desain (bukan keputusan owner):** program merekomendasikan federated reporting wajib sebelum cutover; outage crossing report bukan posture default.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan/amendment exact `________________________`.
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-21 secara tertulis. Paraf owner `________`; saksi `________`

---
## XG-22 — Authorization exact DB mutation/lineage migration

- Kelas: `OWNER+IMPL-GATE`
- Blocking stage: `implementation`
- Sumber/mapping: federated OG-FB-06

**Konteks:** exactly-once federation membutuhkan logical fact identity dan lineage, bukan timestamp atau physical location. Ini membutuhkan migration exact DB: `federation_mutation_ledger`, `federation_lineage`, `federation_audit_chain`, ordinal allocator, write-path coverage, append-only enforcement, dan backfill/copy lineage installation.

**Pilihan owner dan consequence exact:**

- [ ] **A — authorize exact DB mutation/lineage migration.** Consequence: implementation boleh menambah/migrasi struktur federation dalam scope XG-01; production use tetap menunggu evidence dan XG-27/XG-28.
- [ ] **B — izinkan fixture/oracle saja, tahan production migration.** Consequence: backend oracle dapat dibangun terhadap fixture, tetapi exact-leg production lineage dan runtime migration tetap blocked.
- [ ] **C — tolak migration.** Consequence: exact lineage/audit chain tidak ada; exactly-once federation dan production GO impossible.

**Consequence bila tidak dijawab/evidence absent:** exact-leg epoch, cursor/export consistency, `EXACT_NEW` lineage, audit chain, dan runtime implementation terblokir.

**Evidence required:** migration artifact; trigger/application coverage matrix; first-write proof; rollback/no-row proof; concurrency test; append-only enforcement proof.

**Rekomendasi desain (bukan keputusan owner):** tanpa migration ini federated exact correctness tidak dapat dicapai; desain tidak memilih authorization bagi owner.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-22 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-23 — CAS/backup operational acceptance

- Kelas: `OWNER+OP-EVIDENCE`
- Blocking stage: `rehearsal`
- Sumber/mapping: federated OG-FB-07

**Konteks:** projection CAS harus punya minimum dua independent verified copies. Satu copy adalah `DEGRADED` tetapi queryable dengan degraded provenance; zero copies fail closed. Verification dilakukan minimal tiap 24 jam atau restart. `restoreWindowMinutes` tidak punya design default; owner harus memilih angka.

**Pilihan owner dan consequence exact:**

- [ ] **A — terima policy dua copy/degraded/verification dan tetapkan `restoreWindowMinutes`.** Consequence: CAS dapat dievaluasi dalam rehearsal; production availability claim masih membutuhkan drill evidence.
- [ ] **B — amend quorum/policy/interval/window.** Consequence: angka/policy baru harus exact; manifest v-next dan drill diperbarui sebelum production claim.
- [ ] **C — tolak posture CAS/backup.** Consequence: projection availability tidak acceptable; production federation/bridge tidak GO.

**Consequence bila tidak dijawab/evidence absent:** production availability claim terblokir; fixture correctness implementation boleh lanjut tetapi production rehearsal/GO gagal.

**Evidence required:** replication quorum dua copy; degraded policy; verification interval ≤24h/restart atau amendment owner; owner-chosen numeric `restoreWindowMinutes`; drill artifact restore order, wall time, byte counts, verification depth, failure/repair matrix.

**Rekomendasi desain (bukan keputusan owner):** minimum dua copy dan verification ≤24h/restart adalah baseline desain; restore window sengaja tanpa default.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- `restoreWindowMinutes` owner: `________`; verification interval owner: `________`
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-23 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-24 — Product/UI provenance labels dan copy acceptance

- Kelas: `OWNER`
- Blocking stage: `GO`
- Sumber/mapping: federated OG-FB-08

**Konteks:** bila UI masuk scope, pengguna harus dapat membedakan data exact copy-forward, archive projection, crossing, degraded, quarantine, dan error/fail-closed. Gate ini hanya menahan UI release, bukan backend/oracle implementation.

**Pilihan owner dan consequence exact:**

- [ ] **A — terima copy/label yang diusulkan desain.** Consequence: UI dapat memakai copy itu, tetap dengan regression/accessibility evidence; bukan production GO.
- [ ] **B — amend copy/label.** Consequence: copy final owner harus ditulis exact; UI release menunggu update dan regression.
- [ ] **C — UI tidak masuk scope.** Consequence: gate ini tidak menahan backend; owner harus mencatat bahwa UI release tidak diratifikasi di packet ini.
- [ ] **D — tolak copy/label.** Consequence: UI release blocked.

**Consequence bila tidak dijawab/evidence absent:** UI release blocked bila UI masuk scope; backend/oracle tidak otomatis terblokir.

**Evidence required:** UI copy review; screenshot/snapshot regression; accessibility regression bila UI implementation in scope; copy untuk archive/exact/crossing/degraded/quarantine/error/empty states; disabled historical controls saat intermediate state.

**Rekomendasi desain (bukan keputusan owner):** label yang diusulkan desain meliputi “Exact — copy-forward dari arsip tersegel”.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; copy final/amendment `________________________`.
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-24 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-25 — Signing key custody, trusted fingerprint, witness transcript, rotation/compromise

- Kelas: `OP-EVIDENCE`
- Blocking stage: `cutover`
- Sumber/mapping: boundary trust bundle ABR2-09; legacy D1/D3

**Konteks:** production boundary manifest/artifact signing membutuhkan custody key yang dapat diaudit. Private key tidak pernah masuk artifact/log/repo. Trusted fingerprint harus ditangkap di luar artefak yang ditandatangani. Rotation/compromise memerlukan witness dan epoch monotonicity.

**Pilihan owner dan consequence exact:**

- [ ] **A — owner-controlled offline key custody + external fingerprint + witness.** Consequence: signing dapat dievaluasi bila trust bundle lengkap; owner/operator bertanggung jawab custody fisik.
- [ ] **B — external custody/anchoring/trust service.** Consequence: dependency eksternal harus didaftarkan; evidence custody/verification service wajib; tidak otomatis lebih aman.
- [ ] **C — custom/dual-control custody.** Consequence: prosedur exact, actor separation, compromise/rotation handling, dan witness wajib ditulis sebelum signing.
- [ ] **D — tolak semua custody posture.** Consequence: production signing/cutover STOP.

**Consequence bila tidak dijawab/evidence absent:** production seal/signing/crossing artifact tidak sah; cutover STOP.

**Evidence required:** custody catalog; key epoch metadata; fingerprint captured externally; witness transcript schema/id; verification report digest; rotation/compromise witness bila ada; negative proof private key tidak masuk artifact/log/repo.

**Rekomendasi desain/ops (bukan keputusan owner):** packet lama merekomendasikan offline USB owner-only untuk single store; ini non-binding dan harus owner putuskan.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; custody procedure exact `________________________`.
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-25 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-26 — Artifact upstream implementation-complete

- Kelas: `IMPL-GATE`
- Blocking stage: `implementation`
- Sumber/mapping: exact lane prompts `19-cutoff-security-implementation.md`, `19-federated-reporting-bridge.md`, `20-archive-boundary-baseline.md`, `21-copy-forward-engine.md`; cross-design matrix §3; OG-FB-03/04

**Konteks:** bridge/copy-forward tidak aman bila artifact upstream hilang atau tidak cocok. Fixture boleh dibangun lebih dulu dalam scope owner, tetapi fixture bukan production artifact dan tidak boleh dipakai untuk production signing.

**Pilihan owner dan consequence exact:**

- [ ] **A — ratifikasi artifact inventory implementation-complete berdasarkan evidence.** Consequence: dependent implementation/rehearsal boleh memakai artifact itu sesuai environment; production artifact tetap harus production-shaped dan witness-valid.
- [ ] **B — tolak inventory/minta perbaikan.** Consequence: dependent reports/copy verification fail closed sampai artifact lengkap/konsisten.
- [ ] **C — ratifikasi fixture-only progress.** Consequence: fixture development boleh dilanjutkan, tetapi production bridge/copy-forward/EM6 seal tetap blocked.

**Consequence bila tidak dijawab/evidence absent:** artifact yang hilang, schema/hash mismatch, unreconciled partition/lineage/ordinal, atau synthetic fixture yang dipresentasikan sebagai production membuat STOP/fail closed.

**Evidence required:** artifact producer/schema/hash binding minimum untuk boundary candidate/manifest, baseline artifact typed, membership oracle rows, selection matrix, row partition manifest, movement ordinal manifest, logical lineage companion, control export, dan EM6 evidence package; membership oracle meliputi manifest+rows canonical `copyforward-baseline-membership-oracle-manifest.v1` dan `copyforward-baseline-membership-oracle-rows.v1.jsonl` untuk kedua half sisi boundary sesuai canonical matrix; archive-only complement rows untuk exactly-once partition assignment; exported `_cf_session` control evidence final yang hash-bound ke finalization journal/manifest sesuai WS-03 §4 — live `_cf_session` row mutable dan bukan trust anchor; hash equality/row count reconciliation; negative mismatch/rename/missing-lineage tests. Bila artifact registry/cross-design amendment merged mewajibkan artifact families tambahan — misalnya WS-01 cost reconstruction proof, movement-ordering proof, resolver inventory, mutable matrix, key-highwater/idempotency registry, schema inventory, attachment manifest, finalization journal, scale profile, dependency graph, atau copy/closure plan — evidence untuk family itu juga wajib. Worksheet ini bukan artifact registry dan tidak menyatakan artifact tersebut sudah ada; closure XG-26 tidak boleh diklaim selama R4 artifact registry masih pending.

**Rekomendasi desain (bukan keputusan owner):** tidak ada partial artifact yang boleh dianggap production-complete.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; catatan `________________________`.
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-26 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-27 — WS-04 production-copy rehearsal lengkap

- Kelas: `PROD-GATE`
- Blocking stage: `rehearsal`
- Sumber/mapping: program R2; acceptance semua lane; legacy D2d precondition

**Konteks:** rehearsal harus memakai production copy nyata, bukan fixture kecil. Rehearsal membuktikan freeze, baseline/oracle, boundary payload, copy-forward, EM6/EM7 chain, bridge readiness, scale, memory, disk, crash, final-lock, report performance, rollback/restore, dan smoke post-migration.

**Pilihan owner dan consequence exact:**

- [ ] **A — terima rehearsal evidence sebagai PASS.** Consequence: program eligible meminta final owner GO/NO-GO pada XG-28; ini sendiri bukan GO.
- [ ] **B — tolak evidence/minta rerun.** Consequence: cutover tidak boleh dijadwalkan; gap yang owner tulis harus diperbaiki/diukur ulang.
- [ ] **C — terima sebagian dan nyatakan sisanya NO-GO.** Consequence: hanya bagian yang exact tertulis boleh dianggap pass; cutover tetap tidak boleh sampai semua precondition pass.
- [ ] **D — NO-GO.** Consequence: migration production berhenti/ditunda; tidak ada cutover.

**Consequence bila tidak dijawab/evidence absent:** XG-28 tidak boleh diisi GO; target kalender/cutover tidak sah.

**Evidence required:** production-copy provenance/custody; scale/counts; memory/disk/final-lock; crash/resume; EM6 streaming evidence; copy-forward partition/lineage/ordinal reconciliation; baseline/oracle; bridge reports; rollback/restore drill; smoke/regression; `npm run verify` pada frozen candidate; deviation log.

**Rekomendasi desain (bukan keputusan owner):** PASS rehearsal hanya membuka evaluasi final; tidak pernah otomatis menjadi production GO.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal `________`; evidence refs `________________________`; gap/deviation owner `________________________`.
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-27 secara tertulis. Paraf owner `________`; saksi `________`

---

## XG-28 — Production migration/cutover GO final

- Kelas: `PROD-GATE+OWNER`
- Blocking stage: `GO`
- Sumber/mapping: program R2; EM6 G-R3-F; final owner statement legacy D-series

**Konteks:** ini satu-satunya gate yang dapat memberi production migration GO. GO hanya boleh dipertimbangkan setelah semua XG relevan punya keputusan/evidence sah, rehearsal production-copy PASS, runbook final regenerated/validated, dan owner membaca consequence final.

**Pilihan owner dan consequence exact:**

- [ ] **A — GO production migration/cutover sesuai final runbook.** Consequence: operator boleh menjadwalkan/menjalankan cutover persis pada runbook final, freeze scope, waktu, witness, rollback/abort criteria, dan evidence capture yang disetujui. GO tidak membuka implementation baru dan tidak mengubah scope.
- [ ] **B — NO-GO / tunda.** Consequence: tidak ada production cutover; program tetap pada sistem lama dan lane hanya boleh bekerja dalam scope written unfreeze terpisah.
- [ ] **C — minta evidence/amendment tambahan.** Consequence: dianggap bukan GO; cutover tidak boleh dijadwalkan sampai owner kembali memilih A atau B secara tertulis.

**Consequence bila tidak dijawab/evidence absent:** production migration tetap NO-GO.

**Evidence required:** checklist final XG-01..XG-27; final runbook version/hash; rehearsal PASS; rollback/restore drill; writer-stop/custody/witness plan; abort/reschedule criteria; operator roster; final `npm run verify` pass pada frozen HEAD/candidate; owner signature dan witness.

**Rekomendasi desain (bukan keputusan owner):** tidak ada rekomendasi GO. Desain/program tidak boleh memutuskan production GO.

**Isian owner:** pilihan `________`; decision ref `________`; tanggal/jam `________`; final runbook hash/version `________________`; evidence refs `________________________`; catatan `________________________`.
- decisionClosureVersion: `xg-decision-closure-v1`
- decisionStatus: `UNDECIDED`
- chosenOptionId: `________`
- chosenOptionDigestSha256: `________`
- decisionRef: `________`
- decisionDigestSha256: `________`
- artifactRefs: `________________________`
- artifactDigestsSha256: `________________________`
- witnessTranscriptId: `________`
- ratifierName: `________`
- ratifiedAtUtc: `________`
- ratifiedTimezone: `________`
- decisionScope: `________`
- decisionExpiry: `________`
- decisionBinding: `________________________`
- evidenceEnvironment: `________`
- closureState: `________`
- closureEvidenceComplete: `________`
- blockingExceptions: `________`
- closedAtUtc: `________`
- [ ] Owner meratifikasi XG-28 secara tertulis sebagai keputusan final. Paraf owner `________`; saksi `________`

---

## Penutup worksheet

Tidak ada bagian worksheet ini yang terisi otomatis. Checkbox yang kosong berarti belum diratifikasi. Bila owner tidak memilih GO pada XG-28, production migration tetap **NO-GO** walau sebagian gate lain sudah hijau.
