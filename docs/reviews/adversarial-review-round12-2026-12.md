> **Status arsip: SUPERSEDED — digantikan oleh [Adversarial Review Round 13](adversarial-review-round13-2026-12.md).** Round 13 mengoreksi kegagalan harness positive-chain round 12 dan membuktikan chain EM-6..EM-10 pass end-to-end, sambil mengonfirmasi clone replay serta trigger-drop consistent forgery masih hidup sebagai residual boundary/accepted-risk. Dokumen ini dipertahankan sebagai evidence historis dan bukan current gate verdict.

# Adversarial Review Round 12 — Verifikasi Final Endgame Exact-Money

**Tanggal:** 2026-12-13
**Base:** `origin/main` = `96a9c52` (`fix: anchor exact-money evidence validation`)
**Reviewer:** adversarial round 12, read-only terhadap repo; semua probe dieksekusi di `%TEMP%\kasir-r12-*` di luar repo.
**Metode:** eksekusi nyata packaged CLIs (`exact-money-operator-entrypoint.ts`, `exact-money-production-migration.ts`) — bukan membaca test, bukan inferensi dari source.

## Verdict akhir: **NO-GO**

Definitif dan tidak nyaman, tapi jujur. Dua dari tiga bypass baru yang dimungkinkan desain anchor **berhasil dieksekusi** di `96a9c52`, dan positive chain end-to-end **tidak terbukti penuh** di round ini. Detail di bawah, semua dengan bukti eksekusi.

---

## 1. Repro serangan round 11 — SEMUA fail-closed: **PASS**

Setup genuine dibuat dengan evidence CLI asli (exit 0, artifact lengkap + audit anchor tertulis), lalu artifact dimutasi pada copy dan migration CLI asli dijalankan. Hasil (`kasir-r12-negative/results.json`, 22 rows):

| Serangan round 11 | Exit | Schema | Pesan aktual |
|---|---|---|---|
| EM-6 `reverseSqlRollback=true` | 1 | 23 | `exact-money evidence trust anchor failed: artifact root bytes do not match the database-durable trusted manifest` |
| EM-6 `ownerAccepted=false` + rebound non-owner | 1 | 23 | sama — anchor byte mismatch |
| EM-6 `remainingWriterCount=99` + `idleObservationSeconds=0` | 1 | 23 | sama |
| EM-6 `singleWriter=false` | 1 | 23 | sama |
| EM-7 `acceptedBy='not-an-owner'` | 1 | 901 | sama — anchor byte mismatch |
| EM-7 window diganti konsisten (artifact saja) | 1 | 901 | `artifact execution window does not match the operator-recorded maintenance window` |
| EM-7 artifact rebound ke owner lain (owner kedua aktif penuh: user+role+device+session) | 1 | 901 | `operator evidence anchor actor does not match the migration actor` |
| EM-7 process-list forgery | 1 | 901 | `serial integration lock was not acquired through the operator evidence CLI` |
| EM-7 cross-installation | 1 | 901 | `semantic snapshot artifact is not installation-bound` |
| Positive controls (EM-6, EM-7) | **0** | 901/902 | — |

Catatan metodologi jujur: probe owner-rebound pertama gagal karena alasan berbeda (session tidak lengkap di fixture saya); saya perbaiki fixture dengan device+session aktif penuh dan re-run — tetap fail-closed dengan pesan anchor yang benar. Juga dicatat: mayoritas mutasi semantic EM-6/EM-7 sekarang tertangkap di **byte-hash anchor**, bukan di validator semantic kanonik — anchor bekerja sebagai lapisan pertama, sesuai desain.

Replay/live-DB dan concurrency sesuai ekspektasi round 11: run kedua di DB yang sama ditolak (`EM-7 requires hash-locked EM-6 lane-local schema 901; current schema is 902`), concurrency dua CLI menghasilkan tepat satu sukses satu gagal.

## 2. Positive chain EM-6..EM-10 — **TIDAK TERBUKTI PENUH** (blocking)

Dieksekusi persis metodologi probe round 11 item 1 (orchestrator yang sama, window/actor segar, drill adapter sama):

```
evidence-em6 exit=0 schema=23
em6-migrate  exit=0 schema=901
evidence-em7 exit=0 schema=901
em7-migrate  exit=0 schema=902
evidence-em8 exit=0 schema=902
em8-migrate  exit=0 schema=903
em9-control-ddl exit=0 schema=904
evidence-em9 exit=0 schema=904
em9-activate exit=0 schema=904
em10-control-ddl exit=0 schema=905
--- orchestrator berhenti di sini, exit code 4 ---
```

`evidence-em10` **tidak pernah diluncurkan** (tidak ada file output step-11); tidak ada `error`/`finishedAt` di summary. Ini kegagalan probe harness (script round-11 yang saya adaptasi), kemungkinan besar artefak adaptasi — **bukan** bukti defect produk. Tapi honest adversarial tidak boleh mengklaim sebaliknya: **di round ini positive chain tidak terbukti end-to-end**. Yang terbukti: tidak ada over-correction di EM-6..EM-9 migration + EM-9 activation + EM-10 control DDL — semua pass dengan anchor aktif. Yang **belum** terbukti di `96a9c52`: evidence CLI slice `em10` dan retirement final. Ini sendiri bukan NO-GO, tapi meniadakan klaim "positive chain tetap pass penuh" dan harus dilengkapi sebelum sign-off.

## 3. Bypass baru terhadap anchor — **2 DARI 3 BERHASIL** (critical)

### 3a. Tamper owner registry — fail-closed: PASS

Menonaktifkan owner ataupun menghapus role owner di copy DB → migration exit 1, `migration actor is not an active owner in this installation`. Validasi registry live bekerja.

### 3b. Tamper operator-recorded window — **BYPASS BERHASIL** (critical)

- UPDATE biasa ke `audit_events` → ditolak trigger: `audit immutable: append correction events instead`. Bagus.
- **Tapi**: attacker yang sama yang bisa menulis artifact directory di host yang sama dapat (1) `DROP TRIGGER audit_events_no_update/no_delete`, (2) mengubah row audit anchor (`after_json` window + `artifactHashes` + `payload_hash` yang konsisten), (3) mengganti artifact root dengan forgery yang konsisten. Hasil eksekusi: **migration exit 0, schema 902** — migration irreversible jalan dengan window dan manifest palsu.

Ini bukan serangan teoritis di luar model: di deployment SQLite single-machine, **siapa pun yang bisa menulis artifact directory bisa menulis file database** — capability class-nya identik. Anchor yang tinggal di database yang sama dengan trust domain artifact adalah **sirkularitas yang sama persis seperti round 11, hanya turun satu level**. Tidak ada komponen di migration path yang memverifikasi keberadaan trigger audit, bentuk schema audit, atau `payload_hash` row anchor — jadi proteksi DML-trigger murni kosmetik terhadap attacker file-level. ADR-0020/commit `96a9c52` mendokumentasikan boundary "same-host attacker yang menulis keduanya di luar threat model"; boundary itu membuat kontrol ini **deteksi operator-error, bukan assurance adversarial** — dan dokumen/runbook harus mengatakannya apa adanya, atau kontrolnya diperkuat (verifikasi trigger presence + payload hash chain + schema shape saat migration).

### 3c. Replay artifact di clone byte-identical — **BERHASIL di kedua clone** (high)

Copy byte-identical DB + artifact root ke dua direktori independen: `clone-a` exit 0 schema 902, `clone-b` exit 0 schema 902. Artifact evidence yang sama sah dipakai berulang di copy database berbeda — tidak ada consumption/nonce binding yang mencegah replay cross-clone. Jika boundary ini disengaja, harus tertulis eksplisit sebagai accepted risk dengan justifikasi; sekarang operasionalnya berarti artifact rehearsal tidak membuktikan apa-apa tentang instance yang dimigrasi selain "pernah ada window sah di salah satu copy database ini".

## 4. `npm run verify` — PASS

Exit 0. **1590 pass / 0 fail** (durasi ~34s), termasuk `exact-money-r11-trust-anchor.test.ts`, two-CLI production test, dan static exact-money checks. Tidak ada regresi test suite di `96a9c52`.

## 5. Celah baru dari anchor fix itu sendiri

1. **Anchor circular dalam satu trust domain** (lihat 3b) — design-level, bukan implementasi.
2. **Tidak ada verifikasi trigger/schema/payload-hash audit saat migration** — enabling gap untuk 3b; juga berarti kerusakan schema audit yang tidak disengaja (mis. maintenance manual) tidak terdeteksi.
3. **Tidak ada replay protection cross-clone** (lihat 3c) — artifact tidak consumed/dibinding ke instance identity unik di luar copy-able state.
4. **Runbook stale reference** — `docs/ops/exact-money-production-migration-runbook.md` masih menargetkan commit `1fc867c` sementara implementation surface berubah di `96a9c52`; runbook produksi yang menunjuk commit pre-anchor adalah defect operasional independen.
5. Observasi minor: error-path anchor membedakan "byte mismatch" vs "window mismatch" vs "actor mismatch" — berguna untuk operator, tapi juga memberi attacker oracle gratis untuk iterasi forgery. Tidak blocking, cukup dicatat.

## 6. Yang harus terjadi sebelum GO (minimum)

1. Migration/evidence path memverifikasi: trigger `audit_events_no_update/no_delete` ada, schema audit sesuai, dan `payload_hash` row anchor recompute-match — fail closed jika tidak. (Menutup 3b sebisa mungkin dalam model file-level; sisanya memang tidak bisa dipertahankan murni-software di SQLite single-user dan harus jadi accepted-risk eksplisit.)
2. Artifact consumption binding: migration menandai artifact hash sebagai consumed di database, atau anchor memasukkan instance nonce yang tidak ikut ter-copy sehingga replay cross-clone gagal — atau ADR eksplisit bahwa replay clone adalah accepted risk.
3. Positive chain EM-6..EM-10 penuh (termasuk evidence-em10 + retirement) dieksekusi ulang sampai selesai di commit final — round ini hanya terbukti sampai `em10-control-ddl`.
4. Runbook diperbarui ke commit final yang sebenarnya.
5. Dokumen threat model menyatakan dengan jelas: evidence anchoring adalah **deteksi kesalahan operator + tamper-evidence lemah**, bukan kontrol terhadap attacker dengan akses tulis filesystem host — karena di deployment ini kedua capability itu tidak terpisahkan.

### Penutup jujur

Dibanding round 11, fix anchor **nyata memperbaiki** lane artifact-only: semua serangan round 11 sekarang fail-closed dengan pesan yang tepat, dan tidak ada over-correction di slice yang terbukti. Tapi menyebut endgame ini "aman" akan mengulangi kesalahan validasi sirkular dalam bentuk baru: root of trust dipindahkan dari artifact ke audit row yang hidup di file yang sama-sama writable oleh attacker yang sama. Ditambah replay clone yang pass dan positive chain yang belum terbukti penuh, verdict definitif round ini adalah **NO-GO**.

## Bukti eksekusi (lokasi probe, luar repo)

- `C:\Users\patri\AppData\Local\Temp\kasir-r12-negative\results.json` — 22 rows serangan/replay/concurrency/anchor-bypass dengan exit code + stderr aktual.
- `C:\Users\patri\AppData\Local\Temp\kasir-r12-e2e\summary.json` — positive chain 10 langkah exit 0, orchestrator exit 4 sebelum evidence-em10.
- `C:\Users\patri\AppData\Local\Temp\kasir-r12-npm-verify.out` — npm verify 1590/1590.
- Probe artifacts/scripts: `kasir-r12-negative-probe.mjs`, `kasir-r12-owner-rebind-check.mjs` di `%TEMP%`.
