# Operator Documentation Hub

**Status:** indeks dokumentasi operator; dibuat pada baseline `caeba6041f1636e9d79ea11df66ec547c31d3d7f` (`2026-12-16`).
**Batas peran:** hub ini hanya peta baca. Ia **bukan** otorisasi migration, restore, cutover, aktivasi production, atau pengganti keputusan owner; status gate dan hash validitas selalu mengikuti dokumen operasional yang dirujuk.

Hub ini merangkum runbook yang harus dipakai owner/operator untuk migration exact-money, fraud, piutang, backup, custody key, owner execution playbook, minute-by-minute migration window, post-migration sequencing, dan owner decision packet. Untuk migration exact-money, baca dulu scaling blocker: runbook minute-by-minute/operator monolitik sekarang `superseded / pending-r2-program`; yang reusable adalah kontrol custody, backup, drill, invariant, dan evidence. Dokumen teknis/design dicantumkan hanya bila diperlukan untuk memahami mengapa suatu gate ada, bukan sebagai prosedur harian owner.

Hub ini tidak menduplikat index review/audit yang sudah ada. `docs/reviews/README.md` tetap menjadi lifecycle map adversarial review, sedangkan `docs/reviews/ops-readiness-reconciliation-2026-12.md` adalah evidence reconciliation readiness backup/restore; keduanya dirujuk sebagai konteks keputusan, bukan diubah menjadi prosedur operator.

## Aturan pakai cepat

1. **Mulai dari dokumen yang sesuai peran dan fase.** Jangan membaca runbook migration sebagai panduan harian POS, dan jangan membaca panduan harian sebagai izin migration.
2. **Satu `FAIL` berarti STOP.** Semua runbook operasional memakai prinsip fail-closed: jangan patch evidence, edit database, copy database manual, atau melanjutkan window hanya karena sebagian langkah sudah PASS.
3. **Hash/validitas internal menang.** Bila dokumen menyebut frozen HEAD, implementation baseline, atau rentang validitas, syarat itu harus dicek sebelum prosedur dijalankan.
4. **Owner decision tidak boleh digantikan agent/operator.** Dokumen dapat memberi rekomendasi, tetapi keputusan yang dimiliki owner harus tertulis dan final sebelum gate terkait dianggap siap.

## Owner-facing document lifecycle index R1

Gunakan tabel ini untuk menjawab: **form mana yang sah untuk keputusan X hari ini?** Status lifecycle adalah machine-auditable governance label, bukan klaim evidence/readiness.

| Dokumen | lifecycle exact | Yang boleh ditandatangani/dipakai hari ini |
|---|---|---|
| `docs/reviews/owner-packet-r4-2026-12.md` | `LIVE-CANONICAL` | satu-satunya migration owner worksheet/register canonical; semua field tetap kosong sampai owner mengisi; bukan implementation-ready/prod GO |
| `docs/ops/owner-decision-packet-2026-12.md` | `LIVE-CANONICAL-EXPLAINER` | penjelasan/routing; tidak ditandatangani sebagai decision log |
| `docs/ops/owner-decision-worksheet-2026-12.md` | `VOID-FOR-MIGRATION` + `LIVE-OPERATIONAL-NONMIGRATION` terbatas | hanya residue `OPR-D4-WHATSAPP`, `OPR-D5-POS-DRAFT`, `OPR-D6-USB-ROUTINE`; migration OP-D1..OP-D6 non-executable |
| `docs/ops/owner-execution-playbook.md` | `LIVE-OPERATIONAL-NONMIGRATION` + `SUPERSEDED` untuk migration monolitik | custody/drill/operational guidance; annex migration VOID |
| `docs/ops/production-copy-governance-2026-12.md` | `LIVE-OPERATIONAL-SUBORDINATE` | PCG operational forms hanya dengan per-binding parent decision digest matrix valid; bukan policy authority independen |
| `docs/ops/backup-operations-runbook.md` | `LIVE-OPERATIONAL-NONMIGRATION` | backup/verify/USB/restore drill harian; bukan migration approval |
| `docs/ops/exact-money-production-migration-runbook.md` | `HISTORICAL-EVIDENCE` + `SUPERSEDED` untuk production monolitik | audit/desain pengganti saja; tidak executable untuk production |
| `docs/ops/migration-window-minute-by-minute.md` | `SUPERSEDED` + `HISTORICAL-EVIDENCE` | template historis; tidak executable untuk window nyata |
| `docs/ops/production-readiness-final-report-2026-12.md` | `POINT-IN-TIME` + harus diperlakukan `VOID-FOR-MIGRATION` sampai upstream banner amendment | **blocked dependency:** file di luar lane ini belum diamendemen; jangan menandatangani OP-D1–OP-D6/cutoff 6/13/24 bulan dari surface itu |
| `docs/ops/pre-migration-program-r2-2026-12.md` | `LIVE-PROGRAM-NONOWNERFORM` | program/routing evidence; bukan signature form |
| `docs/ops/production-copy-owner-checklist-2026-12.md` | `LIVE-OPERATIONAL-SUBORDINATE` tetapi sync dependency | subordinate ke production-copy governance/register; bila belum sinkron, register menang |

### Decision-level canonical form index R1

Index ini menjawab form sah per decision ID. Ia bukan klaim decision/evidence sudah ada; CP-12 tetap blocked sampai upstream artifact/input-cost gap diselesaikan.

| decisionId exact | form/canonical home sah | status |
|---|---|---|
| `XG-01` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-01` | live canonical; kosong |
| `XG-02` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-02` | live canonical; kosong |
| `XG-03` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-03` | live canonical; kosong |
| `XG-04` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-04` | live canonical; kosong |
| `XG-05` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-05` | live canonical; kosong |
| `XG-06` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-06` | live canonical; kosong |
| `XG-07` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-07` | live canonical; kosong |
| `XG-08` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-08` | live canonical; kosong |
| `XG-09` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-09` | live canonical; kosong |
| `XG-10` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-10` | live canonical; kosong |
| `XG-11` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-11` | live canonical; kosong |
| `XG-12` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-12` | live canonical; kosong |
| `XG-13` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-13` | live canonical; kosong |
| `XG-14` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-14` | live canonical; kosong |
| `XG-15` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-15` | live canonical; kosong |
| `XG-16` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-16` | live canonical; kosong |
| `XG-17` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-17` | live canonical; kosong |
| `XG-18` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-18` | live canonical; kosong |
| `XG-19` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-19` | live canonical; kosong |
| `XG-20` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-20` | live canonical; kosong |
| `XG-21` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-21` | live canonical; kosong |
| `XG-22` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-22` | live canonical; kosong |
| `XG-23` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-23` | live canonical; kosong |
| `XG-24` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-24` | live canonical; kosong |
| `XG-25` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-25` | live canonical; kosong |
| `XG-26` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-26` | live canonical; kosong |
| `XG-27` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-27` | live canonical; kosong |
| `XG-28` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-28` | live canonical; kosong |
| `XG-S04-OPEN` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-S04-OPEN` | live canonical; kosong |
| `XG-S04-COPY-SCOPE` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-S04-COPY-SCOPE` | live canonical; kosong |
| `XG-S04-MIGRATION-MODE` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-S04-MIGRATION-MODE` | live canonical; kosong |
| `XG-S04-CHAIN-SCOPE` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-S04-CHAIN-SCOPE` | live canonical; kosong |
| `XG-S04-CONTINUATION-SCOPE` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-S04-CONTINUATION-SCOPE` | live canonical; kosong |
| `XG-S04-ROSTER-ABORT` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-S04-ROSTER-ABORT` | live canonical; kosong |
| `XG-ARCH-BUSINESS-ACCESS` | `docs/reviews/owner-packet-r4-2026-12.md` section `XG-ARCH-BUSINESS-ACCESS` | live canonical; kosong |
| `EM7P-SUP-01` | `owner-decision-register-r1` row `EM7P-SUP-01` + amendment/closure refs | structure only; amendment/undecided |
| `EM7P-SUP-02` | `owner-decision-register-r1` row `EM7P-SUP-02` + amendment/closure refs | structure only; amendment/undecided |
| `EM7P-SUP-03` | `owner-decision-register-r1` row `EM7P-SUP-03` + amendment/closure refs | structure only; amendment/undecided |
| `EM7P-SUP-04` | `owner-decision-register-r1` row `EM7P-SUP-04` + amendment/closure refs | structure only; amendment/undecided |
| `EM7P-SUP-05` | `owner-decision-register-r1` row `EM7P-SUP-05` + amendment/closure refs | structure only; amendment/undecided |
| `EM7P-SUP-06` | `owner-decision-register-r1` row `EM7P-SUP-06` + amendment/closure refs | structure only; amendment/undecided |
| `EM7P-SUP-07A` | `owner-decision-register-r1` row `EM7P-SUP-07A` + amendment/closure refs | structure only; amendment/undecided |
| `EM7P-SUP-07B` | `owner-decision-register-r1` row `EM7P-SUP-07B` + amendment/closure refs | structure only; amendment/undecided |
| `PCG-G0-01` | Form PCG-00-A per-binding matrix dalam `production-copy-governance-2026-12.md` | subordinate; parent digest wajib |
| `PCG-G0-02` | Form PCG-00-A per-binding matrix dalam `production-copy-governance-2026-12.md` | subordinate; parent digest wajib |
| `PCG-G0-03` | Form PCG-00-A per-binding matrix dalam `production-copy-governance-2026-12.md` | subordinate; parent digest wajib |
| `PCG-G0-04` | Form PCG-00-A per-binding matrix dalam `production-copy-governance-2026-12.md` | subordinate; parent digest wajib |
| `PCG-G0-05` | Form PCG-00-A per-binding matrix dalam `production-copy-governance-2026-12.md` | subordinate; parent digest wajib |
| `PCG-G0-06` | Form PCG-00-A per-binding matrix dalam `production-copy-governance-2026-12.md` | subordinate; parent digest wajib |
| `PCG-G0-07` | Form PCG-00-A per-binding matrix dalam `production-copy-governance-2026-12.md` | subordinate; parent digest wajib |
| `PCG-G0-08` | Form PCG-00-A per-binding matrix dalam `production-copy-governance-2026-12.md` | subordinate; parent digest wajib |
| `PCG-G0-09` | Form PCG-00-A per-binding matrix dalam `production-copy-governance-2026-12.md` | subordinate; parent digest wajib |
| `PCG-G0-10` | Form PCG-00-A per-binding matrix dalam `production-copy-governance-2026-12.md` | subordinate; parent digest wajib |
| `PCG-G0-11` | Form PCG-00-A per-binding matrix dalam `production-copy-governance-2026-12.md` | subordinate; parent digest wajib |
| `PCG-G0-12` | Form PCG-00-A per-binding matrix dalam `production-copy-governance-2026-12.md` | subordinate; parent digest wajib |
| `PCG-RULE-AI-DATA-HANDLING` | register row `PCG-RULE-AI-DATA-HANDLING` + PCG exact section | non-decision governance/amendment rule |
| `PCG-RULE-DEVIATION-AMENDMENT` | register row `PCG-RULE-DEVIATION-AMENDMENT` + PCG exact section | non-decision governance/amendment rule |
| `OPR-D4-WHATSAPP` | legacy worksheet residue section `OPR-D4-WHATSAPP` | non-migration operational only |
| `OPR-D5-POS-DRAFT` | legacy worksheet residue section `OPR-D5-POS-DRAFT` | non-migration operational only |
| `OPR-D6-USB-ROUTINE` | legacy worksheet residue section `OPR-D6-USB-ROUTINE` | non-migration operational only |
| `OP-D1` | legacy worksheet historical section `OP-D1` | VOID — jangan diisi |
| `OP-D2` | legacy worksheet historical section `OP-D2` | VOID — jangan diisi |
| `OP-D2a` | legacy worksheet historical section `OP-D2a` | VOID — jangan diisi |
| `OP-D2b` | legacy worksheet historical section `OP-D2b` | VOID — jangan diisi |
| `OP-D2c` | legacy worksheet historical section `OP-D2c` | VOID — jangan diisi |
| `OP-D2d` | legacy worksheet historical section `OP-D2d` | VOID — jangan diisi |
| `OP-D3` | legacy worksheet historical section `OP-D3` | VOID — jangan diisi |
| `OP-D6-MIGRATION` | `docs/ops/owner-decision-worksheet-2026-12.md` section `OP-D6` | VOID — jangan diisi |
| `EMX-D1` | ADR source document + register row `EMX-D1` | approved precedent, bukan re-vote |
| `EMX-D2` | ADR source document + register row `EMX-D2` | approved precedent, bukan re-vote |
| `EMX-D3` | ADR source document + register row `EMX-D3` | approved precedent, bukan re-vote |
| `EMX-D4` | ADR source document + register row `EMX-D4` | approved precedent, bukan re-vote |
| `EMX-D5` | ADR source document + register row `EMX-D5` | approved precedent, bukan re-vote |
| `EMX-D6` | ADR source document + register row `EMX-D6` | approved precedent, bukan re-vote |
| `EMX-D7` | ADR source document + register row `EMX-D7` | approved precedent, bukan re-vote |
| `EMX-D8` | ADR source document + register row `EMX-D8` | approved precedent, bukan re-vote |
| `EMX-LOCK-001` | ADR source document + register row `EMX-LOCK-001` | approved precedent, bukan re-vote |
| `BR-G18` | ADR source document + register row `BR-G18` | approved precedent, bukan re-vote |
| `BR-G16` | ADR source document + register row `BR-G16` | approved precedent, bukan re-vote |
| `AF-G7` | ADR source document + register row `AF-G7` | approved precedent, bukan re-vote |
| `BR-G5` | ADR source document + register row `BR-G5` | approved precedent, bukan re-vote |
| `BR-G4` | ADR source document + register row `BR-G4` | approved precedent, bukan re-vote |
| `BR-G1` | ADR source document + register row `BR-G1` | approved precedent, bukan re-vote |
| `BR-G2` | ADR source document + register row `BR-G2` | approved precedent, bukan re-vote |
| `BR-G8` | ADR source document + register row `BR-G8` | approved precedent, bukan re-vote |
| `BR-G6` | ADR source document + register row `BR-G6` | approved precedent, bukan re-vote |
| `BR-G13A` | ADR source document + register row `BR-G13A` | approved precedent, bukan re-vote |
| `ATT-G8` | ADR source document + register row `ATT-G8` | approved precedent, bukan re-vote |
| `BR-G13B` | ADR source document + register row `BR-G13B` | approved precedent, bukan re-vote |
| `X-AF-G6` | ADR source document + register row `X-AF-G6` | approved precedent, bukan re-vote |
| `X-RR-G13` | ADR source document + register row `X-RR-G13` | approved precedent, bukan re-vote |
| `BR-NG1` | ADR source document + register row `BR-NG1` | approved precedent, bukan re-vote |
| `WS01-MANUAL-INPUT-COST-GAP` | register row fail-closed | blocked; tidak ada form owner sah untuk mengarang input-cost facts |

Bila dokumen tidak ada pada index ini atau statusnya tidak jelas, perlakukan sebagai non-authoritative untuk owner decision dan eskalasi sebelum mengisi/menandatangani apa pun.

## Indeks runbook inti

### 1. [Owner Decision Packet — Migrasi Produksi Exact-Money — 2026-12](owner-decision-packet-2026-12.md)

**Ringkasan:** Packet ini adalah penjelas canonical owner-gate index **XG-01..XG-28** untuk program migration R4. Worksheet isian owner yang sah adalah [`docs/reviews/owner-packet-r4-2026-12.md`](../reviews/owner-packet-r4-2026-12.md). Legacy OP-D1–OP-D6 bukan satu formulir migration aktif: bagian migration dipetakan ke XG, sedangkan residue non-migration seperti OPR-D4-WHATSAPP, OPR-D5-POS-DRAFT, dan kontrol OPR-D6-USB-ROUTINE tetap hanya keputusan operasional non-migration.
**Kapan dibaca:** pertama kali saat owner mempertimbangkan migration production, lagi sebelum maintenance window/cutover apa pun dijadwalkan, dan setiap kali dokumen lama menyebut packet OP-D1–OP-D6 agar pembaca memakai routing dua-layer yang benar.
**Siapa yang membaca:** owner wajib; operator/teknisi membaca agar tidak melampaui keputusan owner.

### 2. [Runbook: Backup key custody](../runbooks/backup-key-custody.md)

**Ringkasan:** Runbook ini adalah prosedur custody untuk backup recovery key RSA dan evidence signing key Ed25519, termasuk provision, export terbatas, registration, rotation, retirement, compromise response, dan eskalasi bila owner tidak tersedia. Ia menegaskan bahwa private key tidak boleh masuk database, repository, output audit, clipboard/cloud notes, atau argument CLI.
**Kapan dibaca:** sebelum backup production diandalkan, sebelum migration window, saat membuat/merotasi/menonaktifkan key, dan segera setelah ada indikasi key hilang atau compromise.
**Siapa yang membaca:** owner wajib; operator yang ditunjuk owner dan teknisi pendamping membacanya sebelum menyentuh key material.

### 3. [Runbook Operasi Backup Harian — Owner Non-Teknis](backup-operations-runbook.md)

**Ringkasan:** Runbook harian ini menjelaskan cara membuat protected backup, memverifikasi package, melakukan rotasi USB offsite, menjalankan restore drill berkala, dan mencatat custody tanpa menyentuh data produksi. Ia juga membedakan command yang boleh dipakai pada HEAD dari command yang sengaja retired/fail-closed, sehingga output JSON menjadi sumber keputusan.
**Kapan dibaca:** setiap hari operasional backup, saat onboarding operator baru, sebelum migration sebagai evidence kesiapan rollback, dan saat drill restore mingguan/berkala.
**Siapa yang membaca:** owner atau operator backup non-teknis; teknisi membacanya saat menyiapkan catalog, media, atau troubleshooting `FAIL`.

### 4. [Runbook Automasi Owner — Migration Window Exact-Money](../runbooks/owner-migration-automation.md)

**Ringkasan:** Ini adalah playbook kontrol otomatis untuk pre-flight check, rotasi USB, power-loss hardware drill dua fase, dan post-migration smoke check melalui empat script otomatis. Tujuannya meminimalkan langkah manual yang rawan salah, dengan evidence JSON immutable untuk setiap gate dan aturan STOP pada satu `FAIL`.
**Status scaling:** sebagian superseded / pending-r2-program untuk execution monolitik; script kontrol umum tetap berguna, tetapi tidak boleh dipakai membuka window monolitik.
**Kapan dibaca:** saat menyiapkan backup/drill/restore controls, saat latihan drill di luar jam operasional, dan nanti setelah program-r2 menerbitkan window migration pengganti.
**Siapa yang membaca:** owner/operator toko non-teknis yang menjalankan window, dengan teknisi pendamping bila ada `FAIL` atau konfigurasi path non-standar.

### 5. [Runbook Operator: Migrasi Produksi Exact-Money EM-6..EM-10](exact-money-production-migration-runbook.md)

**Ringkasan:** Runbook ini adalah prosedur historis migration production exact-money monolitik pada frozen implementation baseline, lengkap dengan positive-chain evidence, adversarial disposition, preconditions teknis, urutan literal command, gate owner/fisik/window, dan rollback posture.
**Status scaling:** superseded / pending-r2-program untuk eksekusi produksi karena chain monolitik gagal deterministic/fatal pada skala 100k–500k dan tidak feasible untuk ±2,9 juta sales.
**Kapan dibaca:** untuk audit historis, desain program-r2, atau memahami invariant/gate; bukan untuk menjalankan migration production.
**Siapa yang membaca:** operator migration dan teknisi pelaksana wajib; owner membaca ringkasan gate dan bagian keputusan/persetujuan.

### 6. [Runbook Operasional Piutang](piutang-operations-runbook.md)

**Ringkasan:** Runbook ini menjelaskan penagihan piutang harian lewat worklist, deep-link WhatsApp manual, follow-up, promise-to-pay, snooze, pembayaran, digest in-app/Telegram, dan export CSV untuk akuntan. Ia menegaskan batas penting bahwa aplikasi tidak mengirim WhatsApp otomatis, konfigurasi jam tidak menjadwalkan apa pun, dan follow-up/snooze tidak mengubah outstanding atau jurnal.
**Kapan dibaca:** setiap hari sebelum menagih, saat onboarding admin/owner baru, saat mengaktifkan atau men-debug digest Telegram internal, dan sebelum export piutang untuk akuntan.
**Siapa yang membaca:** owner, admin toko, dan operator penagihan; teknisi membacanya saat menyiapkan scheduler atau memeriksa sumber data piutang.

### 7. [Runbook Operasi Fraud](fraud-operations-runbook.md)

**Ringkasan:** Runbook ini menjelaskan cara membaca kesehatan scan fraud, memahami temuan dan evidence source, melakukan triage severity, serta menyimpan disposition confirm/dismiss/escalate dari layar Fraud dan Audit. Ia memperlakukan temuan fraud sebagai sinyal investigasi, bukan vonis otomatis, dan mengikat setiap tindakan pada permission serta audit lineage.
**Kapan dibaca:** pada siklus review fraud harian/berkala, saat ada temuan critical/warning, saat onboarding reviewer baru, dan sebelum mengubah disposition atau menyimpulkan policy lineage.
**Siapa yang membaca:** owner, admin toko, dan reviewer fraud yang memiliki permission; kasir hanya perlu bagian batasan peran, bukan prosedur reviewer.

### 8. [Runbook Respons Insiden Produksi — Operator Non-Teknis](incident-response-runbook.md)

**Ringkasan:** Panduan incident-first ini memberi decision tree tekstual untuk delapan skenario produksi: data corruption, fraud emergency, backup gagal, restore diperlukan, listrik mati saat shift, komputer kasir rusak, owner key hilang/compromise, dan migration abort. Ia tidak menduplikasi runbook rinci; setiap skenario menunjuk tanda-tanda, langkah segera, larangan, eskalasi, dan dokumen resmi yang harus dipakai.
**Kapan dibaca:** saat incident nyata terjadi, saat latihan kesiapan darurat, dan saat onboarding owner/operator agar mereka tahu kapan harus STOP, membekukan evidence, dan eskalasi.
**Siapa yang membaca:** owner, admin toko, operator kasir senior, dan teknisi pendamping; kasir biasa cukup memahami decision tree cepat dan larangan dasar.

## Dokumen pendukung yang sering dibutuhkan

| Dokumen | Gunakan untuk | Catatan batas |
| --- | --- | --- |
| [Exact Money Migration Execution Plan](../design/exact-money-migration-execution-plan.md) | Memahami desain teknis historis slice EM-0..EM-10, invariant exact-money, rollback restore-only, dan alasan gate production ada. | Dokumen planning teknis/agentic, bukan playbook hari-H owner dan bukan approval implementasi; beberapa baseline awal sudah dilengkapi dokumen lane lanjutan. |
| [Production Cutover Runbook — Toko Pertama KasirSendiri](../design/production-cutover-runbook.md) | Melihat cutover lintas-domain toko pertama, dependency antar-domain, rollback decision tree, dan open-items register. | Bukan pengganti runbook migration exact-money; cek status open-items dan validitasnya sebelum dipakai. |
| [Panduan Owner](../panduan-operator/panduan-owner.md), [Panduan Kasir](../panduan-operator/panduan-kasir.md), [Panduan Darurat](../panduan-operator/panduan-darurat.md) | Onboarding harian non-teknis untuk pekerjaan POS, approval, opname, piutang, fraud review, backup harian, dan kondisi darurat. | Panduan operasional umum; bila bertentangan dengan runbook gate yang lebih ketat, ikuti runbook gate dan eskalasi. |
| [Runbook Operasi Shift Kasir](shift-operations-runbook.md) | Alur harian buka shift, transaksi, draft/disconnect, retur dengan approval, tutup shift/handover, dan tugas owner mingguan-bulanan. | Runbook timeline operasional berbasis UI HEAD; untuk detail per modul tetap rujuk panduan operator dan runbook backup/fraud. |
| [Owner Execution Playbook](owner-execution-playbook.md) | Panduan owner untuk worksheet R4 XG-01..XG-28, custody fisik, drill, dan pengawasan hari-H; annex OP-D1–OP-D6 hanya legacy/non-migration. | Bagian hari-H monolitik superseded / pending-r2-program; tidak ada window sebelum XG-18/XG-27/XG-28 sah. |
| [Migration Window Minute-by-Minute](migration-window-minute-by-minute.md) | Template historis checkpoint menit-per-menit, abort/reschedule, hard gate T+68, dan closeout window 90 menit. | Superseded untuk production monolitik; jangan dipakai sebagai rencana window nyata. |
| [Migration scaling curve validation](../reviews/migration-scaling-curve-2026-12.md) | Evidence hard blocker EM-6 pada 100k/250k/500k dan arithmetic lower-bound 2,9M. | Sumber canonical mengapa monolitik current tidak feasible. |
| [Archive-cutoff migration design](archive-cutoff-migration-design-2026-12.md) | Desain kontingensi copy-forward archive-cutoff untuk ±2,9 juta sales. | Desain kontingensi, belum GO; input utama program-r2. |
| [Post-Migration Sequencing Plan](post-migration-sequencing-plan.md) | Peta dependency/conflict/execution order lane post-migration 01–17, extraction lanes, dan findings wave-5 yang belum punya lane. | Dokumen planning integrator/teknisi, bukan otorisasi implementation dan bukan prosedur harian owner. |
| [Conveyor Resume Brief](conveyor-resume-brief.md) | Konteks historis conveyor/status lama. | **Historical exclusion yang disengaja:** bukan status current dan tidak boleh dipakai sebagai gate/runbook aktual. |
| [Adversarial review index](../reviews/README.md) | Mengetahui verdict security/adversarial mana yang current, historical, atau superseded. | Index review, bukan prosedur operator; jangan mengutip round lama sebagai gate current tanpa membaca status lifecycle. |

## Urutan baca untuk owner baru

1. **[Panduan Owner](../panduan-operator/panduan-owner.md)** — pahami pekerjaan harian dan batas peran owner sebelum masuk materi migration.
2. **[Runbook Operasi Shift Kasir](shift-operations-runbook.md)** — pakai sebagai timeline harian kasir/operator dan checklist mingguan-bulanan owner sebelum masuk runbook teknis.
3. **[Owner Decision Packet](owner-decision-packet-2026-12.md)** — pahami canonical gate XG-01..XG-28 dan pemetaan dua-layer legacy OP-D1–OP-D6; jangan menandatangani apa pun sebelum pertanyaan operasional terjawab.
4. **[Owner Packet R4 worksheet](../reviews/owner-packet-r4-2026-12.md)** — gunakan hanya worksheet ini untuk ratification migration; worksheet/annex OP-D1–OP-D6 lama bukan pengganti.
5. **[Owner Execution Playbook](owner-execution-playbook.md)** — pakai untuk custody, drill, dan pengawasan operasional setelah membaca packet; jangan memilih angka menit/window sebelum XG-18/XG-27/XG-28.
6. **[Backup key custody](../runbooks/backup-key-custody.md)** — pahami custody key sebelum menyetujui migration atau menganggap backup dapat dipakai.
7. **[Runbook Operasi Backup Harian](backup-operations-runbook.md)** — jalankan disiplin backup/verify/rotasi/restore drill yang menjadi fondasi rollback.
8. **[Migration scaling curve validation](../reviews/migration-scaling-curve-2026-12.md)** — pahami mengapa window monolitik current tidak boleh dijadwalkan.
9. **[Archive-cutoff migration design](archive-cutoff-migration-design-2026-12.md)** — baca sebagai desain kontingensi program-r2, bukan keputusan GO.
10. **[Runbook Automasi Owner](../runbooks/owner-migration-automation.md)** — latih kontrol backup/drill/smoke yang reusable; jangan membuka window monolitik. [Migration Window Minute-by-Minute](migration-window-minute-by-minute.md) hanya template historis.
10. **[Runbook Migrasi Produksi Exact-Money](exact-money-production-migration-runbook.md)** — baca gate/invariant historis untuk audit/desain pengganti; production monolitik NO-GO independent dari owner gates.
11. **[Runbook Operasional Piutang](piutang-operations-runbook.md)** — setelah migration pengganti atau dalam operasi normal, jalankan penagihan dengan ekspektasi yang benar tentang WhatsApp/Telegram.
12. **[Runbook Operasi Fraud](fraud-operations-runbook.md)** — akhiri dengan proses review fraud agar owner tidak salah membaca temuan sebagai vonis atau mengabaikan disposition.
13. **[Runbook Respons Insiden Produksi](incident-response-runbook.md)** — baca setelah runbook operasional inti agar owner tahu jalur STOP/evidence/eskalasi saat keadaan tidak normal.
14. **Opsional/teknis:** [Exact Money Migration Execution Plan](../design/exact-money-migration-execution-plan.md) dan [Production Cutover Runbook](../design/production-cutover-runbook.md) — baca hanya bila owner ingin memahami latar teknis dan dependency cutover lintas-domain.

## Flowchart hubungan antar dokumen

```text
                         ┌──────────────────────────────┐
                         │ Owner Decision Packet R4     │
                         │ XG-01..XG-28 canonical;       │
                         │ residue OPR-D4/OPR-D5/OPR-D6 non-migration│
                         └──────────────┬───────────────┘
                                        │ memberi batas/otorisasi manusia
                                        ▼
        ┌─────────────────────┐   ┌──────────────────────────────┐
        │ Backup key custody   │──▶│ Backup Operations Runbook     │
        │ key aman & terotasi  │   │ backup/verify/USB/restore     │
        └──────────┬──────────┘   └──────────────┬───────────────┘
                   │ custody evidence            │ rollback/readiness evidence
                   └──────────────┬──────────────┘
                                  ▼
                   ┌──────────────────────────────┐
                   │ Owner Migration Automation    │
                   │ pre-flight/drill/smoke checks │
                   └──────────────┬───────────────┘
                                  │ PASS evidence menjadi input kontrol umum
                                  ▼
                   ┌──────────────────────────────┐
                   │ Migration Scaling Curve       │
                   │ hard blocker monolitik 2,9M   │
                   └──────────────┬───────────────┘
                                  │ memblokir execution monolitik
                                  ▼
                   ┌──────────────────────────────┐
                   │ Exact-Money Migration Runbook │
                   │ historis/superseded: invariant│
                   │ + gate, bukan window produksi │
                   └──────────────┬───────────────┘
                                  │ setelah migration/operasi normal
              ┌───────────────────┴───────────────────┐
              ▼                                       ▼
┌──────────────────────────────┐        ┌──────────────────────────────┐
│ Piutang Operations Runbook    │        │ Fraud Operations Runbook      │
│ penagihan, digest, export     │        │ scan, triage, disposition     │
└──────────────────────────────┘        └──────────────────────────────┘

Dokumen teknis pendukung:
Exact Money Migration Execution Plan ── menjelaskan desain/why ──▶ Migration Runbook
Production Cutover Runbook ─────────── dependency lintas-domain ─▶ Migration Runbook
Adversarial review index ───────────── status gate historis ─────▶ Migration Runbook
Owner Execution Playbook ───────────── lembar keputusan/custody ───▶ Owner Decision Packet + Migration Runbook
Minute-by-minute window ───────────── template historis superseded ─▶ Migration Runbook
Migration scaling curve ───────────── hard blocker monolitik ───────▶ keputusan program-r2
Archive-cutoff design ─────────────── desain kontingensi belum GO ──▶ keputusan program-r2
Post-Migration Sequencing Plan ────── lane dependency/order ───────▶ integrator pasca-migrasi
Panduan operator umum ──────────────── onboarding harian ────────▶ semua runbook operasional
Incident Response Runbook ───────────── STOP/evidence/eskalasi ──▶ memilih runbook resmi saat incident
```

## Verifikasi path pada baseline indeks

Semua path berikut ada pada `HEAD` saat indeks ini diperbarui di lane docs incident-response. Baseline indeks asli adalah `caeba6041f1636e9d79ea11df66ec547c31d3d7f`; penambahan `incident-response-runbook.md` adalah perubahan docs-only setelah baseline tersebut:

- `docs/ops/owner-decision-packet-2026-12.md`
- `docs/reviews/owner-packet-r4-2026-12.md`
- `docs/runbooks/backup-key-custody.md`
- `docs/ops/backup-operations-runbook.md`
- `docs/runbooks/owner-migration-automation.md`
- `docs/ops/exact-money-production-migration-runbook.md`
- `docs/ops/piutang-operations-runbook.md`
- `docs/ops/fraud-operations-runbook.md`
- `docs/ops/incident-response-runbook.md`
- `docs/ops/owner-execution-playbook.md`
- `docs/ops/migration-window-minute-by-minute.md`
- `docs/ops/post-migration-sequencing-plan.md`
- `docs/ops/conveyor-resume-brief.md`
- `docs/design/exact-money-migration-execution-plan.md`
- `docs/design/production-cutover-runbook.md`
- `docs/panduan-operator/panduan-owner.md`
- `docs/panduan-operator/panduan-kasir.md`
- `docs/panduan-operator/panduan-darurat.md`
- `docs/reviews/README.md`

Bila salah satu path berpindah atau diganti, update hub ini bersama perubahan tersebut; jangan biarkan operator menemukan link mati saat incident atau migration window.
