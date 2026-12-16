# Audit Negative-Path Backup/Restore — 2026-12

Lane: `audit-backup-restore-negative`
Base implementation: `origin/main` / HEAD audit `caeba6041f1636e9d79ea11df66ec547c31d3d7f`
Sifat: audit dan validasi read-only terhadap implementation. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## Ringkasan eksekutif

Audit ini membangun di atas `backup-restore-e2e-audit-2026-12.md`, yang sudah membuktikan positive-chain restore drill dan beberapa bitflip corruption case. Fokus lane ini adalah **negative-path operator behavior**: apakah kegagalan benar-benar fail-closed, dan apakah pesan yang muncul cukup jelas untuk operator insiden.

Kesimpulan utama:

1. **Integrity failure fail-closed.** Payload terkorupsi, package terpotong, manifest mismatch, dan key recovery yang salah tidak menghasilkan plaintext yang diterima dan tidak menyentuh production.
2. **Control-plane tidak mudah tertipu.** Restore drill yang gagal atau terinterupsi tidak menghasilkan evidence `pass`; restore preparation production tetap tidak punya dasar untuk berlanjut.
3. **Risiko operator terbesar bukan silent-success, melainkan pesan diagnostik dan residu cleanup.** Ada dua gap penting:
   - manifest mismatch yang valid secara bentuk dilaporkan sebagai payload mismatch, sehingga operator dapat mencari masalah di file yang salah;
   - process interruption dapat meninggalkan plaintext SQLite di scratch karena cleanup hanya berjalan jika proses masih hidup.

Evidence executable tersimpan di `ops/backup-restore-negative-2026-12/backup-restore-negative-evidence.json`. Runner dapat diulang dengan:

```sh
node ops/backup-restore-negative-2026-12/run-validation.mjs
```

## Batas metode

- Semua fixture memakai database dan key ephemeral di `%TEMP%`; tidak ada data produksi.
- Probe corruption mengubah copy fixture artifact di temp root, bukan implementation atau evidence produksi.
- “Interrupted restore” adalah `SIGKILL` pada child process setelah `restored.sqlite` terlihat di scratch. Ini membuktikan behavior process-kill, bukan power-loss hardware.
- “Volume penuh” adalah fault injection `ENOSPC` pada boundary `writeFileSync(restored.sqlite)` melalui module loader khusus di `ops/`. Injection menulis prefix 4.096 byte lalu gagal, sehingga mensimulasikan disk penuh di tengah penulisan. Ini bukan physical full-disk test.
- Runner memakai public service/module boundary yang sama dengan drill implementation; tidak ada implementation patch atau monkeypatch di proses normal selain skenario ENOSPC yang memang diberi label fault-injection.

## Matriks behavior aktual

| Skenario | Behavior aktual | Fail-closed? | Kejelasan operator |
|---|---|---:|---|
| Encrypted `.ksbrpkg` bitflip | `verifyProtectedBackupAuthenticity` => `fail`, `payloadHashMatch=false`; drill berhenti sebelum scratch restore/decrypt | Ya | **Jelas**: `encrypted payload hash, byte size, or protection metadata mismatch` |
| Package truncated/bitflip pada envelope primitive | decrypt ditolak; contoh error `backup envelope ciphertext hash mismatch`; tidak ada plaintext output | Ya | Cukup jelas, meskipun truncation dapat tampil sebagai hash mismatch generik |
| Wrong recovery private key | authenticity tetap `pass` karena artifact valid, tetapi decrypt gagal; drill `fail`, `encryptionProved=false`; scratch cleanup `pass`; error `backup envelope wrapped key unwrap failed` | Ya | **Jelas dan tidak membocorkan key material**; pesan tidak memberi next-action operasional |
| Manifest mismatch well-formed | `manifestHashMatch=false`, `signatureValid=false`, drill berhenti sebelum decrypt/scratch | Ya | **Berpotensi menyesatkan**: reason yang muncul adalah `encrypted payload hash, byte size, or protection metadata mismatch` walaupun yang diubah adalah signed manifest |
| Restore process killed setelah plaintext scratch dibuat | child exit `SIGKILL`; tidak ada row `backup_restore_drill_runs`; tidak ada evidence `pass`; plaintext `restored.sqlite` dan copy `.ksbrpkg` tertinggal di scratch | Control-plane ya | **Tidak cukup jelas/aman secara hygiene**: tidak ada warning tersimpan bahwa scratch orphan berisi plaintext |
| Simulasi volume penuh saat write `restored.sqlite` | drill `fail` dengan `ENOSPC: no space left on device, write`; evidence failure tersimpan; `scratchCleanup=pass`; scratch drill entries kosong; production untouched | Ya | Error mentah jelas secara teknis, tetapi tidak memberi next-action dan tidak menyatakan cleanup di top-level message |

## Evidence detail per skenario

### S1 — Corrupt backup file

Probe membalik satu byte pada `.ksbrpkg` original fixture. Hasil:

- `verification.result=fail`
- `payloadHashMatch=false`
- `manifestHashMatch=true`
- `signatureValid=true`
- `catalogAnchorValid=true`
- drill: `status=fail`, `authenticityResult=fail`, `scratchRestoreResult=not_run`, `encryptionProved=false`
- `productionActivationAttempted=false`, `productionDataTouched=false`

Ini adalah fail-closed yang baik: authenticity gate menghentikan restore sebelum payload didekripsi atau ditulis sebagai plaintext scratch.

Primitive envelope juga diuji terpisah:

- truncated package: `accepted=false`, error `backup envelope ciphertext hash mismatch`
- bitflipped package: `accepted=false`, error yang sama
- correct-key control: diterima, membuktikan fixture bukan negative tautology

### S2 — Key salah

Probe memakai RSA recovery key lain yang valid secara format tetapi bukan recipient key. Hasil drill:

- authenticity: `pass` — ini benar karena backup memang authentic; masalahnya operator memakai recovery key yang salah
- drill: `status=fail`
- `encryptionProved=false`
- `scratchRestoreResult=not_run`
- `failureReason='backup envelope wrapped key unwrap failed'`
- evidence failure tetap tersimpan dan `scratchCleanup='pass'`
- `operatorMessageLeaksKeyMaterial=false`
- production untouched

Penilaian: fail-closed kuat. Pesan cukup jelas untuk teknisi, tetapi operator runbook tetap perlu menjelaskan bahwa ini berarti “key tidak cocok / salah custody copy”, bukan corruption backup.

### S3 — Manifest mismatch

Probe mengubah satu hex digit `snapshotSha256` di signed manifest file. Manifest tetap well-formed dan tetap memakai signature lama. Hasil:

- `verification.result=fail`
- `manifestHashMatch=false`
- `signatureValid=false`
- `catalogAnchorValid=true`
- drill berhenti sebelum decrypt/scratch
- production untouched

Namun reason yang diberikan adalah:

> `encrypted payload hash, byte size, or protection metadata mismatch`

Ini **secara kontrol aman tetapi secara diagnostik menyesatkan**. File yang dimutasi adalah manifest; `payloadHashMatch=false` dalam evidence juga terjadi karena hash plaintext payload yang ditandatangani tidak lagi cocok dengan metadata manifest yang diubah, bukan karena file payload berubah. Operator dapat mengganti/recopy payload yang sebenarnya sehat sementara root cause ada di manifest atau signature.

### S4 — Restore partial/interrupted

Probe memberi database padding ±96 MiB, memulai protected restore drill pada child process, lalu mengirim `SIGKILL` setelah `restored.sqlite` terlihat. Evidence aktual:

- child exit: `SIGKILL`
- tidak ada `completed.json`
- tidak ada row `backup_restore_drill_runs` — artinya tidak ada success evidence yang bisa dipakai untuk gate berikutnya
- scratch berisi:
  - copy `.ksbrpkg` sebesar 102.527.976 byte
  - `restored.sqlite` sebesar 102.526.976 byte
- dalam run ini `restored.sqlite` sudah lengkap (`fraction=1`) dan `PRAGMA integrity_check=ok`, tetapi **tidak ada evidence resmi yang membuktikan itu** karena process mati sebelum drill finish/evidence commit

Implementasi normal memang melakukan `rmSync(scratch, recursive, force)` pada `finish()` dan mencatat `scratchCleanup=pass`. Tetapi cleanup itu tidak dapat berjalan pada hard process kill/power loss. Search implementation tidak menemukan reaper/startup reconciliation untuk orphan `drill-*` scratch; satu-satunya cleanup adalah best-effort di proses drill yang masih hidup.

Penilaian:

- **Fail-closed pada authorization/evidence:** ya. Tidak ada `pass` palsu.
- **Risiko menyesatkan/hygiene:** tinggi. Operator yang membaca dokumen positive-path dapat menganggap scratch cleanup selalu terjadi. Pada interupsi nyata, plaintext database dapat tertinggal tanpa marker failure yang tersimpan.

### S5 — Volume penuh simulasi

Fault injection menulis 4.096 byte pertama `restored.sqlite`, lalu melempar `ENOSPC`. Hasil:

- drill `status=fail`
- `failureReason='ENOSPC: no space left on device, write'`
- `encryptionProved=true` karena decrypt package berhasil sebelum write
- `scratchRestoreResult=not_run`
- evidence failure tersimpan di `backup_restore_drill_runs`
- evidence internal mencatat `scratchCleanup='pass'`
- scratch drill entries kosong setelah cleanup
- production untouched

Penilaian: fail-closed dan cleanup normal bekerja saat proses tetap hidup. Pesan OS mentah benar tetapi minim konteks operator: tidak menyebut bahwa write scratch yang gagal, tidak menyebut cleanup, dan tidak memberi tindakan berikutnya.

## Temuan prioritas

### N1 — Manifest mismatch dapat dilaporkan sebagai payload mismatch (medium, operator diagnostics)

Dampak: saat insiden, operator dapat menyalahkan/recopy artifact payload yang salah. Control plane tetap aman; ini bukan silent-success. Karena freeze implementation, lane ini hanya mendokumentasikan. Rekomendasi non-binding untuk lane implementation masa depan: reason selection harus memprioritaskan manifest/signature mismatch ketika `manifestHashMatch=false` atau `signatureValid=false`.

### N2 — Interrupted restore dapat meninggalkan plaintext scratch tanpa failure evidence (high, data hygiene / operator expectation)

Dampak: plaintext database atau copy package dapat tersisa di scratch setelah process kill/power loss. Tidak ada evidence row dan tidak ada reaper otomatis. Ini tidak membuka production activation, tetapi dapat membocorkan data jika scratch root tidak dilindungi/dibersihkan manual. Runbook darurat harus memperlakukan setiap `drill-*` orphan sebagai sensitif dan menghapusnya setelah insiden.

### N3 — Kegagalan ENOSPC fail-closed tetapi pesan operator minimal (low-medium, operasional)

Dampak: operator tahu disk penuh secara teknis, tetapi tidak diberi konteks bahwa restore scratch gagal dan harus membebaskan ruang lalu mengulang drill dari awal. Evidence internal lebih informatif daripada top-level message.

### N4 — Absence of evidence pada interrupt tidak berubah menjadi failure record (medium, auditability)

Dampak: untuk process kill, audit trail tidak berisi failure drill sama sekali. Ini lebih aman daripada mencatat pass, tetapi investigasi operator hanya melihat “tidak ada evidence”, bukan “drill interrupted”. Interpretasinya bergantung pada operator memahami bahwa absence of evidence adalah failure.

## Yang sudah fail-closed dengan pesan relatif jelas

- Payload corrupt/bitflip dihentikan pada authenticity verification sebelum decrypt.
- Wrong key tidak menghasilkan plaintext dan tidak membocorkan private key dalam error.
- Envelope malformed/truncated/bitflip tidak dapat didekripsi menjadi plaintext yang diterima.
- ENOSPC saat proses hidup tercatat sebagai drill failure dan scratch dibersihkan.

## Yang berpotensi menyesatkan operator

- Manifest mismatch dapat memakai payload-mismatch wording (N1).
- Positive-path evidence `scratchCleanup=pass` tidak berlaku untuk hard interruption; plaintext dapat tertinggal (N2).
- ENOSPC dan wrong-key messages teknis benar tetapi tidak memberi next-action operator (N2/N3).
- Interruption tidak membuat failure record eksplisit; absence of evidence harus diperlakukan sebagai failure (N4).

## Rekomendasi runbook sementara tanpa mengubah implementation

1. Setiap restore drill yang tidak memiliki row/evidence `pass` harus dianggap gagal, termasuk jika file `restored.sqlite` terlihat lengkap dan `integrity_check=ok`.
2. Setelah process kill, crash, power loss, atau terminal tertutup saat drill, owner/operator harus memeriksa scratch root dan menghapus seluruh direktori `drill-*` orphan sebagai data sensitif.
3. Jika error menyebut payload mismatch tetapi payload recopy tidak menyelesaikan masalah, periksa manifest byte-for-byte dan signature/custody chain; jangan berasumsi payload yang rusak hanya dari wording tersebut.
4. Jika error `wrapped key unwrap failed`, treat sebagai salah key/custody copy terlebih dahulu; jangan menyatakan backup corrupt sebelum authenticity verification dan key custody dicek.
5. Untuk `ENOSPC`, bebaskan ruang pada volume scratch/backup, pastikan cleanup selesai, lalu ulang drill dari awal; jangan memakai file partial atau complete-looking dari run yang gagal.

## Artifact lane

- `ops/backup-restore-negative-2026-12/run-validation.mjs` — runner utama.
- `ops/backup-restore-negative-2026-12/backup-restore-negative-evidence.json` — evidence run aktual.
- `ops/backup-restore-negative-2026-12/interrupted-restore-child.mjs` — child process untuk kill drill.
- `ops/backup-restore-negative-2026-12/enospc-loader.mjs`, `fs-enospc-wrapper.mjs`, `enospc-restore-child.mjs` — fault injection volume penuh.
- `ops/backup-restore-negative-2026-12/fixture.mjs` — fixture ephemeral shared oleh runner.

Semua artifact berada di surface yang diizinkan (`ops/`, `docs/`). Tidak ada implementation fix yang dilakukan.
