# Edge-case findings round 3 — 2026-12

- **Lane:** `test-deepen-edge-cases-r3`
- **Tanggal:** 2026-12-16 UTC
- **Base:** `origin/main` pada branch `x/test-deepen-edge-cases-r3`
- **Freeze:** tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
- **Verdict ringkas:** **dua bug implementation baru ditemukan dan didokumentasikan tanpa fix**: validasi tanggal export/report menerima tanggal kalender mustahil (EXP-01), dan replay drawer-variance tidak mengikat `supersedesDecisionId` (DV-01). Enam test hijau baru menutup cash-session boundary, multi-device conflict, drawer variance threshold, export failure semantics, dan print scoping. BD-01 dari round 1 tidak diduplikasi.

## Blocker/temuan implementation post-freeze

### EXP-01 — Export/report menerima tanggal kalender mustahil dan mengeluarkan CSV/JSON 200

**Status:** implementation bug terkonfirmasi oleh probe read-only. **Jangan fix selama freeze.**

#### Evidence perilaku

Probe server nyata pada fixture owner menghasilkan:

```text
/api/accounting/trial-balance/export?...&to=2026-02-29...       => 200 text/csv attachment; filename="neraca-saldo-2026-02-29.csv"
/api/accounting/income-statement/export?...&to=2026-04-31...    => 200 text/csv attachment; filename="laba-rugi-2026-04-31.csv"
/api/piutang/open-items/export?...&asOfDate=2026-02-29          => 200 text/csv attachment; filename="piutang-aging-2026-02-29.csv"
/api/piutang/open-items?...&asOfDate=2026-02-29                 => 200 application/json
```

`2026-02-29` dan `2026-04-31` bukan tanggal kalender valid (2026 bukan leap year; April hanya 30 hari). Endpoint seharusnya gagal validasi 400 seperti input `not-a-date`; instead mereka diperlakukan sebagai input sah dan bahkan masuk filename export.

#### Root cause yang terlihat

Validator memakai regex bentuk `YYYY-MM-DD` plus `Date.parse`, tetapi JavaScript menormalisasi overflow day pada input ISO:

```text
Date.parse('2026-02-29T00:00:00Z') => finite (dinormalisasi ke 1 Maret)
Date.parse('2026-04-31T00:00:00Z') => finite (dinormalisasi ke 1 Mei)
```

Path yang terlihat:

- `src/server/http.ts:2475` `optionalQueryDate` hanya memeriksa regex, bukan round-trip kalender.
- `src/accounting/read-models.ts:124` `assertDate` memakai `Date.parse` tanpa membandingkan year/month/day hasil parse dengan input.
- `src/receivables/read-models.ts:8` `day` memakai pola yang sama.
- Filename export kemudian memakai tanggal input mentah di `src/server/http.ts:2599-2600`, `src/server/http.ts:2606`, `src/server/http.ts:2638`, dan `src/server/receivables-routes.ts:161`.

Sebaliknya `src/customer-credit/policy.ts` sudah memiliki pola validasi kalender round-trip (`Date.UTC` lalu bandingkan komponen) yang dapat menjadi arah perbaikan post-freeze.

#### Impact operasional

1. User/integrasi dapat mengira export dibatasi pada tanggal mustahil yang mereka ketik, padahal sistem menormalisasi tanggal dalam perhitungan aging/report — filter yang diterapkan bukan filter yang diminta.
2. Nama file menyimpan tanggal mustahil (`2026-02-29`) sehingga evidence operasional/audit tidak konsisten dengan tanggal evaluasi sebenarnya.
3. API JSON non-export `/api/piutang/open-items` juga menerima `asOfDate` mustahil, jadi ini bukan hanya masalah formatting CSV.
4. Error semantics menjadi tidak konsisten: `not-a-date` menghasilkan 400, tetapi tanggal malformed secara kalender menghasilkan 200.

#### Arah perbaikan post-freeze (bukan implementation sekarang)

Buat satu validator kalender shared yang menolak overflow day/month dengan round-trip komponen UTC, lalu pakai di query accounting, read-model piutang, date input payment/report/export, dan path operasional lain yang saat ini memakai `Date.parse` sebagai validasi tanggal. Tambahkan regression test HTTP untuk `2026-02-29`, `2026-04-31`, dan leap-year valid `2028-02-29`.

### DV-01 — Drawer-variance replay tidak mengikat `supersedesDecisionId`

**Status:** implementation bug terkonfirmasi oleh probe read-only. **Jangan fix selama freeze.**

#### Evidence perilaku

Probe direct service:

1. decision pertama dibuat untuk satu closed cash session;
2. decision kedua dibuat dengan idempotency key `probe-supersede` dan `supersedesDecisionId` menunjuk decision pertama;
3. key `probe-supersede` kemudian dipakai ulang dengan `cashSessionId`, `decision`, dan `reason` sama tetapi **tanpa** `supersedesDecisionId`.

Actual:

```text
omitted-supersedes retry => returned replay {"decisionId":"dvd_c0e07947-...","journalId":"jrn_2da18466-..."} expected idempotency conflict
```

Menurut kontrak idempotency repo, key sama dengan payload berbeda harus conflict, bukan replay. `supersedesDecisionId` adalah business payload material karena menentukan decision aktif mana yang dikoreksi/dibalik.

#### Root cause yang terlihat

`src/accounting/drawer-reconciliation.ts:584-594` hanya membandingkan `cashSessionId`, `decision`, dan `reason` pada replay. Ia tidak menyimpan/membandingkan canonical payload dan tidak membandingkan `supersedesDecisionId`.

Terkait, `decisionPayload` di `src/accounting/drawer-reconciliation.ts:338-346` juga tidak memasukkan `supersedesDecisionId`. Akibatnya approval consume payload untuk keputusan supersede tidak secara eksplisit mengikat target koreksi yang dilihat/disetujui approver.

#### Impact operasional

1. Retry yang kehilangan field `supersedesDecisionId` dapat dilaporkan sukses/replay seolah intent koreksi sama, padahal payload berbeda.
2. Client yang salah mengirim partial body tidak mendapat sinyal konflik; ini menyembunyikan bug integrasi pada money-integrity workflow.
3. Approval evidence tidak lengkap mengikat target supersede, sehingga approver tidak melihat satu dimensi material koreksi.

#### Arah perbaikan post-freeze (bukan implementation sekarang)

Masukkan `supersedesDecisionId` (atau canonical absence/presence-nya) ke payload approval dan replay comparison, idealnya lewat canonical payload hash seperti posting seam lain. Tambahkan regression test: replay exact harus sukses; key sama tanpa `supersedesDecisionId` atau dengan target berbeda harus conflict tanpa side effect.

## Coverage hijau yang ditambahkan

| Area edge case | Test | Hasil | Invariant yang terbukti |
|---|---|---|---|
| Cash session exact boundary dan failure atomicity | `tests/edge-operational-r3.test.ts` — `drawer open and close preserve zero/one-minor boundaries while sub-minor failures do not consume idempotency keys` | PASS | Opening float nol dan counted cash satu minor bekerja exact. Input sub-minor open/close ditolak tanpa membuat `posting_requests` atau menutup session; key close yang gagal dapat dipakai ulang untuk payload valid dan retry success bersifat idempoten. |
| Multi-device same-user conflict | `tests/edge-operational-r3.test.ts` — `same user on a second device cannot reuse or cross-post the first device drawer and conflicting keys fail atomically` | PASS | User yang sama di device kedua tidak dapat memakai/menutup drawer device pertama. Key sale yang sama pada drawer/device kedua menghasilkan `idempotency key conflict` tanpa sale/movement tambahan; fresh cross-device sale/close gagal tanpa `posting_requests` atau perubahan stok. |
| Cash session open-open race | `tests/edge-operational-r3.test.ts` + `tests/helpers/edge-r3-drawer-open-child.ts` — `two writer processes cannot open duplicate cash sessions for one device and location` | PASS | Dua proses writer nyata tidak dapat membuka dua session untuk `(location, device)` sama. Tepat satu winner, loser ditolak, hanya satu row `cash_sessions`, dan hanya satu posting request yang commit. |
| Drawer variance approval boundary | `tests/edge-operational-r3.test.ts` — `drawer variance approval threshold is exact at the one-minor boundary` | PASS | Policy `amount_minor > 1` tidak mensyaratkan approval pada variance tepat satu minor; journal short memakai amount exact `1` minor. Variance dua minor memerlukan approval dan kegagalan itu tidak menulis journal/decision/posting request. |
| Export failure semantics | `tests/edge-operational-r3.test.ts` — `export failures stay structured JSON errors rather than partial CSV downloads` | PASS | Malformed date, repeated query key, invalid aging date, dan wrong stock view menghasilkan 400 JSON `validation`, bukan `text/csv`, tidak ada `content-disposition`, dan tidak ada BOM/partial CSV. |
| Print scoping/failure containment | `tests/client-report-export-ui.test.ts` — `print controls stay scoped to a loaded report and print CSS suppresses mutation surfaces` | PASS | Print hanya aktif pada scope laporan yang bermakna: accounting menunggu `exportable`, piutang menunggu location authoritative, stock menunggu kartu spesifik. CSS print menyembunyikan navigasi, mutation controls, dan error banner transient. |

## Klasifikasi failure selama penulisan test

1. Failure awal `assert.notMatch is not a function` adalah kesalahan API assertion test pada versi Node yang dipakai, bukan implementation bug. Assertion diubah ke pemeriksaan regex boolean yang kompatibel.
2. Probe EXP-01 dan DV-01 adalah implementation bug. Keduanya didokumentasikan di atas; test merah tidak di-commit agar suite tetap hijau selama freeze.

## Dedup terhadap round sebelumnya dan review lain

- BD-01 business-date UTC vs Asia/Jakarta tetap blocker round 1 dan tidak diprobe ulang di sini. Observasi bahwa journal drawer-variance juga memakai `new Date().toISOString().slice(0, 10)` (`src/accounting/drawer-reconciliation.ts:475` dan `:625`) adalah perluasan evidence BD-01, bukan bug baru.
- R2-06 exact/legacy drawer precision conflict sudah didokumentasikan sebagai fixed di adversarial round 3 dan sudah punya API coverage. Round 3 tidak menduplikasi conflict pair tersebut; ia hanya menambah boundary zero/one-minor dan atomicity key pada input sub-minor.
- R2 edge tests sudah mencakup race sale-vs-close dan reopen session. Round 3 menambah race open-open dan cross-device same-user conflict, bukan duplikasi.
- Export happy path byte-level UI/browser sudah PASS pada browser QA r5/r7. Round 3 hanya menambah failure semantics invalid query dan menemukan gap validasi kalender.

## Batasan dan residual risk

- Probe multi-device dilakukan pada service seam dengan identity rows nyata; ia membuktikan invariant domain/device binding, bukan serangan HTTP tambahan karena HTTP memang server-derives device dari session.
- Probe multiprocess memakai dua proses Node pada satu SQLite file lokal dengan `PRAGMA busy_timeout`; ini membuktikan serialisasi writer lokal, bukan distributed multi-writer database.
- Test print adalah static contract UI/CSS karena `window.print()` adalah browser dialog dan failure printer fisik tidak dapat diobservasi oleh `node:test`; tidak ada klaim ESC/POS/hardware behavior. Belum ada receipt/ESC-POS printer path di codebase — satu-satunya print surface adalah print laporan browser.
- EXP-01 juga dapat memengaruhi path date-validation lain yang memakai `Date.parse`; audit exhaustive semua path sengaja tidak dilakukan dalam lane ini.
- Race keputusan drawer-variance konkuren (dua proses memutuskan variance untuk session sama) belum diprobe; schema perlu diperiksa untuk unique constraint active-decision sebelum mengklasifikasikannya.

## Kesimpulan post-freeze

Round 3 menambah enam test hijau yang layak dipertahankan dan menemukan dua implementation bug baru (EXP-01, DV-01) tanpa mengubah implementation surface. Keduanya harus masuk backlog post-freeze bersama BD-01; tidak ada fix yang dilakukan pada lane ini.
