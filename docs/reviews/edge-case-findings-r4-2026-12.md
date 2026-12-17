# Edge-case findings round 4 — 2026-12

- **Lane:** `test-deepen-edge-cases-r4`
- **Tanggal:** 2026-12-17 UTC
- **Base:** branch `x/test-deepen-edge-cases-r4` berakar pada `748586d` (base lane saat worktree dibuat; `origin/main` dapat bergerak setelahnya)
- **Freeze:** tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
- **Verdict ringkas:** **satu bug implementation baru ditemukan dan didokumentasikan tanpa fix** (R4-01): sale pada stok exact-zero gagal sebagai `cost unknown`, bukan `insufficient stock`, karena validasi cost exact berjalan sebelum validasi stok. Empat test backend round-4 hijau untuk BD-01 characterization, precision rupiah ratusan juta, dan race quantum scale-6. Browser QA juga hijau untuk edge protected-backup/restore-drill UI setelah harness test dilengkapi recovery-key fixture. BD-01 tidak di-fix dan tidak diklaim baru.

## Blocker/temuan implementation post-freeze

### R4-01 — Sale pada exact-zero stock gagal sebagai `cost unknown`, bukan `insufficient stock`

**Status:** implementation bug terkonfirmasi oleh probe deterministik. **Jangan fix selama freeze.** Ini bukan bug safety oversell: transaksi tetap fail-closed dan stok tidak menjadi negatif. Bugnya adalah **validation ordering/error classification** pada state operasional normal “stok habis tepat nol”.

#### Evidence perilaku

Probe single-process temporary (tidak di-commit):

1. purchase exact qty `1.000000` dengan cost exact;
2. sale pertama qty `1.000000` sukses sehingga exact stock menjadi `0`;
3. sale kedua qty `1.000000` dicoba dengan input exact valid.

Ekspektasi bisnis: error `insufficient stock`. Actual:

```text
Error: cost unknown: purchase movement with unit_cost required
  at exactAverageCost (.../src/posting.ts:490)
  at .../src/posting.ts:763
```

Race multiprocess round-4 juga menunjukkan kelas error yang sama pada loser ketika dua writer berebut quantum terakhir `0.000005`:

```text
{"worker":2,"error":"cost unknown: purchase movement with unit_cost required"}
```

Probe merah yang menuntut `/insufficient stock/` tidak di-commit agar canonical suite tetap hijau selama freeze. Test race yang di-commit tetap membuktikan invariant safety utama (satu winner, loser rollback penuh, stok akhir tepat nol) dan sementara menerima either `insufficient stock` atau `cost unknown` sebagai failure closed.

#### Root cause yang terlihat

- `src/posting.ts:762-764` menghitung `exactAverageCost` lebih dulu pada exact sale path.
- `src/posting.ts:777` baru kemudian menjalankan `assertStockAvailable`.
- `exactAverageCost` menjumlahkan `qty_scaled` bertanda pada movement yang memiliki cost. Karena sale movement juga membawa cost, saat stok habis tepat nol denominator costed quantity menjadi `0`; guard di `src/posting.ts:490` kemudian throw `cost unknown: purchase movement with unit_cost required` sebelum stock validation sempat menghasilkan `insufficient stock`.

#### Impact operasional

1. State normal “barang habis tepat nol” dilaporkan seolah ada evidence cost purchase yang hilang/corrupt.
2. UI/integrasi/operator tidak dapat membedakan kehabisan stok biasa dari masalah valuasi inventory tanpa membaca detail database.
3. Pada race, loser memang rollback aman, tetapi error operasionalnya dapat menyesatkan incident triage.
4. Karena exact-zero adalah boundary umum retail (item terjual habis), ini bukan edge teoritis murni.

#### Arah perbaikan post-freeze (bukan implementation sekarang)

Tetapkan ordering validasi secara eksplisit. Kemungkinan arah: preflight exact stock availability sebelum cost-floor valuation, atau special-case stock exact-zero agar menghasilkan `insufficient stock` tanpa mengorbankan semantics cost-floor/probe-budget. Karena ordering error juga dipakai dalam desain oracle cost-floor, perubahan harus direview terhadap probe accounting; jangan hanya memindahkan validasi tanpa regression security test. Tambahkan regression direct single-process untuk exact-zero stock dan pertahankan race scale-6.

## Karakterisasi BD-01 pada boundary WIB (bukan bug baru)

Round 4 tidak memperbaiki BD-01. Test characterization aktif membekukan waktu pada boundary UTC/WIB:

| Frozen instant UTC | WIB (`Asia/Jakarta`) | `documentDate` implementation saat ini | Interpretasi |
|---|---:|---:|---|
| `2026-12-06T16:59:59.999Z` | `2026-12-06 23:59:59.999` | `2026-12-06` | sama pada UTC dan WIB |
| `2026-12-06T17:00:00.000Z` | `2026-12-07 00:00:00.000` | `2026-12-06` | WIB sudah masuk 7 Desember, journal tetap UTC 6 Desember |

Nomor journal pada instant boundary juga memakai prefix `JRN/20261206/`. Ini adalah characterization atas root cause BD-01 yang sudah diketahui (`new Date().toISOString().slice(0, 10)`), bukan finding baru dan bukan perbaikan. Test ini harus diperbarui/dibalik saat BD-01 diperbaiki post-freeze.

## Coverage hijau yang ditambahkan

| Area edge case | Test/probe | Hasil | Invariant/behavior yang terbukti |
|---|---|---|---|
| Timezone boundary WIB | `tests/edge-operational-r4.test.ts` — `BD-01 characterization: frozen operational journal date remains UTC exactly at the WIB midnight boundary` | PASS | Behavior implementation saat ini terdokumentasi secara executable: tepat pada `17:00:00Z` journal operational tetap memakai tanggal UTC walaupun WIB sudah berganti hari. |
| Precision rupiah ratusan juta | `tests/edge-operational-r4.test.ts` — `hundreds-of-millions rupiah sale keeps half-up cent precision exactly through totals payments and journal` | PASS | `250000000.75 x 2.5 = 625000001.875` dibulatkan half-up tepat menjadi `62500000188` minor; tender `62500000200` memberi change `12` minor. Movement exact adalah `-2500000` scale-6, evidence line exact unit price `25000000075` minor, cash/revenue `62500000188` minor, COGS/inventory `125000` minor, dan total debit/credit journal `62500125188` minor. |
| Race quantum scale-6 tepat habis | `tests/edge-operational-r4.test.ts` + `tests/helpers/edge-r4-micro-sale-race-child.ts` — `two writer processes can consume exactly the last scale-6 stock quantum together and end at zero` | PASS | Supply awal `0.000010`; dua proses writer masing-masing menjual `0.000005`. Karena combined demand tepat sama dengan supply, **kedua sale sah** dan commit: dua sale movement, dua posting request, exact stock akhir `0` (bukan residual positif/negatif). |
| Race quantum scale-6 oversubscribed | `tests/edge-operational-r4.test.ts` + helper yang sama — `two writer processes cannot race the final scale-6 stock quantum into negative inventory` | PASS | Supply awal `0.000005`; dua proses masing-masing meminta `0.000005`. Tepat satu winner commit, loser fail-closed/rollback, hanya satu sale movement dan satu posting request, exact stock akhir `0` dan tidak pernah negatif. Kelas error loser masih longgar karena R4-01. |
| Backup/restore UI browser protected v2 | `tests/browser-qa/run.ts` — `captureBackupRestoreEdgeEvidence` | PASS (`npm run test:browser`) | Pada browser nyata: input dan submit copy plaintext disabled untuk backup protected v2 dengan penjelasan blocker terlihat; tidak ada kontrol production restore; operator dapat menjalankan drill non-produksi sampai banner `Uji restore file non-produksi lulus.` dan `Tidak ada data produksi yang diganti.`; count persisted `sale_documents`, `movements`, `payment_allocations`, dan `cash_sessions` tidak berubah oleh drill. Screenshot evidence: `backup-restore-edge-drill-pass-desktop.png`. |

## Perubahan harness browser yang diperlukan

Browser QA sebelumnya mem-provision public recovery key dan catalog, tetapi tidak menyediakan file private key owner yang memang menjadi precondition explicit endpoint drill (`KASIR_BACKUP_RECOVERY_KEY_FILE`). Akibatnya probe pertama gagal dengan HTTP 400 sebelum drill run dibuat. Itu adalah **kekurangan fixture/harness test**, bukan implementation bug: server fail-closed sesuai desain ketika owner recovery private key dependency tidak tersedia.

Lane ini hanya mengubah test harness agar:

1. ephemeral RSA private key fixture ditulis ke artifact ignored lokal `backup-key-custody/owner-recovery-private-key.pem` dengan mode `0o600` best-effort sesuai dukungan OS;
2. child API fixture menerima `KASIR_BACKUP_RECOVERY_KEY_FILE` yang menunjuk file ephemeral itu.

Tidak ada production key, secret nyata, atau implementation file yang diubah.

## Klasifikasi failure selama penulisan test

1. **Large-rupiah journal total awal** gagal karena oracle test salah mengabaikan COGS exact `125000` minor. Implementation menulis cash/revenue `62500000188` dan COGS/inventory `125000`; total debit/credit yang benar adalah `62500125188`. Ini kesalahan test, bukan bug.
2. **Movement quantity sign** awalnya diasumsikan positif. Sale movement memang menyimpan qty bertanda negatif (`-2500000` scale-6). Ini kesalahan test, bukan bug.
3. **`movements.unit_price_minor` tidak ada** pada schema fixture yang dipakai; evidence exact unit price sale berada pada `fraud_sale_line_evidence.unit_price_minor`. Assertion diarahkan ke evidence yang benar. Ini kesalahan test, bukan bug.
4. **Strict `/insufficient stock/` probe** gagal reproducibly sebagai `cost unknown` pada exact-zero stock. Ini implementation bug R4-01 di atas; probe merah tidak di-commit.
5. **Browser drill HTTP 400 awal** terjadi karena harness belum menyediakan owner recovery private key file. Ini kesalahan fixture/harness, bukan bug implementation; setelah harness dilengkapi, drill browser pass.

## Dedup terhadap round sebelumnya dan review lain

- `tests/edge-domain-cases.test.ts` sudah membuktikan digest reminder memakai business date yang flip pada `17:00 UTC` untuk `Asia/Jakarta` dan menolak abbreviation `WIB`; round 4 tidak menduplikasi digest/timezone parsing itu. Round 4 hanya mengkarakterisasi `documentDate` operational journal tepat pada boundary.
- Race coverage lama sudah mencakup oversell whole-unit, transfer race, sale-vs-close drawer race, dan drawer open-open race. Round 4 memilih boundary berbeda: quantum exact scale-6 terakhir (`0.000005`) dan exact-zero terminal state.
- Browser smoke lama sudah membuktikan backup kosong/inventory serta visibilitas kontrol create/verify/drill/copy. Round 4 tidak berhenti di visibilitas; ia menjalankan drill non-produksi nyata dari UI dan memeriksa non-mutasi business tables.
- Audit backup/restore lama sudah membahas copy validation, restore drill, retention, dan posture production restore. Round 4 hanya menambah runtime browser edge untuk protected-v2 plaintext-copy blocker plus drill pass/non-production evidence pada current HEAD.
- R4-01 tidak sama dengan bug oversell/negative-stock lama: invariant stok tetap aman. Ia adalah error-classification/validation-order bug pada exact-zero state.

## Batasan dan residual risk

- Test timezone memakai frozen `Date` pada direct service seam; ia mengkarakterisasi operational journal path, bukan seluruh deployment timezone/server/browser.
- Race memakai dua proses Node pada satu SQLite file lokal dengan barrier dan `PRAGMA busy_timeout`; ini membuktikan writer serialization lokal, bukan distributed database multi-writer.
- Browser drill fixture adalah protected v2 database-only backup tanpa external artifact bytes. Ia tidak membuktikan attachment artifact restore, copy-offsite fisik, network-copy semantics, continuity production activation, atau recovery custody nyata.
- Browser QA berada di `tests/browser-qa/` dan tidak masuk glob canonical `npm test`; evidence-nya harus dijalankan eksplisit dengan `npm run test:browser`.
- Assertion non-mutasi browser membaca count table persisted read-only setelah stimulus UI. Ini cocok untuk invariant exactly-once/non-production drill, tetapi bukan pengganti semantic equality database penuh.
- R4-01 belum diaudit exhaustive untuk semua caller cost valuation; lane ini hanya membuktikan sale exact path dan race final quantum.

## Verifikasi lane

| Gate | Hasil |
|---|---|
| `node --test tests/edge-operational-r4.test.ts` | PASS — 4/4 test |
| `npm run test:browser` | PASS — 42 deterministic surface/viewport smoke states plus backup/restore edge, accessibility, draft recovery, refund, dan multiuser evidence; failures `none`. Satu anti-slop warning existing pada `refund-cashier-external-claim-success/mobile` (`Rp24.000,12` overlap journal id) tetap tercatat dan tidak berubah oleh lane ini. |
| `npm run verify` | PASS — typecheck, exact-money static check (dengan baselined debt yang sudah ada), dan `1889` canonical tests pass, `0` fail. |

## Kesimpulan post-freeze

Round 4 menambah regression/characterization coverage yang layak dipertahankan pada timezone boundary, exact large-money arithmetic, inventory quantum race, dan protected backup/restore browser workflow. Satu implementation bug baru (R4-01) harus masuk backlog post-freeze bersama BD-01; tidak ada fix implementation yang dilakukan pada lane ini.
