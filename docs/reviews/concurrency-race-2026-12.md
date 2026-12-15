# Concurrency Race Probe Operasional POS — 2026-12

- **Lane:** `audit/concurrency-race-probes`
- **Base audit:** `ba48998fadd6e7ae5353178c73398b530d666aad` (`origin/main` saat lane dimulai)
- **Tanggal probe:** 2026-12-15 UTC
- **Verdict ringkas:** **PROTECTED untuk empat skenario operasional pertama dan untuk sub-kasus idempotency key yang sama. Sub-kasus “logical sale yang sama tetapi key berbeda” saya klasifikasikan VIOLATED terhadap invariant POS strict exactly-once**, dengan catatan bahwa perilaku itu masih berada di luar janji idempotency key-scoped yang saat ini didokumentasikan.

Tidak ada file produksi `src/` yang diubah. Probe dan evidence mentah berada di jalur sementara/gitignored `artifacts/concurrency-race-probes/`, bukan bagian produksi.

## Ringkasan hasil

| # | Skenario | Verdict | Hasil empiris utama |
|---:|---|---|---|
| 1 | Dua kasir checkout unit terakhir yang sama | **PROTECTED** | 200/200 item hanya punya satu sale movement; stok akhir tepat 0; 0 oversell/negatif. |
| 2 | Dua open drawer session untuk lokasi+device yang sama | **PROTECTED** | 200/200 race menghasilkan tepat satu `201` dan satu `409`; 200 row race semuanya dapat ditutup; 0 row masih open. |
| 3 | Consume approval refund vs revoke approval yang sama | **PROTECTED** | 100 consume-first dan 100 revoke-first semuanya berakhir konsisten: 100 approval `consumed` dengan refund, 100 `revoked` tanpa refund; 0 kombinasi ilegal. |
| 4 | Transfer-out vs posting opname adjustment item/lokasi sama | **PROTECTED** | 200/200 transfer dan 200/200 opname post sukses; semua stok akhir tepat 8 unit; transfer-first selalu tercatat sebagai interim evidence. |
| 5a | Double-submit sale, key sama + payload sama | **PROTECTED** | 400 response `201`, tetapi hanya 200 sale document/movement: retry adalah replay. |
| 5b | Double-submit sale, key berbeda + payload bisnis sama | **VIOLATED (strict logical-checkout invariant)** | 400 sale document/movement untuk 200 logical cart yang identik. Server memang hanya menjanjikan dedup berdasarkan key, jadi ini boundary kontrak, bukan kegagalan implementasi same-key. |

## Metode dan reproduksibilitas

### Harness

- Runner sementara: `artifacts/concurrency-race-probes/probe.ts`
- Evidence mentah: `artifacts/concurrency-race-probes/results-1797296048031.json`
- Iterasi: **200 per skenario/sub-skenario**, masing-masing memakai request konkuren aktual via `Promise.all`.
- SHA-256 runner: `188c7b5e8b220f7f2baf4a65ab1b55499fed96d7052bac6b44b7cc900e148b1f` (21.041 bytes)
- SHA-256 evidence JSON: `371a6502f19b5b30c684ced8a9c0d2632fae340485495ec3cdccaa25590c6e76` (303.175 bytes)
- Node: `v26.12.1`
- Server: subprocess produksi `node src/server/index.ts`, bind loopback, `KASIR_DATA_ROOT` absolute temporary, database SQLite file-backed.
- Fixture database dibuat dengan `applyMigrations` pada schema baseline (`user_version=24`) lalu server production menjalankan runtime preparation/migration check sendiri.
- Fixture master (item, stok awal, user/device/session, approval yang sudah approved, opname approved) dibuat sebelum server start. Operasi yang diprobe semuanya melalui HTTP API nyata dengan cookie session/device dan CSRF header.
- Skenario 3 dan 4 sengaja menggilir ordering invocation: separuh refund/transfer diluncurkan lebih dulu, separuh cancel/opname-post lebih dulu. Ini penting karena server write-path synchronous: request yang tiba lebih dulu menangkap transaction lebih dulu.

### Batasan metodologis

Probe ini memakai **satu dev server Node dan satu shared SQLite connection**, sesuai runtime aplikasi. Handler mutation memakai `node:sqlite` synchronous dan `BEGIN IMMEDIATE`; karena itu dua HTTP request tidak benar-benar mengeksekusi SQL write bersamaan di dalam satu proses. Race yang diuji adalah race operasional pada ordering/arrival, preflight-vs-posting, state transition, idempotency replay, dan invariant akhir — bukan distributed write race lintas app instance.

Ini tidak melemahkan hasil untuk deployment single-node POS yang memang demikian, tetapi bukan bukti untuk arsitektur multi-writer. Repo sudah memiliki test multiprocess terbatas untuk sale posting/idempotency (`tests/accounting-multiprocess-concurrency.test.ts`); probe ini tidak mengklaim coverage multiprocess untuk drawer, approval, atau opname.

## Mekanisme produksi yang relevan

- `transacted` memakai `BEGIN IMMEDIATE` pada transaction boundary luar dan savepoint untuk nested write (`src/posting.ts:207-229`).
- `executePosting` membaca/menulis `posting_requests` dalam transaction yang sama dengan business write (`src/posting.ts:230-242`); `posting_requests.idempotency_key` adalah primary key (`src/db/schema.ts:136-140`).
- Sale document membungkus session validation, approval consume, sale document, movement, payment allocation, journal, audit, dan replay ledger dalam write transaction yang sama (`src/payments.ts:826-1004`).
- Stock check sale/transfer memakai per-location exact stock dan menolak `insufficient stock` bila negative stock tidak diizinkan (`src/posting.ts:387-400`).
- Drawer open memiliki precheck dalam transaction plus database-enforced partial unique index `cash_sessions_one_open_idx ON cash_sessions(location_id, device_id) WHERE closed_at IS NULL` (`src/payments.ts:203-225`, `src/db/schema.ts:170-186`).
- Approval consumption memakai validation marker berbasis database, lalu conditional `UPDATE approvals ... WHERE status='approved' AND consumed_at IS NULL` dalam transaction bisnis (`src/identity/approvals.ts:1523-1631`). Revoke juga conditional pada status `pending/approved` (`src/identity/approvals.ts:1684-1749`).
- Transfer instant adalah transaction yang menulis outbound dan inbound movement bersama (`src/transfers.ts:24-34`, `src/posting.ts:789-820`).
- Opname count menyimpan `movement_highwater_id`; scan posting membandingkan movement setelah highwater. `adjust`/`reversal` ditolak sebagai conflict, sedangkan transfer/sale/purchase dicatat immutable sebagai interim evidence (`src/opname/session-service.ts:389-400`).
- Opname posting membaca ulang facts, scan interim movement, consume approval, mencegah variance yang membuat exact stock negatif, menulis adjustment immutable, lalu conditional session update `WHERE id=? AND version=? AND status='approved'` (`src/opname/posting-service.ts:120-253`).

## Skenario 1 — dua kasir checkout final unit yang sama

### Invariant

Untuk setiap item/lokasi dengan stok tepat 1 dan tanpa negative-stock override:

- maksimal satu sale movement boleh committed untuk unit terakhir;
- exact stock akhir tidak boleh negatif;
- response sukses ganda tidak boleh menghasilkan dua sale effect.

### Probe

- 200 item independen, masing-masing stok awal exact `1.000000` di lokasi 1.
- Dua cashier berbeda, dua device/drawer session berbeda, satu lokasi yang sama.
- Untuk setiap item, dua `POST /api/sales` exact-input diluncurkan bersamaan dengan `Promise.all`; key idempotency berbeda agar dedup bukan penyebab hanya satu sukses.
- Total 400 sale attempt.

### Evidence

HTTP response distribution:

| Response | Count |
|---|---:|
| `201` | 200 |
| `400:validation` | 200 |

Post-mortem database:

| Invariant | Result |
|---|---:|
| Item dengan lebih dari satu sale movement atau stock negatif | **0/200** |
| Item dengan tepat satu sale movement dan stock scaled akhir `0` | **200/200** |

### Analisis

**PROTECTED.** Pola status selalu satu sukses dan satu gagal. Error loser disanitasi sebagai `validation` generik di HTTP, tetapi database proof menunjukkan loser tidak menulis movement. Mekanisme proteksi adalah per-location stock check dan insertion dalam satu `BEGIN IMMEDIATE` transaction; pada server single-process, write mutation juga terserialisasi pada shared SQLite handle. Karena stock check dan movement insert tidak dipisah commit, tidak ada window TOCTOU committed yang menghasilkan oversell.

Catatan ergonomi API: loser muncul sebagai `400:validation`, bukan conflict/insufficient-stock yang lebih informatif. Itu bukan invariant violation, tetapi dapat memperlambat diagnosa operator.

## Skenario 2 — dua drawer session open untuk drawer yang sama

### Invariant

Untuk pasangan `(location_id, device_id)` yang merepresentasikan drawer fisik, maksimal satu `cash_sessions` row boleh open (`closed_at IS NULL`) pada waktu mana pun.

### Probe

- Actor cashier yang sama/device yang sama/location yang sama melakukan dua `POST /api/drawer/open` bersamaan per iterasi.
- Key open berbeda agar tidak ter-dedup sebagai retry.
- Jika satu winner muncul, session langsung ditutup lewat `POST /api/drawer/close` sebelum iterasi berikutnya.
- Total 200 race / 400 open attempt.

### Evidence

HTTP response distribution:

| Response | Count |
|---|---:|
| `201` | 200 |
| `409:conflict` | 200 |

Post-mortem database:

| Invariant | Result |
|---|---:|
| Iterasi dengan winner | **200/200** |
| Close failure setelah winner | **0** |
| Row cash session hasil race | **200** |
| Row hasil race yang masih open di akhir | **0** |

### Analisis

**PROTECTED.** Selalu tepat satu winner per iterasi. `openDrawerSession` melakukan existing-session check di dalam transaction posting, dan partial unique index `(location_id, device_id) WHERE closed_at IS NULL` menjadi database backstop bila dua writer sempat sama-sama membaca “belum ada open session”. Dengan demikian hasil terburuk adalah satu insert rollback/conflict, bukan dua open drawer.

## Skenario 3 — approval consumption refund vs revoke approval

### Invariant

Untuk satu approval one-time:

- approval tidak boleh berada dalam dua terminal state yang saling bertentangan;
- refund yang committed harus terikat pada approval yang benar-benar `consumed`;
- approval yang `revoked` tidak boleh membiayai refund yang committed;
- approval `consumed` tidak boleh kehilangan business document yang memakainya.

### Probe

Fixture per iterasi:

1. Sale QRIS diposting lebih dulu.
2. Approval `sales_return.create` dibuat dengan canonical payload yang tepat lalu di-approve oleh actor berbeda.
3. Saat runtime, dua request diluncurkan bersamaan: `POST /api/sales-returns` dengan approval id + one-time code, dan `POST /api/approvals/:id/cancel` oleh approver (turun ke revoke path karena actor bukan requester).
4. Ordering digilir: 100 iterasi refund-first, 100 iterasi revoke-first.

### Evidence

HTTP response distribution:

| Path | Response | Count |
|---|---|---:|
| refund | `201` | 100 |
| refund | `409:approval_invalid` | 100 |
| cancel/revoke | `200` | 100 |
| cancel/revoke | `409:conflict` | 100 |

Distribusi ordering:

| Ordering | Outcome | Count |
|---|---|---:|
| refund-first | refund `201`, revoke `409` | 100 |
| revoke-first | revoke `200`, refund `409 approval_invalid` | 100 |

Post-mortem database:

| State/invariant | Result |
|---|---:|
| Approval `consumed` | 100 |
| Approval `revoked` | 100 |
| Refund return documents committed | 100 |
| Refund document yang approval join-nya bukan `consumed` | **0** |
| Approval `consumed` tanpa refund document | **0** |

### Analisis

**PROTECTED.** Race resolution bersifat exactly-one terminal transition. Bila refund menang, approval menjadi `consumed` dan revoke terlambat dengan conflict. Bila revoke menang, refund gagal `approval_invalid` dan tidak ada business document. Tidak ditemukan bentuk ilegal “refund committed tetapi approval revoked” atau “approval consumed tetapi refund hilang”.

Mekanisme pentingnya bukan hanya cek status sebelum posting. Preflight `validateApprovalForConsumption` menulis validation marker di database, lalu `consumeApproval` melakukan conditional status update di transaction bisnis yang sama dengan refund. Karena revoke juga conditional transaction, salah satu transition menang dan yang lain rollback/ditolak. Business write dan consume commit/rollback bersama.

## Skenario 4 — transfer-out vs opname adjustment item yang sama

### Invariant

Fixture per item/location:

- stock awal book `10`;
- opname blind count physical `9`, sehingga variance accepted `-1`;
- satu transfer-out `1` terjadi sekitar posting opname.

Apapun orderingnya, final stock yang benar adalah `10 - 1 transfer - 1 variance = 8`. Selain itu:

- transfer harus menulis outbound+inbound bersama;
- opname adjustment harus tepat satu dan tidak membuat stock negatif;
- jika transfer commit sebelum scan posting opname, movement itu harus terekam sebagai interim evidence, bukan hilang diam-diam.

### Probe

- 200 location independen dan 200 item independen; setiap location hanya punya satu opname session approved.
- Setiap iterasi menjalankan `POST /api/transfers` dan `POST /api/opname/sessions/:id/post` bersamaan.
- Ordering digilir: 100 transfer-first, 100 opname-post-first.
- Opname post memakai approval one-time yang valid.

### Evidence

HTTP response distribution:

| Path | Response | Count |
|---|---|---:|
| transfer | `201` | 200 |
| opname post | `201` | 200 |

Post-mortem database aggregation:

| Invariant | Result |
|---|---:|
| Final stock bukan exact `8.000000` (`8000000` scaled) | **0/200** |
| Transfer movement count bukan 2 row (out+in) | **0/200** |
| Opname adjustment count bukan 1 | **0/200** |
| Session tidak berstatus `posted` | **0/200** |
| Transfer-first iterations dengan interim evidence | **100/100** |
| Post-first iterations dengan interim evidence | 0/100 (sesuai ordering: transfer terjadi setelah scan/posting) |

Distribusi interim rows persis:

| Interim movement rows per iteration | Count |
|---|---:|
| 2 | 100 |
| 0 | 100 |

### Analisis

**PROTECTED.** Kedua ordering valid secara bisnis dan hasilnya sama:

- **Transfer first:** transfer mengurangi stock menjadi 9, lalu opname variance `-1` dari count original menjadi 8. Kedua movement transfer tercatat dalam `stock_opname_interim_movements`, sehingga reviewer/auditor dapat melihat bahwa movement terjadi setelah highwater count.
- **Opname post first:** opname adjustment mengubah book stock 10 menjadi 9, lalu transfer mengurangi menjadi 8. Tidak ada interim evidence karena transfer memang terjadi setelah posting scan/commit ordering.

Tidak ada negative stock, lost transfer, duplicate adjustment, atau session yang stuck. Mekanisme proteksinya adalah transaction per operation plus opname posting yang membaca ulang facts, scan highwater, mencegah variance negatif, dan conditional version/status update. Transfer memang tidak diblokir oleh active opname; itu konsisten dengan desain yang membedakan transfer/sale/purchase sebagai movement operasional yang dicatat, sementara `adjust`/`reversal` menjadi conflict.

## Skenario 5 — double-submit sale dengan key sama vs key berbeda

### Invariant yang dipakai

Ada dua invariant yang harus dipisahkan:

1. **Contract invariant server:** retry dengan idempotency key sama dan payload sama harus exactly-once; key sama payload berbeda harus conflict.
2. **Strict operational invariant:** satu logical checkout/cart tidak boleh double-post hanya karena client/retry caller memakai key baru.

Invariant pertama adalah invariant yang secara eksplisit didokumentasikan di accounting core. Invariant kedua adalah harapan POS yang lebih ketat dan tidak dapat dipenuhi server tanpa stable client-supplied logical sale/cart identity.

### Probe

Untuk setiap 200 iterasi:

- **Same-key pair:** dua request `POST /api/sales` benar-benar identik, termasuk `idempotencyKey`, diluncurkan bersamaan.
- **Different-key pair:** dua request dengan seluruh payload bisnis sama, tetapi `idempotencyKey` berbeda, diluncurkan bersamaan.
- Item memiliki stok awal 800 unit agar stock bukan faktor pembatas.

### Evidence

HTTP response distribution:

| Subcase | Response | Count |
|---|---|---:|
| same key | `201` | 400 |
| different key | `201` | 400 |

Post-mortem database:

| Fact | Count |
|---|---:|
| Sale documents untuk 200 same-key logical retries | **200** |
| Sale movements untuk 200 same-key logical retries | **200** |
| Sale documents untuk 200 different-key pairs | **400** |
| Sale movements untuk 200 different-key pairs | **400** |
| Stock akhir exact scaled | `200000000` (= 200 unit) |

Stok awal 800 unit; konsumsi expected adalah 200 unit dari same-key pair + 400 unit dari different-key pair = 600 unit, sehingga stock akhir 200 unit cocok dengan ledger.

### Analisis same key

**PROTECTED.** Kedua HTTP response sama-sama `201` karena replay mengembalikan committed result, bukan status khusus replay. Database evidence adalah kebenaran effect: hanya satu sale document dan satu sale movement per logical key. Mekanismenya adalah `posting_requests` primary key + canonical payload hash di transaction, dengan `sale_documents.idempotency_key` serta movement/payment allocation idempotency key turunan sebagai backstop. Ini juga sesuai test multiprocess existing untuk shared sale key.

### Analisis different key

**VIOLATED terhadap strict logical-checkout invariant.** Repro minimal sudah terukur: 200 payload bisnis yang identik menghasilkan 400 committed sale documents/movements hanya karena key berbeda. Invariant yang rusak adalah “double-submit logical sale yang sama tidak boleh double-post terlepas dari apakah caller men-stabilkan key.”

Namun ini harus dibaca dengan batas kontrak yang jelas:

- Spec accounting saat ini hanya menjanjikan dedup untuk **key sama + payload sama**; berbeda key memang secara definisi adalah operation envelope berbeda.
- Server tidak memiliki logical cart identifier independen untuk membedakan “retry cart yang sama” dari dua penjualan legitimate yang kebetulan identik.
- UI kasir saat ini memakai `saleIdempotencyKey` ref yang sama selama attempt dan hanya merotasi key setelah sukses (`src/client/screens/KasirScreen.tsx:43`, `src/client/screens/KasirScreen.tsx:182-190`), plus `saleInFlight` guard. Jadi double-click/retry di halaman hidup berada pada sub-kasus protected.
- Risiko residual muncul bila caller API tidak men-stabilkan key, proses/browser reload kehilangan key sebelum outcome diketahui, atau client mengenerate key baru untuk retry logical yang sama.

Rekomendasi produk/teknis bila strict invariant diinginkan: tambahkan logical sale/cart id eksplisit yang stabil per cart dan bertahan sebelum outcome diketahui, lalu server mengikat unique constraint/dedup pada `(cash_session_id, logical_sale_id)` atau client session cart identity. Jangan dedup berdasarkan payload bisnis saja, karena payload identik dapat merupakan dua sale legitimate.

## Kesimpulan audit

1. **Tidak ada oversell/negative stock** yang terepro pada checkout final unit dalam 200 race.
2. **Tidak ada duplicate open drawer** untuk `(location, device)` yang sama.
3. **Tidak ada race ilegal approval consumed+revoked**; consume/refund dan revoke selalu mutually exclusive dengan database state konsisten.
4. **Transfer dan opname posting commute dengan benar**; final stock selalu exact 8 dan interim transfer evidence muncul pada semua ordering yang memang transfer-first.
5. **Same-key idempotency sale exactly-once terbukti.** Risiko operasional satu-satunya adalah key-discipline boundary: key baru membuat sale baru. Ini saya catat sebagai violation terhadap strict logical double-submit invariant, tetapi bukan violation terhadap kontrak same-key yang saat ini tertulis.

## Follow-up yang disarankan

1. Putuskan apakah POS memerlukan logical sale/cart identity terpisah dari idempotency key. Jika ya, jadikan itu invariant spec dan tambahkan unique/dedup server-side.
2. Pertimbangkan error HTTP yang lebih spesifik untuk insufficient stock pada sale race agar kasir/operator tidak hanya melihat `validation` generik.
3. Bila deployment masa depan mengizinkan lebih dari satu app writer/process terhadap database yang sama, ulangi probe ini dalam mode multiprocess/multi-server. Probe dev-server single-process ini tidak membuktikan invariant lintas writer untuk drawer/approval/opname.
