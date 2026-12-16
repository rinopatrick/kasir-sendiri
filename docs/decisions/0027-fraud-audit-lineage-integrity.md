# 0027 — Fraud audit lineage integrity (OPEN-2/OPEN-3 round15-final)

Status: **lane technical decision record**, 2026-12. Lane: `x/fix-fraud-policy-review-integrity`. Base: adversarial round15-final (`docs/reviews/adversarial-round15-final-2026-12.md`) verdict NO-GO freeze sampai OPEN-2 (ADV-FRAUD-04) dan OPEN-3 (ADV-FRAUD-06) ter-fix atau explicitly accepted. Dokumen ini mencatat analisis migration existing data dan keputusan desain; ini bukan owner gate baru dan tidak mengubah owner decision yang ada.

## 1. Akar masalah

1. `fraud_policy_active` (singleton pointer, `CHECK(id=1)`) tidak punya trigger sama sekali di v18–v24: direct SQL dapat memindah `policy_version_id` ke versi forged tanpa audit `fraud.policy.change`, dan `readActiveFraudPolicy` menerima versi baru tanpa memvalidasi lineage (`src/db/fraud-migration.ts`, repro `docs/reviews/adversarial-round15-final-2026-12.md`).
2. `fraud_finding_reviews.audit_event_id` nullable di v18–v24 dan tidak ada validasi insert: direct SQL dapat mass-insert review dengan `audit_event_id NULL` + `reviewer_user_id` arbitrary (ghost reviewer), sehingga finding tampak terdisposisi tanpa audit.
3. Kolom `fraud_policy_versions.activation_audit_id` mutable by design (lifecycle activation membutuhkannya), tetapi sekali terisi tidak ada yang mencegah penghapusan/penukaran referensinya via direct SQL.

## 2. Fix yang diputuskan (schema v25)

Migration `src/db/fraud-lineage-migration.ts` (`applyFraudLineageMigration`, chain v25 di `src/db/schema.ts`):

1. **Trigger `fraud_policy_active_lineage_insert/update`** — menolak INSERT/UPDATE pointer aktif kecuali ada audit event `fraud.policy.change` success yang: mereferensikan exact `policy_version_id` (`object_id` dan `after_json.activePolicyVersionId`), ditulis oleh actor yang sama dengan `activated_by_user_id`, dan konsisten dengan `fraud_policy_versions.activation_audit_id` + `status='active'` pada versi target.
2. **Trigger `fraud_policy_versions_lineage_immutable`** — `activation_audit_id` yang sudah terisi tidak boleh di-clear atau ditukar. Transisi legitimate pertama (`NULL → audit id` saat activation) tetap diizinkan.
3. **Rebuild `fraud_finding_reviews` dengan `audit_event_id NOT NULL`** + trigger `fraud_finding_reviews_lineage_insert` yang menolak insert kecuali audit event `fraud.review` success cocok penuh: `object_id` = finding, `actor_user_id` = reviewer, `actor_session_id`/`actor_device_id` null-safe equal, disposition cocok dengan mapping canonical service (`reviewed→acknowledged`, `false-positive→explained`), dan `after_json.previousReviewId` null-safe equal dengan `previous_review_id`.
4. **Runtime fail-closed di `readActiveFraudPolicy`** — memvalidasi seluruh chain lineage saat read; state tanpa lineage valid (mis. row legacy korup yang sudah ada sebelum trigger) menimbulkan throw `fraud policy lineage violation: fail closed` + satu alert audit `security.fraud_policy_lineage_violation` per versi policy (deduped — alert tidak ditulis ulang pada read berikutnya).

## 3. Analisis migration existing data

Pertanyaan wajib: review lama yang legitimate harus tetap valid.

1. **Semua review production-legitimate selalu punya audit lineage.** Satu-satunya jalur penulisan review adalah `addFraudFindingReview` (`src/fraud/review-service.ts`), yang sejak awal menulis audit event `fraud.review` dahulu lalu insert review dengan `audit_event_id` terisi — dalam satu transaksi. Karena itu baris dengan `audit_event_id NULL` atau referensi audit orphan/mismatch **secara definisi bukan legitimate**; baris seperti itu hanya dapat dibuat via direct SQL di luar service.
2. **Kriteria survival migration** (minimal lineage): `audit_event_id IS NOT NULL` dan audit event yang direferensikan ada, `action='fraud.review'`, `object_type='fraud_finding'`, `object_id` cocok dengan finding, `outcome='success'`, dan `actor_user_id` cocok dengan reviewer. Kriteria ini sengaja lebih longgar dari trigger insert baru (tidak menuntut session/device/disposition match) karena audit lama sah-sah saja ditulis sebelum binding seketat sekarang; yang penting identity reviewer dan finding terbukti.
3. **Baris invalid tidak dihapus — quarantine.** Baris NULL/orphan dipindahkan ke `fraud_finding_reviews_quarantine` (immutable, tanpa FK pressure) dengan `quarantine_reason` yang membedakan `missing audit_event_id` vs `orphaned audit lineage`. Ini mempertahankan evidence forensik tanpa membiarkannya tampak sebagai disposition legitimate di live chain.
4. **Contaminated chain repair.** Bila review valid (mis. id 6) menunjuk `previous_review_id` ke baris yang ter-quarantine (mis. ghost id 5), FK self-reference akan menggantung setelah rebuild. Diputuskan: predecessor yang tidak survive di-set `NULL` pada copy live. Audit event asli tetap merekam `previousReviewId` aslinya, jadi evidence chain tidak hilang; service CAS berikutnya berlabuh pada review terbaru yang valid. Alternatif (menolak migration atau ikut meng-quarantine review valid) ditolak: menolak migration menghentikan upgrade total untuk kasus forensik, dan meng-quarantine baris yang terbukti legitimate menghapus disposition nyata.
5. **`fraud_policy_active` tidak dimigrasikan destruktif.** Row pointer korup yang sudah ada sebelum v25 tidak dihapus migration; runtime fail-closed + alert menanganinya, dan owner mengaktifkan ulang policy lewat service (trigger memvalidasi penulisan baru). Menghapus pointer saat migration akan menyembunyikan bukti tampering dan mengubah state tanpa jejak.
6. **EM-6 precondition bergeser 24 → 25.** Exact-money production migration chain (`EXPECTED_SCHEMA` di `src/db/exact-money-operator-entrypoint.ts`) dipin ke core schema 24. Karena produk masih freeze pre-release (belum ada database production di lapangan), v25 menjadi bagian release yang sama, sehingga precondition EM-6 sah bergeser ke 25. Lane-local 900-series versioning EM tidak terpengaruh. Tidak ada interaksi antara rebuild tabel fraud dan exact-money lane (fixture exact-money tidak menulis review rows; evidence tables tidak disentuh v25).

## 4. Residual risk yang diterima (didokumentasikan, bukan diam-diam)

1. Versi forged inert tetap dapat di-insert langsung ke `fraud_policy_versions` (mis. status `active` tanpa lineage), tetapi tidak pernah dapat menjadi pointer aktif maupun lolos runtime validation — ia inert, bukan executable.
2. `audit_events` append-only by design: attacker dengan direct SQL write penuh dapat menambah audit event fabricated lalu merangkai lineage yang konsisten sempurna. Trigger tidak dapat membedakannya. Namun fabrication itu sendiri meninggalkan jejak append di audit log (tidak bisa menghapus/mengubah event asli karena immutable triggers), dan threat model lane ini adalah integritas evidence terhadap tampering yang tidak terdeteksi — bukan attacker yang sudah memiliki full arbitrary write dan berkehendak membangun chain fabricated yang self-consistent. Kedalaman defense berikutnya (hash chaining/off-device anchor) memang sudah menjadi gate terpisah AF-G5/AF-G6/X-AF-G6 dan tidak dibuka di sini.
3. Alert dedupe per `(action, object_id)` berarti kondisi korup berulang pada versi yang sama tidak menambah noise; versi berbeda tetap menimbulkan alert baru.

## 5. Verification

- `tests/fraud-lineage-integrity.test.ts` — 8 test baru: ghost insert NULL/mismatch ditolak, service chain lolos, repoint direct SQL ditolak, activation lineage immutable, runtime fail-closed + dedupe alert, migration preserve/quarantine.
- `tests/adversarial-round15-final.test.ts` — ADV-FRAUD-03/04 dan ADV-FRAUD-05/06 diinvert ke assertion secure (repro exact dari review doc baris 70-84 sekarang ditolak).
- `npm run verify` hijau (typecheck + exact-money static + full test suite), termasuk exact-money EM-6…EM-10 chain setelah precondition bump.
