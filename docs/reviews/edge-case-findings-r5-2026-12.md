# Edge-case findings round 5 — 2026-12

> **Catatan test-count:** exact count pada dokumen ini adalah **lane-time evidence** pada merge order/HEAD saat lane berjalan, bukan invariant current. Gate current adalah `npm run verify` exit 0 dan `fail 0`.


- **Lane:** `test-deepen-edge-cases-r5`
- **Tanggal:** 2026-12-17 UTC
- **Base:** `origin/main` pada branch `x/test-deepen-edge-cases-r5`
- **Freeze:** tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
- **Verdict ringkas:** **satu bug implementation baru ditemukan dan didokumentasikan tanpa fix** (R5-01): recount/second count opname untuk variance non-zero dapat dilakukan oleh actor yang sama tanpa owner approval atau penanda `same_actor_recount`. Lima test backend round-5 hijau untuk shift open/close boundary, final quantum piutang satu minor, isolasi multi-user opname, export saat write concurrent, dan session expiry pada mutation transaction. Temuan lama BD-01, EXP-01, DV-01, dan R4-01 tidak diduplikasi.

> **Lifecycle/disposition note 2026-12-17:** R5-01 sekarang terindeks di `docs/reviews/README.md` dan tercatat sebagai temuan wave-5 tanpa lane di `docs/ops/post-migration-sequencing-plan.md`. Statusnya tetap **OPEN — belum ada lane implementation atau owner decision**. Lane 17 operator-error clarity bukan coverage untuk kontrol segregation-of-duties opname. Bila exception staffing kecil dipertahankan, owner harus memutuskan eksplisit mekanisme/evidence `same_actor_recount`; otherwise strict rejection adalah arah kontrol. Catatan ini lifecycle metadata inbound dan tidak mengubah evidence probe.

## Blocker/temuan implementation post-freeze

### R5-01 — Recount opname variance non-zero tidak menegakkan actor berbeda atau exception `same_actor_recount`

#### Evidence spec

`docs/decisions/0014-exact-money-and-control-floor-owner-decisions.md` section stock-opname control floor (baris 62) menyatakan: recount/second count untuk variance non-zero idealnya dilakukan actor berbeda; exception staffing kecil harus owner-approved dan ditandai `same_actor_recount`.

#### Evidence perilaku

Probe service-level read-only terhadap implementation frozen:

1. counter `probe-counter` submit count pertama `9` terhadap book qty `10` sehingga variance non-zero `-1`;
2. reviewer berbeda meminta recount;
3. counter yang sama submit recount `8` dengan idempotency key baru.

Hasil probe: submission kedua **diterima** dan kedua observation committed:

```json
{"outcome":"accepted","rows":[{"attempt_no":1,"actor_user_id":"probe-counter","counted_qty_scaled":9000000},{"attempt_no":2,"actor_user_id":"probe-counter","counted_qty_scaled":8000000}]}
```

Probe ini tidak di-commit sebagai regression test merah agar canonical suite tetap hijau; coverage hijau yang di-commit menegaskan jalur valid ketika user kedua yang melakukan recount.

#### Root cause yang terlihat

- `src/opname/session-service.ts:341-343` hanya memvalidasi status session `counting` dan state line `pending`/`recount_requested`.
- `src/opname/session-service.ts:352-366` langsung membuat observation attempt berikutnya tanpa membandingkan actor dengan actor observation sebelumnya, tanpa memeriksa apakah variance non-zero, dan tanpa cabang owner-approved exception/`same_actor_recount`.
- Schema/code yang terlihat tidak memiliki penanda `same_actor_recount` maupun mekanisme exception owner-approved khusus recount.

#### Impact operasional

Independent second count untuk variance non-zero dapat dipalsukan oleh counter yang sama: cukup meminta recount melalui reviewer lalu mengubah atau mengulangi hitungan sendiri. Ini melemahkan kontrol blind count/segregation of duties pada titik yang memang dirancang untuk mendeteksi selisih stok. Karena observation immutable, hasilnya tetap teraudit, tetapi audit hanya menunjukkan setelah fakta bahwa kontrol independen tidak terjadi; sistem tidak fail-closed atau menandai exception seperti baseline owner.

#### Arah perbaikan post-freeze (bukan implementation sekarang)

Saat line berada pada `recount_requested` dan variance observation sebelumnya non-zero, domain sebaiknya menolak count attempt berikutnya dari `actor_user_id` yang sama kecuali ada exception owner-approved explicit yang disimpan dan teraudit sebagai `same_actor_recount`. Jika owner memutuskan exception tidak diperlukan, tolak tanpa cabang. Perlu migration/design terpisah untuk evidence exception bila cabang itu dipertahankan.

## Coverage hijau yang ditambahkan

| Area edge case | Test | Hasil | Invariant yang terbukti |
|---|---|---|---|
| Concurrent shift open/close boundary | `tests/edge-operational-r5.test.ts` — `concurrent shift close and reopen serialize...` + `tests/helpers/edge-r5-shift-open-close-child.ts` | PASS | Close valid selalu commit atau menunggu writer lock lalu commit. Reopen concurrent hanya boleh memiliki dua outcome konsisten: (a) open serialized sebelum close sehingga ditolak/rollback tanpa session atau posting request baru, atau (b) close serialized lebih dulu sehingga satu session baru terbuka. Tidak pernah ada dua open drawer untuk `(location, device)` dan snapshot cash close tetap milik shift lama. |
| Piutang partial-payment exact-final-quantum | `tests/edge-operational-r5.test.ts` — `piutang final one-minor quantum is exact...` | PASS | Invoice `101` minor dibayar partial `100` minor sehingga sisa tepat `1` minor. Allocation `2` minor ditolak sebelum ceiling tanpa payment/allocation/posting request; key yang sama kemudian dapat dipakai untuk payload valid. Tender gross `2` minor dengan cash change `1` minor men-net tepat `1` minor, outstanding menjadi exact zero, status projection `paid`, dan replay idempotent tidak menambah dokumen. |
| Opname multi-user isolation | `tests/edge-operational-r5.test.ts` — `opname count idempotency is user-isolated...` | PASS | Idempotency count mengikat `actorUserId`; user kedua tidak dapat mereuse key/count payload user pertama tanpa conflict atau duplicate observation. Recount oleh user kedua membuat attempt baru tanpa mengubah observation pertama, actor evidence kedua user tetap terpisah, reviewer berbeda dapat menerima variance `-1`. |
| Export saat data berubah mid-stream/concurrent | `tests/edge-operational-r5.test.ts` — `stock export under concurrent purchase writes...` + `tests/helpers/edge-r5-purchase-writer-child.ts` | PASS | Selama writer process lain commit 24 purchase, setiap response export kartu stok tetap CSV utuh dengan BOM, detail rows, dan summary. Running saldo setiap row konsisten terhadap masuk/keluar, total summary cocok dengan detail, saldo awal/akhir konsisten. Snapshot boleh sebelum atau sesudah commit writer, tetapi tidak torn/partial/mixed arithmetic. |
| Session expiry mid-transaction boundary | `tests/edge-operational-r5.test.ts` — `expired session actor snapshot is revalidated...` | PASS | Actor snapshot yang session row-nya sudah expired tetap divalidasi ulang oleh `requireCapability` di dalam canonical mutation transaction. Count opname ditolak `access denied`; tidak ada observation, posting request, perubahan line state/version, atau session status/version. Ini menutup boundary expiry setelah caller memegang actor context tetapi sebelum mutation domain commit. |

## Klasifikasi failure selama penulisan test

1. **Fixture ordering piutang** — sale fixture awalnya dibuat sebelum cash session sehingga foreign key gagal. Diperbaiki di test dengan membuka drawer lebih dulu. Bukan implementation bug.
2. **Fixture export kosong** — export pertama dapat terjadi sebelum writer commit, sehingga tidak ada detail row. Test diperbaiki dengan seed purchase authoritative sebelum concurrent writer dimulai. Bukan implementation bug.
3. **Windows child-process cleanup** — temp directory kadang masih locked bila parent menunggu stdio `close`; menunggu process `exit` menyelesaikan race cleanup. Bukan implementation bug.
4. **Probe same-actor recount** — failure terhadap baseline owner di atas diklasifikasikan sebagai implementation bug R5-01 dan hanya didokumentasikan, tidak di-fix.

## Dedup terhadap round sebelumnya dan review lain

- Round 2 sudah membuktikan race **sale vs close drawer** dan reopen setelah close; round 5 tidak menduplikasi itu. Fokus round 5 adalah race **close shift lama vs open shift baru** pada device/location yang sama.
- Round 3 sudah membuktikan open-open race dan failure semantics export malformed; round 5 tidak menduplikasi. Fokus round 5 adalah export yang sedang/berpotensi berubah karena writer process lain, dengan validasi internal consistency CSV.
- Round 1/2 dan `receivables-payment.test.ts` sudah membuktikan partial payment, over-allocation, duplicate allocation, dan exact payoff pada amount besar. Round 5 hanya menutup quantum final **satu minor** dengan net tender melalui cash change dan reuse key setelah failure.
- Round 1 sudah menguji partial-count approval opname; round 5 tidak menduplikasi. Fokus round 5 adalah isolasi actor/idempotency multi-user pada recount.
- `identity-sessions.test.ts` sudah menguji expiry pada `resolveSession`; round 5 menguji revalidation live-session di dalam mutation domain, bukan login/session resolver unit behavior.
- Findings lama BD-01, EXP-01, DV-01, dan R4-01 tetap berlaku sesuai dokumen masing-masing dan tidak diklaim baru.

## Batasan dan residual risk

1. Export probe memakai concurrent writer process nyata, tetapi scheduler OS tidak menjamin setiap run benar-benar memotong titik internal CSV generation. Karena implementation saat ini materializes rows sebelum response, invariant consistency tetap terverifikasi; bukti ini bukan proof formal untuk semua kemungkinan interleaving.
2. Session expiry test mengubah expiry setelah actor context dibentuk tetapi sebelum mutation domain dipanggil. Ia membuktikan revalidation di dalam transaction boundary domain, bukan clock crossing di tengah beberapa millisecond commit yang tidak dapat dikontrol deterministik tanpa instrumentation implementation.
3. R5-01 didokumentasikan dari probe service-level deterministic. Tidak ada fix atau test merah committed karena implementation surface frozen dan canonical verify harus tetap hijau.

## Verifikasi lane

- `node --test tests/edge-operational-r5.test.ts` — **PASS, 5/5**.
- `npm run typecheck` — **PASS**.
- `npm run verify` — **PASS, exit 0; 1900/1900 tests pass, 0 fail** (termasuk typecheck dan exact-money static check).

## Kesimpulan post-freeze

Round 5 menambahkan regression coverage hijau untuk lima seam edge-case tersisa tanpa menduplikasi round 1-4. Satu gap implementation nyata ditemukan pada kontrol independent recount opname (R5-01). Sesuai freeze, tidak ada perubahan implementation; perbaikan harus menunggu lane post-freeze/owner gate.
