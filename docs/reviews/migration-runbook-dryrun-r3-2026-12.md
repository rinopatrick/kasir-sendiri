# Validasi Dry-Run r3 Exact-Money Production Migration Runbook — 2026-12

- Lane: `migration-dryrun-r3`
- Branch kerja: `x/migration-dryrun-r3`
- Tanggal evidence: 2026-12-16 UTC
- Sifat lane: validation + documentation only; implementation surface **tidak diubah**.
- Runbook yang divalidasi: `docs/ops/exact-money-production-migration-runbook.md` setelah amendemen r3 (`sha256` evidence: `b8e5bd1b02d20b3ce905a68ee0926d900dafa82f42dc46ca4390ced15d218dd1`).

## Ringkasan eksekutif

**Verdict akhir r3: PASS untuk blocker EM-9 path-length — blocker ter-mitigasi oleh constraint path pendek yang kini terdokumentasi, dan chain exact-money executable end-to-end pada isolated short-root Windows environment.** Production runbook software lane berubah dari hard `NO-GO` karena blocker path-length menjadi **CONDITIONAL GO**: runbook boleh dipakai hanya bila preflight path pendek PASS dan seluruh owner decision D1–D6 plus runtime owner/fisik/window gates yang memang berada di luar software validation juga PASS. Ini bukan otorisasi untuk memulai production window tanpa gate owner/fisik tersebut.

Bukti decisive adalah final harness run exit `0` end-to-end:

- root disposable `C:\KasirOps\mrd-r3-qEiFdX`, dihapus setelah cleanup; tidak ada data production nyata;
- ops root `C:\KasirOps\mrd-r3-qEiFdX\exact-money\Patrick`;
- continuity snapshot path probe **210 chars**, target runbook **di bawah 240 chars**;
- literal evidence+migration chain section 6.2 exit `0`, duration **658,241 ms** (±10 menit 58 detik), di dalam timeout budget harness 30 menit;
- final post-check: schema `905`, integrity `ok`, foreign-key violations `0`, EM-10 retirement status `retired`, artifact outputs ada, protected backup final schema `905` dibuat/diverifikasi, post-migration smoke `HASIL AKHIR: PASS`;
- cleanup verified: temporary work root removed dan temporary `subst E:` removed.

Dengan demikian r3 menutup pertanyaan yang ditinggalkan r2: full-chain pada short-root tidak lagi inconclusive. Kegagalan continuity EM-9 pada long path tetap risiko implementation yang valid, tetapi untuk production runbook sekarang ada mitigasi operator eksplisit dan executable preflight yang menghentikan window sebelum evidence pertama bila probe `>=240` chars.

## Amendemen runbook yang dibuat di lane ini

Semua perubahan berada di `docs/` atau `ops/`; `src/`, `scripts/`, `package.json`, dan `package-lock.json` tidak disentuh.

1. **Constraint path pendek Windows wajib** di section 6.1: ops/scratch root harus pendek dan tidak deeply nested; bentuk rekomendasi `D:\KasirOps\exact-money\$env:COMPUTERNAME` atau `C:\KasirOps\exact-money\$env:COMPUTERNAME`; operator wajib membaca output `continuity snapshot path probe length=...` sebelum window; target maksimum probe di bawah 240 chars. Bila `>=240`, STOP sebelum evidence pertama dan pindahkan root.
2. **Preflight executable manual di blok variabel runbook**: blok PowerShell variabel sekarang menghitung path probe dengan shape `drill-<uuid>\work-continuity\protected-backup\<installation-uuid>\<backup-uuid>.sqlite` dan throw fail-closed bila panjangnya `>=240`.
3. **Empty-stderr adapter behavior didokumentasikan** di troubleshooting dan Appendix A: stderr kosong pada `drill artifact command failed` adalah failure fail-closed, bukan sukses dan bukan izin retry; operator harus membaca artifact/work-dir drill dan memperbaiki environment/path. Gap implementation tidak di-fix karena freeze.
4. **Command final protected backup dibuat eksplisit** di section 11: create + verify backup final sekarang harus dijalankan sebelum `post-migration-smoke.cmd`, karena smoke check memang memeriksa backup final schema `905`. Tambahan ini dilakukan setelah run pertama r3 membuktikan chain PASS tetapi smoke FAIL pada gap sequencing/dokumentasi tersebut.

## Evidence artifact

Evidence decisive berada di `ops/migration-runbook-dryrun-r3-2026-12/`:

- `migration-runbook-dryrun-r3-final-evidence.json` — evidence final machine-readable, status `pass`;
- `transcripts-final/` — generated PowerShell scripts plus stdout/stderr scrubbed untuk final run;
- `harness-console.txt` — output akhir harness, exit `0`;
- `run-validation.mjs` — harness validation-only r3;
- `live-drill-artifacts-final/` — artifact drill EM-9 yang disalin sebelum cleanup, termasuk continuity proof;
- `final-verify-output.txt` — output verification final lane;
- `migration-runbook-dryrun-r3-first-run-final-backup-missing-evidence.json`, `harness-console-first-run-final-backup-missing.txt`, `transcripts/`, dan `preliminary-final-backup-missing/` — evidence preliminary pertama yang dipertahankan untuk audit mengapa amendemen final-backup ditambahkan.

## Metodologi validasi

Metodologi mengikuti dry-run r1/r2: fenced PowerShell blocks diekstrak dari runbook dan dieksekusi byte-exact kecuali assignment operator-value yang memang diperintahkan runbook untuk diganti, secret non-interaktif lewat environment, penanda exit, dan cleanup. Helper dan ordering section 6.2 digabung dalam satu scope PowerShell karena keduanya adalah dua fenced block yang saling bergantung.

Boundary environment:

- database adalah fixture synthetic schema-25 exact-money pre-migration;
- credential owner/device, installation id, signing key, recovery key, catalog, backup root, scratch root, artifact root, dan USB semuanya ephemeral/disposable;
- `E:` adalah temporary `subst` ke storage ephemeral, bukan USB owner nyata;
- power-loss fisik tidak diklaim: writer process termination hanya crash-shaped validation adaptation;
- tidak ada data production atau media owner nyata yang disentuh.

Perbedaan decisive r3: root tidak lagi berada di deep temp profile. Root memakai short shape `C:\KasirOps\mrd-r3-*\exact-money\<hostname>`, sehingga continuity snapshot probe terukur 210 chars. Timeout chain dinaikkan menjadi 30 menit, lebih besar dari 2x chain r1/r3 observed (~678/658 detik), untuk menghindari inconclusive harness timeout r2.

## Hasil final run

| Area | Evidence | Hasil |
|---|---|---|
| implementation identity | `01-gate0-implementation-identity` | exit `0` |
| dependency / repo verification | probes `npm-ci`, `repo-verify` | `npm ci` exit `0`; `npm run verify` exit `0` (74,195 ms) |
| adversarial/custody probes | `adversarial-round15-probe`, `backup-custody-probe` | exit `0`; probe custody 13/13 pass di stdout |
| owner/EM-8 input validation | steps `07`–`09` | exit `0` |
| path preflight | semua transcript final baris pertama | probe length `210`, target `<240` |
| preflight resmi | `10-preflight` | exit `0`; `HASIL AKHIR: PASS`; tidak ada writer aktif terdeteksi |
| USB rotation emulated | `11-usb-rotate` | exit `0` pada `subst E:` disposable |
| hardware drill command adaptation | `12-power-loss-prepare`, `13-power-loss-verify` | exit `0`; prepare memakai timeout pipe adaptation yang sama seperti r1/r2 karena detached writer menahan pipe, writer lalu dimatikan sebagai crash adaptation |
| literal migration chain | `14-exact-money-literal-chain` | **exit `0`; 658,241 ms** |
| final protected backup | `15-final-backup-create-verify` | exit `0`; backup `278002e5-a703-452a-922b-eb325bc8ad95` verified |
| post-migration smoke | `16-post-migration-smoke` | exit `0`; semua item `PASS`, `HASIL AKHIR: PASS` |
| retention commands | `17-retention-dry-run`, `18-retention-execute` | exit `0` pada disposable fixture/copy |
| final post-checks | `migration-runbook-dryrun-r3-final-evidence.json` | schema `905`; integrity `ok`; FK violations `0`; retirement `retired`; latest backup schema `905`; artifact outputs exist |
| cleanup | same evidence | temporary root removed; subst `E:` removed |

Final wall-clock harness: **895,008 ms** (±14 menit 55 detik), termasuk repo verification, setup, hardware-drill adaptation, chain, final backup, smoke, retention, dan cleanup.

## Bukti continuity/drill yang menutup blocker r2

Temuan r2 adalah failure nyata: chain-shaped continuity snapshot path ±260 chars gagal pada SQLite `VACUUM INTO`; probe minimal Windows host ini PASS sampai 250 chars dan FAIL pada 252; short continuity workdir PASS pada 114 chars, tetapi full-chain short-root saat itu inconclusive karena harness timeout.

Pada final r3:

1. path probe chain-shaped adalah **210 chars**, di bawah target operator 240 dan jauh di bawah threshold empiris 252;
2. EM-9 evidence dengan `--drill-command` adapter selesai sebagai bagian dari chain exit `0`;
3. artifact EM-9 yang disimpan di `live-drill-artifacts-final/` membuktikan keempat drill PASS:
   - `em9-restore.evidence.json` — `status: pass`;
   - `em9-power-loss.evidence.json` — `status: pass`;
   - `em9-continuity.evidence.json` — `status: pass`;
   - `em9-rollback.evidence.json` — `status: pass`;
4. continuity proof EM-9 memuat `continuity_replay_merge_proof` v1, journal chain valid, semantic equality true, double-counting prevention true, dan owner-release enforcement;
5. hash drill bundle dalam chain final:
   - EM-9 `exact_money_drill_evidence_bundle.json` sha256 `6d65d52a555bb471dd14bf50209288d5ca0ef5194fceff3bf05df84af030f48c`;
   - EM-10 `exact_money_drill_evidence_bundle.json` sha256 `7367a11cb93d8f32a0b20bbd872a391f777c088cea233b1624d0f695c3799b9a`;
6. EM-10 control/evidence/retire juga selesai; final marker `retired` dan schema `905` diverifikasi langsung dari database disposable sebelum cleanup.

Ini adalah bukti end-to-end yang sebelumnya tidak ada: bukan hanya continuity drill individual pada short workdir, melainkan full literal chain production runbook pada short-root environment.

## Mengapa ada dua run r3

Run pertama r3 sudah membuktikan hal penting: literal chain exit `0` dalam **664,502 ms** pada short-root. Namun harness berhenti pada `15-post-migration-smoke` karena smoke check menemukan backup terakhir masih schema `25`, bukan `905`. Penyebabnya bukan failure migration dan bukan path-length: migration runbook mewajibkan protected backup final tetapi tidak memberi command executable untuk membuat/verify backup itu sebelum smoke. Gap ini sudah tercatat sebagai `FINAL-BACKUP-COMMAND-MISSING` pada review r1/r2.

Lane ini tidak menyembunyikan hasil tersebut. Evidence pertama disimpan sebagai preliminary, lalu runbook diamendemen docs-only dengan command final protected backup create/verify yang memang tersedia di packaged backup CLI. Final run diulang dari awal pada root baru dan PASS end-to-end. Karena itu verdict PASS bukan hasil “retry sampai hijau”; ia adalah hasil amendemen dokumentasi operasional yang kemudian dieksekusi ulang secara penuh.

## Status blocker dan gap residual

| Item | Status r3 |
|---|---|
| EM-9 continuity failure pada long path | **Mitigated for production runbook** melalui short-root constraint + executable path-length preflight; implementation internal tidak diubah karena freeze |
| full-chain short-root r2 inconclusive | **CLOSED**: final r3 chain exit `0` end-to-end |
| adapter empty stderr | **Documented operational caveat**, tetap implementation gap residual; tidak di-fix sesuai freeze |
| final-backup command missing | **CLOSED docs-only** dengan explicit create/verify block di section 11 dan final run PASS |
| implementation fix path-safe internal drill/backup | **OPEN outside this lane**; runbook mitigation bukan perubahan implementation |
| observability improvement adapter/runner | **OPEN outside this lane**; freeze melarang perubahan `src/`/`scripts/` |

## Batas klaim

Lane ini tidak mengklaim:

- power pull fisik, UPS/hardware readiness, atau smoke POS owner nyata;
- USB/key custody fisik owner nyata;
- approval owner nyata atau keputusan D1–D6 sudah diambil;
- dataset production, size production, atau performance production di luar fixture synthetic;
- implementation drill menjadi path-safe secara internal;
- permission untuk mengabaikan gate owner/fisik/window yang tercantum di runbook.

Artifact/backup/database root disposable dihapus oleh cleanup. Artifact EM-9 yang paling relevan dengan blocker continuity disalin sebelum cleanup; artifact EM-10 tidak disalin terpisah karena cleanup terjadi setelah harness PASS, tetapi stdout chain final memuat hash artifact/bundle EM-10 dan post-check database membuktikan state akhir.

## Verdict production readiness

**Untuk blocker yang menjadi scope lane ini: PASS / CLOSED.** Production tidak lagi `NO-GO` karena EM-9 continuity path-length blocker, dengan syarat operator benar-benar memakai short-root shape dan preflight probe `<240` chars sebagaimana runbook amended.

**Verdict penggunaan production runbook: CONDITIONAL GO.** Runbook executable end-to-end pada isolated short-root environment. Production window hanya boleh dimulai setelah owner written decisions D1–D6, signing-key custody owner nyata, USB custody nyata, quiet window fresh, hardware/power drill fisik, dan semua runtime gates di section 10 PASS. Bila salah satu gate FAIL atau path probe `>=240`, production tetap `NO-GO` dan window harus STOP sebelum evidence pertama.

## Verifikasi lane

- Harness final: exit `0`; evidence status `pass`.
- `npm ci`: exit `0` di harness final.
- `npm run verify`: exit `0` di harness final sebelum chain dan dijalankan ulang setelah dokumentasi final; output disimpan di `ops/migration-runbook-dryrun-r3-2026-12/final-verify-output.txt`.
- Secret scan evidence dilakukan terhadap pola private key/validation secret; tidak ada private key material atau validation secret plaintext pada artifact yang dimaksudkan untuk commit. Harness memang memuat string pembuat random secret, tetapi bukan nilai secret aktual.
- Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
