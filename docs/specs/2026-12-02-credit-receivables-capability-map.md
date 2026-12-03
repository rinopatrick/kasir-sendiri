# Capability Map — Kredit, Piutang, dan Prerequisite Production-Grade

Status: proposed for owner gate, 2026-12-02. **Dokumen ini docs-only; tidak ada implementasi yang boleh dimulai dari peta ini sebelum owner menyetujui boundary dan build order.**

Sumber otoritas tertinggi: owner decision package final piutang/pelanggan kredit 2026-12-02, termasuk koreksi bahwa yang dimaksud adalah **“audit trail yang jelas”**. Jika dokumen/spec lama bertentangan, decision package tersebut menang.

## CAPABILITY

Owner/admin toko mendapat sistem kredit pelanggan yang production-grade: identitas dan permission nyata, audit trail yang jelas, double-entry accounting yang benar, policy kredit configurable tetapi eksplisit, piutang per faktur dengan cicilan lintas konteks counter/backoffice, reminder internal proaktif, settlement retur/deposit yang nyata, dan migration opening balance yang teraudit. Capability ini tidak boleh dibangun sebagai satu fitur piutang raksasa atau di atas actor client-asserted.

## CONSTRAINTS

- **Auth/permission production-grade adalah prerequisite.** Permission server-side, coverage endpoint total, audit trail jelas, boolean + threshold + approval sederhana. UI hanya menyembunyikan.
- **Accounting production-grade adalah prerequisite.** COA, journal double-entry balanced, reversal-only posting, akun piutang dan kas/bank nyata. Operational-ledger-only tidak acceptable untuk piutang.
- **Configurable bukan berarti magic.** Admin dapat mengatur policy, tetapi nilai/mode harus eksplisit dan terbaca manusia; tidak ada nol/kosong magic atau hardcoded cap.
- **Uang, stok, piutang, dan journal harus atomically konsisten.** Tidak ada sale tanpa piutang, piutang tanpa sumber resmi, atau payment tanpa konsekuensi journal yang benar.
- **Dokumen posted immutable.** Koreksi melalui reversal/exception object berpermission dan teraudit.
- **Existing cashier-payment slice belum production-auth.** Ia sudah membantu validasi workflow, tetapi `identity-access` harus retrofit enforcement ke endpoint yang sudah ada sebelum receivables production dibangun.
- **Semua fitur inti tetap gratis/local-first.** Kanal eksternal seperti Telegram/email bersifat opt-in dan tidak boleh menjadi syarat POS berjalan.

## Module map

| Module id | Responsibility | Depends on | Spec status |
|---|---|---|---|
| `identity-access` | User bernama, role/capability registry, authentication/authorization server-side, permission boolean + threshold + approval, coverage endpoint total, device/location actor context, security audit trail, approval/exception object | — | target contract owner-approved di `2026-12-03-identity-access.md`; implementation plan owner-approved di `../superpowers/plans/2026-12-03-identity-access.md`; implementasi owner-authorized dan berjalan serial di branch implementation |
| `accounting-core` | Chart of accounts, journal double-entry balanced, immutable posted journal, reversal-only correction, posting rules/map, akun piutang dan kas/bank, counterparty/location dimensions | `identity-access` | target contract owner-approved di `2026-12-03-accounting-core.md`; implementasi masih terkunci |
| `customer-credit-policy` | Master pelanggan institusi/individu, tipe/tier configurable, contact person, `credit_enabled`, payment term/default due days, limit dimensions, enforcement matrix global/tier/customer, manual hold, duplicate warning + manual merge/resolution, audit perubahan kredit | `identity-access`, `accounting-core` | target contract owner-approved di `2026-12-03-customer-credit-policy.md`; implementasi masih terkunci |
| `receivables-core` | Kanal kredit di sale, dokumen piutang system-generated per faktur/opening source, cicilan multi-faktur, counter vs backoffice payment, tender vs allocation, journal consequences piutang/kas/bank, read model open items minimum | `customer-credit-policy` | direvisi di `2026-12-02-piutang-pelanggan-kredit.md` |
| `receivable-reminders` | Reminder internal H-7/H-1/overdue, in-app digest authoritative, outbox/dedupe, Windows Task Scheduler opsional, Telegram opt-in, email fallback, snooze/follow-up actions | `receivables-core`, `identity-access` | desain evidence selesai di branch `docs/piutang-reminder-design`; spec modul menyusul |
| `receivable-reporting` | Aging exact dan bucket configurable, laporan investigasi piutang, drill-down dokumen/journal/actor, export yang permission-gated | `receivables-core` | dipecah; tidak menghambat core bila read model minimum sudah ada |
| `deposits-returns-refunds` | Deposit customer, retur/refund settlement cash/deposit/potong piutang, kanal pengembalian eksplisit, approval/threshold, reversal/journal consequences | `receivables-core` | belum ditulis; jangan dimasukkan ke implementasi piutang core |
| `migration-cutover` | Opening balance resmi, import template, dry-run, reconciliation, cutover/rollback, referensi dokumen asal, posting opening balance ke journal | `deposits-returns-refunds` untuk full cutover; tiap import contract juga depends pada capability target yang diimpor | lane desain berjalan di branch `docs/migration-cutover-plan` |

## Build order yang diusulkan

```text
identity-access
  → accounting-core
  → customer-credit-policy
  → receivables-core
      ├→ receivable-reminders
      ├→ receivable-reporting
      └→ deposits-returns-refunds
           → migration-cutover
```

Catatan dependency:

1. `receivable-reminders`, `receivable-reporting`, dan `deposits-returns-refunds` adalah cabang terpisah setelah `receivables-core`; ketiganya dapat dispec paralel setelah kontrak core stabil, tetapi implementasi tetap mengikuti owner gate per modul.
2. `migration-cutover` boleh melanjutkan research/dry-run design paralel, tetapi import production menunggu capability target yang diimpor benar-benar ada. Detail migration lane tetap input lanjutan, bukan blocker semantics revision ini.
3. `identity-access` harus mencakup retrofit permission enforcement ke endpoint payment/inventory yang sudah ada, bukan hanya endpoint baru.
4. `accounting-core` harus memutuskan hubungan dengan movement/payment ledger yang sudah implemented: apakah transaksi existing di-backfill, diposting mulai tanggal cutover accounting, atau dipisah sebagai operational evidence. Itu keputusan spec accounting, bukan diasumsikan di sini.

## IMPLEMENTATION CONTRACT lintas modul

### Actors dan surfaces

- **Kasir** di desktop/counter POS: sale tunai/kredit, pembayaran piutang counter, inline customer identity minimal bila berpermission.
- **Owner/admin** di desktop atau mobile backoffice: konfigurasi policy, approval/override, pembayaran backoffice, audit/investigasi, migration.
- **Customer/counterparty** adalah pihak berutang; institusi/contact person first-class. V1 reminder tidak customer-facing.
- **Scheduler/agent lokal** hanya menjalankan reminder/outbox; tidak boleh menjadi jalur mutasi finansial bypass.
- **Kanal eksternal** seperti Telegram/email adalah adapter opt-in, bukan trust boundary utama dan bukan syarat operasi POS.

### States dan transitions lintas capability

- Permission/approval: `unauthenticated` → actor terautentikasi; aksi sensitif `allowed`, `denied`, `pending approval`, `approved`, `rejected`, `expired`.
- Dokumen bisnis: draft/input → posted immutable → open/partially settled/settled → reversal/correction berpermission bila perlu. Tidak ada delete fisik untuk dokumen posted.
- Credit evaluation: `allow`/`warn`/`block`; block hanya dapat berlanjut lewat approval object valid, dan baik block maupun override tercatat. Untuk `credit_enabled=false`, kasir hard-stop tetapi owner/admin dapat memberi exception sekali pakai yang terikat exact transaction; one-time code hanya transport/UX, sedangkan authority tetap approval object server-side.
- Piutang: open → partially paid → paid/derived settled; opening balance hanya masuk lewat migration resmi; retur/deposit settlement datang dari modul settlement, bukan edit saldo.
- Reminder: candidate → outbox pending → sent/skipped/failed/ack/snoozed sesuai modul reminder; reminder tidak memutasi piutang.

### Data ownership dan observability

- `identity-access` memiliki actor/role/permission/approval/audit security events.
- `accounting-core` memiliki COA/journal/posting rules; modul bisnis memiliki dokumen operasionalnya tetapi tidak menulis journal langsung.
- `customer-credit-policy` memiliki customer, tier/type, credit-enabled, terms, limits, enforcement override, manual hold.
- `receivables-core` memiliki dokumen piutang dan payment allocation/tender; read model harus dapat drill-down ke dokumen, journal, actor, location/device.
- Audit/observability harus menjawab siapa melakukan apa, atas objek apa, kapan, dari lokasi/device mana, dengan alasan/approver siapa, serta before/after atau konteks yang cukup.

## Interface boundaries

- `identity-access` menyediakan actor context, authorization decision, approval object, approval one-time-code transport bila diperlukan, dan audit event writer. Modul lain tidak boleh membaca role mentah lalu menginterpretasikan sendiri atau menganggap kode sebagai otoritas.
- `accounting-core` menyediakan posting API/idempotent journal service. Modul bisnis mengirim dokumen/event bermakna; mereka tidak menulis journal line langsung tanpa posting rule.
- `customer-credit-policy` menyediakan evaluasi kredit projected-state dan resolusi policy global → tier → customer. Kasir boleh menampilkan hasilnya, tetapi server tetap otoritas final.
- `receivables-core` menyediakan open items, outstanding exact, due date exact, payment allocation, dan events/facts untuk reminder/reporting/accounting.
- `receivable-reminders` hanya membaca fakta piutang dan menulis outbox/ack/follow-up reminder. Ia tidak boleh memutasi dokumen piutang atau posting payment.
- `deposits-returns-refunds` mengubah kewajiban/uang hanya lewat dokumen settlement nyata, bukan edit saldo piutang/deposit.
- `migration-cutover` memakai import contract resmi dan audit batch; tidak ada direct DB write di luar posting/import service.

## NON-GOALS lane ini

- Tidak mengimplementasikan auth, accounting, customer, piutang, reminder, deposit, refund, atau migration.
- Tidak menulis spec detail untuk semua modul sekaligus. Setelah map disetujui, spec berikutnya ditulis per modul dalam dependency order.
- Tidak mengubah code/schema/test.
- Tidak merge branch evidence design ke `main`; file design hanya input.
- Tidak menutup pertanyaan deployment remote visibility; itu lane arsitektur/deployment terpisah.

## OPEN QUESTIONS yang bukan decision produk owner

Pertanyaan berikut harus dijawab di spec modul masing-masing, bukan dengan diam-diam memilih di implementasi:

1. Mekanisme authentication/session/device identity local-first dan bagaimana approval diberikan saat approver tidak sedang berada di device yang sama (`identity-access`).
2. Struktur COA minimum, account mapping penjualan/piutang/kas/bank/COGS/PPN bila ada, dan kebijakan backfill transaksi existing (`accounting-core`).
3. Matrix permission awal: boolean keys, threshold numerik, approval-required actions, role seed (`identity-access` + threat model).
4. Bagaimana counterparty customer terhubung ke AR control account tanpa membuat COA bengkak per pelanggan (`accounting-core`/`customer-credit-policy`).
5. Detail field import opening balance dan mapping referensi Ketoko (`migration-cutover`).
6. Credential/privacy mode exact untuk Telegram/email, tanpa menjadikannya dependency wajib (`receivable-reminders`).

## HANDOFF

Owner gate 2026-12-03 sudah menyetujui module boundary dan build order di atas, menyetujui penulisan spec `identity-access` lalu `accounting-core`, serta menerima `receivables-core` yang direvisi sebagai kontrak target tanpa membuka implementasi.

Lane `identity-access` sudah menghasilkan kontrak owner-approved `docs/specs/2026-12-03-identity-access.md`; owner sudah memberi keputusan final untuk credential/PIN, remote full admin, approval delivery, recovery, serta doctrine configurable-vs-invariant. Lane `accounting-core` dan `customer-credit-policy` juga sudah owner-approved setelah amend masing-masing. Implementation planning berikutnya adalah `identity-access` sesuai build order, didokumentasikan di `docs/superpowers/plans/2026-12-03-identity-access.md`. Implementasi `identity-access` sudah owner-authorized dan berjalan serial; implementasi modul lain tetap terkunci. Gerbang berikutnya adalah review implementation checkpoint/PR oleh owner.
