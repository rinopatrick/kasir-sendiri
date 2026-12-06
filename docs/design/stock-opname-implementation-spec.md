# Stock Opname dan Koreksi Stok — Implementation Specification

Status: proposed implementation contract; owner gates di section 20 **belum merupakan approval**. Dokumen ini documentation-only: tidak mengimplementasikan kode, tidak mengubah `src`, tests, config, schema, tidak merge, push, atau membuka PR.

Baseline yang dibaca: current `main` pada commit `232c380bf00bdbc269af93fba12a3c086a28a121`, schema version 12. Bila implementation lane mulai dari commit lain, lane wajib memverifikasi ulang fakta current-main yang dirujuk di sini.

## 1. Objective, authority, dan boundary

Owner/admin dapat menjalankan stock opname sebagai sesi terkontrol — count sheet, blind/visible count, recount, review variance, approval, posting adjustment — dan dapat membuat koreksi stok manual yang ber-alasan, immutable, reversal-only, permissioned, teraudit, serta terintegrasi dengan journal accounting tanpa menebak disposition akun.

Tujuan anti-fraud utama: count tidak pernah diam-diam mengubah stok; selisih tidak pernah diposting otomatis; aktor, qty, nilai, alasan, approval, dan dokumen sumber dapat direkonstruksi; import/batch repair berbahaya tidak diaktifkan diam-diam.

Source precedence:

1. [ADR 0012 — Accounting/access owner decisions](../decisions/0012-accounting-access-owner-decisions.md) final untuk cost company-wide, reversal inventory-only, multi-process SQLite, visibility configurable, dan approval preflight overwrite fail-closed.
2. [Threat model anti-fraud](threat-model-anti-fraud.md), terutama AC-09, AC-10, AC-11, §5.1–5.10, §7, D13/D14.
3. [Anti-fraud implementation spec](anti-fraud-implementation-spec.md), terutama AF-03/AF-06, shared audit/approval/idempotency doctrine.
4. [Behavioral teardown stok opname/koreksi stok](../discovery/behavior/stok-opname-koreksi-stok.md), [permission doctrine](../discovery/behavior/permission-hak-akses.md), [transfer behavior](../discovery/behavior/transfer-item.md), dan [kartu stok](../discovery/behavior/kartu-stok.md). Evidence Ketoko adalah behavioral reference only, bukan implementasi untuk disalin.
5. [ADR 0002 movements ledger](../decisions/0002-movements-ledger.md), [ADR 0004 posting controls](../decisions/0004-posting-engine-provisional-controls.md), [ADR 0006 transfer instan](../decisions/0006-transfer-instant-no-in-transit.md).
6. [Accounting core draft](../specs/2026-12-03-accounting-core.md), terutama posting atomic, immutable journal, dan adjustment rules, sepanjang tidak bertentangan dengan ADR 0012.
7. [Exact money/quantity migration plan](exact-money-migration-plan.md) untuk exact decimal posture. Plan itu belum menjadi owner decision untuk scale quantity maupun penyelesaian konflik scale `minor`; karena itu OP-G1 adalah gate blocking.
8. [Generic transaction attachment & evidence spec](payment-attachment-evidence-spec.md) untuk boundary attachment masa depan.
9. Current code facts: `src/db/schema.ts`, `src/posting.ts`, `src/transfers.ts`, `src/accounting/inventory-posting.ts`, `src/accounting/posting-rules.ts`, `src/accounting/journal-service.ts`, `src/identity/{authorization,approvals,audit,permission-registry}.ts`, `src/server/http.ts`.

Boundary keras:

- Tidak ada auto-adjustment saat count disimpan, sesi direview, approval dibuat, atau import dibaca. Hanya endpoint posting eksplisit yang dapat memposting movement/journal, dalam transaction yang sama.
- Tidak ada edit/delete fisik terhadap movement, adjustment posted, journal, count observation, attachment link, atau audit. Koreksi kesalahan adalah reversal/counter-entry baru.
- Tidak ada batch/expiry implementation. Current `items`/`movements` tidak memiliki batch key. Jika batch/expiry sudah muncul sebelum implementation, spec ini harus direvisi; implementation tidak boleh menganggap aggregate item cukup.
- Tidak ada reason/accounting disposition karangan. Reason taxonomy hanya memakai kategori yang sudah disebut threat model; account disposition memakai slot posting rule existing/approved, bukan akun baru yang diarang.
- Tidak ada import Excel, batch repair saldo/alokasi, atau tombol maintenance satu-klik di V1.
- Tidak ada klaim bahwa attachment foto membuktikan kebenaran fisik count atau settlement apa pun.
- Tidak ada enforcement hanya di client. Semua permission, location scope, state transition, idempotency, dan invariant dievaluasi server/domain-side.

## 2. Capability map

| Module id | Responsibility | Depends on | V1? |
|---|---|---|---|
| `opname-session-domain` | Session, count sheet, lifecycle, count observations, review decisions, cancellation | exact quantity posture, identity/audit/location scope | ya |
| `opname-posting` | Posting variance menjadi immutable adjustment movements + journal atomically | `opname-session-domain`, posting/accounting exact bridge, approval | ya |
| `manual-stock-correction` | Koreksi qty manual per item/location dengan reason/note, approval bila diminta policy, reversal-only correction | posting/accounting exact bridge | ya |
| `opname-adjustment-api` | HTTP routes, permission registry, idempotency, error contract, CSRF/location enforcement | domain modules, identity | ya |
| `opname-adjustment-ui` | Backoffice/admin/mobile web minimum untuk create/count/review/approve/post/report | API | ya |
| `opname-reporting` | Variance qty/value, shrinkage, recurring item/actor/location patterns | posted adjustment evidence | ya minimum |
| `opname-antifraud-projection` | Audit event names, source links, detector-consumable categorized adjustment evidence | domain events/audit | ya minimum |
| `opname-attachments` | Foto/evidence count sheet atau barang rusak | generic attachment lane + ATT gates | deferred |
| `opname-import` | Import Excel/CSV massal dengan preview batch | attachment/file parsing + stronger batch audit | deferred |
| `opname-batch-expiry` | Count/adjustment per batch/expiry | batch/expiry inventory model yang belum ada | deferred |
| `stock-maintenance-repair` | Perbaikan saldo/alokasi batch ala Ketoko | explicit maintenance spec, preview, owner approval | deferred/deprecated untuk user operasional |

Build order V1 yang direkomendasikan: exact numeric prerequisite → `opname-session-domain` → `opname-posting` + `manual-stock-correction` → `opname-adjustment-api` → `opname-adjustment-ui` → `opname-reporting`/`opname-antifraud-projection`.

## 3. Current-main facts yang mengikat

| Area | Fakta current main | Konsekuensi spec |
|---|---|---|
| Movement ledger | `movements` immutable by trigger; type `sale`, `purchase`, `transfer`, `adjust`, `bundle_out`, `reversal`; `qty REAL`; transfer adalah pasangan out/in dengan `ref_id` sama; reversal unik per original lewat partial unique index. | Opname memakai `type='adjust'`; tidak perlu movement type baru. Movement tidak diedit/dihapus. Reversal memakai `type='reversal'` dan `reversal_of`. |
| Stock truth | `movement_stock` adalah agregasi movement per item-location. Quantity/availability strictly per-location. | Count dan adjustment selalu scoped ke satu location. Company aggregate hanya reporting. |
| Cost | ADR 0012: moving-average cost company-wide per item. Current `averageCost` memakai movement cost evidence dan menolak unvalued stock. | Qty tidak pernah digabung antar lokasi untuk availability; cost basis mengikuti moving average company-wide, dimigrasikan ke exact arithmetic. |
| Posting | Semua posting memakai `BEGIN IMMEDIATE`, `posting_requests` idempotency envelope, runtime validation, actor/device, dan `inventory.adjust.create`/`inventory.reversal.create`. | Opname posting memakai pola yang sama; retry exact mengembalikan hasil awal; conflict key ditolak. |
| Adjustment existing | `postAdjust` mewajibkan note; positive adjustment mewajibkan `unitCost`; negative adjustment memakai current average cost dan menjalankan stock availability policy. | Spec tidak mengubah prinsip ini; menambah first-class reason/document/session linkage dan approval policy. |
| Accounting | `buildAdjustmentJournalLines`: negative adjustment Dr `inventory.adjustment` / Cr `inventory.asset`; positive adjustment sebaliknya. `postBusinessDocument` memvalidasi mapping, balanced journal, dimensions, immutable journal, no backdating. | Opname tidak memilih akun manual per record seperti Ketoko. Mapping account slot tetap konfigurasi posting rule. Reason tidak mengubah slot kecuali owner memutuskan OP-G7. |
| Approval | Generic lifecycle `pending → approved/rejected/expired/cancelled`, approved → consumed/revoked/expired; requester tidak boleh decide request sendiri; canonical payload hash; one-time numeric code; preflight di luar transaction; consume atomically dengan business effect. ADR 0012 menerima preflight overwrite fail-closed. | Opname/posting approval harus memakai service ini, bukan approval boolean baru. Payload berbeda membuat approval tidak valid. |
| Accounting seam | `postAdjustmentInventoryJournal` dan `postInventoryReversalJournal` saat ini mengembalikan `void`; `postBusinessDocument` mengembalikan `journalId/journalNo` tetapi wrapper adjustment tidak meneruskannya. | Implementation lane harus mengembalikan/meneruskan journal result tanpa mengubah invariant accounting; `inventory_adjustments.journal_id` tidak boleh diisi hasil tebakan/query heuristic. |
| Policy | `evaluateActionPolicy` sekarang hanya mendukung metric `amount_minor`, operator `gt`, subject global/role/user, location-specific precedence, decision allow/deny/require-approval. | V1 memakai value threshold berbasis `amount_minor`. Quantity/count threshold adalah deferred atau memerlukan policy-engine extension yang diputuskan OP-G4. |
| Permission | Permission registry server-side, role/user override, hard deny precedence, location-required keys, device/user location scoping, remoteRestricted + `remote.admin`. Cashier seed tidak punya adjustment. | Semua route/domain surface baru masuk registry. Tidak ada route yatim atau enforcement client-only. |
| Audit | `audit_events` append-only immutable, bounded payload, actor/device/location/action/object/outcome/reason/approval id. | Semua lifecycle mutation sensitif menulis audit dalam transaction yang sama. Payload besar diringkas; detail berada di tabel domain. |
| Quantity/money | Movement/input masih banyak `REAL`/JS number. `movements.qty`, `unit_cost`, dan `unit_price` adalah legacy major-unit `REAL`; accounting v7 memakai minor scale 2, sementara approval/policy operasional masih punya semantic “minor” scale-0 yang belum terselesaikan. Exact migration merekomendasikan quantity fixed scale 6 dan money minor scale 2, tetapi keduanya belum owner-approved. | OP-G1 blocking. Spec ini tidak mengizinkan implementasi posting opname berbasis `REAL` baru atau pemakaian kata `Minor` dengan scale ambiguous. |
| Attachment | Generic attachment spec mereservasi `stock_opname`, tetapi inactive; blob storage root/backup artifact gates belum final. | V1 opname tidak menyimpan foto/blob. Count notes saja. Integration disiapkan tanpa kolom blob ad-hoc. |
| Transfer | ADR 0006 memutuskan instant transfer tanpa in-transit/draft/receive. | Opname tidak boleh mengasumsikan stok in-transit. Variance tidak boleh diklasifikasikan sebagai transfer aging tanpa evidence. |

## 4. Tension docs yang harus dibawa implementation lane

| Tension | Resolusi sementara dalam spec ini |
|---|---|
| Accounting core menyebut “valuation sale/transfer/opname/adjustment strictly per-location”, tetapi ADR 0012 final menyebut moving-average cost company-wide per item. | Qty/availability strictly per-location; cost basis company-wide. Laporan valuation per location memakai qty location × company-wide cost, dengan label cost basis. Jangan menafsirkan sebagai cost layer per location. |
| Threat model D13 menginginkan sesi opname penuh, tetapi juga mengizinkan V1 adjustment ber-alasan bila sesi penuh terlalu besar. | Spec ini memilih sesi penuh sebagai V1 karena user explicitly meminta lifecycle/count/review/approval. Manual correction tetap ada sebagai jalur terpisah. Import/batch repair tetap deferred. |
| Ketoko punya posting cepat per item, import Excel, hapus record, dan akun penampung per record. | Tidak ditiru. Behavioral evidence menjadi anti-pattern/control requirement, bukan parity target. |
| Anti-fraud implementation spec ditulis saat schema v6; current baseline sekarang schema v12 dan accounting/backup sudah berkembang. | Spec ini memakai current code sebagai authority untuk schema names dan ADR 0012 untuk decisions; anti-fraud spec tetap authority untuk detector/audit doctrine. |
| `inventory.adjustment` account slot tunggal vs shrinkage analytics per reason. | V1 tidak membuat akun per reason. Reason adalah operational dimension/reporting; mapping akun berbeda hanya jika OP-G7 owner-approved. |
| Transfer instant vs kebutuhan investigasi custody/in-transit. | V1 mencatat variance apa adanya. `selisih_transfer` hanya alasan manual yang harus diberi note; sistem tidak menginfer transfer hilang karena tidak ada status custody. |
| Zero-cost stock dapat memiliki quantity effect tetapi amount minor nol, sementara journal service menolak journal zero/empty. | Tidak boleh membuat journal palsu atau amount Rp1. Perlakuan zero-value adalah OP-G7 blocking. Rekomendasi: posting qty tetap boleh bila cost canonical memang nol, `journal_id=NULL`, `journal_state='not_required_zero_value'`, dan reconciliation explicitly mengerti zero-value rows. |
| Approval preflight overwrite dapat membuat actor pertama fail-closed. | Diterima sesuai ADR 0012. Opname tidak membangun actor-slot isolation baru; error harus actionable dan audit lengkap. |
| `amount_minor` accounting scale-2 vs approval/policy legacy scale-0. | OP-G1 harus menyelesaikan scale matrix sebelum threshold/approval payload opname diimplementasikan. Dalam spec ini `Minor` berarti scale 2 hanya sebagai rekomendasi target, bukan fakta current operasional. |
| Generator nomor operasional lama memakai `COUNT(DISTINCT ref_id)+1`; backup readiness menyebut nomor eksternal dapat collision setelah restore rollback. | Opname/adjustment tidak boleh menyalin algoritma itu. Gunakan sequence table transactional plus UUID suffix collision-resistant sebagaimana section 16.7; restore lane tetap berhak menambah namespace incarnation. |

## 5. Scope V1 minimum

V1 wajib menyediakan:

1. Session opname satu location dengan lifecycle `draft → counting → in_review → approved → posted`, plus `cancelled` terminal; recount dapat mengembalikan `in_review → counting` secara eksplisit.
2. Count mode `blind` atau `visible`, dipilih saat activation dan immutable.
3. Count entry manual per item+location, fractional exact decimal, append-only count observations, zero count valid.
4. Review variance per line, exclude line, request recount, approve review.
5. Posting variance yang tidak nol menjadi immutable `adjust` movement dan accounting journal dalam satu transaction, all-or-nothing per session.
6. Manual stock correction satu item/location per document dengan reason taxonomy dan note.
7. Reversal-only correction untuk adjustment yang salah, memakai reversal movement + reversal journal/inventory-only doctrine.
8. Permission keys, server-side enforcement, location scoping, audit events, idempotency, CSRF mutation protection.
9. API dan UI minimum sebagaimana section 10–11.
10. Reporting minimum variance/shrinkage/recurring patterns.
11. Audit/evidence projection yang dapat dikonsumsi anti-fraud lane tanpa mengarang kategori untuk data legacy.

V1 tidak harus menyediakan: import Excel, attachment foto, batch/expiry, multi-location session, offline queue, barcode camera scanning native, transfer custody aging, maintenance batch repair, akun per reason, atau ML/anomaly scoring baru.

## 6. Deferred scope dan activation conditions

| Deferred item | Alasan | Activation condition |
|---|---|---|
| Import Excel/CSV count massal | Ketoko menunjukkan risiko batch tanpa preview; format/validasi belum ada. | Spec terpisah dengan batch id, preview valid/invalid, canonical exact parser, dry-run, approval, audit per batch+baris. |
| Attachment/foto count sheet/barang rusak | Attachment blob root, privacy, backup artifact scope belum final. | Generic attachment lane aktif dan `stock_opname` object type diaktifkan melalui ATT gates; attachment tidak pernah mengubah count/posting state. |
| Batch/expiry count | Model batch tidak ada di current schema. | Batch/expiry inventory model implemented; spec key count menjadi item+location+batch dan migrasi ulang. |
| Multi-location atau company-wide opname | Cross-location scope memperumit approval dan variance. | Owner gate dan UI/read-model design tersendiri. |
| Parallel sessions per location | V1 conservative menggunakan satu active session per location. | OP-G9 dapat melonggarkan hanya setelah conflict semantics per item terbukti. |
| Offline/PWA persistent count queue | Data evidence sensitif di device storage; retry/encryption/device loss belum diputuskan. | Privacy/security spec tersendiri. |
| Barcode camera scan | UX berguna tetapi tidak required untuk correctness. | Setelah count workflow stabil; permission/camera fallback jelas. |
| Quantity/count threshold metrics | Policy engine current hanya `amount_minor`. | Owner-approved policy schema/evaluator extension. |
| Reason taxonomy configurable | Taxonomy tambahan dapat menyembunyikan pola. | Owner governance spec; V1 fixed enum. |
| Account per reason | Accounting disposition berbeda adalah keputusan owner/akuntansi. | OP-G7. |
| Batch maintenance repair saldo/alokasi | Threat model D14 merekomendasikan tidak untuk user operasional. | Hanya maintenance mode berpermission tinggi dengan preview/output/approval/audit; spec terpisah. |

## 7. Domain model dan lifecycle

### 7.1 Istilah

- **Session**: dokumen workflow opname untuk satu `location_id`.
- **Line**: item yang masuk count sheet session. V1 key line adalah `(session_id,item_id)`; location berasal dari session. Scope V1 adalah explicit item list yang dipilih creator, bukan implicit company-wide inventory. Apakah UI juga menyediakan tombol “tambahkan semua item master”/full-location sheet adalah OP-G13; secara domain full sheet tetap direpresentasikan sebagai explicit lines agar snapshot scope auditable.
- **Count observation**: fakta count yang disubmit server pada satu attempt; immutable. Koreksi count sebelum posting adalah observation baru melalui recount, bukan edit.
- **Book qty**: qty sistem per item+location yang dihitung authoritative dalam transaction count submission, dengan `movement_highwater_id` terkait.
- **Variance**: `counted_qty - book_qty` pada observation yang diterima reviewer. Variance tidak dihitung ulang diam-diam saat posting.
- **Interim movement**: movement sale/purchase/transfer yang terjadi setelah observation highwater sampai review/posting. Ia ditampilkan dan dicatat sebagai evidence; tidak mengubah variance yang sudah pinned.
- **Adjustment document**: first-class posted document untuk manual correction atau satu line variance opname. Movement dan journal menaut ke dokumen ini.

### 7.2 Status dan transisi legal

| From | To | Actor/permission | Preconditions | Effects |
|---|---|---|---|---|
| — | `draft` | `inventory.opname.create` | location valid/in scope; tidak ada active session lain di location bila OP-G9 diterima | session + initial lines dibuat; `movement_highwater_id` awal dicatat |
| `draft` | `counting` | `inventory.opname.create` atau `inventory.opname.count` sesuai OP-G8 | minimal satu active line; count mode final | lines tidak dapat ditambah; count dibuka |
| `counting` | `in_review` | `inventory.opname.count` atau `inventory.opname.review` | setiap active line punya ≥1 count observation atau sudah `excluded` | count baru pertama dikunci; variance disiapkan untuk review |
| `in_review` | `counting` | `inventory.opname.review` | minimal satu line `recount_requested` | hanya line tersebut yang dapat menerima attempt baru; session kembali counting |
| `counting` setelah recount | `in_review` | sama seperti submit review awal | setiap active/non-excluded line punya ≥1 count observation, dan setiap line `recount_requested` punya observation pada attempt terbaru setelah request | review dilanjutkan; reviewer kemudian memilih accepted observation; observations lama tetap ada |
| `in_review` | `approved` | `inventory.opname.review` | setiap included line exactly one accepted observation; setiap line variance non-zero punya reason valid dan valuation `valued`; line valuation `unavailable` harus exclude atau recount/resolve dulu; tidak ada conflict movement terlarang | lines/count decisions menjadi immutable; tidak ada stock movement |
| `approved` | `posted` | `inventory.opname.post` + approval bila policy require | session version cocok; payload approval cocok; semua validasi posting ulang pass | adjustments+movements+journals+audit+status commit atomically |
| `draft`/`counting`/`in_review`/`approved` | `cancelled` | `inventory.opname.cancel` | reason non-empty; belum posted | terminal; evidence tetap; tidak membatalkan/reverse movement karena belum ada posting |
| `approved` | `posted` retry | same posting actor/key | invocation sebelumnya gagal sebelum commit atau retry exact | idempotent replay mengembalikan hasil committed; tidak ada duplicate movement/journal |

Tidak ada transisi lain. `posted` dan `cancelled` terminal. Session yang posted tidak dapat diubah; kesalahan posting dikoreksi dengan reversal adjustment document, bukan cancel/edit.

Cancellation dari `approved` tidak meng-consume, merevoke, atau mengubah generic approval yang mungkin sedang pending/approved. Approval semacam itu menjadi unusable karena posting selalu memvalidasi status+version session dalam transaction yang sama; ia fail-closed. UI dapat mengarahkan requester/approver ke cancellation/revocation approval existing, tetapi domain opname tidak memutasi approval secara implisit.

Status `approved` adalah frozen review state operational. Approval exception untuk posting adalah kontrol berikutnya di endpoint post; karena itu session dapat berada cukup lama di `approved` sambil menunggu approver tanpa menyentuh stok.

### 7.3 Blind vs visible count

- Mode dipilih saat create/activate dan immutable setelah `counting`.
- **Blind** adalah rekomendasi conservative. API response untuk counter tidak memuat `bookQty`, `varianceQty`, `unitCost`, `varianceAmount`, current stock, atau aggregate yang dapat dipakai menebaknya. Ini bukan client-side hiding: server menghilangkan field.
- **Visible** boleh menampilkan book qty hanya bila actor juga punya `inventory.stock.read` pada location. Cost/value tetap memerlukan `inventory.cost.read`.
- Reviewer dengan `inventory.opname.review` dapat melihat book/variance qty. Value/cost hanya dengan `inventory.cost.read`.
- Mode visible tidak mengubah pinned valuation/review semantics; visible qty bukan input authoritative.

### 7.4 Recount/second count

1. Count observation bersifat append-only dan diberi `attempt_no` monotonically increasing per line.
2. Reviewer dapat `request_recount` untuk line dengan reason non-empty. Session kembali `counting`; line itu menerima observation `attempt_no+1`.
3. Observation lama tidak diedit/dihapus. Reviewer memilih exactly one observation sebagai accepted candidate.
4. Recount tidak dibatasi artificial di V1, tetapi setiap attempt diaudit; pola recount berulang menjadi reporting signal.
5. Rekomendasi conservative OP-G3: untuk variance non-zero, actor accepted recount harus berbeda dari actor count sebelumnya. Bila owner memutuskan pengecualian staffing, sistem tetap menandai `same_actor_recount=true`, tidak menyembunyikannya.

## 8. Count entry contract

1. Input count adalah decimal text canonical, bukan JSON number. Format V1 setelah OP-G1: `^\d+(?:\.\d{1,6})?$`, nilai `>= 0`, tanpa exponent, tanpa plus sign, tanpa thousands separator. Leading zeros dinormalisasi server.
2. Quantity scale fixed 6 direkomendasikan: `1` → `1_000_000`, `0.000001` → `1`. Input lebih dari 6 fractional digit ditolak; tidak dibulatkan.
3. Count nol valid dan berbeda dari belum count.
4. Tidak ada negative count. Variance signed muncul hanya sebagai hasil `counted-book`.
5. Satuan adalah `items.unit` saat count. Tidak ada unit conversion di V1. Jika master satuan berubah setelah count, label historis tidak boleh diam-diam berubah; implementation harus menyimpan unit snapshot pada line/observation.
6. Satu request count mengisi satu line dengan `idempotencyKey` unique. `payload_hash` adalah SHA-256 canonical JSON dari `{sessionId,lineId,countedQty,note: note ?? null}` memakai canonicalization/version helper posting/approval yang sama; idempotency key sendiri tidak dimasukkan ke hash karena menjadi lookup key. Retry key+payload sama mengembalikan observation yang sama; key sama payload berbeda conflict.
7. Server timestamp adalah waktu submission. UI boleh menampilkan instruksi “input segera setelah hitung fisik”, tetapi tidak mempercayai client timestamp sebagai truth.
8. Count submission tidak memposting movement/journal dan tidak mengubah stock.
9. Note count opsional, max 500 chars. Jangan menyimpan PII/foto/base64 di note.
10. Attachment tidak diterima endpoint count V1. Tidak ada `photo`, `file`, `imageBase64`, atau blob ad-hoc.

### Book qty dan highwater

Saat count submission, service dalam `BEGIN IMMEDIATE`:

1. mengunci write transaction;
2. membaca `COALESCE(MAX(movements.id), 0)` sebagai `movement_highwater_id`; nilai `0` adalah sentinel eksplisit “belum ada movement”, karena movement id dimulai dari 1;
3. menghitung stock authoritative item+location dari movement rows yang visible dalam transaction itu;
4. menyimpan `book_qty_scaled`, `movement_highwater_id`, unit cost valuation snapshot sesuai OP-G6, actor/device/session, dan count exact dalam satu insert;
5. mengaudit count submission.

Karena writer SQLite serialized oleh transaction, highwater+stock adalah satu snapshot konsisten. Implementation tidak boleh membaca `MAX(id)` lalu menghitung stock di transaction terpisah.

Semantics query book qty mengikuti `movement_stock` existing, dibatasi highwater dan diubah ke exact scaled integer oleh migration:

```sql
SELECT COALESCE(SUM(delta_qty_scaled), 0) AS book_qty_scaled
FROM (
  SELECT qty_scaled AS delta_qty_scaled
  FROM movements
  WHERE item_id = ? AND from_loc = ? AND qty_scaled < 0 AND id <= ?
  UNION ALL
  SELECT qty_scaled AS delta_qty_scaled
  FROM movements
  WHERE item_id = ? AND to_loc = ? AND qty_scaled > 0 AND id <= ?
);
```

`id <= highwater` membuat snapshot deterministic untuk evidence. Karena highwater diambil dalam write transaction yang sama, pada saat submit tidak ada movement committed tambahan yang dapat berada di bawah/atas boundary secara ambiguous.

Variance yang dipakai posting adalah variance dari accepted observation:

```text
variance_qty = counted_qty_at_observation - book_qty_at_observation
```

Movement setelah highwater tidak menghitung ulang variance. Contoh: book 100, counted 98 → variance -2. Sale normal 5 kemudian mengurangi system dan fisik menjadi 95/93; posting adjustment -2 setelah itu tetap benar. Inilah alasan variance pinned, bukan stale snapshot. Namun movement interim tetap evidence eksplisit, bukan disembunyikan.

## 9. Movement selama sesi dan conflict policy

V1 memakai policy conservative berikut, subject to OP-G5:

1. `sale`, `purchase`, dan `transfer` tetap boleh terjadi selama session. Toko tidak berhenti beroperasi.
2. Standalone manual `adjust` untuk item+location yang sedang berada dalam session non-terminal **ditolak** dengan `opname_active_session_conflict`, kecuali adjustment yang memang dibuat oleh posting session itu.
3. `reversal` inventory untuk item+location yang sedang berada dalam session non-terminal **ditolak** dengan error sama, karena reversal dapat mengubah qty tanpa physical flow yang jelas.
4. Guard di atas dievaluasi dalam domain posting (`postAdjust`, `postReversal`, atau wrapper baru) dalam transaction yang sama, bukan hanya UI. Karena posting memakai `BEGIN IMMEDIATE`, race dengan activation/posting session serialized. Exact overlap test untuk `postAdjust` memakai `(input.itemId,input.locationId)`. Exact overlap test untuk `postReversal` wajib membaca original movement rows by `refId` dalam transaction yang sama, menghitung set `(item_id, stock_location)` dari sign/`from_loc`/`to_loc` setiap original, lalu menolak bila satu pun overlap active opname line; input reversal tidak boleh menganggap satu location cukup karena transfer ref menyentuh dua location.
5. Bila movement `adjust`/`reversal` legacy atau tak terduga tetap ditemukan pada review/posting untuk line tersebut, posting session fail-closed `opname_movement_conflict`; reviewer harus recount/review ulang. Tidak ada silent netting.
6. Sale/purchase/transfer interim tidak membatalkan approval atau variance. Mereka dicatat sebagai interim movement evidence dan ditampilkan reviewer.
7. Transfer instant tidak memiliki in-transit state; variance tidak boleh diinterpretasikan otomatis sebagai transfer belum diterima.

Detection interim dilakukan saat submit review dan lagi saat posting dengan semantics exact berikut untuk setiap accepted/candidate line:

```sql
SELECT id, type, qty, from_loc, to_loc, ref_id, reversal_of
FROM movements
WHERE item_id = :item_id
  AND id > :movement_highwater_id
  AND (from_loc = :location_id OR to_loc = :location_id)
ORDER BY id;
```

Transfer menghasilkan satu row negatif dan satu row positif dengan `ref_id` sama; keduanya adalah evidence movement ledger dan tidak boleh digabung/dihapus dari daftar. Hasil scan disimpan insert-only di `stock_opname_interim_movements` dengan phase. Posting audit berisi ringkasan count/type dan reference range, bukan payload besar.

## 10. Adjustment posting, reversal, valuation, dan accounting

### 10.1 Reason taxonomy

Fixed enum V1, dari threat model:

| reason_code | Pemakaian |
|---|---|
| `rusak` | Barang rusak secara fisik; tidak membuat workflow disposal/write-off tambahan. |
| `hilang` | Barang hilang/shrinkage yang dicurigai atau diketahui. |
| `expired` | Barang kedaluwarsa menurut penilaian user; **tidak** mengimplementasikan batch/expiry tracking. |
| `koreksi_admin` | Koreksi kesalahan administrasi/input. |
| `selisih_opname` | Variance yang berasal dari sesi opname dan belum direklasifikasi reviewer. |
| `selisih_transfer` | Selisih yang menurut reviewer berkaitan transfer; harus ada note karena sistem tidak punya in-transit evidence. |
| `lainnya` | Hanya dengan note spesifik. |

Semua adjustment posted memerlukan `reason_code` dan `note` non-empty max 500 chars setelah trim. Untuk `lainnya`, note tidak boleh whitespace-only dan tidak boleh hanya mengulang reason code/label (`lainnya`/`other`); tidak ada NLP/specificity judgment. Untuk line opname, `reason_code` wajib hanya bila accepted variance non-zero; line variance nol atau excluded boleh memiliki `reason_code=NULL` karena tidak menghasilkan adjustment. Default line opname non-zero adalah `selisih_opname`; reviewer berpermission dapat mereklasifikasi ke enum lain sebelum `approved`. Tidak ada enum tambahan tanpa owner governance.

### 10.2 Posting opname

1. Hanya line `accepted` dengan variance non-zero yang menghasilkan adjustment document.
2. Variance nol tidak membuat movement/journal/document, tetapi line tetap evidence count.
3. Setiap line menghasilkan exactly one `inventory_adjustments` row dan exactly one movement `type='adjust'`:
   - variance negative → `qty` negatif, `from_loc=location`, `to_loc=NULL`;
   - variance positive → `qty` positif, `from_loc=NULL`, `to_loc=location`.
4. `movements.ref_id` adalah adjustment `document_no` unique per line. Jangan memakai satu ref untuk seluruh session bila reversal per line dibutuhkan. Session linkage tetap melalui `inventory_adjustments.opname_line_id`.
5. `unit_cost` movement berasal dari valuation decision OP-G6 dan exact conversion canonical. Tidak boleh null untuk posting opname.
6. Positive variance tidak memakai harga karangan. Bila valuation canonical unavailable, line tidak dapat accepted/posted: reviewer harus exclude line atau menyelesaikan valuasi melalui jalur yang sah. Karena standalone adjustment/reversal untuk item itu diblokir selama session active, jalur penyelesaian adalah menutup/posting sisa session atau cancel session terlebih dahulu, lalu membuat dokumen valuasi/manual correction terpisah berapproval; line tersebut tidak ikut auto-correct dalam session. V1 tidak menyediakan input cost bebas pada opname kecuali OP-G6 owner-approved.
7. Posting session adalah all-or-nothing: semua adjustment rows, movement rows, journal rows, approval consume, status/version update, interim movement evidence, idempotency result, dan audit commit dalam satu transaction. Satu line gagal cost/mapping/journal/permission membuat seluruh posting rollback.
8. Tidak ada posting otomatis dari submit count, submit review, approval decision, import, scheduled job, atau detector anti-fraud.

### 10.3 Manual stock correction

V1 menyediakan document satu item/location per request:

- input exact: `{itemId,locationId,qtyExact,reasonCode,note,unitCostMinor?,idempotencyKey,approval?}`; `qtyExact` adalah decimal text signed non-zero dengan scale final, `unitCostMinor` adalah integer minor string non-negative yang wajib untuk positive adjustment dan harus absent untuk negative adjustment;
- positive correction wajib explicit cost, sesuai `postAdjust` current doctrine;
- negative correction memakai canonical inventory cost service; unavailable cost menolak posting;
- stock availability/negative policy existing tetap berlaku;
- posting langsung hanya setelah permission + policy + approval requirement dievaluasi. Bila approval dibutuhkan dan belum ada, response `403 APPROVAL_REQUIRED` berisi exact approval draft; tidak ada partial write;
- correction document immutable setelah inserted. Kesalahan dikoreksi reversal.

Manual correction bukan opname dan tidak memerlukan count sheet. Ia tetap tercatat actor/location/reason/value/journal dan muncul di reporting.

### 10.4 Valuation

ADR 0012 menetapkan moving-average cost company-wide per item. Implementation tidak boleh memperkenalkan FIFO/latest-cost/per-location cost baru.

OP-G6 harus memutuskan timing valuasi:

- **Recommended — `count_snapshot_cost`:** pada count submission, hitung cost canonical saat itu dengan service moving-average exact dan simpan `unit_cost_minor` pada observation. Posting memakai snapshot itu. Ini mencegah movement/purchase setelah count mengubah nilai variance dan lebih dekat ke fakta observasi.
- **Alternatif — `posting_time_cost`:** hitung cost saat posting. Lebih konsisten dengan recognition date, tetapi rentan perubahan cost antara count dan posting.

Apa pun pilihan owner:

1. algorithm cost adalah canonical moving-average existing yang dimigrasikan exact, bukan metode baru;
2. cost snapshot/time harus ditulis eksplisit di adjustment document dan audit;
3. cost unavailable/unvalued stock menolak posting line/document; tidak memakai nol atau harga jual sebagai fallback;
4. zero-cost legitimate adalah edge case OP-G7, bukan silently zero;
5. cost/HPP hanya ditampilkan ke actor dengan `inventory.cost.read`.

### 10.5 Accounting journal effects

Untuk amount non-zero:

- negative adjustment: Dr `inventory.adjustment` / Cr `inventory.asset`;
- positive adjustment: Dr `inventory.asset` / Cr `inventory.adjustment`;
- dimensions minimum: `itemId`, `locationId`, `sourceLineId` = adjustment document id/document no;
- reason tidak mengubah slot V1; reason berada di adjustment document, approval payload, audit, dan reporting;
- mapping slot → akun final tetap posting-rule configuration yang active saat posting; missing/inactive mapping hard-fails seluruh posting;
- `documentDate` adalah tanggal server saat posting; tidak ada backdate count menjadi tanggal masa lalu. Count timestamp tetap evidence operational, tetapi accounting recognition terjadi saat posting;
- reversal adjustment memakai inverse inventory-only journal sesuai doctrine ADR 0012; tidak menjadi refund uang/expense lain di luar slot adjustment/inventory.

`journal_id` disimpan di adjustment document untuk drill-down. Untuk zero-value treatment yang owner-approved, `journal_id=NULL` hanya boleh dengan `journal_state='not_required_zero_value'`; selain itu NULL adalah integrity failure.

### 10.6 Reversal-only corrections

1. Adjustment document posted tidak dapat diedit/dihapus.
2. `POST /api/inventory/adjustments/:id/reverse` memakai input exact `{reasonCode,note,idempotencyKey,approval?}` dan membuat reversal movement yang exact inverse terhadap movement original, memakai `reversal_of` existing unique constraint.
3. Reversal memerlukan reason taxonomy + note non-empty dan permission `inventory.reversal.create`; approval requirement ditentukan OP-G10.
4. Reversal memakai cost original, tidak cost baru.
5. Reversal negative/positive tetap menjalankan stock availability policy. Bila negative stock ditolak policy, reversal gagal; tidak ada edit original.
6. Satu movement hanya dapat direversal sekali karena existing unique index. Race dua process harus menghasilkan satu success dan satu conflict/idempotent result yang jelas.
7. Reversal opname tidak mengubah session posted menjadi cancelled/open. Session tetap posted; reversal adalah dokumen baru yang menaut original adjustment.
8. Reversal inventory tidak pernah diperlakukan sebagai refund uang.

## 11. Approval, threshold, four-eyes, permission, dan location scoping

### 11.1 Permission keys proposal

| Key | Registry status proposal | Remote restricted proposal | PIN allowlist recommendation | Purpose |
|---|---:|---:|---:|---|
| `inventory.opname.read` | active | false | tidak | read sessions/lines/count metadata dalam scope |
| `inventory.opname.create` | active | true | tidak | create session/count sheet/activate draft |
| `inventory.opname.count` | active | true | tidak | submit count observations |
| `inventory.opname.review` | active | true | tidak | submit review, exclude/accept lines, request recount, approve review |
| `inventory.opname.cancel` | active | true | tidak | cancel non-terminal session |
| `inventory.opname.post` | active | true | tidak | final posting endpoint |
| `inventory.adjustment.read` | active | false | tidak | read first-class adjustment documents |
| `inventory.adjust.create` | existing active | true | tidak | post manual correction |
| `inventory.reversal.create` | existing active | true | tidak | reverse adjustment/movement |
| `inventory.cost.read` | existing active | false | tidak | cost/value visibility |
| `approval.decide.inventory.opname.post` | active | true | tidak | decide opname posting approval |
| `approval.decide.inventory.adjustment.create` | active | true | tidak | decide manual correction approval |
| `approval.decide.inventory.adjustment.reverse` | active | true | tidak | decide reversal approval |

PIN allowlist bukan kolom permission registry; ia adalah daftar capability PIN terpisah di identity configuration/code. Rekomendasi “tidak” berarti jangan menambahkan key tersebut ke PIN allowlist. Finalnya tetap OP-G8.

Semua operational keys location-required. `inventory.opname.read`/`inventory.adjustment.read` dapat readable remote tetapi tidak pernah melewati location/visibility checks; write/review/post/reversal remoteRestricted sehingga remote memerlukan `remote.admin` sesuai doctrine registry.

Role seed rekomendasi conservative, final OP-G8:

| Role | Opname/correction default |
|---|---|
| owner | semua keys melalui owner top-up; tetap tidak bisa self-approve generic approval |
| admin | read/create/count/review/cancel manual correction create; **tidak** default post approval decision, reversal, atau cost read |
| cashier | tanpa opname/adjustment keys. Owner dapat memberi count-only bila proses toko membutuhkan, tetapi bukan seed default |

### 11.2 Approval action types dan payload

Tambahkan canonical validators service-side dan HTTP-side untuk:

1. `inventory.opname.post`
2. `inventory.adjustment.create`
3. `inventory.adjustment.reverse`

Payload opname sengaja compact agar session ratusan/ribuan line tidak membuat approval request/audit/body limit membengkak. Detail line tetap dapat di-review approver melalui link session; hash berikut mengikat detail itu secara exact.

Saat `approve-review`, service menghitung dan menyimpan `review_payload_hash` sebagai SHA-256 canonical JSON dari:

```json
{
  "payloadVersion": 1,
  "sessionId": "ops_...",
  "documentNo": "OPN/20261206/UTM/000042/a1b2c3d4e5f6a7b8",
  "locationId": 1,
  "lines": [
    {
      "lineId": "opl_...",
      "lineNo": 1,
      "itemId": 10,
      "acceptedObservationId": "opc_...",
      "countedQty": "98",
      "bookQty": "100",
      "varianceQty": "-2",
      "unitCostMinor": "1234500",
      "varianceAmountMinor": "246900",
      "reasonCode": "selisih_opname",
      "movementHighwaterId": 8123
    }
  ]
}
```

Lines di-sort deterministic by `lineNo`, hanya line included/accepted yang masuk, dan semua quantity decimal text serta money minor integer string. `sessionVersion` tidak berada dalam line hash karena version berubah saat transisi approved; ia diikat terpisah dalam approval payload. `sessionVersion` dalam approval payload adalah version tepat setelah transisi `in_review→approved` commit; karena approved frozen, version itu harus masih sama saat posting.

Payload approval opname exact:

```json
{
  "actionType": "inventory.opname.post",
  "sessionId": "ops_...",
  "documentNo": "OPN/20261206/UTM/000042/a1b2c3d4e5f6a7b8",
  "locationId": 1,
  "sessionVersion": 7,
  "reviewPayloadHash": "64hex",
  "lineCount": 1,
  "nonZeroAdjustmentCount": 1,
  "totalAbsoluteVarianceMinor": "246900",
  "reason": "review opname gudang utama"
}
```

Posting harus recompute hash dari rows frozen dan membandingkannya dengan `sessions.review_payload_hash` serta approval payload. Perubahan line/observation/reason/cost/amount/highwater membuat payload mismatch dan posting fail-closed. Approval UI menampilkan summary compact plus link session, bukan menyalin full line array ke audit.

Manual correction payload berisi item/location/qty/cost/amount/reason/note. Reversal payload berisi adjustment id/document no, movement id, qty inverse, cost original, reason/note.

### 11.3 Four-eyes dan threshold

1. Generic approval service tetap authoritative: requester tidak dapat decide request sendiri; approver memerlukan `approval.decide.<actionType>` pada location; numeric one-time code; wrong-attempt lock; expiry; consume exactly once.
2. Rekomendasi conservative OP-G4: semua posting opname memerlukan approval (`amount_minor > 0` require approval), semua negative manual adjustment memerlukan approval, semua reversal adjustment memerlukan approval. Owner dapat mengganti dengan threshold rupiah eksplisit, tetapi nilai exact adalah owner decision.
3. V1 memakai `evaluateActionPolicy` dengan metric `amount_minor` dan operator `gt` untuk action types di atas. Untuk opname amount adalah total absolute variance value. Untuk correction/reversal amount adalah absolute adjustment value.
4. Policy precedence mengikuti existing: user → role → global, location exact sebelum global, priority, hard deny tidak dapat dioverride approval.
5. Quantity/count thresholds tidak diimplementasikan diam-diam karena evaluator current hanya `amount_minor`. Bila owner menginginkan, extension metric harus dirancang dan ditest terpisah.
6. Approval tidak menggantikan base permission. Actor posting tetap memerlukan `inventory.opname.post` atau `inventory.adjust.create`; approval adalah kontrol tambahan.
7. Internal `approved` pada session adalah review approval operational, bukan stock posting. Four-eyes financial utama terjadi saat consume approval posting. Bila owner menolak approval universal/threshold zero, mereka secara eksplisit menerima kemungkinan poster tunggal; UI policy harus menampilkan itu.
8. Preflight validation berjalan di luar business transaction, lalu consume dalam posting transaction. Retry exact menggunakan same validation-bound consumption contract. ADR 0012 preflight overwrite tetap fail-closed; implementation tidak boleh “memperbaiki” diam-diam.

Flow exact posting approval:

1. Caller memanggil endpoint post tanpa approval. Domain menghitung policy atas canonical payload frozen. Bila decision `require-approval`, response `403 approval_required` berisi action type dan canonical payload yang harus dipakai untuk membuat approval existing; tidak ada write opname.
2. Requester membuat approval melalui approval API existing dengan payload yang menghasilkan canonical payload hash sama. Approver lain yang ber-location scope memutuskan melalui approval queue existing.
3. Caller retry endpoint post dengan `approvalId`, numeric code, idempotency key posting, dan expected session version. Endpoint menjalankan `validateApprovalForConsumption` di luar transaction, lalu `consumeApproval` dalam posting transaction tepat sebelum/bersama business writes.
4. Bila approval rejected/expired/cancelled/revoked, session tetap `approved` dan frozen; actor dapat meminta approval baru untuk payload yang sama atau cancel session. Review tidak dapat diam-diam diubah untuk mencocokkan approval lain.
5. Bila policy berubah sebelum first successful posting, evaluation pertama yang bukan replay memakai policy current. Replay exact yang sudah committed tidak divalidasi ulang, mengikuti `classifyPostingRequest`/posting doctrine existing.

### 11.4 Location scoping

1. Session memiliki exactly one location; semua lines dan adjustments mewarisinya.
2. Read list/detail/filter harus scoped sebelum aggregation. Actor tanpa location access menerima non-enumerating 404 untuk detail; list tidak membocorkan count/total lokasi terlarang.
3. Device-bound location existing berlaku. User selected-location scope existing berlaku.
4. Transfer interim yang menyentuh lokasi lain hanya menampilkan detail cross-location bila actor punya akses location itu; kalau tidak tampil sebagai movement redacted dengan id/type minimal yang memang diperlukan untuk menjelaskan conflict. Nilai/cost tidak bocor.
5. Company-wide reporting memerlukan owner/all-location context atau `accounting.company.read` bila report accounting-related; default report opname adalah per-location.

## 12. API surface minimum

Semua route baru wajib masuk `ROUTE_PERMISSIONS`/`INTERNAL_SURFACE_PERMISSIONS`, mutation memakai authenticated JSON + CSRF, body limits existing berlaku, dan error validation tidak membocorkan cost/location terlarang.

| Method/path | Permission | Purpose |
|---|---|---|
| `POST /api/opname/sessions` | `inventory.opname.create` | create draft `{locationId,countMode,itemIds,idempotencyKey}` |
| `GET /api/opname/sessions` | `inventory.opname.read` | keyset list filter `locationId,status,from,to,cursor,limit` |
| `GET /api/opname/sessions/:id` | `inventory.opname.read` | detail session; redaction sesuai count mode/cost permission |
| `POST /api/opname/sessions/:id/lines` | `inventory.opname.create` | add lines saat draft `{itemIds,expectedSessionVersion}`; tidak ada physical delete |
| `POST /api/opname/sessions/:id/activate` | `inventory.opname.create` | `draft→counting`; lock count mode/scope |
| `POST /api/opname/sessions/:id/counts` | `inventory.opname.count` | submit one count `{lineId,countedQty,note?,idempotencyKey}` |
| `POST /api/opname/sessions/:id/submit-review` | `inventory.opname.count` atau `.review` | `counting→in_review` setelah coverage lengkap |
| `POST /api/opname/sessions/:id/lines/:lineId/recount` | `inventory.opname.review` | request recount `{reason,expectedSessionVersion}` |
| `POST /api/opname/sessions/:id/lines/:lineId/decision` | `inventory.opname.review` | accept line saat in_review atau exclude line saat draft/in_review `{decision:'accept'|'exclude',observationId?,reasonCode?,note?,expectedSessionVersion}` |
| `POST /api/opname/sessions/:id/approve-review` | `inventory.opname.review` | `in_review→approved`; freeze payload `{expectedSessionVersion}` |
| `POST /api/opname/sessions/:id/post` | `inventory.opname.post` | post variance `{expectedSessionVersion,idempotencyKey,approval?}` |
| `POST /api/opname/sessions/:id/cancel` | `inventory.opname.cancel` | cancel `{reason,expectedSessionVersion}` |
| `POST /api/inventory/adjustments` | `inventory.adjust.create` | manual correction posting/request approval |
| `GET /api/inventory/adjustments` | `inventory.adjustment.read` | keyset list filter item/location/reason/actor/date |
| `GET /api/inventory/adjustments/:id` | `inventory.adjustment.read` | detail adjustment + movement/journal/reversal links |
| `POST /api/inventory/adjustments/:id/reverse` | `inventory.reversal.create` | reverse posted adjustment |
| `GET /api/inventory/reports/opname-variance` | `inventory.opname.read` | variance qty report; values only with cost permission |
| `GET /api/inventory/reports/shrinkage` | `inventory.adjustment.read` | loss/gain per reason/item/actor/location, termasuk manual correction |
| `GET /api/inventory/reports/adjustment-patterns` | `inventory.adjustment.read` | recurring item/actor/location patterns; opname detail hanya bila actor juga punya `inventory.opname.read` |

Response detail blind count untuk actor tanpa review permission harus omit field book/variance/value. Endpoint tidak boleh menyediakan “debug” full payload. Error minimum:

- `opname_invalid_state`
- `opname_session_conflict` / `opname_active_session_conflict`
- `opname_stale_version`
- `opname_incomplete_count`
- `opname_movement_conflict`
- `opname_cost_unavailable`
- `opname_count_invalid` / `opname_count_scale_invalid`
- `approval_required`
- `approval_invalid` / `approval_payload_mismatch`
- `idempotency_key_conflict`
- non-enumerating `not_found` untuk object di luar scope

## 13. UI surface minimum

UI adalah web client existing; tidak ada native mobile app baru.

### 13.1 Cashier/count staff

Default cashier tidak melihat menu opname. Bila diberi `inventory.opname.count`:

1. daftar session counting yang accessible;
2. count sheet mobile-friendly: item name/SKU/unit, input decimal, note, status submitted;
3. blind mode tidak menampilkan book/variance/cost; visible mode hanya menampilkan book qty bila permission;
4. confirmation zero count explicit (“Anda memasukkan 0”);
5. retry idempotent aman saat network error; tidak ada duplicate submission;
6. tidak ada tombol review/post/adjustment manual.

### 13.2 Admin/backoffice

1. create session, pilih location/item, mode blind/visible;
2. monitor progress count dan status line;
3. review variance per line, lihat interim movement summary, request recount, accept/exclude line, set reason/note;
4. approve review;
5. request/consume approval posting sesuai existing approval UX;
6. posting session dan melihat hasil document/movement/journal links;
7. manual correction form dengan reason/note/cost requirement;
8. reversal action pada adjustment detail, dengan reason/approval bila aktif.

### 13.3 Owner/backoffice mobile/remote

1. approval queue existing menampilkan action type opname/adjustment dengan payload summary exact dan source link;
2. owner dapat drill-down session/line/count actor/approver/posting actor/journal;
3. remote write mengikuti remoteRestricted + `remote.admin`;
4. report variance/shrinkage/patterns tersedia responsive; value disembunyikan tanpa cost permission.

### 13.4 Mobile minimum

- responsive layout untuk count sheet dan approval review;
- decimal keyboard/text input yang mempertahankan string exact;
- large touch targets dan confirmation destructive/zero;
- tidak ada offline persistent queue V1; bila network gagal sebelum acknowledgement, UI menampilkan unknown outcome dan user harus retry dengan idempotency key yang sama;
- barcode camera scanning tidak wajib; manual search/entry cukup.

## 14. Reporting minimum

Semua reporting adalah read model dari posted adjustment/session evidence, permission-filtered sebelum aggregation. Tidak ada mutation side effect.

### 14.1 Variance report

Filter: date range, location, item, session, actor counter/reviewer/poster, reason. Columns minimum:

- session/document no, line/item, location;
- counted qty, book qty, variance qty;
- reason, count actor, review actor, posting actor, approval id;
- valuation cost dan variance amount hanya untuk `inventory.cost.read`;
- interim movement count/type breakdown;
- status/reversal state.

### 14.2 Shrinkage report

Definisi exact:

- `gross_loss_qty` = sum magnitude variance negative untuk posted adjustments;
- `gross_gain_qty` = sum variance positive;
- `net_variance_qty` = signed sum, ditampilkan terpisah dan tidak dipakai menyembunyikan gross loss;
- value variants dihitung dari posted `amount_minor`, bukan current item price/cost;
- group by reason/location/item/actor. Actor dapat counter, reviewer, poster, atau adjustment creator dan harus dilabel jelas.

### 14.3 Kartu stok/movement drill-down

Kartu stok dan movement history existing tidak boleh menampilkan adjustment opname sebagai row teknis tanpa konteks. Untuk movement `type='adjust'` atau `type='reversal'` yang `ref_id`-nya cocok dengan adjustment `document_no`:

1. tampilkan document no, reason code terlokalisasi, note singkat, actor posting, dan link ke `/inventory/adjustments/:id` atau route client equivalent;
2. adjustment dengan `source_kind='stock_opname'` juga menaut session/line opname;
3. reversal menaut original adjustment dan reversal evidence; original tetap immutable;
4. qty selalu visible sesuai `inventory.movement.read`; cost/value hanya dengan `inventory.cost.read`;
5. legacy adjustment tanpa first-class document diberi label `legacy/uncategorized` dan tidak di-backfill reason karangan;
6. running balance kartu stok tetap murni movement ledger; tidak ada saldo khusus opname yang mengubah truth.

### 14.4 Recurring patterns

V1 deterministic, bukan ML:

- item dengan ≥N posted non-zero adjustments dalam window;
- actor dengan ≥N posting/reversal dalam window;
- location dengan recurring nonzero variance across sessions;
- repeated same-sign variance item+location across sessions;
- recount count per line/session.

`N` dan window adalah filter input/report policy, bukan fraud verdict. Anti-fraud alert thresholds tetap milik AF lane.

## 15. Attachment dan anti-fraud integration

### 15.1 Attachment boundary

- V1 tidak mengaktifkan attachment object `stock_opname`; spec attachment existing menyebutnya future reserved.
- Tidak ada kolom blob/hash/filename pada opname V1 dan tidak ada base64 upload di endpoint count.
- Ketika generic attachment lane siap, object mapping yang disarankan adalah `object_type='stock_opname'`, `object_id=session.id` untuk count sheet/evidence level session. Line-level evidence memerlukan amendment object registry (`stock_opname_line`) dan privacy semantics tersendiri.
- Attachment hanya evidence investigasi. Ia tidak memvalidasi count, tidak memengaruhi variance, tidak mengubah approval requirement, dan tidak membuktikan physically correct stock.
- Blob/artifact backup scope tetap mengikuti ATT-G1/G8/G13; opname tidak membuat storage root sendiri.

### 15.2 Anti-fraud integration

Audit actions proposal:

- `inventory.opname.session.created`
- `inventory.opname.session.activated`
- `inventory.opname.count.submitted`
- `inventory.opname.review.submitted`
- `inventory.opname.recount.requested`
- `inventory.opname.line.decision_changed`
- `inventory.opname.review.approved`
- `inventory.opname.posted`
- `inventory.opname.cancelled`
- `inventory.adjustment.posted`
- `inventory.adjustment.reversed`
- `inventory.adjustment.post_denied` bila denial sensitif perlu audit sesuai doctrine existing

Audit payload ringkas: session/document/line ids, location, actor, outcome, reason, count/amount totals, approval id, movement highwater/conflict summary. Jangan menyimpan full line array besar di audit bila melewati bounds; detail berada di domain tables dan object id.

AF-03 existing dapat terus membaca `movements.type='adjust'`. Setelah module ini aktif, detector upgrade dapat join `inventory_adjustments` untuk reason/session/approval/counter/reviewer/poster. Detector tidak boleh mengarang kategori untuk legacy adjustments yang hanya punya free-text note.

AF-06 invariant tambahan yang dapat diaktifkan setelah producer ada:

1. setiap posted opname session dengan variance non-zero mempunyai exactly matching adjustment + movement + journal/zero-value state;
2. tidak ada session posted tanpa audit `inventory.opname.posted`;
3. tidak ada adjustment document tanpa movement atau movement adjustment opname tanpa document;
4. reversal adjustment exactly inverse dan hanya satu per original;
5. qty conservation per item/location tetap cocok dengan movement ledger.

Tidak ada detector yang memposting, reverse, cancel, atau mengubah opname/adjustment.

## 16. Schema proposal v-next

Nama/DDL berikut proposal implementation lane, bukan schema existing. Semua migration melalui versioned migration normal setelah owner gates. Quantities menggunakan scaled integer fixed scale 6 dan money minor integer scale 2, contingent on OP-G1/exact migration.

### 16.1 `stock_opname_sessions`

```sql
CREATE TABLE stock_opname_sessions (
  id TEXT PRIMARY KEY,
  document_no TEXT NOT NULL UNIQUE,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  status TEXT NOT NULL CHECK (status IN ('draft','counting','in_review','approved','posted','cancelled')),
  count_mode TEXT NOT NULL CHECK (count_mode IN ('blind','visible')),
  version INTEGER NOT NULL CHECK (version >= 1),
  initial_movement_highwater_id INTEGER NOT NULL,
  review_payload_hash TEXT,
  approved_by_user_id TEXT,
  approved_at TEXT,
  posted_at TEXT,
  posting_idempotency_key TEXT UNIQUE,
  cancelled_at TEXT,
  cancelled_by_user_id TEXT,
  cancel_reason TEXT,
  created_by_user_id TEXT NOT NULL,
  created_by_device_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX stock_opname_one_active_per_location
  ON stock_opname_sessions(location_id)
  WHERE status IN ('draft','counting','in_review','approved');
CREATE INDEX stock_opname_sessions_status_idx ON stock_opname_sessions(status, location_id, created_at);
```

Partial unique index mengimplementasikan rekomendasi OP-G9. Bila owner memilih parallel sessions, index ini diganti constraint overlap per item sebelum implementation, bukan di runtime.

### 16.2 `stock_opname_lines`

```sql
CREATE TABLE stock_opname_lines (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES stock_opname_sessions(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  line_no INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending','counted','recount_requested','accepted','excluded','posted')),
  version INTEGER NOT NULL CHECK (version >= 1),
  unit_snapshot TEXT NOT NULL,
  final_observation_id TEXT,
  final_variance_qty_scaled INTEGER,
  final_unit_cost_minor INTEGER CHECK (final_unit_cost_minor IS NULL OR final_unit_cost_minor >= 0),
  final_variance_amount_minor INTEGER CHECK (final_variance_amount_minor IS NULL OR final_variance_amount_minor >= 0),
  reason_code TEXT CHECK (reason_code IN ('rusak','hilang','expired','koreksi_admin','selisih_opname','selisih_transfer','lainnya')),
  review_note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (session_id, item_id),
  UNIQUE (session_id, line_no)
);
CREATE INDEX stock_opname_lines_item_idx ON stock_opname_lines(item_id, session_id);
```

### 16.3 `stock_opname_count_observations`

```sql
CREATE TABLE stock_opname_count_observations (
  id TEXT PRIMARY KEY,
  line_id TEXT NOT NULL REFERENCES stock_opname_lines(id),
  attempt_no INTEGER NOT NULL CHECK (attempt_no > 0),
  counted_qty_scaled INTEGER NOT NULL CHECK (counted_qty_scaled >= 0),
  book_qty_scaled INTEGER NOT NULL,
  movement_highwater_id INTEGER NOT NULL,
  valuation_unit_cost_minor INTEGER CHECK (valuation_unit_cost_minor IS NULL OR valuation_unit_cost_minor >= 0),
  valuation_state TEXT NOT NULL CHECK (valuation_state IN ('valued','unavailable')),
  actor_user_id TEXT NOT NULL,
  actor_device_id TEXT NOT NULL,
  actor_session_id TEXT NOT NULL,
  counted_at TEXT NOT NULL,
  note TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (line_id, attempt_no),
  CHECK ((valuation_state = 'valued' AND valuation_unit_cost_minor IS NOT NULL) OR (valuation_state = 'unavailable' AND valuation_unit_cost_minor IS NULL))
);
CREATE INDEX stock_opname_count_obs_line_idx ON stock_opname_count_observations(line_id, attempt_no);
CREATE TRIGGER stock_opname_count_observations_no_update BEFORE UPDATE ON stock_opname_count_observations BEGIN
  SELECT RAISE(ABORT, 'count observations immutable: submit a recount instead');
END;
CREATE TRIGGER stock_opname_count_observations_no_delete BEFORE DELETE ON stock_opname_count_observations BEGIN
  SELECT RAISE(ABORT, 'count observations immutable: submit a recount instead');
END;
```

### 16.4 `stock_opname_interim_movements`

```sql
CREATE TABLE stock_opname_interim_movements (
  line_id TEXT NOT NULL REFERENCES stock_opname_lines(id),
  movement_id INTEGER NOT NULL REFERENCES movements(id),
  detection_phase TEXT NOT NULL CHECK (detection_phase IN ('review','posting')),
  detected_at TEXT NOT NULL,
  PRIMARY KEY (line_id, movement_id, detection_phase)
);
```

### 16.5 `inventory_adjustments`

```sql
CREATE TABLE inventory_adjustments (
  id TEXT PRIMARY KEY,
  document_no TEXT NOT NULL UNIQUE,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('manual','stock_opname')),
  opname_line_id TEXT REFERENCES stock_opname_lines(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  location_id INTEGER NOT NULL REFERENCES locations(id),
  qty_scaled INTEGER NOT NULL CHECK (qty_scaled <> 0),
  unit_cost_minor INTEGER NOT NULL CHECK (unit_cost_minor >= 0),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  reason_code TEXT NOT NULL CHECK (reason_code IN ('rusak','hilang','expired','koreksi_admin','selisih_opname','selisih_transfer','lainnya')),
  note TEXT NOT NULL,
  movement_id INTEGER NOT NULL UNIQUE REFERENCES movements(id),
  journal_id TEXT REFERENCES accounting_journal_entries(id),
  journal_state TEXT NOT NULL CHECK (journal_state IN ('posted','not_required_zero_value')),
  approval_id TEXT REFERENCES approvals(id),
  actor_user_id TEXT NOT NULL,
  actor_device_id TEXT NOT NULL,
  actor_session_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload_hash TEXT NOT NULL,
  CHECK ((source_kind = 'stock_opname' AND opname_line_id IS NOT NULL) OR (source_kind = 'manual' AND opname_line_id IS NULL)),
  CHECK ((journal_state = 'posted' AND journal_id IS NOT NULL) OR (journal_state = 'not_required_zero_value' AND journal_id IS NULL AND amount_minor = 0))
);
CREATE INDEX inventory_adjustments_item_loc_idx ON inventory_adjustments(item_id, location_id, created_at);
CREATE INDEX inventory_adjustments_reason_idx ON inventory_adjustments(reason_code, location_id, created_at);
CREATE INDEX inventory_adjustments_actor_idx ON inventory_adjustments(actor_user_id, created_at);
CREATE TRIGGER inventory_adjustments_no_update BEFORE UPDATE ON inventory_adjustments BEGIN
  SELECT RAISE(ABORT, 'inventory adjustments immutable: reverse instead');
END;
CREATE TRIGGER inventory_adjustments_no_delete BEFORE DELETE ON inventory_adjustments BEGIN
  SELECT RAISE(ABORT, 'inventory adjustments immutable: reverse instead');
END;
```

### 16.6 `inventory_adjustment_reversals`

```sql
CREATE TABLE inventory_adjustment_reversals (
  id TEXT PRIMARY KEY,
  adjustment_id TEXT NOT NULL REFERENCES inventory_adjustments(id),
  reversal_movement_id INTEGER NOT NULL UNIQUE REFERENCES movements(id),
  journal_id TEXT REFERENCES accounting_journal_entries(id),
  journal_state TEXT NOT NULL CHECK (journal_state IN ('posted','not_required_zero_value')),
  reason_code TEXT NOT NULL CHECK (reason_code IN ('rusak','hilang','expired','koreksi_admin','selisih_opname','selisih_transfer','lainnya')),
  note TEXT NOT NULL,
  approval_id TEXT REFERENCES approvals(id),
  actor_user_id TEXT NOT NULL,
  actor_device_id TEXT NOT NULL,
  actor_session_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload_hash TEXT NOT NULL,
  CHECK ((journal_state = 'posted' AND journal_id IS NOT NULL) OR (journal_state = 'not_required_zero_value' AND journal_id IS NULL))
);
CREATE UNIQUE INDEX inventory_adjustment_reversals_one_per_adjustment_idx ON inventory_adjustment_reversals(adjustment_id);
CREATE INDEX inventory_adjustment_reversals_adj_idx ON inventory_adjustment_reversals(adjustment_id, created_at);
CREATE TRIGGER inventory_adjustment_reversals_no_update BEFORE UPDATE ON inventory_adjustment_reversals BEGIN
  SELECT RAISE(ABORT, 'adjustment reversal evidence immutable');
END;
CREATE TRIGGER inventory_adjustment_reversals_no_delete BEFORE DELETE ON inventory_adjustment_reversals BEGIN
  SELECT RAISE(ABORT, 'adjustment reversal evidence immutable');
END;
```

### 16.7 Document number generation

`document_no` adalah externally visible reference dan harus collision-resistant, termasuk setelah restore rollback. Jangan memakai `COUNT(DISTINCT ref_id)+1` dari `movements` untuk dokumen baru.

```sql
CREATE TABLE inventory_document_sequences (
  document_kind TEXT NOT NULL CHECK (document_kind IN ('OPN','ADJ')),
  location_id INTEGER NOT NULL REFERENCES locations(id),
  period TEXT NOT NULL,
  next_seq INTEGER NOT NULL CHECK (next_seq > 0),
  PRIMARY KEY (document_kind, location_id, period)
);
```

Generation exact dalam write transaction yang sama dengan document creation/posting:

1. tentukan `period` sebagai `YYYYMMDD` dari server-local business date, mengikuti konvensi periode operational existing; simpan timestamp UTC canonical di kolom `created_at` seperti biasa;
2. `INSERT OR IGNORE INTO inventory_document_sequences(document_kind,location_id,period,next_seq) VALUES (?, ?, ?, 1)`;
3. baca `next_seq`, lalu `UPDATE ... SET next_seq = next_seq + 1` untuk key yang sama;
4. bentuk `document_no = '{kind}/{period}/{locationCode}/{seq six digit}/{idprefix}'`, contoh `OPN/20261206/UTM/000042/a1b2c3d4e5f6a7b8`;
5. `locationCode` memakai helper/konvensi existing: `locations.code` bila ada, fallback uppercase alphanumeric maksimal 3 character pertama dari nama location. Bila helper existing berubah, opname mengikuti helper shared itu, bukan implementasi regex duplikat;
6. `idprefix` adalah 16 hex character pertama dari UUID domain id session/adjustment setelah hyphen/prefix non-hex dibuang. Ia bukan secret dan bukan pengganti sequence; fungsinya collision resistance bila sequence ikut rollback restore;
7. sequence rollback bersama transaction yang gagal, sehingga tidak membuat gap untuk failed posting. Cancelled document tetap menghasilkan gap yang explainable karena document row tetap ada;
8. restore/continuity lane dapat menambahkan incarnation namespace di kemudian hari, tetapi tidak boleh mengubah document_no yang sudah posted.

`OPN` dialokasikan saat session draft dibuat. `ADJ` dialokasikan saat adjustment document benar-benar posting. Manual correction dan opname line adjustment memakai kind yang sama `ADJ` karena keduanya adjustment document; `source_kind` membedakan asal.

Schema ini sengaja tidak berisi batch id, expiry date, attachment id, photo hash, atau import batch id. Menambah kolom placeholder tanpa producer/consumer adalah anti-pattern.

## 17. Exact quantity dan numeric posture

1. OP-G1 blocking: owner harus memutuskan exact scale matrix sebelum implementation posting. Rekomendasi: quantity fixed scale 6 dan IDR minor scale 2 everywhere kata `Minor` dipakai, termasuk approval/policy threshold baru.
2. Scale matrix juga harus menyatakan bagaimana legacy scale-0 approval/policy values dimigrasikan atau diberi version baru. Opname tidak boleh menambah data baru ke semantic `amount_minor` yang ambiguous.
3. Current `unitCost`, `movements.unit_cost`, `movements.unit_price`, dan positive-adjust input di code existing adalah legacy major-unit numeric semantics. Nama `unitCostMinor`, `amountMinor`, dan `varianceAmountMinor` dalam spec ini adalah target exact v-next, bukan wire/database field yang dapat langsung dipetakan ke current `REAL` tanpa migration.
4. Posting opname tidak boleh diimplementasikan sebagai `REAL` baru. Implementation harus menunggu/menyertakan exact movement migration yang membuat canonical movement quantity exact. Session tables boleh exact-native sejak awal, tetapi endpoint posting harus tetap disabled/blocked bila canonical movement belum exact.
5. API menggunakan decimal strings untuk quantity dan integer minor strings untuk money. Client tidak boleh melakukan `Number(...)` untuk canonical arithmetic. Tidak ada raw JSON number pada qty/money exact fields. Signed manual `qtyExact` memakai regex `^-?(?:0|[1-9]\d*)(?:\.\d{1,6})?$`, menolak semua negative-zero representation (`-0`, `-0.0`, dst), exponent, plus sign, dan thousands separator; count tetap unsigned sesuai section 8.
6. Server menyimpan quantity scaled integer; sign semantics movement tetap seperti ledger existing. `qty_scaled` positive/negative bukan money dan tidak boleh dicampur dengan amount minor.
7. Perhitungan variance dilakukan integer scaled exact. Perhitungan value `abs(qty) × unitCost` memakai exact decimal/rational dan half-up ke currency minor hanya di posting-line boundary.
8. Policy `amount_minor` dan approval payload opname memakai exact bigint/string comparison sesuai scale final. Tidak ada konversi bigint → JS number yang dapat saturate.
9. Tidak ada epsilon `1e-9` baru untuk quantity exact. Legacy epsilon boleh dipakai hanya saat membaca legacy data pre-migration dengan label compatibility.
10. Migrasi immutable movement harus mempertahankan ids, refs, reversal links, timestamps, actor/device, sign semantics, dan trigger immutability sesuai exact migration plan.
11. Untuk data legacy yang tidak dapat dikonversi tanpa rounding, implementation menghasilkan cleansing report dan berhenti; tidak silently round.

## 18. Concurrency, idempotency, atomicity

1. Semua mutating domain operations memakai transaction boundary existing (`BEGIN IMMEDIATE`/savepoint) dan tidak menahan write lock across user interaction/network call.
2. Multi-process same-host SQLite adalah in-scope sesuai ADR 0012. Race tests harus memakai child processes nyata untuk activation, count submit, review approve, posting, reversal, dan manual adjust conflict.
3. State transitions menggunakan compare-and-swap: `UPDATE ... WHERE id=? AND version=? AND status=?`; `changes != 1` → `opname_stale_version`/conflict.
4. Count idempotency disimpan pada observation; posting memakai `posting_requests` canonical envelope atau mekanisme yang sama. Same key+payload replay, same key+different payload conflict.
5. Session posting validation order:
   - classify idempotent replay terlebih dahulu;
   - preflight approval di luar transaction bila approval diperlukan;
   - dalam transaction: re-read session/lines/observations, verify version/status/payload hash, scan conflicts/interim movements, compute/validate costs, insert documents/movements/journals, consume approval, update status, write audit, store idempotency result.
6. Approval preflight dan consume mengikuti exact existing service. Tidak boleh meng-consume approval sebelum business transaction siap commit.
7. Audit write failure dalam mutation membatalkan mutation itu.
8. Journal/mapping validation failure membatalkan seluruh posting session; tidak ada partial posted lines.
9. Read models boleh stale eventually, tetapi posting/count never uses stale stock snapshot. Book qty selalu dihitung di write transaction count; variance pinned di observation.
10. Background scanner/report tidak boleh memegang write lock atau memposting apa pun.

## 19. Tests dan edge cases wajib

Gunakan Node test runner dan fixture integration existing setelah implementation diizinkan. Minimum:

### Lifecycle/state

- semua legal transitions; semua illegal transitions ditolak;
- cancel dari setiap non-terminal state; posted/cancelled terminal;
- line add hanya draft; count hanya counting; decision hanya in_review; post hanya approved;
- recount menghasilkan attempt baru, observation lama tetap immutable;
- zero count valid dan berbeda dari missing count;
- database tanpa movement memakai highwater sentinel 0 dan book qty 0;
- approve review gagal bila line incomplete/valuation unavailable/conflict;
- review payload hash berubah bila satu line/qty/cost/reason/highwater berubah dan stabil untuk session besar tanpa menyalin full lines ke approval payload.

### Exact quantity/API

- `0.000001` diterima; 7 fractional digits ditolak;
- repeated fractional accumulation tidak drift;
- decimal text dengan exponent/plus/thousands separator ditolak;
- qty scaling exact `1 → 1000000`, `2.5 → 2500000`;
- response tidak memakai raw JSON number untuk qty/money exact fields.

### Blind/visible/security

- blind response tidak mengandung book/variance/value/cost keys;
- visible mode menolak qty display tanpa `inventory.stock.read`; cost tetap tersembunyi tanpa `inventory.cost.read`;
- route permission registry coverage 100%; direct domain calls enforce permission;
- location scope/device-bound scope; detail luar scope non-enumerating;
- PIN session tidak dapat memakai opname keys bila OP-G8 mengikuti rekomendasi;
- CSRF mutation required; audit ditulis untuk sensitive mutation.

### Movement/concurrency

- sale/purchase/transfer selama counting tercatat sebagai interim evidence dan tidak mengubah pinned variance;
- manual adjust untuk item+location active session ditolak;
- reversal untuk item+location active session ditolak;
- jika conflict adjust/reversal muncul, posting fail-closed;
- two processes activate sessions same location → exactly one success bila one-active policy;
- two processes submit same count idempotency key/payload → one row/replay; different payload → conflict;
- two processes post same session/key → one committed result;
- stale session version ditolak;
- crash/failure before commit tidak meninggalkan movement/journal/status sebagian;
- failed posting tidak menaikkan document sequence; cancelled document gap explainable; dua document_no tidak collision dalam fixture restore-sequence simulation.

### Posting/accounting/reversal

- variance positive/negative menghasilkan movement direction benar;
- zero variance tidak membuat adjustment/movement/journal;
- positive manual correction tanpa cost ditolak; negative/unvalued cost ditolak;
- amount rounding half-up per line exact;
- missing/inactive account mapping rollback seluruh posting;
- journal balanced dan drill-down ke adjustment document;
- reversal exact inverse, once-only, cost original, immutable original;
- reversal inventory tidak menjadi refund/revenue cancellation;
- zero-cost edge case mengikuti keputusan OP-G7 tanpa journal palsu.

### Approval/four-eyes

- requester tidak dapat decide approval sendiri;
- approver tanpa location/capability ditolak;
- payload line/qty/cost/reason/sessionVersion berubah → mismatch;
- wrong attempts lock; expiry; revoked/cancelled approval fail;
- preflight overwrite actor kedua membuat consume actor pertama fail-closed sesuai ADR 0012;
- consume+posting atomic; posting rollback tidak consume approval;
- approval tidak memberi base permission yang tidak dimiliki actor.

### Reporting/anti-fraud

- gross loss/gain tidak di-net untuk shrinkage;
- actor counter/reviewer/poster dibedakan;
- recurring item/actor/location deterministic fixtures;
- value redaction without cost permission;
- posted opname invariant: adjustment/movement/journal/audit links lengkap;
- legacy adjustment without reason remains uncategorized, tidak di-backfill karangan.

## 20. Owner decision gates exact

| Gate | Decision required | Conservative recommendation |
|---|---|---|
| OP-G1 | Exact numeric scale matrix: quantity scale, IDR minor scale, legacy scale-0 approval/policy migration/versioning, dan sequencing terhadap exact movement migration. | Approve quantity fixed scale 6 dan IDR minor scale 2 everywhere `Minor` dipakai; migrasikan/version-kan legacy scale-0 explicitly. Jangan implement posting opname sebelum exact movement schema/migration path tersedia. |
| OP-G2 | Default count mode dan siapa boleh memilih visible. | Default `blind`; visible hanya untuk owner/admin berpermission dan tetap memerlukan `inventory.stock.read`. |
| OP-G3 | Apakah recount/second count untuk variance non-zero wajib actor berbeda. | Ya. Bila toko tidak punya staffing, exception harus owner-approved dan `same_actor_recount` tetap ditandai. |
| OP-G4 | Approval policy exact: universal vs threshold rupiah untuk opname/manual correction/reversal; nilai threshold exact per location/global/role. | Universal approval untuk semua posting opname dan reversal; negative manual adjustment universal approval; positive manual correction threshold zero sampai owner menetapkan nilai lain. Jangan memakai angka rupiah karangan. |
| OP-G5 | Conflict policy movement selama sesi. | Izinkan sale/purchase/transfer; block standalone adjust/reversal untuk item+location active; conflict lain fail-closed. |
| OP-G6 | Valuation timing: `count_snapshot_cost` vs `posting_time_cost`; apakah positive opname boleh explicit cost bila cost unavailable. | `count_snapshot_cost`; positive opname tidak boleh explicit cost bebas di V1—selesaikan valuasi lewat dokumen sah. |
| OP-G7 | Perlakuan zero-value adjustment dan apakah reason dapat mengubah account mapping. | Zero value tidak membuat journal palsu; simpan `not_required_zero_value` bila owner menerima. V1 tetap satu slot `inventory.adjustment`; jangan akun per reason. |
| OP-G8 | Role seed, PIN allowance, mobile/count access. | Cashier tanpa akses default; count/review/post password-session only; admin tidak default post approval/reversal/cost. |
| OP-G9 | Satu active session per location vs parallel disjoint sessions. | Satu active session per location untuk V1. |
| OP-G10 | Approval untuk reversal adjustment. | Semua reversal adjustment memerlukan approval. |
| OP-G11 | Konfirmasi batch/expiry memang tidak ada pada implementation baseline. | Bila batch/expiry sudah ada saat implementation, stop dan revisi spec; jangan aggregate diam-diam. |
| OP-G12 | Apakah internal review approval (`in_review→approved`) harus actor berbeda dari counter. | Recommended ya untuk variance non-zero, tetapi financial four-eyes utama tetap posting approval; owner memutuskan karena staffing toko kecil. |
| OP-G13 | Scope count sheet V1: explicit item list saja atau juga one-click full-location/all-master-items. | Explicit item list sebagai domain canonical. UI boleh menambah helper full-location hanya bila owner approve; helper itu tetap materialize explicit lines dan tidak memakai item aktif/inaktif yang belum ada di schema. |

## 21. Acceptance criteria implementation lane

Implementasi hanya boleh dianggap selesai bila:

1. semua owner gates blocking yang relevan sudah terjawab tertulis;
2. permission registry validation pass dan tidak ada route/job/internal surface yatim;
3. exact quantity posture sesuai OP-G1; tidak ada canonical qty/money baru sebagai `REAL`/JSON number;
4. lifecycle, count, review, approval, posting, reversal berfungsi dengan tests section 19;
5. posting opname tidak pernah terjadi otomatis dan rollback selalu all-or-nothing;
6. immutable triggers/invariants terbukti di database, bukan hanya service convention;
7. laporan variance/shrinkage/patterns cocok dengan fixture dan tidak membocorkan cost/location;
8. audit dan anti-fraud source links cukup untuk drill-down tanpa payload berbahaya;
9. tidak ada import, batch/expiry, attachment blob, atau maintenance repair yang menyelinap sebagai “bonus” scope;
10. `npm run verify` pass pada implementation lane final, plus focused multi-process child-process race tests.
