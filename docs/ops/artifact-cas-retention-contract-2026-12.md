# Artifact CAS/retention/evidence-storage contract — 2026-12

Tanggal: 2026-12
Lane: `plan-artifact-cas-retention-contract`
Status: **docs-only design contract untuk XG-16/XG-17/XG-23; berisi opsi dan consequence exact; BUKAN keputusan owner; BUKAN implementation-ready claim; BUKAN production GO**
Freeze: dipatuhi. Dokumen ini tidak mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 0. Authority dan cara membaca

1. Dokumen ini adalah design contract untuk tiga owner/operational gates pada register lintas desain `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` §6:
   - **XG-16** — approved artifact root/path ceiling/filesystem behavior untuk evidence/copy packages (sumber: copy-forward owner decision 3);
   - **XG-17** — retention/encryption/destruction policy untuk production copies/evidence (sumber: copy-forward owner decision 4; EM6 G-R3-D);
   - **XG-23** — CAS/backup operational acceptance: replication quorum, degraded policy, verification interval, owner-chosen restore window, drill evidence (sumber: federated OG-FB-07).
2. Cross-design authority tetap `ws03-cross-design-reconciliation-2026-12.md`. Dokumen ini tidak mengubah vocabulary, artifact matrix, sequencing, atau gate register di sana. Bila teks di sini bertentangan dengan dokumen itu, dokumen itu menang dan lane berikutnya wajib minta amendment, bukan silent alias.
3. **Dokumen ini tidak memilih policy final.** Setiap owner-open parameter disajikan sebagai opsi dengan consequence exact. Keputusan hanya boleh dibuat owner melalui worksheet/packet resmi (lihat section 14).
4. Istilah **design floor** berarti batas minimum yang sudah ditetapkan dokumen desain authoritative yang ada (federated R3 §11, copy-forward R2/R3, EM6 R3, production-copy governance). Owner dapat menguatkan floor; owner tidak dapat melemahkannya tanpa amendment versioned pada desain upstream tersebut — melemahkan floor bukan opsi bebas, melainkan perubahan desain yang harus melewati lane desain lagi.
5. Istilah **owner-open** berarti parameter yang memang belum punya nilai dan secara eksplisit diserahkan ke owner. Tidak ada default desain untuk parameter owner-open; absence of decision berarti gate belum terpenuhi.
6. Tidak ada bagian dokumen ini yang membuka implementation freeze, mengklaim contract sudah executable, atau memberi production migration GO. Semua implementation tetap mengikuti sequencing §5 dokumen rekonsiliasi.

## 1. Artifact family inventory dan trust model

Kontrak storage/CAS/retention tidak boleh mencampur trust model. Tiga family artifact utama plus dua kelas pendukung:

| Family | Isi | Trust anchor authoritative | Identity | Mutability pasca-seal | Sumber contract |
|---|---|---|---|---|---|
| **F-EM6** — EM6/EM7+ streaming evidence package | `em6-row-evidence/` chunks (`jsonl-gzip-chunked-v1`), sidecars canonical `input-inventory.json`, `conversion-spec.json`, `execution-contract.json`, `relocation-events.jsonl` bila ada, `manifest.json` | immutable DB metadata hash-lock + manifest hash + logical/artifact chains + whole-payload hash. **Bukan owner-signed artifact.** | content hash/chains; locator path bukan identity dan tidak masuk data binding | immutable; mismatch setelah seal fail-closed; tidak ada overwrite silent | `em6-streaming-redesign-2026-12.md` R3-02/04/09/11/12, §4 |
| **F-BND** — signed boundary/copy-forward artifacts | boundary manifest, `copyforward-baseline-artifact.v1`, membership oracle manifest+rows, selection matrix, row partition manifest, movement ordinal manifest, logical lineage companion, `_cf_*` control export evidence, closure attestation | canonical content id + Ed25519 domain-separated signature + witness terhadap `archive-cutoff-trust-bundle.v1`; artifact refs content-addressed | content id + signature envelope; environment tag `production/rehearsal/fixture` wajib | immutable; rotation key epoch hanya sah melalui trust bundle monotonic custody catalog | `archive-cutoff-boundary-baseline-design-2026-12.md` §6/§9; `copy-forward-engine-design-2026-12.md` §20/§21; reconciliation matrix §3 |
| **F-PROJ** — federated projection/export artifacts | projection artifact+manifest typed tables, export generation directories `exports/tmp`/`sealed`, export registry rows | content-addressed SHA-256; registry compare-and-swap publish authority; CAS replication state machine | content hash; generation immutable | immutable per generation; publish hanya `SEALED→PUBLISHED` CAS | `federated-reporting-bridge-design-2026-12.md` §6/§9/§11 |
| **F-BKP** — protected backup packages | `.ksbrpkg` payload terenkripsi, `.manifest.v2.json`, `.sig`, evidence external-byte coverage bila ada | payload encryption + signature + verify `pass`; catalog/custody owner | backup id + hash evidence | immutable; rotation USB copy protected-only | `backup-operations-runbook.md`; `production-copy-governance-2026-12.md` |
| **C-CTL** — control/workspace diagnostic classes | `_cf_session` live row, EM6 workspace sidecar (`*.em6-workspace.sqlite`), fence sidecar `em6-write-fence.sqlite`, temp/scratch files | **bukan trust anchor** — live mutable selama run; trust anchor hanya export final hash-bound | diagnostic binding only | mutable selama run; export final immutable | copy-forward §4/§11; EM6 R3-02; reconciliation §4/C-16 |

Aturan non-konflasi (menguatkan C-17 pada contradiction register):

1. Hash-lock EM6, signature envelope F-BND, dan content addressing F-PROJ adalah tiga mekanisme berbeda. Satu artifact tidak menjadi "lebih terpercaya" karena disimpan bersebelahan; verification duty tiap consumer mengikuti family-nya.
2. Storage, replication, retention, dan cleanup dalam dokumen ini adalah lapisan operasional bersama. Ia tidak mengubah trust semantics family mana pun.
3. Relocation event, inventory row, access log, dan cleanup evidence adalah operational evidence, bukan trust anchor. Ia tidak dapat mengesahkan content mismatch; content/hash mismatch tetap fail-closed (EM6 R3-09).
4. Environment tag (`production`/`rehearsal`/`fixture`) mengikat seluruh family. Fixture tidak pernah boleh disajikan sebagai production artifact walau byte layout identik.

## 2. Storage invariants yang bukan owner-optional

Invariant berikut sudah ditetapkan dokumen authoritative dan dirangkum di sini sebagai floor kontrak. Ia berlaku apa pun opsi owner yang dipilih pada section 3–13.

### 2.1 Identity dan locator

1. Locator/path bukan identity. Artifact root tidak masuk data binding, report checksum, logical chain, atau manifest content identity (EM6 §4.1.1). Desain lintas program sudah memilih **content-hash portability, bukan hard-pin path**.
2. Relative locator wajib dinormalisasi: Unicode NFC; forward slash `/` sebagai separator logical; tanpa absolute drive/UNC/root `/`; tanpa komponen `..`; tanpa symlink escape dari artifact root; case tidak di-fold dan collision-case pada filesystem case-insensitive ditolak.
3. Fingerprint/key epoch dibaca dari custody record write-protected/offsite owner, **bukan** dari artifact root atau database yang sedang diverifikasi (boundary §9).

### 2.2 Write semantics

1. Setiap file artifact immutable ditulis ke temporary file, flush/fsync, rename atomic dalam volume sama, fsync parent directory. Tidak ada overwrite silent; recovery hanya `verify-then-adopt` atau `quarantine` (EM6 §4.1.2, federated §9).
2. Write order EM6 exact: `input-inventory.json` + `conversion-spec.json` segera setelah preflight/binding seal; `execution-contract.json` setelah staging projection/cross validation dan sebelum manifest; chunks selama archive phase; `manifest.json` selalu terakhir.
3. F-PROJ export publish hanya melalui immutable generation directory + registry compare-and-swap; dua independent rename bukan publish authority.
4. Failure evidence immutable, tidak boleh ditimpa, ikut evidence package bila diminta audit; cleanup-nya manual dan mempertahankan audit minimum (EM6 R3-10, copy-forward §20.17.6).

### 2.3 Filesystem behavior floor

1. Preflight wajib probe create/write/read/rename/delete pada setiap root yang dipakai (runtime, target, workspace, evidence, attachment) sebelum evidence pertama (copy-forward §14).
2. Worst-case full path dihitung untuk file SQLite, `-wal`, `-shm`, temp rename, evidence chunk, dan deepest attachment `storage_key`. Pada Windows, probe harus `<240` karakter kecuali long-path mode terbukti aktif end-to-end untuk Node/sqlite/filesystem operations; tidak boleh mengandalkan `\\?\` tanpa test aktual.
3. Symlink/junction/reparse point refusal, regular-file proof, Unicode/case collision detection mengikuti copy-forward §20.10 untuk setiap root artifact.
4. Root tidak boleh berada pada Desktop, Documents, Downloads, OneDrive, folder profil panjang, temporary deeply nested, atau path cloud-sync (governance §5).
5. Artifact root migration slice memakai root berbeda per slice (`artifacts-em6` … `artifacts-em10` pada runbook exact-money); satu root tidak boleh dipakai ulang antar-slice; canonical file names tetap dan no-overwrite.

### 2.4 Verification/replication floor (federated §11)

1. Build/seal: streaming hash saat write, reread full bytes, verify manifest/count/digest.
2. Availability minimal **dua copy independent** untuk production availability claim. Write quorum: dua copy verified. Satu copy => `DEGRADED` dengan provenance degraded; nol copy => fail-closed. Repair full hash sebelum rejoin.
3. Startup/open cache: full content hash first open per artifact epoch; replacement full verify sebelum activation; cache invalidation atomic.
4. Periodic verification maksimum 24 jam atau restart, mana lebih dulu. Export job verify artifact sebelum archive streaming.
5. Replication health state machine exact: `UNVERIFIED→VERIFYING→AVAILABLE|DEGRADED|UNAVAILABLE`; copy corrupt masuk `REPAIRING` hanya setelah quarantined, lalu full-hash verified sebelum kembali `AVAILABLE`.
6. Restore order: archive digest/manifest → projection CAS/rebuild → boundary/baseline/partition artifacts → exact DB snapshot → audit/verification chain → enable crossing.

### 2.5 Copy/evidence governance floor

1. Production copies mengikuti lifecycle `production-copy-governance-2026-12.md` §4.2 penuh; tidak ada status "arsipkan dulu" untuk plaintext copy.
2. Archive read-only tidak pernah dihapus oleh cleanup (copy-forward §15.3).
3. `_cf_*` control evidence diekspor dan diverifikasi **sebelum** cleanup; cleanup sebelum verified export menginvalidasi seal (C-16).
4. Inventory, hash custody, access log adalah tiga register terpisah yang saling menunjuk melalui `copyId`; ketiganya wajib untuk setiap copy produksi.
5. AI/LLM minimization: raw production rows tidak boleh masuk prompt/tools eksternal; hanya schema, error class, counts, hashes, timings, excerpt ter-review (governance §10.6).

## 3. XG-16 — approved artifact root, path ceiling, filesystem behavior

### 3.1 Yang sudah floor (bukan opsi)

Seluruh invariant section 2.1–2.3. Keputusan owner yang tersisa adalah **bentuk root layout, pemilihan drive/volume, dan kebijakan long-path**, bukan apakah probe/ceiling/per-family separation dilakukan.

### 3.2 Opsi O16-A — root layout: satu root artifact terpadu vs root per workstream vs root per slice/run

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O16-A1 — satu root terpadu** misalnya `<OpsRoot>\artifacts\` dengan subdirektori per family/run | Semua family F-EM6/F-BND/F-PROJ berbagi satu artifact root logical; runbook slice tetap wajib subdirektori berbeda per slice karena no-overwrite canonical names | Positif: satu preflight probe chain; satu relocation domain; satu retention sweep surface; inventory lebih sederhana. Negatif: satu volume/filesystem failure menimpa semua family sekaligus; worst-case path bertambah panjang karena kedalaman subdirektori; kesalahan cleanup scope dapat menyapu lintas family; tidak memenuhi syarat "independent copy" bila kedua replica CAS berada pada volume yang sama (lihat section 5). Operasional: root tunggal harus tetap memisahkan subdirektori per slice/run persis seperti runbook (`artifacts-em6`…`artifacts-em10` tidak boleh digabung). |
| **O16-A2 — root per workstream** misalnya `<OpsRoot>\em6\`, `<OpsRoot>\boundary\`, `<OpsRoot>\projection\` | Setiap family punya root sendiri pada volume yang sama atau berbeda | Positif: failure/cleanup domain per family; retention schedule per family lebih mudah diverifikasi; attachment/evidence besar EM6 tidak berbagi ceiling dengan small signed artifacts. Negatif: preflight probe berulang per root; relocation events tersebar; operator harus menjaga consistency binding lintas root melalui digest, bukan path. Operasional: cross-root references wajib content-addressed; tidak ada reference by relative path lintas root. |
| **O16-A3 — root per slice/run** (pola runbook exact-money saat ini, diperluas ke semua family) | Setiap run/slice mendapat root sendiri; root lama ditutup read-only setelah seal | Positif: isolation maksimum; forensic per run bersih; cocok dengan pola artifact root per slice yang sudah terbukti pada runbook EM6–EM10; closure evidence per run lengkap. Negatif: jumlah root dan inventory rows paling banyak; dedupe/CAS sharing lintas run tidak mungkin dalam satu root — membutuhkan CAS store terpisah atau copy tambahan (byte cost nyata untuk evidence gigabytes); operator path management paling berat. Operasional: tetap memerlukan satu index/catalog logical di luar root run agar verifier menemukan artifact final tanpa scanning seluruh disk. |

Tidak ada opsi yang dipilih. Interaksi: pilihan layout menentukan bentuk CAS store section 4 dan replication independence section 5. Opsi apa pun wajib membuktikan worst-case path `<240` untuk konfigurasi konkretnya pada preflight production, bukan asumsi fixture.

### 3.3 Opsi O16-B — drive/volume placement

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O16-B1 — drive data terpisah terenkripsi** (misalnya `D:\KasirOps\...` mengikuti governance §5) | Artifact/copy roots berada pada drive berbeda dari drive OS/aplikasi, full-volume encrypted | Positif: OS reinstall/upgrade tidak menyentuh evidence; volume dapat dijaminkan terpisah; path pendek mudah dicapai; co-location plaintext roots pada satu volume terenkripsi memenuhi governance §5.6. Negatif: tergantung hardware host; drive failure tunggal tetap single point untuk copy pertama — quorum copy kedua harus device/media lain; bila `D:` tidak ada pada mesin produksi, opsi ini tidak tersedia dan tidak boleh dipaksakan. |
| **O16-B2 — drive sistem terenkripsi** (`C:\KasirOps\...`) | Hanya drive `C:` yang tersedia/dipilih, full-disk encryption aktif | Positif: selalu tersedia; tidak ada dependency drive tambahan. Negatif: reinstall/reimage OS menghapus evidence kecuali replica kedua sudah verified; risiko operator salah scope cleanup OS tooling; kompetisi IO dengan database/aplikasi saat migration window dapat memperpanjang wall time — berinteraksi dengan XG-18 freeze budget. |
| **O16-B3 — removable/NAS terpisah sebagai copy pertama** | Copy pertama artifact langsung pada media terpisah | Positif: independence fisik sejak write pertama. Negatif: write quorum wall time meningkat; rename atomic/fsync semantics pada beberapa filesystem removable/NAS tidak sama dengan NTFS lokal — invariant section 2.2 harus dibuktikan ulang end-to-end pada media itu sebelum production, dan bila tidak dapat dibuktikan opsi ini fail; FAT/exFAT dilarang untuk plaintext working copy/key (governance §6.1). |

Constraint non-opsi: semua root yang dapat menampung plaintext harus berada pada volume/device terenkripsi dengan kontrol setara (governance §5.6). Opsi B1/B2/B3 mengatur placement copy pertama; replication copy kedua mengikuti section 5 dan tidak boleh berada pada failure domain yang sama.

### 3.4 Opsi O16-C — long-path policy Windows

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O16-C1 — strict `<240` tanpa long-path mode** (floor runbook saat ini) | Seluruh worst-case path harus `<240`; long-path mode tidak diasumsikan | Positif: sudah terbukti pada probe historis (210 chars fixture); tidak bergantung pada manifest/OS flags Node/sqlite yang belum terbukti end-to-end; paling konservatif. Negatif: membatasi kedalaman layout — berinteraksi dengan O16-A; deepest attachment `storage_key` user-controlled dapat memaksa root sangat pendek (`D:\ks` kelas). |
| **O16-C2 — long-path mode wajib dibuktikan, lalu ceiling dinaikkan** | Owner mengizinkan rely pada long-path mode setelah bukti end-to-end pada Node+sqlite+filesystem production host | Positif: layout lebih fleksibel. Negatif: bukti harus dihasilkan untuk exact production host/build, bukan dokumen umum; bila satu komponen toolchain tidak long-path-safe, failure muncul saat window migrasi — waktu paling buruk untuk menemukannya; evidence preflight menjadi lebih berat. Sampai bukti itu ada, ceiling efektif tetap `<240` dan migration tidak boleh menganggap C2 sudah dipilih. |

### 3.5 Opsi O16-D — filesystem type dan fitur yang disyaratkan

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O16-D1 — NTFS-only untuk semua root artifact/copy** | Semua root production/rehearsal pada NTFS lokal | Positif: ACL, rename atomic, fsync semantics, case behavior sudah menjadi asumsi seluruh dokumen; konsisten governance §6.1 (FAT/exFAT dilarang untuk plaintext/key). Negatif: membatasi media replica; exFAT USB besar tidak boleh menjadi replica root meski nyaman. |
| **O16-D2 — mengizinkan filesystem non-NTFS yang lulus contract probe** | Filesystem lain boleh bila probe section 2.3 plus Unicode/case/sparse/hardlink matrix lulus di atasnya | Positif: opsi media/NAS lebih luas. Negatif: matrix pembuktian besar (rename atomic, fsync directory, reparse semantics, sparse behavior, Unicode normalization, case collision); setiap filesystem baru menambah evidence burden permanen; kegagalan probe berarti root itu invalid, bukan negosiasi. |

### 3.6 Evidence wajib XG-16 apa pun opsinya (OP-EVIDENCE)

1. Output preflight probe per root: create/write/read/rename/delete pass, exact path, filesystem type, worst-case path length measured, long-path mode status aktual.
2. Matrix root yang disetujui owner: logical name, physical volume, encryption proof, family yang boleh menulis di situ.
3. Daftar negative test: symlink escape, junction, reparse, case-collision, `..` component, absolute path injection, deepest attachment path — semua fail-closed.
4. Keputusan owner tertulis dengan digest opsi yang dipilih, masuk `ownerDecisionRefs[]` boundary manifest sebelum production signing.

## 4. Content-addressed layout

### 4.1 Floor

1. Seluruh artifact immutable di-address oleh content hash SHA-256 lowercase hex; referensi lintas artifact memakai content id/digest, bukan path.
2. Sharding/fanout directory CAS, bila dipakai, adalah detail layout yang tidak mengubah identity; locator normalization section 2.1 berlaku.
3. Setiap object CAS write-once: temp write → fsync → atomic rename → verify reread → publish ke index/registry. Tidak ada overwrite; dua object byte-identical boleh share satu physical copy hanya dalam satu replica domain — sharing lintas replica domain merusak independence quorum.
4. Garbage collection object CAS hanya setelah retention decision section 10 dan hanya dengan cleanup evidence section 13.

### 4.2 Opsi O-CAS — bentuk store

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O-CAS1 — satu unified CAS store per replica domain untuk semua family** | F-EM6/F-BND/F-PROJ large objects berbagi satu store content-addressed dengan index per family | Positif: dedupe byte-identical objects (misalnya chunk yang sama muncul di rehearsal ulang) menghemat disk nyata pada evidence orde gigabytes; satu verification sweep surface; satu replication unit. Negatif: blast radius corruption/retention mistake lintas family; retention schedule berbeda per family harus diimplementasikan sebagai refcount/policy di atas store bersama — kompleksitas implementation naik; small signed artifacts tidak mendapat benefit apa pun dari sharing tetapi ikut menanggung risiko. |
| **O-CAS2 — CAS store per family, satu per replica domain** | Setiap family punya store/index sendiri | Positif: trust-model separation sejajar physical separation — memperkuat C-17; retention per family sederhana dan auditable; failure domain per family. Negatif: dedupe lintas family hilang; total byte cost lebih tinggi; lebih banyak sweep/verification jobs untuk dijadwalkan dalam interval 24 jam yang sama — berinteraksi dengan section 7. |
| **O-CAS3 — layout direktori manifest-centric tanpa dedupe** (pola EM6 saat ini: setiap evidence package direktori self-contained) | Tidak ada store global; setiap package membawa chunks+sidecars+manifest sendiri; references by digest | Positif: sudah proven pada EM6 R3; package portable/relocatable sebagai unit — chain-of-custody section 11 paling sederhana; tidak ada refcount/gc complexity; verification scope per package jelas. Negatif: duplikasi byte penuh antar package/run; evidence 10-tahun orde gigabytes dapat berlipat signifikan pada rehearsal iterations — storage measurement section 12 menjadi constraint keras; tidak ada single sweep surface sehingga verification scheduling harus enumerasi packages. |

Catatan exact: O-CAS3 adalah posture authoritative EM6 saat ini. Memilih O-CAS1/O-CAS2 untuk EM6 berarti amendemen desain EM6 — consequence-nya versioning document + golden vectors baru sesuai R3 versioning rules, bukan sekadar keputusan storage. Untuk F-PROJ, federated §11 sudah menamai "projection CAS refs" sehingga projection artifact memang dimodelkan content-addressed; bentuk physical store-nya tetap owner-open di antara ketiga opsi.

### 4.3 Opsi fanout (informatif, non-blocking)

Sharding `cas/ab/abcdef…` dua level vs flat directory adalah parameter implementation detail selama: (a) locator normalization section 2.1 dipatuhi; (b) jumlah entries per directory terukur pada rehearsal dan tidak mendegradasi filesystem enumeration dalam verification sweep 24 jam; (c) tidak menjadi identity. Tidak perlu keputusan owner terpisah; cukup dibuktikan pada scale rehearsal WS-04.

## 5. XG-23a — replication quorum

### 5.1 Floor (federated §11, bukan opsi)

Dua copy independent verified untuk availability claim; write quorum dua; satu copy `DEGRADED`; nol copy fail-closed; repair full-hash sebelum rejoin; state machine exact section 2.4.5. Owner tidak dapat menurunkan quorum di bawah dua tanpa amendment federated R3.

### 5.2 Yang owner-open

**Definisi "independent"** dan **jumlah replica di atas floor**.

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O23-A1 — quorum 2: host-internal copy + satu copy pada device/media berbeda di lokasi sama** | Independence = physical media berbeda, lokasi sama | Positif: menutup disk failure tunggal; wall time replication rendah; drill murah. Negatif: tidak menutup fire/theft/flood satu lokasi; bila host compromise, kedua copy berada dalam reach attacker yang sama walau media berbeda — berinteraksi dengan D1 single-host residual risk yang owner sudah hadapi; tidak memenuhi posture RPO offsite backup runbook. |
| **O23-A2 — quorum 2 dengan satu copy offsite** | Copy kedua pada media yang dibawa ke lokasi berbeda (selaras pola USB-A/USB-B backup) | Positif: menutup disaster satu lokasi; konsisten dengan custody harian yang sudah berjalan — incremental burden kecil. Negatif: copy offsite paling baru pun dapat tertinggal hingga 24 jam/close-of-business mengikuti irama rotasi; restore dari copy offsite menambah wall time restore — berinteraksi langsung dengan `restoreWindowMinutes` section 8; USB flash wear/write endurance untuk evidence gigabytes harus diukur, bukan diasumsikan. |
| **O23-A3 — quorum 3: host + onsite-media + offsite** | Tiga copy independent verified | Positif: degraded tolerance lebih baik — satu copy hilang tidak langsung `DEGRADED` borderline; repair source redundancy. Negatif: write quorum definition harus diputuskan (2-of-3 write + async third, atau 3-of-3 blocking); 3-of-3 blocking memperpanjang migration window sebab copy offsite tidak real-time — pada praktiknya memaksa async third dengan provenance lag, yang harus dinyatakan jujur dalam backup manifest `casReplicationStatus`; biaya media dan drill naik. |

**Catatan interaction penting:** rotasi USB-A/USB-B backup runbook saat ini menolak `database_plus_external_bytes` karena external artifact bytes belum portable sebagai paket USB pada HEAD (governance §4.3.3). Konsekuensinya: selama gap implementasi itu ada, copy artifact migration/evidence **tidak boleh mengklaim** ikut terlindungi oleh rotasi USB backup. Opsi O23-A2/A3 mensyaratkan mekanisme transport artifact sendiri (packaging replication CAS) dengan evidence verify; menganggap USB backup sudah mencakup artifact adalah klaim palsu.

| Opsi tambahan — write blocking | Arti exact | Consequence exact |
|---|---|---|
| **O23-W1 — write quorum blocking synchronous** | Write artifact tidak dianggap sealed sampai dua copy verified | Positif: tidak pernah ada sealed artifact single-copy; degraded window minimal. Negatif: replication failure mem-block migration pipeline pada titik seal — freeze window inflation; media lambat memperpanjang window. |
| **O23-W2 — write primary + replication asynchronous berbatas waktu** | Seal pada copy pertama; copy kedua harus verified dalam deadline owner-chosen; deadline lewat => artifact availability state `DEGRADED` dan crossing production menolak availability claim | Positif: migration pipeline tidak ter-block media lambat. Negatif: ada window di mana sealed artifact hanya satu copy — harus tercatat dalam state machine dan drill; deadline menjadi parameter owner tambahan; operator harus memantau lag sebagai duty harian. |

Tidak ada opsi yang dipilih. Nilai deadline replication lag pada O23-W2 adalah owner-open numeric yang memerlukan measurement rehearsal, seperti pola XG-07/XG-18.

## 6. XG-23b — degraded mode policy

Floor: state machine section 2.4.5; copy corrupt tidak pernah dipakai lagi tanpa quarantine + full-hash repair.

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O23-B1 — degraded read-only serving dengan provenance label** (posture federated §11 saat ini) | Satu copy verified tersisa: query/report boleh berjalan dengan provenance degraded; tidak ada availability claim; repair segera | Positif: toko tetap bisa membaca laporan saat satu media gagal; tidak ada false sense of safety karena provenance degraded eksplisit. Negatif: selama degraded tidak ada redundancy — corruption tunggal berikutnya berarti fail-closed total; operator dapat menormalisasi kondisi degraded ("masih bisa baca, jadi tidak urgent") sehingga repair tertunda; memerlukan duty/escalation tertulis agar tidak terjadi. |
| **O23-B2 — degraded fail-closed untuk crossing, exact-only tetap jalan** | Satu copy hilang: crossing/archive-backed reports fail-closed; exact post-cutover operational reports tetap berjalan karena tidak bergantung artifact archive | Positif: tidak ada pembacaan evidence yang redundancy-nya hilang; sesuai prinsip konservatif quarantine. Negatif: reporting capability toko terpotong sebagian besar selama repair; pressure operasional untuk "sementara dibuka" tanpa amendment — risiko shadow exception; hanya meaningful bila exact operational path memang terbukti tidak bergantung pada copy yang hilang. |
| **O23-B3 — time-boxed degraded dengan auto-escalation** | Degraded boleh untuk maksimum X jam/hari owner-chosen; lewat itu fail-closed otomatis sampai repair verified | Positif: degradation tidak bisa dinormalisasi; deadline eksplisit. Negatif: parameter numeric baru yang hanya bisa dipilih dengan data repair-time rehearsal; auto-fail-closed dapat memukul operasional pada saat buruk (misalnya akhir bulan); memerlukan implementasi escalation timer yang belum ada. |

Evidence wajib apa pun opsinya: durasi setiap episode degraded, penyebab, waktu repair, verification proof repair, dan siapa yang mengetahui — masuk operational log dan rehearsal report. Degraded **bukan** steady-state yang sah untuk production GO; XG-23 acceptance memerlukan bukti sistem kembali ke dua copy verified.

## 7. XG-23c — verification interval

Floor: maksimum 24 jam atau restart, mana lebih dulu (federated §11.4); export job verify artifact sebelum streaming; first-open full content hash per epoch.

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O23-C1 — menerima floor 24 jam/restart** | Sweep full-bytes harian + restart verification | Positif: tidak ada pekerjaan implementasi tambahan di luar desain; seirama rotasi backup harian sehingga satu round operator duty. Negatif: corruption window worst-case mendekati 24 jam plus waktu repair; untuk artifact gigabytes, sweep full-bytes harian adalah IO cost nyata yang harus diukur — bila sweep sendiri memakan waktu signifikan, ia berkompetisi dengan operasional toko. |
| **O23-C2 — interval lebih ketat per family** misalnya small signed artifacts 1 jam, large evidence 24 jam | Small artifacts diverifikasi sering; large artifacts tetap floor | Positif: trust-anchor artifacts paling critical (boundary manifest, baseline, partition manifests — byte kecil) mendapat detection latency rendah dengan cost murah; large chunks tetap pada floor yang realistis. Negatif: dua jadwal, dua evidence streams; complexity scheduling; salah konfigurasi dapat membuat family besar terlewat tanpa disadari — memerlukan inventory-driven scheduler, bukan hardcoded list. |
| **O23-C3 — verification depth bertingkat** manifest/chain check sering + full-bytes berkala | Cheap structural verification (manifest/sidecar/chains/counts) sering; full-bytes sweep tetap 24 jam atau lebih jarang | Positif: structural corruption/renaming/detachment terdeteksi cepat dengan cost kecil; full-bytes cost diturunkan frekuensinya. Negatif: bit-rot di dalam chunk payload tidak terdeteksi oleh structural check — detection latency untuk payload corruption memanjang; depth mix harus dicatat exact dalam evidence (`verificationDepth` field sudah ada pada backup manifest schema); owner harus sadar bahwa "verified" menjadi dua arti berbeda dan drill harus membuktikan keduanya. |

Catatan non-opsi: `verificationDepth:"FULL_BYTES"` adalah nilai pada backup manifest v-next federated §11.7 untuk backup crossing. Memilih depth bertingkat untuk artifact families lain tidak mengubah requirement FULL_BYTES pada backup crossing manifest.

## 8. XG-23d — owner-chosen restore window (`restoreWindowMinutes`)

**Tidak ada default desain.** Owner harus memilih angka eksplisit dalam menit. Yang dapat diberikan desain adalah measurement inputs dan consequence exact:

1. Restore order fixed (section 2.4.6): archive digest/manifest → projection CAS/rebuild → boundary/baseline/partition artifacts → exact DB snapshot → audit/verification chain → enable crossing. Angka restore window berlaku untuk chain penuh ini, bukan salah satu tahap.
2. Measurement inputs wajib sebelum owner memilih angka: rehearsal drill wall time per tahap, byte counts per family, verification depth cost, rebuild time projection versus restore time projection bytes (federated §11.5: restore drill membuktikan bytes tersedia **atau deterministic rebuild**).
3. Interaksi RPO: backup posture owner lama adalah copy offline/offsite maksimal 24 jam/close-of-business. Restore window yang lebih pendek dari waktu mengambil copy offsite secara fisik tidak dapat dipenuhi — konsekuensi opsi offsite section 5.2 harus diperhitungkan jujur.

| Kelas opsi | Arti exact | Consequence exact |
|---|---|---|
| **O23-D1 — window pendek** (orde menit sampai ~2 jam) | Toko menargetkan crossing reports kembali cepat setelah kehilangan artifact | Mensyaratkan: copy kedua onsite-hot dan verified; projection bytes restore (bukan rebuild); drill membuktikan wall time; hardware performance headroom. Consequence: storage cost dan replication synchronous cost naik; kemungkinan memaksa O23-A1/A3 dan O23-W1; bila rehearsal tidak mencapai angka, owner harus menaikkan angka atau menurunkan scope — tidak boleh klaim angka yang tidak dibuktikan drill. |
| **O23-D2 — window sedang** (orde setengah hari sampai close-of-business berikutnya) | Restore selesai dalam hari operasi yang sama atau sebelum tutup berikutnya | Positif: realistis dengan copy onsite + sebagian rebuild; seirama RPO 24 jam. Negatif: reporting gap lintas hari untuk beberapa report family; harus dinyatakan dalam continuity posture toko — owner menyadari laporan lintas archive tidak tersedia selama itu walau exact operations jalan. |
| **O23-D3 — window panjang** (multi-hari, rebuild-allowed) | Projection boleh deterministic rebuild penuh; evidence restore dari copy offsite | Positif: storage/replication cost paling rendah; rebuild membuktikan determinisme end-to-end. Negatif: rebuild 10-tahun data adalah wall time besar yang harus diukur pada rehearsal scale production — belum ada angka hari ini; crossing reports tidak tersedia multi-hari; bergantung pada determinisme builder yang harus dibuktikan byte-equal, bukan diasumsikan. |

Evidence wajib: angka yang dipilih owner, measurement method, drill wall time aktual per tahap, margin antara angka dan aktual, dan tanggal review ulang. Angka tanpa drill bukti tidak memenuhi XG-23.

## 9. XG-23e — restore/rebuild drills

Floor drill artifact (federated OG-FB-07): berisi restore order, wall time, byte counts, verification depth, failure/repair matrix.

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O23-E1 — drill artifact-only digabung dengan drill backup mingguan yang sudah ada** | Satu sesi drill mingguan meng-cover backup restore-file drill + artifact restore spot-check | Positif: beban operator minimal; cadence mingguan sudah established pada runbook backup. Negatif: drill artifact full-chain tidak mungkin mingguan untuk data 10 tahun — scope harus didefinisikan jujur (spot check vs full); risiko drill menjadi ceremonial bila scope tidak exact. |
| **O23-E2 — drill bertingkat: spot-check mingguan + full-chain drill berkala** | Mingguan: sample artifact verify+restore kecil; bulanan/quarterly: full restore order chain pada scratch | Positif: detection cepat untuk corruption umum + pembuktian end-to-end berkala; sejalan pola owner lama (bulanan awal lalu quarterly setelah stabil). Negatif: full-chain drill berkala tetap mahal waktu; quarterly berarti regression builder/system dapat bersembunyi sampai 3 bulan; memerlukan kalender dan penanggung jawab tertulis seperti isian D6. |
| **O23-E3 — drill mengikuti event-driven triggers saja** | Drill wajib setelah setiap perubahan besar (update aplikasi, migration window, penggantian mesin, perbaikan storage) tanpa cadence rutin | Positif: beban minimum. Negatif: tidak memenuhi semangat OG-FB-07 sebagai operational acceptance berkelanjutan; corruption pasif tidak terdeteksi; opsi ini di bawah floor implicit "drill evidence" berkala dan sebaiknya hanya dipilih sebagai *tambahan* cadence, bukan pengganti. |

Drill scope matrix minimum yang harus dibuktikan (tidak owner-optional): single artifact restore byte-equal; full restore order chain; rebuild deterministic projection byte-equal terhadap manifest digest; repair flow copy corrupt → quarantine → full-hash verify → `AVAILABLE`; degraded-mode behavior sesuai opsi section 6. Drill tidak pernah menyentuh production data — boundary `productionActivationAttempted=false`/`productionDataTouched=false` mengikuti restore drill backup yang ada.

## 10. XG-17 — retention, encryption, destruction

### 10.1 Floor dari governance/desain yang ada

1. Retention defaults production copies (governance §11.1): T-A protected source sampai rehearsal closure +7 hari; T-B plaintext working closure +24 jam, hard max 14 hari kalender (+extension tertulis maksimal 7 hari); T-C derived extract hard max 14 hari; T-D evidence metadata sampai final migration closeout +12 bulan kecuali owner/legal lebih lama; orphan/quarantined 72 jam disposition awal.
2. Destruction procedure + evidence minimum (governance §11.2/§11.3) wajib, termasuk secure-delete limitation SSD/copy-on-write: kontrol utama adalah plaintext hanya pernah pada volume terenkripsi.
3. Encryption mechanism adalah owner decision governance §6.2 yang sudah ada: BitLocker/Device Encryption, hardware-encrypted media, atau encrypted container lain owner-approved; bila tidak ada yang dapat dibuktikan, plaintext working copy tidak boleh dibuat.
4. EM6 R3-02: workspace diretain sampai evidence package final verified; setelah itu hanya diagnostic dan hanya boleh dihapus melalui cleanup manual owner/operator-approved; retention workspace tidak menggantikan retention archive.
5. Archive read-only tidak pernah dihapus cleanup (copy-forward §15.3).

### 10.2 Yang owner-open (XG-17 exact)

**Pertama — satu policy global vs per-family.** Sesuai catatan dedupe register XG-17: owner boleh memilih satu policy global untuk EM6 packaging dan copy/evidence migration, tetapi artifact family tetap dicatat terpisah.

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O17-A1 — satu global retention/encryption/destruction policy** untuk seluruh artifact/copy migration evidence | Satu tabel retention, satu mekanisme encryption, satu prosedur destruction berlaku untuk semua family | Positif: operator satu prosedur; audit sederhana; tidak ada gap antar family. Negatif: kebutuhan family berbeda dipaksa sama — small signed trust anchors (yang mungkin ingin diretain selamanya sebagai bagian closure attestation) tertarik ke retention evidence biasa, atau sebaliknya evidence besar tertahan lama dan memakan disk; destruction global yang salah scope dapat menghapus trust anchor yang masih dibutuhkan verifier downstream; perlu exception clauses yang mengikis kesederhanaan. |
| **O17-A2 — policy per family dengan satu envelope governance** | F-EM6/F-BND/F-PROJ/F-BKP/copy types masing-masing punya baris retention/destruction; satu dokumen envelope | Positif: retention mengikuti fungsi — trust anchors dan closure evidence dapat diretain lebih lama dari workspace diagnostic besar; destruction evidence per family exact. Negatif: operator harus memahami matrix; risiko salah klasifikasi object ke family — memerlukan inventory-driven enforcement; lebih banyak evidence rows untuk direview owner. |

**Kedua — retention duration per class.** Angka-angka ini owner-open di atas floor governance (floor tidak boleh dikurangi):

| Class | Floor existing | Owner-open yang harus diisi | Consequence bila diperpanjang | Consequence bila di floor saja |
|---|---|---|---|---|
| EM6/EM7+ evidence packages (F-EM6) | tidak ada angka eksplisit di luar retention archive evidence; G-R3-D menyerahkan ke owner | berapa lama evidence package migration diretain pasca-cutover | forensic migration dapat diaudit ulang bertahun-tahun; disk cost evidence gigabytes menetap; destruction nanti butuh prosedur besar | ruang disk cepat kembali; forensic window migration terbatas — bila sengketa/audit muncul setelah destruction, evidence byte-level tidak ada lagi (hanya hash/manifest kecil bila ikut T-D) |
| Signed boundary/copy artifacts (F-BND) | tidak eksplisit; closure attestation mereferensikannya | apakah trust-anchor artifacts diretain permanen sebagai bagian closure record | verifier masa depan dapat recompute seluruh chain; byte cost kecil | menghapus trust anchors memutus independent re-verification — closure attestation menjadi tidak dapat dibuktikan ulang penuh; ini bertentangan dengan spirit tamper-evidence dan sebaiknya owner sadar exact consequence ini |
| Projection artifacts (F-PROJ) | derivable rebuild — retention secara teknis optional | apakah projection generations lama diretain atau hanya latest | restore window pendek tanpa rebuild; disk cost besar per generation | rebuild wajib saat restore — restore window memanjang (O23-D3 consequence) |
| Workspace/fence sidecars (C-CTL) | R3-02: boleh dihapus hanya setelah evidence final verified, manual approved | berapa lama diagnostic workspace diretain setelah committed | debugging/resume forensic tersedia; disk cost besar untuk workspace besar | kehilangan diagnostic detail untuk incident investigation pasca-cleanup; audit minimum tetap wajib dipertahankan sesuai operator policy |
| Rehearsal copies | governance §11.1 exact | tidak owner-open di luar extension tertulis yang sudah diatur | — | — |

**Ketiga — encryption at-rest depth.**

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O17-B1 — volume/device encryption saja** (floor governance) | Artifact plaintext di dalam volume terenkripsi; tidak ada per-object encryption | Positif: sudah floor terbukti; tidak ada key management tambahan; destruction cukup delete-in-encrypted-volume. Negatif: siapa pun dengan akses OS/backup volume terbuka membaca plaintext artifact; evidence yang mengandung row-level data ekonomi/personal terekspos pada privilege host; media copy kedua yang bukan volume terenkripsi tidak sah. |
| **O17-B2 — per-package encryption untuk artifact yang mengandung raw rows, di atas volume encryption** | Evidence packages/large artifacts dienkapsulasi encrypted dengan key custody mengikuti backup-key-custody | Positif: defense-in-depth; media copy kedua/offsite aman walau lepas custody; selaras posture backup `.ksbrpkg`. Negatif: key custody surface baru — rotation/compromise/owner-death procedures harus diperluas (`docs/runbooks/backup-key-custody.md` scope bertambah); verification sweep memerlukan decrypt capability — operational complexity dan failure modes baru; salah kelola key berarti artifact tidak dapat diverified/restored sama sekali. |

**Keempat — destruction method menu** (floor sudah exact di governance §11.2.5; owner memilih default per media class): delete-in-encrypted-volume / crypto-erase / secure wipe sesuai media / physical destruction / media-retained-quarantine. Consequence exact tiap method sudah tertulis di governance dan tidak diulang di sini; kontrak ini hanya mewajibkan mapping class→method ditulis owner.

### 10.3 Evidence wajib XG-17 apa pun opsinya

1. Tabel retention final per class dengan angka, owner decision ref, tanggal review.
2. Encryption proof per volume/media + mechanism decision ref governance §6.2.
3. Destruction evidence minimum fields governance §11.3 untuk setiap object yang dihancurkan.
4. Data-protection inventory copy-forward §20.14 lengkap: archive copy, workspace, shadow target, temp files, extracted attachment copies, evidence plaintext/encrypted forms, rehearsal copies, rollback copies — per item encryption-at-rest, ACL/owner, retention deadline, destruction method, secure-delete limitation, witness signature owner, final disposition evidence.

## 11. Chain-of-custody relocation

### 11.1 Floor (EM6 R3-09/§4.1.1, diperluas)

1. Relocation adalah packaging operation eksternal; immutable metadata/content identity tidak berubah.
2. Event canonical append-only: `formatVersion` versioned, sequence monotonic, old/new logical locator, manifest/content hash, whole-payload hash bila ada, artifact chain, actor/reason/timestamp, verification result.
3. Event **bukan trust anchor** dan tidak dapat mengesahkan content mismatch; verification tetap content-hash-only.
4. Sidecar relocation ikut evidence package/backup.

### 11.2 Opsi — unifikasi lintas family

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O-REL1 — satu unified relocation sidecar schema lintas semua family** | F-EM6/F-BND/F-PROJ memakai satu format `artifact-relocation-event/v1` turunan dari `em6-relocation-event/v1` dengan field family discriminant | Positif: satu parser/verifier; audit trail lintas family coherent; relocation multi-artifact (misalnya pindah volume total) tercatat sekali sebagai satu operation group. Negatif: EM6 sudah frozen pada `em6-relocation-event/v1` — unifikasi berarti versioning document baru + compatibility matrix + golden vectors untuk EM6 (cost amendment nyata); atau dual-write dua format selama transisi yang menambah surface. |
| **O-REL2 — format per family, envelope custody bersama** | EM6 tetap `em6-relocation-event/v1`; family lain format sendiri; satu custody event log operational (governance §8.2 style) menyatukan audit | Positif: tidak ada amendment EM6; setiap family exact terhadap desainnya; custody operational log memang sudah diwajibkan governance untuk copies. Negatif: dua lapis evidence (per-family + operational) harus reconcile; verifier perlu memahami tiap format; drift risk antar format seiring waktu. |

### 11.3 Opsi — approval model relocation

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O-REL-A — setiap relocation production artifact memerlukan owner approval tertulis sebelumnya** | Owner sign per relocation event | Positif: custody control maksimum; tidak ada perpindahan diam-diam. Negatif: operasional kaku — relocation teknis darurat (disk penuh, media gagal) tertunda menunggu owner; downtime memanjang tepat saat incident. |
| **O-REL-B — operator boleh relocate dalam approved media set dengan post-facto evidence + owner review berkala** | Owner pre-approves media/locations set; operator bebas di dalam set; event wajib verify pass; review harian/mingguan | Positif: incident response cepat; tetap bounded. Negatif: pre-approved set yang terlalu luas melemahkan custody; memerlukan disiplin review — event yang tidak direview berarti relocation tidak terkonfirmasi; harassment risk pada operator saat incident. |

Evidence wajib apa pun opsinya: relocation events append-only lengkap, verification result per event, reconciliation bahwa artifact chain final tetap valid pada locator baru, dan absence of gaps pada sequence.

## 12. Storage measurement contract

Floor measurement (copy-forward §13.2/§20.12, EM6 disk notes):

1. Estimasi fixture bukan budget. Preflight production/rehearsal wajib measured worst-case: closure inflation, index amplification, WAL peak per wave, temp artifact peak, sparse/compressed behavior, rollback retention.
2. Formula disk minimum: `archive_or_snapshot_bytes + target_peak_bytes + target_wal_peak_bytes + workspace_bytes + evidence_bytes + attachment_copy_bytes + safety_margin`, dengan safety margin engineering minimum 25% dari subtotal dan hard minimum owner setelah measuring production copy.
3. Failure measurement menghasilkan machine-readable reason: exact path, phase, required/available bytes, filesystem type, missing measurement. Klaim "environment tidak mendukung" tanpa angka ini tidak valid.
4. EM6 row evidence production dapat mencapai orde gigabytes bahkan terkompresi; retention artifact harus eksplisit (EM6 catatan disk besar).

Yang ditambahkan kontrak ini sebagai measurement surface untuk XG-16/17/23 (bukan owner-optional, karena tanpanya opsi tidak dapat dipilih dengan data):

| Measurement | Isi exact | Kapan |
|---|---|---|
| per-family byte accounting | bytes per family per run: chunks, sidecars, manifests, workspace, control exports, projection generations, export directories | setiap rehearsal run |
| replication byte cost | total bytes × jumlah copy sesuai opsi quorum; write amplification media | setiap rehearsal |
| verification sweep cost | wall time/IO full-bytes sweep per family pada scale rehearsal; projected ke production scale | rehearsal WS-04 |
| restore/rebuild wall time per tahap | sesuai restore order section 2.4.6 | drill |
| growth rate | bytes per hari/minggu untuk families yang tumbuh pasca-cutover (projection generations, audit/export) | rehearsal + post-cutover review |
| ceiling headroom | free space pada tiap approved root saat peak simulated, dengan margin computation | preflight + rehearsal |

Opsi owner yang bergantung pada measurement (restore window, quorum async deadline, degraded time-box, retention durations) tidak boleh diisi sebelum measurement rehearsal ada — sama dengan pola XG-07/XG-18 bahwa numeric thresholds lahir dari rehearsal, bukan desain.

## 13. Cleanup evidence contract

Floor (copy-forward §15.3, EM6 R3-02/R3-10, C-16):

1. Export `_cf_session`/`_cf_copy_unit`/`_cf_batch`/`_cf_final_gate` ke evidence sebelum `_cf_*` cleanup; cleanup sebelum verified export menginvalidasi seal.
2. Workspace/temp yang tidak masuk retention dibersihkan hanya setelah evidence final verified; tidak ada auto-delete; failure evidence immutable tidak pernah di-cleanup otomatis.
3. Archive read-only tidak pernah dihapus.
4. Residual scan pada root yang dideklarasikan setelah destruction/cleanup (governance §11.2.7).

Kontrak cleanup evidence minimum yang berlaku untuk semua family (bukan owner-optional):

| Field | Isi exact |
|---|---|
| `cleanupId` / scope refs | ID event + daftar exact object/copy/root yang dibersihkan (content refs, bukan hanya path) |
| `authorizedBy` / `ownerDecisionRef` | persetujuan owner/operator sesuai class |
| `preCleanupVerification` | bukti export/verification final yang menjadi precondition (digests) |
| `retentionClassCheck` | pembuktian object tidak termasuk class yang dilarang cleanup (archive read-only, trust anchors dalam retention window) |
| `method` / `toolVersion` | cara persis |
| `residualScanSummary` | hasil scan tanpa raw data |
| `exceptions` / witness | unresolved items dan witness bila critical |

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O-CLN1 — cleanup manual saja dengan checklist** | Tidak ada otomasi; setiap cleanup event manual ter-evidence | Positif: tidak ada automation bug yang menghapus evidence; sesuai posture EM6/copy-forward saat ini. Negatif: beban operator permanen; retention deadlines dapat terlewat tanpa enforcement — artifact/copy hidup lebih lama dari policy (risiko data-protection); bergantung disiplin manusia. |
| **O-CLN2 — automated retention sweep dry-run default + owner/operator `--execute`** (pola backup retention existing) | Tool mengenumerasi candidates berdasarkan inventory/retention decision; dry-run review wajib; execute hanya dengan approval eksplisit; revalidation sebelum prune | Positif: retention policy benar-benar enforced; precedented pada backup retention (7 daily + 4 weekly + 12 monthly, floor 48 jam); audit trail konsisten. Negatif: memerlukan implementation baru dengan negative tests ketat (wrong object, wrong family, trust-anchor protection); bug sweep adalah destructive incident — blast radius besar bila salah; scope awal harus kecil dan terbukti sebelum diperluas. |

## 14. Owner decision worksheet references

Worksheet existing `docs/ops/owner-decision-worksheet-2026-12.md` berhenti di D6 dengan ringkasan D1–D6. Kontrak ini **tidak mengedit** worksheet itu (di luar scope lane). Yang disediakan di sini adalah referensi exact untuk entry baru yang harus ditambahkan melalui lane dokumen owner-packet/worksheet berikutnya, agar XG-16/17/23 dapat diisi owner dalam bahasa sederhana dengan format yang sama (masalah sederhana → tabel opsi+akibat → isian → checklist → paraf).

### 14.1 Mapping keputusan → worksheet entries yang diusulkan

| Entry usulan | Gate | Isi yang harus diputuskan owner | Opsi merujuk | Evidence yang menyertai |
|---|---|---|---|---|
| **D7 — root artifact dan media evidence** | XG-16 | layout root (O16-A), drive/volume (O16-B), long-path policy (O16-C), filesystem constraint (O16-D) | section 3 | preflight probe outputs; matrix approved roots; negative test evidence |
| **D7a — bentuk penyimpanan content-addressed** | XG-16 (impl) | unified/per-family/manifest-centric store (O-CAS) | section 4 | measurement dedupe/byte cost rehearsal |
| **D8 — retention/encryption/destruction evidence dan copy** | XG-17 | global vs per-family policy (O17-A), angka retention per class, encryption depth (O17-B), destruction method mapping per media class | section 10 | tabel retention final; encryption proofs; data-protection inventory |
| **D9 — penerimaan operasional CAS/backup artifact** | XG-23 | definisi independent copy + jumlah replica (O23-A), write blocking model (O23-W), degraded policy (O23-B), verification interval/depth (O23-C), `restoreWindowMinutes` angka eksplisit (O23-D), drill cadence/scope (O23-E) | sections 5–9 | drill artifacts; measurement rehearsal; replication status evidence |
| **D9a — relocation dan cleanup authority** | XG-16/17/23 pendamping | relocation approval model (O-REL-A/B), unified vs per-family relocation format (O-REL — catatan: sebagian implementation versioning), cleanup manual vs sweep (O-CLN) | sections 11/13 | relocation events; cleanup evidence samples |

### 14.2 Aturan pengisian yang harus dibawa ke worksheet

1. Angka numeric (`restoreWindowMinutes`, replication lag deadline, degraded time-box, retention durations) hanya boleh diisi setelah measurement rehearsal production-copy ada; worksheet harus memuat kolom "measurement ref" untuk setiap angka.
2. Setiap keputusan dicatat dengan digest opsi dan masuk `ownerDecisionRefs[]` pada boundary manifest sebelum production signing, mengikuti pola OG-FB-01 evidence exact.
3. Bahasa owner sederhana mengikuti standar worksheet existing; tidak ada private key/secret/path internal pada isian.
4. Ringkasan keputusan owner di akhir worksheet harus diperluas dengan baris D7–D9a bila entries ditambahkan.

## 15. Gate traceability matrix

| Kontrak section | Gate register | Sumber authoritative asli | Apa yang ditutup di sini | Apa yang tetap open |
|---|---|---|---|---|
| 3 | XG-16 | copy-forward owner decision 3; copy-forward §14; governance §5; EM6 §4.1.1; runbook artifact-root rules | struktur opsi lengkap + consequence + evidence wajib | pilihan owner + preflight production actual |
| 4 | XG-16 (impl) | EM6 §4; federated §9/§11 | opsi bentuk CAS + catatan amendment cost | pilihan owner + measurement dedupe |
| 5 | XG-23 | federated §11.2/§11.6; OG-FB-07; backup runbook §7; governance §4.3.3 | opsi independence/quorum/write model + interaction USB gap | pilihan owner + replication implementation |
| 6 | XG-23 | federated §11.2 | opsi degraded exact | pilihan owner + escalation implementation |
| 7 | XG-23 | federated §11.4/§11.7 | opsi interval/depth + cost model | pilihan owner + measurement sweep |
| 8 | XG-23 | OG-FB-07 (`restoreWindowMinutes`); federated §11.5/§11.8 | measurement inputs + consequence per kelas window | angka owner + drill proof |
| 9 | XG-23 | OG-FB-07 drill artifact; backup runbook §8/§9 | drill scope matrix + cadence options | pilihan owner + drill execution |
| 10 | XG-17 | copy-forward owner decision 4/§15.3/§20.14; governance §6/§11; EM6 R3-02/G-R3-D | dedupe global-vs-per-family exact; retention class table; encryption depth options | semua angka/pilihan owner |
| 11 | XG-16/17/23 | EM6 R3-09/§4.1.1; governance §8 | unified vs per-family + approval model options | pilihan owner (+possible EM6 versioning lane) |
| 12 | XG-16/17/23 | copy-forward §13/§20.12; EM6 disk notes | measurement surface consolidated | measurement rehearsal actual |
| 13 | XG-17 | copy-forward §15.3; EM6 R3-02/R3-10; C-16; backup retention precedent | cleanup evidence fields + sweep options | pilihan owner (+implementation bila sweep) |

## 16. Out of scope dan non-claims

1. Dokumen ini **bukan** keputusan owner. Tidak ada opsi yang dipilih; tidak ada angka owner-open yang diisi.
2. **Bukan implementation-ready claim.** Seluruh invariant dirangkum dari desain authoritative; belum ada implementation yang membuktikan storage contract ini executable. Implementation tetap frozen dan mengikuti sequencing rekonsiliasi §5.
3. **Bukan production GO** dan tidak menurunkan/menaikkan gate mana pun pada XG-01..XG-28.
4. Tidak merancang ulang backup encryption/key custody architecture; interaction dengan `docs/runbooks/backup-key-custody.md` dicatat sebagai consequence, bukan perubahan.
5. Tidak mengubah EM6/boundary/federated/copy-forward artifact schemas. Opsi yang menyiratkan perubahan schema (O-CAS1/2 untuk EM6, O-REL1) dinyatakan explicit memerlukan amendment/versioning lane tersendiri.
6. Tidak memutuskan owner gate lain (XG-06 workspace retention detail EM6, XG-18 freeze budget, XG-25 signing custody) walau berinteraksi; interaction dicatat, ownership tidak diambil.

## 17. Verifikasi lane docs-only

Verifikasi lane ini dicatat pada `docs/reviews/artifact-cas-retention-r1-2026-12.md` section verifikasi, termasuk output `npm run verify` exact. Karena lane docs-only, verify membuktikan baseline repo/test suite tetap hijau; ia bukan bukti implementation dan bukan production readiness evidence.
