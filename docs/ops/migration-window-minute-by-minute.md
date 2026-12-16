# Rencana Menit-per-Menit Window Migrasi Produksi Exact-Money 90 Menit

**Status: rencana eksekusi operator; bukan otorisasi produksi.** Dokumen ini menurunkan `docs/ops/exact-money-production-migration-runbook.md` menjadi jadwal menit-per-menit untuk satu maintenance window 90 menit. Runbook induk tetap sumber kebenaran command, binding artifact, dan gate. Jika ada konflik, runbook induk menang.

**Baseline implementasi:** `762dc179d635e6ecc0c2acaf81738f74b40e02c6` atau descendant documentation-only dengan diff kosong pada `src/`, `scripts/`, `package.json`, dan `package-lock.json`, diverifikasi sesuai runbook bagian 1. Satu perbedaan implementation surface membuat rencana ini invalid.

## 1. Evidence duration yang dipakai

Angka measured di bawah adalah evidence rehearsal, bukan SLA produksi. Dataset rehearsal: 400 item, 3.000 sale, 16.293 journal lines. Extrapolasi owner memakai 100.000 sale dan sengaja konservatif.

| Evidence | Angka terdokumentasi | Cara rencana ini memakainya |
|---|---:|---|
| `ops/em10-migration-rehearsal/evidence/realistic-full-chain-r3-2026-12.json`, dirangkum di runbook bagian 5.1 | total chain PASS `691.963,436 ms` ±11m32s; evidence `671.144,231 ms`; migration/control/retire `11.746,226 ms` | baseline end-to-end terbaik pada 3.000 sale |
| runbook bagian 5.1 | quiet-observation floor lima evidence `600.000 ms` = **10 menit** | floor yang tidak boleh dikompresi, di-retry, atau dihapus dari jadwal |
| `docs/reviews/em10-migration-rehearsal-r2-2026-12.md` bagian 6 | extrapolasi 100k sale: quiet floor 10m + overhead evidence 24,543m + migration/control/activation 4,423m = **38,965m**; contingency 1,5x = **58,448m** | envelope maksimum chain T+10 sampai T+68 |
| positive-chain frozen HEAD di runbook bagian 2 | per evidence fixture: EM-6 124,535s; EM-7 124,477s; EM-8 124,518s; EM-9 142,800s; EM-10 143,934s; seluruh mutation/control/activate/retire di bawah 1s per step pada fixture | membuktikan floor ±120s per evidence dan overhead drill EM-9/EM-10; tidak dipakai sebagai janji waktu produksi |
| `docs/reviews/em10-migration-rehearsal-r2-2026-12.md` bagian 5.2 | protected restore production-like incident RTO `306.767 ms` pada fixture; create protected backup pre-window `205.968 ms`; verify `40.538 ms` | lower bound restore/backup rehearsal saja; produksi lebih besar dapat lebih lama |
| `docs/reviews/restore-drill-validation-2026-12.md` | owner drill wall-clock `3.214,171 ms`; controlled create protected backup `141.335 ms`; verify `38.449 ms`; protected restore drill `96.593 ms`; boot server `1.153,202 ms`; smoke POS per aksi 9–60ms pada fixture kecil | membuktikan drill/restore executable; tidak dianggap RTO produksi |
| `docs/reviews/em10-migration-rehearsal-r2-2026-12.md` bagian 5.3 | control rollback drill `1.113,881 ms`; policy restore-only, semantic equality true | membuktikan tidak ada reverse SQL rollback; bukan batas waktu incident produksi |

**Aturan durasi:** semua slot selain floor quiet-writer dan envelope 58,448m adalah budget operator konservatif, bukan measurement. Jadwal sengaja menyediakan ruang untuk inventory writer, input EM-8, drill, backup final, smoke POS, dan troubleshooting karena runbook bagian 5.1 menyatakan hal-hal itu belum termasuk baseline chain.

## 2. Keputusan owner D1–D6 yang harus sudah tertulis

Window tidak boleh dibuka sebelum keenam keputusan di `docs/ops/owner-decision-packet-2026-12.md` ditandatangani/dicatat owner:

| Decision | Isi yang harus ada sebelum T+00 | Dampak pada jadwal |
|---|---|---|
| D1 trust boundary | pilihan A terima residual same-host dengan key offline, atau B external anchoring; accepted-risk same-host tertulis | tanpa ini Gate 1/7/10 STOP |
| D2 window timing | tanggal/jam UTC, durasi 90m, operator, approver, acceptance downtime, hardware tidak lebih lemah dari rehearsal | menentukan `$WindowStartedAt`/`$WindowEndsAt`; evidence tidak reusable di luar window |
| D3 signing-key custody | lokasi private key, holder, dual-control bila ada, rotasi, fingerprint source independent | key/fingerprint disiapkan sebelum window; tidak boleh improvisasi saat evidence berjalan |
| D4 WhatsApp reminder | pilihan wa.me manual atau Meta API | tidak mengubah menit migration, tetapi production verdict owner packet tetap mensyaratkan keputusan tertulis |
| D5 POS draft residual | tertulis terima/tolak residual localStorage draft | owner harus menerima residual untuk gate adversarial/owner; bila menolak fitur, STOP dan eskalasi karena runbook current mengasumsikan disposition accepted-risk |
| D6 USB/hardware/power drill | jadwal rotasi USB, copy recovery, hardware restore drill, power drill fisik dengan saksi | evidence fisik harus ada sebelum window; power drill tidak boleh dipalsukan software |

## 3. Prasyarat sebelum T+00 — tidak memakan window

Semua item ini wajib selesai sebelum menit nol. Jika belum selesai, window dibatalkan, bukan “dikejar sambil jalan”.

1. Checkout diverifikasi terhadap baseline dan diff implementation surface kosong.
2. `npm ci`, `npm run verify`, probe adversarial round15-final, dan test custody sesuai runbook bagian 4 sudah pass pada mesin migration yang sama.
3. Variabel PowerShell runbook bagian 6.1 sudah benar; artifact root EM-6/7/8/9/10 berbeda dan kosong; input EM-8 `PolicyMappingFile` serta `ApprovalTransitionFile` parse-check pass.
4. Adapter drill Appendix A tersimpan persis sebagai `$DrillAdapter`; command drill tidak diubah.
5. Signing key diprovision/register/rotate melalui `docs/runbooks/backup-key-custody.md`; private key hanya di media owner; fingerprint dibaca ulang dari custody/catalog independent.
6. Backup protected pre-window ada, coherent, dan verified; USB rotation serta recovery copies sesuai D6 selesai.
7. Hardware restore drill dan power-loss physical evidence owner lengkap.
8. Toko dinyatakan tutup; POS server, sync, restore job, backup writer, dan semua SQLite writer lain siap dihentikan.
9. Owner/approver/witness hadir atau tersedia pada channel keputusan yang disepakati; actor owner, session, dan device aktif.
10. Log hari-H di bagian 8 sudah disiapkan dengan nama operator, approver, witness, window ID, timezone UTC, dan baseline hash.

## 4. Timeline menit-per-menit 90 menit

`T+00` adalah waktu mulai window UTC yang ditandatangani owner. “Target” adalah budget operator; “hard gate” adalah keputusan wajib.

| Waktu | Fase dan aksi operator | Bukti minimum | GO/NO-GO exact |
|---|---|---|---|
| T+00–T+03 | **Gate 0 implementation identity.** Verifikasi baseline/diff implementation surface; catat hostname, operator, actor, window ID, artifact roots. | output command baseline; log identitas lengkap | GO hanya bila command bagian 1 runbook pass. NO-GO: batalkan window; belum ada mutation, tidak ada restore. |
| T+03–T+06 | **Gate 1/2/3/4/10 readiness confirmation.** Konfirmasi owner approval D1–D6, custody key/fingerprint independent, USB/recovery copies, hardware/power evidence, software verification masih berlaku. | reference owner decision; fingerprint source; evidence drill/hardware; witness | GO hanya bila semua ada. NO-GO: abort pre-mutation; cabut private key dari mesin; jadwalkan window baru bila perlu. |
| T+06–T+10 | **Gate 5 quiet freeze.** Hentikan POS/backup/restore/sync/CLI writer lain; inventory writer; jalankan preflight resmi. Jangan mulai observasi evidence sebelum writer benar-benar berhenti. | `preflight-report.json` `HASIL AKHIR: PASS`; writer inventory zero remaining | GO untuk mutation hanya bila preflight exit 0, zero writer, backup valid/tidak basi, disk cukup, artifact lama tidak ada, adapter/input EM-8 valid. NO-GO: abort pre-mutation; jangan generate evidence. |
| T+10–T+16 | **EM-6 lane.** Generate evidence EM-6 pada schema 25 lalu `em6-migrate`; simpan CLI output immutable dan report hash. | evidence EM-6 pass; report hash SHA-256 lowercase; schema 901; exit 0 | GO bila evidence fresh di window, quiet >=120s, artifact/signature/hash valid, migration exit 0, FK/integrity clean, rejected rows zero. NO-GO apa pun: STOP; lihat matriks rollback fase B. |
| T+16–T+22 | **EM-7 lane.** Evidence EM-7 pada schema 901 lalu `em7-migrate` dengan predecessor hash EM-6. | schema 902; predecessor binding benar; artifact EM-7 fresh | Kriteria sama. Hash predecessor harus berasal dari output run ini, bukan copy manual/dokumen. |
| T+22–T+28 | **EM-8 lane.** Evidence EM-8 pada schema 902 lalu `em8-migrate` dengan predecessor EM-7, mapping file, transition file. | schema 903; rejected rows zero; input EM-8 binding benar | Kriteria sama. Mapping/transition invalid atau rejected rows >0 = STOP. |
| T+28–T+29 | **EM-9 control DDL.** Jalankan `em9-control-ddl` memakai artifact EM-8 dan actor owner. | schema 904 dormant; exit 0 | GO hanya bila artifact predecessor EM-8 valid dan schema tepat 904 dormant. NO-GO: jangan evidence/activation; rollback restore-only. |
| T+29–T+37 | **EM-9 evidence + activation.** Evidence EM-9 dengan drill bundle asli lalu `em9-activate`. | drill restore/power/continuity/rollback pass; continuity replay proof v1 lengkap; activation hash valid | GO bila proof current, journal hash chain valid, semantic equality/double-count prevention pass, activation exit 0. NO-GO: STOP, jangan patch proof atau artifact. |
| T+37–T+38 | **EM-10 control DDL.** Jalankan `em10-control-ddl` memakai artifact EM-9 activation evidence. | schema 905 dormant; exit 0 | GO hanya bila predecessor activation binding cocok. NO-GO: jangan retire; rollback restore-only. |
| T+38–T+46 | **EM-10 evidence + retirement.** Evidence EM-10 dengan drill bundle lalu `em10-retire`. | schema 905; retirement marker `retired`; final report hash valid | GO bila evidence fresh, drill pass, retirement exit 0, exact-only shape terlihat. NO-GO: STOP; state dormant/intermediate bukan operasional. |
| T+46–T+56 | **Buffer pertama / closeout chain.** Validasi ulang report chain, hash predecessor, artifact manifest/audit anchor, integrity/FK, dan log CLI. Bila ada slippage produksi, lanjutkan lane yang sah tanpa mengubah urutan. | checklist artifact/hash/integrity lengkap | Ini bukan waktu kosong yang boleh dihapus. GO hanya bila semua step 12/12 dalam run ini pass. Bila satu gate evidence gagal sebelum artifact accepted, regenerasi hanya melalui lane sah; tidak ada edit artifact. |
| T+56–T+68 | **Buffer kedua / rehearsal ulang terbatas.** Cadangan untuk quiet-observation yang harus diulang, writer masih terdeteksi lalu dibuktikan berhenti, drill artifact invalid sebelum acceptance, atau slippage dataset. Tidak boleh memulai mutation baru setelah T+60 kecuali chain masih berada dalam satu lane yang sudah sah dan operator yakin selesai sebelum T+68. | alasan pemakaian buffer, waktu mulai/selesai retry, evidence retry yang sah | hard checkpoint T+68: bila chain belum selesai, STOP forward progress. Window berubah menjadi incident/rollback atau closeout; jangan mengejar retirement di sisa menit. |
| T+68 | **Gate 8 chain completion hard gate.** Operator menyatakan chain lengkap atau tidak lengkap. | status 12 step dan hash final | GO hanya bila schema 905, marker retired, report final valid, FK/integrity clean. NO-GO: rollback/incident lane; toko tetap tutup. |
| T+68–T+74 | **Post-migration verification.** Verifikasi schema final, retirement marker, shape exact-only, tidak ada staging/projection legacy yang seharusnya retired, integrity/FK, startup aplikasi production. | output query/check dan boot log | GO hanya bila semua item runbook bagian 11 pass. Bila boot fail-closed, itu perlindungan benar; jangan bypass. |
| T+74–T+78 | **Smoke POS + backup final.** Jalankan `post-migration-smoke.cmd`; buat dan verify protected backup final. | smoke report `HASIL AKHIR: PASS`; backup final verified | GO hanya bila smoke exit 0 dan backup final valid. Smoke/backup FAIL = traffic POS tetap tertutup. |
| T+78–T+82 | **Custody closeout.** Archive CLI output, migration reports, audit export, smoke report, backup metadata; lepas private signing key dari mesin; amankan artifact ke custody yang disepakati. | manifest artifact final; witness custody; key removed confirmation | GO hanya bila tidak ada secret/private key di artifact/log/chat dan fingerprint/anchor custody valid. |
| T+82–T+86 | **Gate 9 owner reopen decision.** Owner memutuskan buka traffic atau tetap tutup. | owner decision reopen/tidak, waktu, approver | GO buka hanya bila Gate 5–10 runtime semua PASS. Satu FAIL = tetap tutup dan incident lane. |
| T+86–T+90 | **Controlled reopen dan closeout.** Buka traffic terbatas; observasi transaction pertama; tutup log window. Jika rollback/incident sedang berjalan, jangan buka traffic; gunakan waktu ini untuk handoff incident resmi. | first operational transaction atau incident handoff; log lengkap ditandatangani | Window berakhir T+90. Keberhasilan migration tidak diklaim sebelum post-migration evidence dan owner signoff lengkap. |

## 5. Checkpoint go/no-go ringkas

| Checkpoint | GO exact | NO-GO exact |
|---|---|---|
| C0 T+00 | baseline/diff valid; D1–D6 tertulis; owner/witness siap | checkout salah, surface berubah, keputusan owner hilang |
| C1 T+10 | preflight PASS; writer zero; backup pre-window valid; key/fingerprint custody valid | writer aktif, artifact root kotor, backup invalid/basi, key/fingerprint tidak independent |
| C2 setelah setiap migration step | exit 0; schema exact; report pass/active sesuai; predecessor hash benar; rejected rows zero; integrity/FK clean | error apa pun, report fail, invariant violation, artifact hash/signature/binding mismatch |
| C3 sebelum activation/retirement | drill bundle asli pass; continuity proof current dan lengkap; owner/installation/window binding valid | proof lama/attestation-only, drill hilang/fail, artifact beda slice/window/owner/installation/process |
| C4 T+68 | 12/12 chain pass; schema 905; EM-10 retired | chain belum lengkap atau satu step gagal |
| C5 sebelum reopen | startup production pass; smoke POS PASS; final protected backup dibuat+verified; artifact custody lengkap | boot/smoke/backup/custody apa pun FAIL |

## 6. Trigger rollback dan abort per fase

Rollback migration adalah **restore-only**. Tidak ada reverse SQL rollback; operator tidak boleh mengedit `PRAGMA user_version`, table, trigger, view, marker, artifact, hash, atau report secara manual.

| Fase | Trigger abort/rollback | Prosedur |
|---|---|---|
| A. T+00–T+10 pre-mutation | gate owner/environment/quiet/preflight FAIL; waktu tidak cukup; power/environment tidak stabil | STOP sebelum evidence/mutation. Tidak perlu restore karena belum ada mutation migration. Cabut key, dokumentasikan, buka kembali hanya atas keputusan owner atau jadwalkan ulang. |
| B. EM-6/7/8 mutation sudah dimulai | exit non-zero, report fail, schema tidak sesuai, rejected rows, writer aktif, artifact mismatch, power loss | freeze writer; jangan boot lane intermediate sebagai operasional; restore protected backup pre-window yang verified; analisis continuity/replay bila ada write di luar freeze; buat owner incident reference. |
| C. EM-9/EM-10 control DDL dormant | DDL exit non-zero, predecessor artifact invalid, schema dormant salah, actor/session/device invalid | jangan activate/retire; restore-only dari protected backup pre-window; treat dormant/intermediate DB sebagai non-operasional. |
| D. EM-9 activation atau EM-10 retirement lane | drill gagal, continuity proof tidak current/lengkap, artifact/signature/hash mismatch, activation/retirement error | STOP; restore-only. Continuity lane harus membuktikan proof `continuity_replay_merge_proof` v1, journal chain, semantic equality, double-count prevention, owner release, final integrity. Attestation lama tidak cukup. |
| E. Post-migration sebelum reopen | boot fail-closed, smoke FAIL, backup final gagal, final shape/marker/integrity invalid | traffic tetap tertutup. Bila final state invalid, restore pre-window backup. Bila final state valid tetapi backup final gagal, boleh retry backup final hanya bila penyebab jelas, masih dalam window, dan tidak mengubah database; kalau tidak yakin, incident lane. |
| F. Setelah reopen/T+90 | defect atau failure operasional ditemukan | window migration sudah ditutup; gunakan incident/backup continuity lane normal, bukan improvisasi rollback dalam log window. |

Protected restore rehearsal memberi lower bound incident RTO `306.767 ms` pada fixture 11MB, tetapi produksi dapat lebih besar dan continuity replay/merge belum diukur untuk skenario counter tetap beroperasi. Karena itu rollback tidak dijamin selesai di dalam sisa 90 menit; konsekuensi operasionalnya adalah toko tetap tutup sampai owner incident release.

## 7. Aturan buffer rehearsal ulang

Buffer T+46–T+68 bukan license untuk mencoba ulang sembarangan.

Boleh memakai buffer hanya bila semua benar:

1. kegagalan terjadi sebelum artifact evidence lane tersebut diterima/di-commit sebagai evidence sah;
2. penyebab teridentifikasi dan dapat diperbaiki tanpa mengubah implementation surface, artifact lama, atau command produksi;
3. writer inventory diulang dan quiet observation penuh >=120 detik tetap dijalankan;
4. evidence digenerate ulang melalui packaged CLI/lane sah pada schema yang benar, bukan file lama yang dipatch;
5. sisa waktu masih cukup sampai hard gate T+68 plus post-verification minimum.

Wajib abort bila:

- mutation lane berikutnya sudah terjadi dan failure menuntut state sebelumnya;
- artifact/hash/report harus diedit agar “cocok”;
- operator tergoda menjalankan command produksi sebagai dry-run di database produksi;
- private key/fingerprint custody diragukan;
- power/hardware tidak stabil;
- chain belum selesai pada T+68.

## 8. Template log eksekusi hari-H

Copy tabel ini ke log operator sebelum window. Semua waktu UTC. Isi `planned` hanya referensi; `actual` wajib diisi saat kejadian.

```text
Window ID:
Tanggal UTC:
Baseline implementation hash:
Host/mesin:
Operator:
Owner actor user id:
Approved by:
Witness:
Owner decision refs D1/D2/D3/D4/D5/D6:
Artifact roots EM6/EM7/EM8/EM9/EM10:
Backup pre-window ID/hash:
Trusted evidence signing key fingerprint source:
Private key mounted at / removed at:
```

| Planned | Actual start | Actual end | Step/gate | Result PASS/FAIL | Evidence file/output | Hash/report/schema | Operator initial | Notes/abort reason |
|---|---|---|---|---|---|---|---|---|
| T+00–T+03 |  |  | Gate 0 implementation identity |  |  |  |  |  |
| T+03–T+06 |  |  | Owner/custody/software readiness |  |  |  |  |  |
| T+06–T+10 |  |  | Quiet freeze + preflight |  |  |  |  |  |
| T+10–T+16 |  |  | evidence-em6 + em6-migrate |  |  |  |  |  |
| T+16–T+22 |  |  | evidence-em7 + em7-migrate |  |  |  |  |  |
| T+22–T+28 |  |  | evidence-em8 + em8-migrate |  |  |  |  |  |
| T+28–T+29 |  |  | em9-control-ddl |  |  |  |  |  |
| T+29–T+37 |  |  | evidence-em9 + em9-activate |  |  |  |  |  |
| T+37–T+38 |  |  | em10-control-ddl |  |  |  |  |  |
| T+38–T+46 |  |  | evidence-em10 + em10-retire |  |  |  |  |  |
| T+46–T+56 |  |  | buffer pertama / chain closeout |  |  |  |  |  |
| T+56–T+68 |  |  | buffer kedua / retry sah |  |  |  |  |  |
| T+68 |  |  | hard gate chain completion |  |  |  |  |  |
| T+68–T+74 |  |  | post-migration verification |  |  |  |  |  |
| T+74–T+78 |  |  | smoke POS + final protected backup |  |  |  |  |  |
| T+78–T+82 |  |  | artifact/custody closeout |  |  |  |  |  |
| T+82–T+86 |  |  | owner reopen decision |  |  |  |  |  |
| T+86–T+90 |  |  | controlled reopen / incident handoff |  |  |  |  |  |

```text
Quiet observation proof per slice:
EM6 start/end/seconds:
EM7 start/end/seconds:
EM8 start/end/seconds:
EM9 start/end/seconds:
EM10 start/end/seconds:

Final schema:
EM-10 retirement status:
Final retirement report hash:
Integrity check result:
Foreign key check violations:
Post-migration smoke report path/result:
Final protected backup id/hash:
Artifact custody destination:
Private key removed confirmed by/time:
Owner reopen decision/time:
Incident reference if any:
Operator signature/time:
Owner signature/time:
Witness signature/time:
```

## 9. Prinsip operator terakhir

1. Sepuluh menit quiet-writer floor adalah floor arsitektural, bukan target performa.
2. Evidence tidak reusable antar-window, antar-schema, antar-slice, atau antar-owner/installation binding.
3. Positive-chain PASS pada frozen HEAD bukan izin melewati owner decision atau runtime gate.
4. Satu FAIL berarti STOP; tidak ada patch manual, wrapper produksi baru, copy plaintext, atau reverse SQL.
5. Keberhasilan hanya boleh diklaim setelah schema 905 retired, startup dan smoke POS pass, protected backup final verified, artifact custody lengkap, dan owner signoff tercatat.
