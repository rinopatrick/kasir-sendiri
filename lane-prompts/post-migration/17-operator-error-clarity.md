# Lane 17 — Operator Error Clarity Pasca-Migrasi

Kamu lane implementasi `post-migration-17-operator-error-clarity` untuk repo `kasir-sendiri`. Tugasmu memperbaiki kejelasan error yang terlihat operator: error yang sekarang technically-true-tetapi-menyesatkan, exact backend reason yang hilang sebelum sampai ke UI, dan failure sistem/dependency yang salah dibingkai sebagai “input operator tidak valid”. Dokumen ini adalah audit + desain berbasis bukti; implementasi harus sempit, TDD, serial, dan tidak melemahkan postur fail-closed atau confidentiality HPP/key/material.

## PRECONDITION KERAS

1. Lane ini berjalan setelah lane migrasi produksi exact-money selesai dan freeze implementation lane migrasi sudah dibuka eksplisit oleh Patrick. Jika freeze masih aktif, berhenti; jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
2. Baca minimal dokumen berikut sebelum coding:
   - `docs/reviews/edge-case-findings-r4-2026-12.md` terutama R4-01.
   - `docs/reviews/inventory-invariants-audit-2026-12.md` observasi error-order race.
   - `docs/reviews/browser-qa-r8-2026-12.md` bagian backup drill tanpa owner recovery key.
   - `docs/reviews/browser-qa-final-2026-12.md` dan `docs/reviews/browser-qa-r3-2026-12.md` untuk konteks backup signing-key copy lama; jangan menganggap gap create-backup lama masih sama tanpa verifikasi HEAD.
   - `docs/reviews/backup-restore-negative-2026-12.md` untuk manifest/payload reason, wrong-key, ENOSPC, dan interruption hygiene.
   - `docs/reviews/legacy-restore-ui-validation-2026-12.md` untuk gap komunikasi restore yang lebih lama.
   - `lane-prompts/post-migration/14-adapter-observability.md`, terutama AO-05..AO-08, supaya lane ini tidak menduplikasi lane drill-diagnostic.
   - `docs/design/threat-model-anti-fraud.md` bagian cost-floor/HPP confidentiality.
3. Bangun di atas audit yang sudah ada. Jangan menduplikasi browser-QA penuh, restore negative drill penuh, concurrency race penuh, atau dry-run migration hanya untuk membuktikan ulang temuan.
4. Implementation tetap serial. Tidak ada parallel write subagent. Verifikasi dengan focused tests lalu `npm run verify` sebelum commit akhir.
5. Jangan menambah dependency baru. Node menjalankan TypeScript langsung; tests mengimpor `.ts` dengan ekstensi eksplisit.
6. Jangan membocorkan HPP exact, private key material, secret, SQL/stack trace, attachment bytes, atau internal path yang memang tidak operator-relevant. Kejelasan operator tidak berarti menampilkan raw backend error apa adanya.
7. Jangan mengubah arti pass/fail, validation bisnis, cost-floor/probe-budget security, backup authenticity/custody boundary, approval semantics, atau precondition migrasi. Yang berubah adalah ordering yang salah, klasifikasi/error contract, dan copy/UX yang menjelaskan outcome dengan jujur.

## BASIS EVIDENCE HEAD

Audit ini diground pada commit basis `8b3e52c2cdb80a75fe4bf5672e576d0363ed9afb` (`origin/main` saat lane prompt ini ditulis). Saat implementasi mulai, re-check `git rev-parse HEAD` dan perbarui nomor baris bila upstream bergerak. Jangan menyalin status defect lama tanpa verifikasi HEAD aktual.

## Ringkasan audit sistematis

Error surface sekarang mempunyai tiga lapisan degradasi yang berbeda:

1. **Ordering/klasifikasi domain salah.** Pada exact sale, cost/valuation dievaluasi sebelum availability stock. Akibatnya state normal “stok habis tepat nol” dapat muncul sebagai `cost unknown...` walaupun root cause operator adalah `insufficient stock` (`src/posting.ts:489-490`, `src/posting.ts:762-777`).
2. **Server mengubah atau menyempitkan reason.** Beberapa error memang sengaja disanitasi untuk keamanan, tetapi hasilnya membingkai ulang failure sistem sebagai bad input (`src/server/http.ts:431-438`, `src/server/http.ts:599-617`). Di backup, mayoritas `BackupError` yang tidak di-whitelist jatuh ke `code: validation` (`src/server/http.ts:480-493`).
3. **Client membuang machine/code dan reason yang masih tersedia.** `humanizeApiError` hanya mengenali sedikit code; untuk `validation`/`invalid_request` ia melakukan exact-string matching kecil lalu fallback ke `Input belum valid. Periksa isian, lalu coba lagi.` (`src/client/auth.ts:220-240`, `src/client/auth.ts:243-287`). Untuk unknown non-validation code ia memakai fallback screen-specific (`src/client/auth.ts:285-287`), sehingga reason server tidak menjawab tindakan berikutnya.

Sebagai indikator skala, inventory statis read-only pada HEAD audit menemukan 64 literal `ApiError` code unik di `src/server`/domain routes dan hanya 19 `case` di `src/client/auth.ts`. Ini bukan klaim bahwa semua 64 wajib punya copy unik — beberapa internal/transport memang boleh berbagi copy — tetapi menunjukkan tidak adanya taxonomy eksplisit. Contoh code operator-facing yang tidak dikenali switch client antara lain `drawer_missing`, `drawer_mismatch`, `settlement_missing`, `channel_invalid`, `credit_required`, `credit_forbidden`, `customer_credit_disabled`, `policy_blocked`, `sale_not_eligible`, `legacy_precision_unsupported`, `channel_inactive`, `opname_count_invalid`, `opname_count_scale_invalid`, `attachment_file_too_large`, `attachment_limit_exceeded`, `accounting_mapping_missing`, dan `protected_copy_required`.

## Pertanyaan operator yang harus bisa dijawab

Setiap error yang menyentuh UI/CLI operator harus menjawab tanpa membaca source code:

1. Apakah ini kesalahan isian saya, kondisi bisnis yang menolak aksi, konflik data yang berubah, dependency/konfigurasi yang belum siap, atau fault internal/data-integrity?
2. Apa objek/aksi yang gagal: sale, transfer, opname count, retur, backup manual, verify snapshot, restore drill, copy backup, piutang/reminder?
3. Apa penyebab paling dekat yang aman diungkap?
4. Apa next action aman: perbaiki field tertentu, kurangi qty, buka laci, gunakan device yang sama, muat ulang data, minta approval, hubungi owner, pasang/provision key, periksa manifest/signature, atau jangan ulangi sampai owner investigasi?
5. Apakah draft/input hilang? Jika tidak hilang, copy harus mengatakan itu ketika relevan.

## Temuan utama dan arah perbaikan

### OE-01 — Exact-zero stock sale diklasifikasikan sebagai cost error sebelum stock validation (P0)

**Evidence.**

- R4-01 didokumentasikan di `docs/reviews/edge-case-findings-r4-2026-12.md:11-54`: purchase exact `1.000000`, sale pertama menghabiskan stok, sale kedua gagal sebagai `cost unknown: purchase movement with unit_cost required`, padahal ekspektasi bisnis `insufficient stock`.
- `exactAverageCost` melempar `cost unknown: purchase movement with unit_cost required` ketika rows kosong atau denominator costed qty non-positive (`src/posting.ts:489-490`).
- Exact sale path menghitung `exactAverageCost` lebih dulu (`src/posting.ts:762-764`), sedangkan `assertStockAvailable` baru dipanggil kemudian (`src/posting.ts:777`).
- Race test sekarang secara eksplisit menerima dua kelas error (`/insufficient stock|cost unknown/`) dan menyebut error-order sebagai audit evidence, bukan success condition (`tests/inventory-invariants-audit.test.ts:401`; pola serupa di `tests/edge-operational-r4.test.ts:235`).
- Observasi audit lama sudah menyebut ordering ini buruk untuk diagnosa dan dapat menjadi oracle internal (`docs/reviews/inventory-invariants-audit-2026-12.md:78`).

**Mengapa menyesatkan.** Operator melihat state retail normal “barang habis” seolah evidence purchase cost corrupt/hilang. Pada race multi-device, loser rollback memang aman, tetapi incident triage dapat mengejar valuasi inventory padahal dua writer berebut quantum terakhir.

**Arah wajib.** Preflight stock availability sebelum cost-floor valuation pada sale path, tanpa melewati permission/policy negative-stock dan tanpa mengubah probe accounting cost-floor. Tambahkan regression direct single-process exact-zero yang menuntut `insufficient stock`, lalu tighten race test sehingga loser pada quantum terakhir harus `insufficient stock`, bukan either. Review terhadap comments probe-budget di `src/posting.ts:724-745`: preflight stock tidak boleh memberi oracle HPP tambahan dan tidak boleh memindahkan `recordFloorProbe` setelah floor outcome.

### OE-02 — Failure inventory valuation/data-evidence dibingkai sebagai bad input, padahal input operator valid (P0)

**Evidence.**

- `safeValidationMessage` hanya mempertahankan whitelist kecil; semua error lain menjadi literal `invalid request` (`src/server/http.ts:431-438`). `validationError` kemudian mengembalikan HTTP 400 `code: validation` (`src/server/http.ts:599-617`).
- `cost unknown` dan `unvalued stock` sengaja tidak bocor mentah lewat HTTP; test security saat ini mengassert response tidak mengandung string itu dan hanya `/invalid request|validation/i` (`tests/identity-http-auth.test.ts:1886-1889`).
- Client lalu menerjemahkan `validation`/`invalid_request` yang tidak dikenali menjadi `Input belum valid. Periksa isian, lalu coba lagi.` (`src/client/auth.ts:278-280`, `src/client/auth.ts:240`).
- HPP exact memang tidak boleh bocor; threat model menyatakan pesan error tidak boleh membocorkan HPP exact bila visibilitas HPP dimatikan (`docs/design/threat-model-anti-fraud.md:306-311`).

**Mengapa menyesatkan.** Sanitasi confidentiality benar, tetapi label operatornya salah. `exact inventory cost evidence unavailable` adalah failure data/evidence atau migration repair boundary, bukan isian kasir yang dapat diperbaiki dengan mengedit qty/harga. Generic “input belum valid” mengarahkan operator mencoba ulang/mengubah draft padahal tindakan aman adalah berhenti dan eskalasi owner.

**Arah wajib.** Buat kategori machine-readable aman seperti `inventory_cost_evidence_unavailable` atau taxonomy setara owner-approved. Response harus jujur tanpa detail HPP/cost: “Penjualan ditahan karena evidence biaya inventory belum lengkap. Ini bukan kesalahan isian; hubungi owner/admin. Jangan mengubah database manual.” Pertahankan test bahwa raw `cost unknown`, HPP, dan internal detail tidak bocor, tetapi ganti assertion agar response tidak lagi menyebut failure ini input validation.

### OE-03 — Cost-floor/override rejection juga hilang di balik generic validation (P1, security-sensitive)

**Evidence.**

- Cost-floor exact/legacy melempar `effective price below cost` (`src/posting.ts:762-775`).
- Probe limiter melempar `price override validation limited for this item` (`src/posting.ts:735-736`).
- Keduanya tidak masuk `SAFE_VALIDATION_MESSAGES` (`src/server/http.ts:398-423`), sehingga lewat `safeValidationMessage` menjadi `invalid request` (`src/server/http.ts:431-438`).
- Client validation fallback kembali menjadi `Input belum valid` (`src/client/auth.ts:220-240`).

**Arah wajib.** Beri code/copy netral yang tidak mengungkap HPP atau budget detail. Untuk floor: “Harga efektif berada di bawah batas yang diizinkan sistem. Naikkan harga atau hubungi owner; jangan mencoba menebak batas.” Jangan menyarankan approval bila floor memang tidak dapat di-bypass approval; cek kembali policy final di `src/posting.ts:739-745` dan dokumen threat model. Untuk limiter: “Percobaan ubah harga item ini sementara dibatasi. Hubungi owner.” Jangan menampilkan counter, threshold, cost, atau probe internals.

### OE-04 — Restore drill owner recovery key: exact reason ada, lalu hilang dua kali (P0)

**Evidence.**

- Server drill melempar domain error spesifik `BackupError('recovery_key_unavailable', 'owner recovery private key dependency is required for protected restore drill')` (`src/server/http.ts:582-584`).
- `backupEndpoint` tidak memetakan `recovery_key_unavailable` secara eksplisit; fallthrough mengubahnya menjadi HTTP 400 `code: validation` sambil mempertahankan exact message (`src/server/http.ts:480-493`).
- Browser QA r8 membuktikan response API exact `{"error":"owner recovery private key dependency is required for protected restore drill","code":"validation"}` tetapi UI hanya `Input belum valid. Periksa isian, lalu coba lagi.` (`docs/reviews/browser-qa-r8-2026-12.md:260-279`, repro/expected di `docs/reviews/browser-qa-r8-2026-12.md:339-352`).
- Backup screen memakai `humanizeApiError` generik untuk semua mutation (`src/client/screens/admin/BackupScreen.tsx:112-124`). Manual backup sudah punya proactive blocker untuk signing key (`src/client/screens/admin/BackupScreen.tsx:143-160`, copy helper di `src/client/screens/admin/backup-model.ts:8-14`), tetapi drill tidak punya blocker serupa (`src/client/screens/admin/BackupScreen.tsx:188-193`) dan operational status hanya memodelkan `manualBackupBlocker` (`src/client/backup-api.ts:3-11`).

**Arah wajib.**

1. Pertahankan domain code `recovery_key_unavailable` sampai response API; jangan collapse ke `validation`.
2. UI harus menyebut bahwa owner recovery private key belum tersedia/terpasang dan drill sengaja fail-closed. Jangan menyebut path/key material.
3. Bila dependency dapat diketahui tanpa loading secret atau side effect, tambahkan proactive drill blocker seperti manual backup. Bila tidak dapat diketahui aman, jangan disable spekulatif; cukup error code/copy yang benar. Keputusan ini harus didokumentasikan dalam test.
4. Tambahkan browser/static/unit regression yang meniru response r8 dan memastikan copy tidak lagi `Input belum valid`.

### OE-05 — Backup error-code collapse lebih luas dari satu recovery key (P1)

**Evidence.**

`backupEndpoint` hanya memetakan `remote_path_refused`, `backup_signing_key_unavailable`, `protected_copy_required`, dan beberapa verification conflict; semua `BackupError` lain jatuh ke `code: validation` (`src/server/http.ts:484-493`). Padahal drill endpoint sendiri dapat melempar kategori operational penting seperti `catalog_configuration_required` (`src/server/http.ts:585-586`). Backup domain mempunyai puluhan code artifact/custody/restore; tidak semuanya layak tampil mentah, tetapi collapse total membuat client tidak dapat membedakan input salah, dependency belum siap, authenticity failure, artifact missing, atau invariant internal.

**Arah wajib.** Definisikan mapping eksplisit backup error → stable public code + status + safe operator copy. Jangan expose seluruh enum internal mentah. Minimal untuk lane ini:

- `recovery_key_unavailable` → dependency fail-closed;
- `catalog_configuration_required` → owner configuration gate;
- `backup_signing_key_unavailable` → tetap seperti sekarang;
- `protected_copy_required` → copy/feature boundary;
- drill/copy/authenticity artifact failures → kategori aman `backup_verification_failed` atau lebih spesifik yang sudah ada, dengan detail reason hanya jika whitelist aman;
- sisanya → `backup_operation_blocked`/`internal_error` yang tidak menyalahkan input, plus audit server-side detail.

Lane 14 AO-05..AO-08 sudah memiliki drill diagnostic/reason-selection backlog. Jangan menduplikasi implementation AO-05..AO-08 di lane ini; lane ini mengonsumsi diagnostic/code yang dihasilkan lane 14 dan memastikan UI/HTTP tidak membuangnya. Jika lane 14 belum selesai, lane 17 boleh membuat transport taxonomy minimal tetapi tidak boleh mengubah reason selection manifest/payload yang menjadi AO-06.

### OE-06 — Drawer/settlement/payment-channel sale reasons diterjemahkan menjadi code spesifik yang tidak dikenali client (P1)

**Evidence.**

- Client memiliki exact translation untuk `open drawer session required`, `drawer session location mismatch`, `drawer session device mismatch`, dan `settlement bank required` (`src/client/auth.ts:222-229`).
- Tetapi sale route mengubah pesan-pesan itu menjadi machine codes lain: `drawer_missing`, `drawer_mismatch`, dan `settlement_missing` (`src/server/http.ts:1773-1779`).
- `humanizeApiError` tidak mempunyai case untuk code tersebut (`src/client/auth.ts:248-287`), sehingga Kasir memakai fallback `Gagal menyimpan penjualan.` (`src/client/screens/KasirScreen.tsx:325-329`).
- Selain itu `drawer session location mismatch` dan `drawer session device mismatch` digabung menjadi satu message `drawer session does not match sale context` (`src/server/http.ts:1774-1775`); padahal corrective action berbeda: pindah/gunakan lokasi kerja yang cocok versus gunakan device yang sama.

**Arah wajib.** Tambahkan code-first client mapping untuk `drawer_missing`, `drawer_mismatch`, `settlement_missing`, dan `channel_invalid`; bila perlu tambahkan `details.reasonCode` server agar lokasi mismatch dan device mismatch tetap distinguishable. Pastikan translation lama tidak dead-code. Copy harus menyebut draft cart tidak hilang.

### OE-07 — Unknown machine-code fallback menjadikan banyak refusal bisnis terlihat seperti generic failure (P1)

**Evidence.**

Client API sudah menyimpan `status`, `code`, `message`, dan body/details (`src/client/types.ts:165-177`; populasi fetch di `src/client/api.ts:31-36`, `src/client/api.ts:51-55`). Tetapi `humanizeApiError` default untuk status non-500 mengembalikan fallback screen-specific tanpa memakai `error.message` (`src/client/auth.ts:285-287`). Contoh code spesifik yang saat ini tidak dikenali:

- sale/credit: `credit_required`, `credit_forbidden`, `customer_credit_disabled`, `policy_blocked`, `customer_inactive`, `due_date_invalid` (`src/server/http.ts:1769-1779`, `src/server/http.ts:1913-1926`);
- sales return/refund: `sale_not_eligible`, `legacy_precision_unsupported`, `channel_inactive`, `feature_disabled` (`src/server/refund-routes.ts:168-184`);
- opname: `opname_count_invalid`, `opname_count_scale_invalid` (`src/server/opname-routes.ts:68-82`) walaupun opname sudah punya copy khusus sebagian di `src/client/screens/opname-model.ts:38-57`;
- attachment: `unsupported_file_type`, `attachment_file_too_large`, `attachment_limit_exceeded`, `attachment_blob_unavailable` (`src/server/attachment-routes.ts:16-25`);
- accounting/posting: `accounting_mapping_missing`, `posting_rule_missing` (`src/server/http.ts:1776`, `src/server/opname-routes.ts:101`).

**Arah wajib.** Bangun registry taxonomy client berbasis `code`, bukan exact English message. Prioritaskan flow operasional tinggi: Kasir, Sales Return, Opname, Backup, Piutang payment/follow-up, Attachments, Accounting drawer variance. Untuk code yang belum ada copy owner-reviewed, fallback harus netral dan tidak menuduh input: “Aksi tidak dapat diselesaikan server. Catat kode error `<code>` dan hubungi owner; isian tidak dihapus.” Jangan menampilkan raw `error.message` secara default.

### OE-08 — Sales return sudah punya eligibility vocabulary, tetapi mutation failure kehilangan reason actionable (P1)

**Evidence.**

- Read model/UI eligibility sudah memahami reason seperti `legacy_precision_unsupported`, `missing_cost_evidence`, `unsupported_taxed_sale`, dan `missing_sale_journal` (`src/client/screens/SalesReturnScreen.tsx:32-43`).
- Mutation route mengubah `sale not returnable...`/`sale line not returnable...` menjadi satu `409 sale_not_eligible` dengan message hanya `sale not eligible` (`src/server/refund-routes.ts:179`), sedangkan `legacy_precision_unsupported` menjadi code sendiri tetapi client tidak mengenalinya (`src/server/refund-routes.ts:180`, `src/client/auth.ts:248-287`).
- Submit retur memakai `humanizeApiError` fallback `Retur belum tersimpan. Periksa isian, lalu coba lagi.` (`src/client/screens/SalesReturnScreen.tsx:215-220`).

**Arah wajib.** Server harus mengembalikan reason code eligibility yang aman di `details` (misalnya `eligibilityReasons`) atau client harus memakai reason yang sudah ada di read model bila sale masih loaded. UI harus menyebut reason konkret dan apakah retur memang dilarang demi exactness/evidence, bukan menyuruh operator memeriksa isian.

### OE-09 — Opname sebagian sudah baik, tetapi domain invalid reason masih collapse (P2)

**Evidence.**

Opname adalah contoh pola yang lebih sehat: client punya `opnameErrorState`/`opnameErrorCopy` untuk stale version, approval, forbidden, incomplete count, dan invalid count (`src/client/screens/opname-model.ts:38-57`). Tetapi server masih mengubah `invalid_input`, `invalid_reason_code`, dan `invalid_adjustment_quantity` menjadi `invalid_request` literal (`src/server/opname-routes.ts:75-82`). Domain sebenarnya membedakan reason code invalid (`src/opname/session-service.ts:384-386`), nonzero variance tanpa reason (`src/opname/posting-service.ts:72-78`), dan adjustment quantity invalid/non-zero (`src/opname/primitives.ts:76-94`).

**Arah wajib.** Jangan bongkar UX opname yang sudah baik; perluas pola yang sama. Berikan public code/copy berbeda untuk count invalid, adjustment qty invalid, dan reason-code missing/invalid. Test harus memastikan operator tahu field mana yang harus diperbaiki tanpa membocorkan detail internal.

### OE-10 — Manifest/payload mismatch reason adalah contoh technically-true-but-misleading yang sudah dimiliki lane 14; jangan duplikat (dependency)

**Evidence.** Review negative menunjukkan manifest mismatch dapat menghasilkan reason `encrypted payload hash, byte size, or protection metadata mismatch` walaupun yang diubah adalah signed manifest (`docs/reviews/backup-restore-negative-2026-12.md:81-97`; ringkasan rekomendasi `:157-170`). Lane 14 AO-06 sudah menandai reason selection ini sebagai open scoped secondary (`lane-prompts/post-migration/14-adapter-observability.md:121-129`).

**Arah wajib lane ini.** Jangan mengambil alih AO-06. Setelah lane 14 memperbaiki reason selection, lane 17 memastikan reason/code itu tidak dipetakan ulang menjadi generic validation atau copy input-salah di UI. Jika lane 17 berjalan sebelum lane 14, dokumentasikan dependency dan hanya tambahkan transport-preservation test yang masih kompatibel dengan perbaikan lane 14.

## Desain kontrak target

### 1. Taxonomy operator-facing yang stabil

Gunakan kategori machine-readable eksplisit. Nama pasti boleh disesuaikan selama owner-reviewed dan konsisten, tetapi taxonomy minimal harus membedakan:

```text
operator_input_invalid       field/format/canonical input salah dan dapat diperbaiki operator
business_rule_blocked        aturan bisnis menolak aksi: stok kurang, drawer mismatch, retur tidak eligible
approval_required            structured approval handoff; bukan failure biasa
stale_or_conflict            data berubah/idempotency/CAS/version conflict; muat ulang atau jangan retry buta
dependency_unavailable       key/custody/catalog/channel/account mapping/config belum siap; fail-closed
evidence_or_data_integrity   inventory cost evidence, migration artifact, backup authenticity/evidence tidak cukup
feature_or_policy_blocked    fitur dimatikan atau policy hard-deny
internal_fault               bug/fault tak terduga; jangan menyalahkan operator
unknown_network              hasil request tidak diketahui; gunakan idempotency/recovery guidance
```

Kategori dapat dikirim sebagai `details.category` additive atau diekspresikan oleh stable top-level `code`. Yang penting: client tidak lagi menebak kategori dari English message. Raw internal message tidak menjadi API contract.

### 2. Aturan server

1. Semua route mutation operator-facing wajib melewati mapper eksplisit per domain. Tidak ada fallthrough `throw new ApiError(400, 'validation', error.message)` untuk error domain yang belum diklasifikasikan.
2. `validation` hanya untuk input shape/format/canonical yang benar-benar dapat diperbaiki caller. Jangan pakai untuk dependency/config/data-integrity/business refusal.
3. Sanitasi tetap wajib: SQL/stack trace, HPP exact, secret/key material, absolute internal path yang tidak perlu, dan attachment byte metadata sensitif tidak keluar. Safe detail boleh berupa field name, reason code, public blocker code, atau artifact category.
4. Exact backend reason yang memang aman boleh tetap ada di `error`, tetapi UI tidak boleh bergantung pada exact English matching. Jika message berbahaya/terlalu internal, ganti dengan safe message dan pertahankan detail server-side di audit.
5. Status HTTP tidak boleh mengaburkan taxonomy: input invalid umumnya 400; business/state conflict 409; hard policy/authz 403; dependency/data-integrity boleh 409 atau 503 sesuai semantics yang owner setujui. Jangan mengubah status existing tanpa test compatibility dan owner review.

### 3. Aturan client

1. `humanizeApiError` harus menjadi registry code-first, dengan module/domain-specific mapper bila copy berbeda konteks. Exact string matching bahasa Inggris hanya transitional compatibility dan harus ditandai untuk removal.
2. Copy harus menyebut aksi aman berikutnya dan apakah draft hilang/tidak hilang.
3. Unknown non-500 tidak boleh default menjadi “input belum valid”; gunakan copy netral dengan `code` pendek untuk dilaporkan.
4. Approval required tetap structured dan tidak diubah menjadi generic failure.
5. Untuk backup drill/copy/verify, outcome `verification` yang sudah membawa `failureReason` harus ditampilkan lewat model existing (`src/client/screens/admin/backup-model.ts:44-67`) dengan wording operator-safe; error transport harus konsisten dengan outcome itu.

## File surface yang boleh disentuh saat lane implementation dibuka

Batasi diff implementation pada:

- `src/posting.ts` hanya untuk ordering stock availability vs cost valuation dan regression semantics yang disetujui;
- `src/server/http.ts`, `src/server/refund-routes.ts`, `src/server/opname-routes.ts`, `src/server/attachment-routes.ts`, dan optional helper baru `src/server/operator-error-contract.ts` untuk taxonomy/mapping;
- `src/client/auth.ts`, `src/client/screens/admin/backup-model.ts`, `src/client/screens/admin/BackupScreen.tsx`, `src/client/screens/opname-model.ts`, `src/client/screens/SalesReturnScreen.tsx`, `src/client/screens/KasirScreen.tsx`, serta screen model lain yang benar-benar menerima mapping baru;
- tests yang relevan;
- docs ops/runbook hanya untuk menjelaskan copy/error baru yang owner-facing.

Jangan mengubah migration DDL, exact-money conversion, trust anchor, backup encryption/signing/custody scheme, approval policy engine, cost-floor/probe budget semantics, atau public permission model. Jangan menyentuh lane 14 AO-05..AO-08 kecuali lane 14 sudah merged dan perubahanmu hanya integrasi transport/UI.

## Rencana implementation bite-sized

### Task 1 — Contract inventory dan failing characterization tests

**Files:** tests baru/ubah di `tests/`, terutama `tests/client-auth-model.test.ts`, `tests/http-api.test.ts` atau HTTP test domain yang sudah ada, plus optional helper test contract.

- [ ] Buat inventory statis atau test contract yang mendaftar public operator error codes per domain. Test harus gagal bila route mengembalikan `validation` untuk failure yang jelas dependency/data-integrity/business blocked.
- [ ] Tambahkan characterization merah untuk response restore drill tanpa recovery key: expected top-level/structured code `recovery_key_unavailable` atau taxonomy setara, bukan `validation`.
- [ ] Tambahkan characterization merah client: ApiError `{ message: 'owner recovery private key dependency is required for protected restore drill', code: 'validation' }` tidak boleh menjadi `Input belum valid`; setelah server code baru, test code baru harus menghasilkan copy recovery-key fail-closed.
- [ ] Tambahkan inventory read-only untuk unhandled code clusters; jangan memaksa semua 64 code punya string unik, tetapi setiap code harus dipetakan ke taxonomy/copy fallback yang disetujui.
- [ ] Commit test merah terpisah bila workflow lane mengizinkan.

### Task 2 — Perbaiki exact-zero stock ordering dan regression race/direct

**Files:** `src/posting.ts`, `tests/posting.test.ts`, `tests/edge-operational-r4.test.ts`, `tests/inventory-invariants-audit.test.ts`, HTTP regression sale bila perlu.

- [ ] Tulis test direct: purchase exact `1.000000`, sale pertama exact qty sama sukses, sale kedua exact qty sama harus throw `/insufficient stock/`, bukan cost error.
- [ ] Jalankan test dan pastikan merah pada HEAD.
- [ ] Ubah ordering minimal: availability preflight terjadi sebelum cost valuation pada sale path, dengan negative-stock override semantics tidak berubah. Jangan memindahkan `recordFloorProbe` atau mengubah floor comparison.
- [ ] Jalankan direct test sampai hijau.
- [ ] Tighten race regression: loser yang berebut quantum terakhir harus `insufficient stock`; jangan lagi menerima `cost unknown` untuk skenario itu.
- [ ] Tambahkan/pertahankan test true cost-evidence failure: item yang memang punya unvalued/dirty cost tetap fail-closed ke kategori evidence/data-integrity, bukan berubah menjadi insufficient stock.
- [ ] Commit.

### Task 3 — Server taxonomy untuk sale/cost-floor/inventory evidence

**Files:** `src/server/http.ts`, optional `src/server/operator-error-contract.ts`, `tests/http-api.test.ts`/`tests/identity-http-auth.test.ts`, `tests/client-auth-model.test.ts`.

- [ ] Tambahkan mapping eksplisit untuk inventory cost/evidence failure ke public safe code (`inventory_cost_evidence_unavailable` atau setara), dengan copy safe yang tidak memuat HPP/cost/internal detail.
- [ ] Tambahkan mapping cost-floor dan probe-limiter ke public safe codes yang tidak membocorkan HPP/threshold/budget.
- [ ] Pertahankan/mutakhirkan security test yang sekarang hanya melarang raw `cost unknown`/`unvalued stock`: response tetap tidak boleh membocorkan HPP/raw internals, tetapi juga tidak boleh menjadi generic bad-input.
- [ ] Tambahkan client mapping dan copy Bahasa Indonesia untuk kategori tersebut.
- [ ] Test drawer mismatch device-vs-location distinguishability dan `settlement_missing`/`channel_invalid` tidak jatuh ke fallback generic.
- [ ] Commit.

### Task 4 — Backup restore-drill/dependency error clarity

**Files:** `src/server/http.ts`, `src/client/backup-api.ts` bila operational status diperluas, `src/client/screens/admin/backup-model.ts`, `src/client/screens/admin/BackupScreen.tsx`, `tests/client-backup-ui.test.ts`, backup HTTP/API tests.

- [ ] Tambahkan mapping eksplisit `recovery_key_unavailable` dan `catalog_configuration_required` sebelum fallthrough backup.
- [ ] Tambahkan client copy spesifik: recovery key belum tersedia; drill fail-closed; selesaikan key custody sesuai runbook; tidak ada key material/path sensitif.
- [ ] Evaluasi proactive blocker. Jika server dapat mengetahui dependency tanpa loading secret/side effect, perluas operational status dan disable drill dengan penjelasan. Jika tidak, tulis test bahwa error post-click adalah contract yang benar.
- [ ] Jangan mengambil alih AO-06 reason selection manifest/payload. Tambahkan test transport bahwa verification `failureReason` tidak dibuang oleh UI.
- [ ] Commit.

### Task 5 — Client code-first registry untuk flow operasional prioritas

**Files:** `src/client/auth.ts`, model/screen modules yang relevan, `tests/client-auth-model.test.ts`, `tests/client-opname-model.test.ts`, `tests/client-sales-return-model.test.ts`, backup/opname/sales-return UI tests.

- [ ] Refactor `humanizeApiError` ke registry code-first sambil mempertahankan copy existing yang sudah baik.
- [ ] Tambahkan mapping untuk cluster sale/credit/refund/opname/attachment/accounting yang disebut OE-06..OE-09.
- [ ] Unknown non-500 fallback harus netral, menyertakan `code` pendek bila tersedia, dan tidak menyebut input salah.
- [ ] Sales return mutation harus menampilkan eligibility reason actionable dari details/read model; jangan hanya `sale not eligible`.
- [ ] Opname invalid reason/adjustment quantity harus dibedakan dari count invalid.
- [ ] Commit.

### Task 6 — Browser/static regression dan docs operator

**Files:** browser/static tests existing, `docs/ops/*` hanya jika copy/error baru perlu dijelaskan ke owner/operator.

- [ ] Tambahkan browser/static assertion untuk restore-drill missing recovery key berdasarkan repro r8: UI menampilkan recovery-key fail-closed, bukan `Input belum valid`.
- [ ] Tambahkan browser/static assertion untuk sale exact-zero atau mock response server sehingga UI menampilkan stok tidak cukup.
- [ ] Update runbook/ops copy hanya bila istilah baru perlu dipahami operator; jangan menulis ulang error exact teknis yang memang internal.
- [ ] Jalankan focused tests lalu `npm run verify`.
- [ ] Commit akhir.

## Test plan wajib minimum

1. Direct posting exact-zero sale menghasilkan `insufficient stock` dan tidak ada row committed tambahan.
2. Race loser quantum terakhir menghasilkan `insufficient stock`; invariant satu winner/no oversell tetap hijau.
3. True inventory cost/evidence failure tetap fail-closed dan tidak berubah menjadi `insufficient stock`.
4. HTTP security regression tetap melarang raw `cost unknown`, `unvalued stock`, HPP exact, SQL/stack trace, dan secret/key material; tetapi response/UI tidak lagi menyebut failure sistem sebagai bad input.
5. Restore drill tanpa owner recovery private key: API code spesifik + UI copy recovery-key fail-closed; repro r8 tidak lagi menghasilkan `Input belum valid`.
6. Drawer location mismatch dan device mismatch menghasilkan copy corrective action berbeda; draft cart tidak hilang.
7. Cost-floor/probe limiter copy tidak mengandung HPP, threshold, counter, atau saran approval yang salah.
8. Sales return eligibility failure membawa reason actionable (`legacy precision`, missing evidence, unsupported shape, dsb.) alih-alih generic sale not eligible.
9. Opname count invalid vs reason-code missing vs adjustment qty invalid dibedakan dalam API/client copy.
10. Unknown public error code fallback netral dan tidak menyalahkan input.

## Risiko khusus

- **HIGH — HPP/cost oracle.** Perubahan ordering/copy tidak boleh memberi probe tambahan terhadap HPP exact atau menghapus cost-floor probe accounting. Mitigasi: review komentar `src/posting.ts:724-745`, regression approval/probe tests, tidak ada cost value di response.
- **HIGH — fail-closed regression.** Error clarity tidak boleh mengubah outcome bisnis. Semua failure yang sebelumnya rollback harus tetap rollback; tidak ada auto-continue.
- **MEDIUM — security sanitization regression.** Raw internal errors memang disembunyikan sengaja. Jangan “memperbaiki kejelasan” dengan menampilkan raw message.
- **MEDIUM — overlap lane 14.** AO-05..AO-08 memiliki owner scope drill diagnostic. Lane ini hanya transport/UI taxonomy dan dependency restore-drill; jangan menduplikasi reason selection manifest/payload atau diagnostic bundle.
- **MEDIUM — API compatibility.** Beberapa tests/client mungkin mengassert `validation` lama. Perubahan code harus owner-reviewable dan migration notes harus jelas.
- **MEDIUM — copy explosion.** Jangan membuat 64 copy unik tanpa taxonomy. Copy harus sedikit, konsisten, dan actionable.

## Dependency

- Lane 14 adapter observability harus diintegrasikan atau minimal dibaca/di-honor untuk AO-05..AO-08 sebelum lane ini mengklaim backup diagnostic end-to-end selesai.
- Lane 11 scale cost evidence fix dan lane post-migration exact-only dapat mengubah posting/cost evidence surface; rebase dan re-check line refs sebelum implementation.
- Browser-QA evidence hanya baseline; setelah implementation perlu browser/static regression pada HEAD baru.

## Output yang diharapkan dari lane implementation

Commit implementation lane harus berisi:

1. exact-zero stock ordering fix + tightened regression;
2. machine-readable operator error taxonomy server/client;
3. restore-drill recovery-key dependency clarity end-to-end;
4. code-first client copy untuk flow operasional prioritas;
5. focused tests + `npm run verify` hijau;
6. dokumentasi singkat perubahan operator-facing bila copy/runbook owner perlu menyesuaikan.
