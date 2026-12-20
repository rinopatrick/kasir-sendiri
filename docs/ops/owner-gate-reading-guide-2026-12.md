# Owner Gate Reading Guide — Ringkasan Per-Gate untuk Pengisian Worksheet — 2026-12

> **Dokumen ini adalah ALAT BACA, bukan decision surface.** Tidak ada bagian dokumen ini yang signable, tidak ada yang menjadi keputusan owner, dan tidak ada yang membuka freeze/implementation/rehearsal/cutover/GO. Satu-satunya surface yang sah adalah worksheet canonical `docs/reviews/owner-packet-r4-2026-12.md` (register `owner-decision-register-r1`). Bila ada perbedaan antara ringkasan ini dan worksheet, worksheet menang dan ringkasan ini salah.
>
> Isi ringkasan disarikan kata-per-kata dari worksheet R4 dan `docs/ops/owner-decision-packet-2026-12.md` pada `integrate/keeper` tip `11f9a60`. "Rekomendasi desain" di bawah adalah rekomendasi teknis non-binding dari dokumen desain — bukan jawaban owner.

## Cara pakai

1. Baca satu gate di sini untuk memahami pertanyaan bisnisnya.
2. Buka section gate yang sama di worksheet (`docs/reviews/owner-packet-r4-2026-12.md`).
3. Isi langsung di worksheet: pilihan exact, decision ref, tanggal, evidence refs, paraf, saksi bila diminta. Field closure v2 (`xg-decision-closure-v2`) diisi sesuai petunjuk bagian "Cara memakai worksheet" di file itu.
4. Bila evidence yang disyaratkan belum ada, tulis `BELUM ADA EVIDENCE` atau tunggu — jangan mengisi seolah evidence ada. Gate belum hijau tidak apa-apa; yang fatal adalah mengisi tanpa evidence.
5. Keputusan yang sudah ada sebagai precedent (ADR 0017/0019/0020) **tidak diputus ulang** — register sudah menandainya `APPROVED-PRECEDENT`.

## Peta gelombang keputusan

| Gelombang | Gates | Kenapa urutan ini |
|---|---|---|
| **1 — Dispatch** | XG-01, XG-02, XG-04 | Tanpa tiga ini tidak ada implementation sah sama sekali; semua lane STOP |
| **2 — Policy bisnis** | XG-08..XG-15, XG-16, XG-17, XG-19, XG-20, XG-21, XG-22 | Dibutuhkan sebelum lane implementation selesai; bisa diputuskan sekarang karena murni keputusan bisnis/authorization, tidak menunggu evidence baru |
| **3 — Otorisasi rehearsal** | XG-S04-OPEN/COPY-SCOPE/MIGRATION-MODE/CHAIN-SCOPE/CONTINUATION-SCOPE/ROSTER-ABORT, XG-ARCH-BUSINESS-ACCESS | Blocking stage rehearsal — tidak mendesak hari ini, tetapi aman diputuskan lebih awal karena tidak evidence-dependent |
| **JANGAN diisi dulu** | XG-03, XG-05, XG-06, XG-07, XG-18, XG-23, XG-24, XG-25, XG-26, XG-27, XG-28, EM7P-SUP-05, EM7P-SUP-06 | Semuanya menunggu evidence yang belum ada (hasil implementation, measurement, rehearsal, drill). Mengisinya sekarang berarti mengisi tanpa evidence |

Catatan EM7P-SUP: rows `EM7P-SUP-01/02/03/04/07A` berkelas `DESIGN-AUTHORITATIVE` — **bukan keputusan owner**; mereka memerlukan design amendment versioned dan tidak boleh dimintakan tanda tangan owner. `EM7P-SUP-07B` (retensi/privasi staging EM6) adalah keputusan owner yang sebaiknya diputuskan **bersamaan dengan XG-17** karena binding-nya ke matrix retensi XG-17.

---

# GELOMBANG 1 — Dispatch (putuskan pertama)

## XG-01 — Pembukaan freeze implementation per lane

**Bahasa sederhana:** kode production saat ini frozen total. Anda diminta membuka freeze *sempit* — lane per lane, dengan scope file/module tertulis — bukan membuka freeze umum. Izin satu lane tidak membuka lane lain. Urutan wajib: WS-01 mendahului WS-02.

| Opsi | Artinya | Consequence |
|---|---|---|
| **A** — buka freeze sempit untuk lane yang Anda tulis eksplisit | Hanya lane/scope tertulis boleh implementation serial | Bukan production GO, bukan izin fitur/refactor umum |
| **B** — tahan freeze | Tidak ada implementation sama sekali | Migration tetap NO-GO, tapi tidak ada risiko perubahan kode baru |
| **C** — ubah scope/urutan lewat amendment | Lane terdampak STOP sampai amendment versioned + unfreeze tertulis baru ada | — |

- **Bila tidak dijawab:** tidak ada implementation sah; dispatch lane manapun STOP.
- **Evidence wajib:** unfreeze tertulis per lane (lane, scope file/module, larangan out-of-scope, tanggal mulai/akhir, tanda tangan owner/saksi); sequencing WS-01 → WS-02; scope WS-03b/c/d/e; pernyataan implementation serial. Anda juga mencentang lane mana yang dibuka: WS-01 / WS-02 / WS-03b/c / WS-03d / WS-03e.
- **Rekomendasi desain:** unfreeze sempit, bukan freeze umum.

## XG-02 — WS-01 exact moving-average cost approval

**Bahasa sederhana:** bug cost lama bisa membuat satu barang "meracuni" penjualan exact berikutnya. WS-01 mengusulkan semua moving-average cost yang dihasilkan sistem memakai exact integer, tanpa `unit_cost_minor NULL` diam-diam, dan perbaikan historis lewat artifact hash-locked — bukan edit database diam-diam.

**Peringatan hard-blocker yang harus Anda ketahui saat memutuskan:** input-cost facts invalid dari `purchase`/positive `adjust` (dan rows downstream yang terblokir) **tidak eligible** untuk replay artifact itu. Rows `manual_owner_required`/`blocked_by_manual_input_cost` adalah fail-closed gap `WS01-MANUAL-INPUT-COST-GAP` sampai business-correction artifact/schema audited dan owner-certified ada. Artifact `movement_cost_owner_corrections` tidak boleh dipakai untuk mengarang input facts.

| Opsi | Artinya | Consequence |
|---|---|---|
| **A** — setujui policy exact cost + unfreeze sempit WS-01 + rehearsal/runbook diulang | WS-01 boleh dikerjakan sesuai XG-01 | Rehearsal lama invalid karena semantics berubah; bukan izin WS-02 |
| **B** — tolak policy/perbaikan WS-01 | WS-01 STOP | Cost self-poisoning tetap blocker; migration NO-GO |
| **C** — minta amendment policy | WS-01 STOP sampai amendment tertulis | Implementer tidak boleh memilih variant cost sendiri |

- **Bila tidak dijawab:** WS-01 tidak boleh mulai; WS-02 dan seluruh downstream migration terblokir.
- **Evidence wajib:** bukti `user_version` 25 (atau eskalasi); bukti EM-6/EM-7 production belum pernah sealed (atau incident-response decision); decision ref untuk exact-cost policy, scope system-derived owner-correction artifact, disposition fail-closed eksplisit `WS01-MANUAL-INPUT-COST-GAP`, dan pengulangan rehearsal/runbook.
- **Rekomendasi desain:** exact integer authority di semua mode transisional; floating compatibility REAL bukan sumber kebenaran.

## XG-04 — Ratifikasi EM6 R3 dan dispatch WS-02

**Bahasa sederhana:** EM6 (pipeline migrasi) harus berubah dari monolitik menjadi streaming/chunked/resumable — chain lama terbukti gagal deterministic bahkan pada skala fixture, sedangkan produksi toko ±2,9 juta sales. Digest report v1 tetap byte-exact. Renewal tidak mengubah hash awal.

| Opsi | Artinya | Consequence |
|---|---|---|
| **A** — ratifikasi EM6 R3 (renewal, fence/writer-stop boundary, sidecar/trust chain, WS-01 coupling) | WS-02 boleh dispatch dalam scope XG-01 setelah XG-03 terpenuhi | Bukan production GO |
| **B** — tolak EM6 R3 | WS-02 tidak dispatch | Migration NO-GO karena monolitik current tidak feasible |
| **C** — minta amendment EM6 | WS-02 STOP sampai amendment versioned | Digest v2 tidak boleh dipakai tanpa approval eksplisit |

- **Bila tidak dijawab:** dispatch WS-02 STOP.
- **Evidence wajib:** decision ref untuk initial scan-validation checksum semantics; persistent fence + operational writer-stop boundary; archive sidecar/trust-chain layout; WS-01 streaming coupling; pernyataan digest v1 byte-exact tetap atau amendment v2 terpisah.
- **Rekomendasi desain:** initial scan-validation model dan digest v1 byte-exact — demi compatibility evidence chain.

---

# GELOMBANG 2 — Policy bisnis (diputuskan sekarang, dipakai saat implementation)

## XG-08 — Inventory cost semantics lintas boundary

**Bahasa sederhana:** apakah moving-average cost itu satu nilai company-wide yang di-decompose per lokasi, atau authority terpisah per lokasi? Runtime sekarang kompatibel dengan company-wide; per-location adalah semantic migration besar yang belum terimplementasi.

| Opsi | Consequence |
|---|---|
| **A** — company-wide authority + per-location decomposition | Tidak membuka semantic migration tambahan |
| **B** — per-location authority sebagai semantic migration eksplisit | Write path, valuation, transfer, reversal, opname, reporting, migration equations, rehearsal semua harus diamendemen/diuji; lane terkait STOP sampai amendment ada |
| **C** — tolak keduanya/minta desain baru | Inventory baseline tidak dapat disegel; migration NO-GO |

- **Bila tidak dijawab:** STOP — implementer tidak boleh memilih berdasarkan convenience; valuation/cost reports fail closed.
- **Rekomendasi desain:** A technically compatible dengan HEAD (fakta desain, bukan pilihan).

## XG-09 — Returnable-sale strategy lintas boundary

**Bahasa sederhana:** sale lama (sebelum cutoff) bisa masih valid untuk retur setelah cutover. Bagaimana retur terhadap sale lama ditangani?

| Opsi | Artinya | Catatan |
|---|---|---|
| **A** — `FEDERATED_OPERATIONAL_RESOLVER` | Retur membaca archive projection read-only lewat resolver versioned | Resolver wajib dibuktikan tidak diam-diam memakai hot-only data |
| **B** — `SIGNED_RETURNABLE_CAPSULE` | Retur memakai capsule signed per sale (remaining qty/payment/journal/cost digest + invalidation rule) | Mutasi archive tidak diperlukan |
| **C** — `OWNER_MAX_RETURN_AGE` | Anda menetapkan umur retur maksimum + tanggal efektif; di luar itu retur ditolak | Risiko bisnis/hukum menjadi keputusan tertulis Anda; bila C: isi max age + effective date |
| **D** — `FULL_RETURNABLE_COPY` | Semua returnable tail disalin | Desain menilai ini **hampir selalu infeasible** pada production scale — explicitly bukan default |
| **E** — tolak semua/NO-GO sementara | Retur pre-cutoff fail closed | Migration NO-GO sampai strategi sah ada |

- **Bila tidak dijawab:** retur pre-cutoff fail closed dan migration NO-GO.
- **Rekomendasi desain:** tidak ada default otomatis.

## XG-10 — Active opname yang melintasi cutoff

**Bahasa sederhana:** kalau ada stock opname yang sedang berjalan saat freeze, posisi count-nya tidak bisa direkonstruksi dari baseline begitu saja. Pilihannya: tutup semua opname sebelum freeze, atau buat evidence khusus.

| Opsi | Consequence |
|---|---|
| **A** — close/cancel/reconcile semua active opname sebelum freeze | Tidak ada tail; precondition operasional harus dibuktikan sebelum boundary manifest signed |
| **B** — signed per-session baseline + delta/interim evidence | Session boleh lintas boundary; implementasi/evidence tambahan wajib |
| **C** — copy movement delta + state untuk rekonstruksi posisi count | Copy volume bertambah; rekonstruksi harus oracle-tested |
| **D** — quarantine migration/no-go | Active opname jadi blocker; migration NO-GO |

- **Bila tidak dijawab:** boundary manifest tidak boleh signed; active opname fail closed.
- **Rekomendasi desain:** A preferred bila feasible secara operasional.

## XG-11 — Cash session atomicity dan stale/open sessions

**Bahasa sederhana:** cash session adalah grup atomic — tidak boleh dipotong berdasarkan tanggal saja karena merusak rekonsiliasi kas. Session yang masih open/stale harus diputuskan nasibnya.

| Opsi | Consequence |
|---|---|
| **A** — close/reconcile semua stale/open sessions sebelum freeze | Tidak ada tail; closure evidence wajib sebelum signing |
| **B** — copy full atomic cash-session group | Seluruh grup disalin tanpa partial date selector; volume/lineage diverifikasi |
| **C** — session-grain signed baseline dengan decomposition per source type | Detail operasional hilang sesuai batas artifact — Anda harus menerima kehilangan itu **tertulis** |
| **D** — quarantine/no-go | Cash session tail jadi blocker; migration NO-GO |

- **Bila tidak dijawab:** boundary manifest tidak boleh signed.
- **Rekomendasi desain:** A preferred bila feasible; C hanya dengan acceptance eksplisit atas kehilangan detail.

## XG-12 — Fraud scan coverage dan archive tail

**Bahasa sederhana:** fraud checkpoint tidak boleh maju seolah tail arsip sudah diperiksa padahal belum. Pilihannya: scan final lengkap sebelum seal, karantina tail yang belum discan, atau federated post-cutover scan.

| Opsi | Consequence |
|---|---|
| **A** — final complete scan sebelum seal + copy unresolved findings/lineage | Coverage paling kuat; freeze window bisa bertambah |
| **B** — archive tail unscanned di-quarantine + acceptance tertulis + post-cutover scan federation plan | Operasi lanjut hanya dengan quarantine eksplisit; laporan yang menyentuh tail fail closed/berstatus quarantine |
| **C** — federated post-cutover scan equivalence sebagai mode utama | Fixture equivalence proof wajib sebelum signing; bila proof gagal mode ini tidak sah |
| **D** — tolak semua/NO-GO | Checkpoint tidak advance; migration NO-GO |

- **Bila tidak dijawab:** checkpoint fraud tidak boleh advance.
- **Rekomendasi desain:** tidak ada default yang mengorbankan correctness; A paling sederhana secara evidence bila freeze budget memungkinkan.

## XG-13 — Clearing unresolved tail

**Bahasa sederhana:** unresolved clearing lots tidak boleh direduksi jadi net saldo. Schema tidak membuktikan direct sale lineage — jadi lineage itu tidak boleh diklaim.

| Opsi | Consequence |
|---|---|
| **A** — settle/reconcile tail sebelum freeze bila feasible | Bukti settlement wajib sebelum signing |
| **B** — signed unresolved-lot FIFO baseline | Baseline correctness-compatible; detail lot cukup untuk clearing setelah cutover |
| **C** — copy additional settlement evidence rows sebagai supplement | Copy volume naik; rows hanya supplement, tidak menggantikan baseline |
| **D** — owner exception/quarantine untuk lot anomalous | Hanya lot yang Anda tulis boleh exception; dependent reports fail closed untuk lot itu |

- **Bila tidak dijawab:** unresolved clearing tail fail closed; boundary manifest tidak boleh signed.
- **Rekomendasi desain:** B adalah default correctness-compatible — Anda tetap harus memilih.

## XG-14 — Auth sessions dan pairing codes copy disposition

**Bahasa sederhana:** session login aktif dan pairing codes adalah state rahasia/sementara. Default desain: tidak copy — semua user/device login dan pairing ulang setelah cutover.

| Opsi | Consequence |
|---|---|
| **A** — tidak copy; force re-auth/re-pairing | Risiko transfer secret minimum; semua user/device harus login/pairing ulang; komunikasi operasional wajib |
| **B** — copy sebagian/semua sebagai exception | Continuity naik tapi secret ikut berpindah; wajib security design amendment + risk acceptance tertulis + exception manifest exact |
| **C** — amendment custom per device/user/session class | Matrix per class wajib; yang tidak eksplisit tetap tidak copy |

- **Bila tidak dijawab:** planner fail closed sebelum copy plan production (default aman desain **tidak otomatis** menjadi keputusan Anda).
- **Rekomendasi desain:** tidak copy/force re-auth.

## XG-15 — Backup key epochs/config reuse versus rotation

**Bahasa sederhana:** kunci/config backup yang ada secara teknis masih valid, tetapi cutover adalah boundary operasional besar. Pakai ulang, rotasi total, atau campur?

| Opsi | Consequence |
|---|---|
| **A** — rotate total post-cutover | Chain backup baru dari genesis/epoch baru; rotation evidence wajib; backup lama tetap historical read-only |
| **B** — reuse active/non-retired epochs | Continuity lebih sederhana tapi boundary compromise tidak otomatis bersih; Anda menandatangani reuse exact rows/config |
| **C** — mixed explicit per key/config family | Matrix family → reuse/rotate wajib exact; yang tidak tertulis fail closed; isi matrix di worksheet |

- **Bila tidak dijawab:** backup posture pasca-cutover tidak sah untuk production.
- **Rekomendasi desain:** tidak ada default — ini murni custody posture Anda.

## XG-16 — Approved artifact root, path ceiling, filesystem behavior

**Bahasa sederhana:** evidence/copy packages besar butuh root path yang Anda setujui (contoh mitigasi: root pendek seperti `D:\ks-mig`). Di Windows full path harus < 240 chars kecuali long-path mode terbukti end-to-end.

| Opsi | Consequence |
|---|---|
| **A** — approve exact artifact roots dan path ceiling | Planner/runbook boleh memakai root itu; preflight tetap memprobe create/write/rename/delete + deepest attachment path |
| **B** — minta root/path policy berbeda | Run production-shaped STOP sampai root baru tertulis dan probe pass |
| **C** — tolak penyimpanan production copies pada mesin/media yang ditawarkan | Rehearsal/cutover tidak dapat dilakukan; migration NO-GO sampai storage sah ada |

- **Bila tidak dijawab:** planner tidak punya root sah; run STOP sebelum evidence pertama.
- **Structured answers wajib:** lima axis (`rootLayout`, `volumePlacement`, `longPathPolicy`, `filesystemPolicy`, `casStoreShape`) — detail opsi pada artifact-CAS contract §3/§4. Isi juga approved roots exact dan path ceiling.
- **Rekomendasi desain:** root pendek bila perlu; `<240` chars Windows kecuali long-path terbukti.

## XG-17 — Retention, encryption, destruction production copies/evidence

**Bahasa sederhana:** rehearsal memakai copy produksi nyata berisi data sensitif. Berapa lama disimpan, dienkripsi bagaimana, dihancurkan bagaimana? Boleh satu policy global atau per artifact family.

| Opsi | Consequence |
|---|---|
| **A** — satu global policy untuk semua copies/evidence | Satu rule berlaku; inventory tetap membedakan EM6 workspace/archive/sidecar, copy-forward workspace, fixture/copy DB, backup/export, logs/reports |
| **B** — policy berbeda per artifact family | Matrix family → retention/encryption/destruction; lebih granular tapi lebih kompleks diaudit |
| **C** — tolak akses/copy produksi | Rehearsal tidak dapat terjadi; XG-27 gagal; migration NO-GO |

- **Bila tidak dijawab:** copy produksi tidak boleh dibuat/dipakai; cleanup/destruction tidak sah.
- **Structured answers wajib:** lima axis (`policyShape`, `retentionMatrix`, `encryptionDepth`, `destructionMethodMatrix`, `cleanupAuthority`) — detail pada artifact-CAS contract §10/§13. Perhatikan: secure-delete pada SSD/COW filesystem punya limitation yang harus Anda acknowledge; durasi yang bergantung ukuran data wajib measurement/justification ref.
- **Rekomendasi desain:** tidak ada durasi default; yang pasti plaintext tidak boleh dibiarkan tanpa policy.
- **Putuskan bersamaan:** `EM7P-SUP-07B` (retensi/privasi staging plaintext EM6) karena binding-nya ke matrix retensi ini.

## XG-19 — Runtime ownership/remediation idempotency, rowid/highwater, first-write proof

**Bahasa sederhana:** insert pertama pasca-cutover tidak boleh memakai ulang IDs/keys/ordinals arsip. Apakah remediation runtime service/allocator dibangun, atau service existing cukup?

| Opsi | Consequence |
|---|---|
| **A** — authorize remediation sesuai design amendment | Lane boleh membangun dalam scope XG-01; production write tetap dilarang sampai first-write proof pass |
| **B** — terima existing runtime service hanya bila proof cukup | Tidak ada remediation baru, tapi evidence harus membuktikan coverage; bila proof gagal production write tetap STOP |
| **C** — tolak remediation/evidence | First post-cutover write tidak boleh terjadi; migration NO-GO |

- **Bila tidak dijawab:** first write post-cutover dilarang.
- **Rekomendasi desain:** desain tidak menyatakan existing service cukup — itu harus dibuktikan.

## XG-20 — Future/postdated/malformed business dates dan attachment access

**Bahasa sederhana:** dua keputusan independen dalam satu gate. (1) Temporal: tanggal malformed/salah format selalu di-quarantine — tidak bisa ditawar. Tapi tanggal future/postdated yang *valid*: diterima untuk entity tertentu, ditolak semua, atau custom? (2) Attachment: attachment aktif yang menunjuk objek archive-only — tarik object-nya sebagai reference copy, atau jadikan resolver/federated bridge hard dependency?

| Axis | Opsi | Consequence |
|---|---|---|
| **Temporal** (pilih satu) | **A** — terima postdated hanya untuk entity allowlist eksplisit | Valid postdated pada allowlist diterima; entity lain fail/quarantine |
| | **B** — tidak terima future/postdated sama sekali | Semua future masuk quarantine/reject; bisa memblokir data bisnis yang legal |
| | **C** — amendment custom per entity | Matrix entity exact wajib; yang tidak tertulis fail closed |
| **Attachment** (pilih satu) | **D** — tarik target object sebagai `REFERENCE_COPY` | Object tersedia read/copy reference; boundary manifest mencatat pilihan + digest |
| | **E** — operational resolver/federated evidence bridge hard dependency | GO bergantung pada resolver/bridge production-ready; bila belum ada, attachment access fail closed |
| | **F** — amendment custom attachment access | Strategi harus exact; missing/ambiguous reference tetap fail closed |

- **Structured answers wajib:** dua axis terpisah (`xg20.temporalPolicy` + `xg20.attachmentAccess`) — bukan satu `chosenOptionId`, bukan encoding prose seperti `A+E`.
- **Rekomendasi desain:** malformed/missing timezone tidak pernah boleh diterima; tidak ada default untuk postdated/attachment.

## XG-21 — Ratifikasi federated FED-OD-1..FED-OD-6/R3

**Bahasa sederhana:** federated bridge menentukan bagaimana laporan menggabungkan arsip immutable dan data hot exact tanpa raw SQL union. Tanpa ini, laporan yang melintasi cutoff tidak punya jalur yang correctness-approved. Isinya mencakup sembilan semantic axis: historical as-of scope inventory/piutang, timezone `Asia/Jakarta`, export authority, ownership physical/lineage untuk backdate/postdate, quarantine fail-universe conservative, projection CAS dua copy + restore drill, retrospective economic state, application order physical/versioned, dan binding `E0:=T0econUtc`.

| Opsi | Consequence |
|---|---|
| **A** — ratifikasi paket federated | WS-03e implementation boleh berjalan dalam scope XG-01; bridge production tetap butuh artifact/rehearsal evidence |
| **B** — minta amendment semantic tertentu | WS-03e production-shaped STOP pada bagian itu sampai amendment versioned; fixture contract diregenerasi bila semantic berubah |
| **C** — tolak federated reporting | Crossing reports tidak punya jalur correctness-approved; archive-cutoff tidak viable untuk production |

- **Structured answers wajib:** sembilan axis terpisah (`xg21.historicalAsOfScope` … `xg21.e0Binding`), masing-masing `ACCEPT_R3` / `AMENDMENT_REQUIRED` / `REJECT`. `ACCEPT_R3` pada satu axis **tidak** mengisi axis lain.
- **Rekomendasi desain:** program merekomendasikan federated reporting wajib sebelum cutover; outage crossing report bukan posture default.

## XG-22 — Authorization exact DB mutation/lineage migration

**Bahasa sederhana:** exactly-once federation butuh logical fact identity dan lineage — ini memerlukan migrasi DB exact baru (`federation_mutation_ledger`, `federation_lineage`, `federation_audit_chain`, ordinal allocator, write-path coverage, append-only enforcement).

| Opsi | Consequence |
|---|---|
| **A** — authorize migration | Implementation boleh menambah struktur federation dalam scope XG-01; production use tetap menunggu evidence dan XG-27/XG-28 |
| **B** — izinkan fixture/oracle saja, tahan production migration | Backend oracle dapat dibangun terhadap fixture; exact-leg production tetap blocked |
| **C** — tolak migration | Exact lineage/audit chain tidak ada; exactly-once federation dan production GO impossible |

- **Bila tidak dijawab:** exact-leg epoch, cursor/export consistency, audit chain, dan runtime implementation terblokir.
- **Rekomendasi desain:** tanpa migration ini federated exact correctness tidak dapat dicapai.

---

# GELOMBANG 3 — Otorisasi rehearsal WS-04 (blocking stage rehearsal; aman diputuskan lebih awal)

Enam rows XG-S04 plus satu archive access. Semuanya kelas `OWNER-BUSINESS`, semuanya fail-closed bila tidak dijawab, dan tidak ada yang punya default desain — pilihan harus owner-written dan content-bound. Rows ini berbeda dari unfreeze implementation XG-01 dan dari final rehearsal acceptance XG-27.

## XG-S04-OPEN — Authorization membuka WS-04 production-copy rehearsal

WS-04 memakai copy produksi nyata dan berisiko tinggi. **A** buka untuk scope/run tertulis (copy boleh dipersiapkan hanya setelah semua precondition WS-00/WS-04 pass; bukan production GO) / **B** tahan (tidak ada rehearsal; migration NO-GO karena XG-27 tidak dapat lengkap) / **C** amendment scope/precondition. Evidence wajib: written opening decision, exact run/rehearsal id, sequencing terhadap WS-01/WS-02/WS-03b/c/d/e/WS-05, tanda tangan/saksi, PCG operational refs.

## XG-S04-COPY-SCOPE — Scope copy production

External attachment bytes punya protected-portability gap pada HEAD. **A** `database-only` (external bytes tidak masuk rehearsal; attachment behavior tidak dapat diklaim production-complete) / **B** `database+external-bytes` (hanya boleh lanjut bila protected portable path/manifest/freeze evidence sah; copy manual `.artifacts` **dilarang**) / **C** amendment/custom.

## XG-S04-MIGRATION-MODE — Migration mode explicit

**A** `copyforward_archive_cutoff` (satu-satunya mode yang kontrak WS-04 current cakup) / **B** `full_migration_fallback` — perhatian: rehearsal **STOP** sampai amendment WS-04 versioned menutup artifact/invariant/evidence fallback; memilih B **bukan** izin menjalankan fallback current / **C** amendment mode lain.

## XG-S04-CHAIN-SCOPE — Chain scope migration

Chain apa yang dibuktikan pada copy — equivalence tidak boleh dinyatakan agent. **A** full EM7–EM10 chain pada copy / **B** selection-aware equivalent frozen sebelum run (equivalence artifact harus memetakan exact ke program R2; bagian yang tidak dibuktikan tetap gap) / **C** amendment.

## XG-S04-CONTINUATION-SCOPE — Exact-genesis/first-write proof scope

**A** include exact-genesis/first-write proof (controlled drill wajib environment/dataClass/artifactPurpose exact dan tidak mengklaim pure production-copy) / **B** exclude (operational continuation tetap evidence gap — production GO tidak boleh menganggap XG-19/XG-22 tervalidasi end-to-end) / **C** amendment.

## XG-S04-ROSTER-ABORT — Witness/operator roster dan no-GO/abort authority

**A** approve roster + abort/no-GO authority tertulis (hanya orang/role itu boleh operate/witness/abort) / **B** tolak (WS-04 tidak boleh mulai) / **C** amendment. Evidence wajib: named roster, role separation, witness assignments, incident contacts, abort criteria/authority, signatures.

## XG-ARCH-BUSINESS-ACCESS — Archive business access policy

Siapa boleh query archive post-cutover, latency yang dapat diterima, operational retention, restore drill cadence — **berbeda** dari migration evidence retention XG-17/XG-23. **A** approve matrix setelah evidence rehearsal/measurement / **B** restrict seminimal mungkin (beberapa laporan bisnis mungkin tidak tersedia; crossing/federated evidence tetap jujur fail-closed) / **C** amendment custom. Catatan: opsi A secara eksplisit menunggu evidence rehearsal — bila memilih A sekarang, matrix final tetap hanya sah setelah measurement.

---

# Gates yang JANGAN diisi dulu — menunggu evidence

| Gate | Menunggu apa |
|---|---|
| XG-03 | Independent technical verdict atas streaming/count/hash/accessor contract WS-01 (implementation selesai) |
| XG-05 | Writer-stop/deployment-controller evidence dari implementation EM6 |
| XG-06 | EM6 retention evidence package — sebagian policy bisa dipikirkan bersama XG-17, tapi gate-nya implementation-blocking dengan evidence |
| XG-07 | Measurement 100k–1M + production-copy rehearsal untuk numeric thresholds final |
| XG-18 | Hasil rehearsal untuk freeze/closeout budget dan closure-inflation thresholds |
| XG-23 | CAS/backup replication quorum + drill evidence |
| XG-24 | Produk/UI provenance — GO stage |
| XG-25 | Signing key custody executable evidence (LANE25-R2-B10 masih honestly blocked) |
| XG-26 | Artifact upstream evidence acceptance — implementation evidence |
| XG-27 | WS-04 rehearsal lengkap PASS |
| XG-28 | **Final GO/NO-GO** — hanya setelah semua rows applicable register terpenuhi + rehearsal PASS + runbook final regenerated |
| EM7P-SUP-05 | Direct in-place fallback — owner risk acceptance, tapi setelah WS-04 mode/chain evidence |
| EM7P-SUP-06 | Downtime/multi-window policy — setelah rehearsal measurement |

---

# Hal-hal yang harus Anda ketahui sebelum mulai mengisi

1. **`docs/ops/production-readiness-final-report-2026-12.md` adalah VOID-FOR-MIGRATION.** Jangan pernah menandatangani apa pun dari surface OP-D1–OP-D6 pada dokumen itu — semuanya sudah VOID di register. Residue non-migration yang sah hanya `OPR-D4-WHATSAPP`, `OPR-D5-POS-DRAFT`, `OPR-D6-USB-ROUTINE` dan itu operasional toko biasa, bukan migration.
2. **Tidak ada yang terisi otomatis.** Checkbox kosong berarti belum diratifikasi. Bila Anda tidak memilih GO pada XG-28, production migration tetap NO-GO walau semua gate lain hijau.
3. **Kontrak conveyor yang baru converged** (artifact registry R4, WS-04 contract, trust-CAS seam — ketiganya READY-INTEGRATE pada `integrate/keeper` tip `11f9a60`) adalah contract candidates machine-exact. Ratifikasi Anda atas mereka terjadi *melalui* gate-gate di atas: evidence refs worksheet menunjuk contract version/digest exact. Rows registry tetap conditional-deferred sampai keputusan owner ada — validator Lane 28 masa depan wajib memperlakukan kontrak itu sebagai schema detail candidate yang diratifikasi, bukan prose.
4. **Urutan pengisian yang disarankan:** XG-01 + XG-02 + XG-04 dulu dalam satu sesi (mereka satu paket dispatch). Kemudian gelombang 2 bisa diisi per tema dalam beberapa sesi — tidak harus sekaligus. Gelombang 3 kapan pun sebelum rehearsal.
5. **Setiap keputusan** wajib punya decision reference, tanggal, pilihan exact, evidence refs, paraf, dan saksi bila gate memintanya. Saksi/witness untuk gates rehearsal nanti mengacu roster XG-S04-ROSTER-ABORT.
