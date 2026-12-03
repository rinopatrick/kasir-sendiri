# 0011 — Prerequisite production-grade dan pemecahan capability piutang

Status: accepted owner decision package, 2026-12-02

## Konteks

Draft awal piutang/pelanggan kredit memuat 25 decision points karena piutang menyentuh uang pelanggan, permission, anti-fraud, migration, dan akuntansi. Owner kemudian memberi decision package final pada 2026-12-02. Jawaban itu mengubah dependency order secara material: piutang tidak boleh lagi direncanakan sebagai modul tunggal di atas actor client-asserted dan ledger operasional saja.

Koreksi typo owner pada paket yang sama: frasa “audit length jelas” berarti **“audit trail yang jelas”**.

## Keputusan owner

1. **Auth/permission production-grade adalah prerequisite.** Modul piutang tidak boleh production di atas actor client-asserted. Permission harus server-side, coverage endpoint total, memiliki audit trail yang jelas, dan mendukung boolean + threshold + approval sederhana. UI hanya menyembunyikan, bukan mengamankan.
2. **Accounting production-grade adalah prerequisite.** Piutang harus terhubung chart-of-account/double-entry dengan akun piutang dan akun kas/bank. Operational-ledger-only tidak acceptable.
3. **Doktrin produk: fitur jangan saklek, tetapi semantics eksplisit.** Policy harus configurable oleh admin. Configurable tidak berarti magic: nilai kosong/nol, enforcement mode, channel combination, dan outcome overpayment harus eksplisit serta terbaca manusia.
4. **Spec piutang dipecah mengikuti capability map.** Urusan identity/access/audit/approval, accounting core, customer/credit policy, receivables core, reminders, reporting, deposits/returns/refunds, dan migration/cutover tidak boleh dipaksa menjadi satu implementasi piutang raksasa.
5. **Dependency order minimum**:
   - identity/access + audit + approval;
   - accounting core: COA, journal double-entry, reversal-only posting;
   - customer/credit policy configuration;
   - receivables core;
   - deposits/returns/refund settlement;
   - migration opening balance/cutover.
   Reminder dan reporting adalah capability turunan receivables yang dipecah sebagai modul sendiri; sequencing detailnya digambarkan di capability map tanpa mengubah prerequisite besar di atas.
6. **Semantics kunci piutang final**:
   - `Limit Hari Piutang` berarti maksimum hari lewat jatuh tempo sebelum enforcement, bukan payment term;
   - kosong berarti dimensi limit tidak dipakai/unlimited; nol literal sesuai dimensi; “tidak boleh kredit” memakai flag eksplisit seperti `credit_enabled=false`;
   - default enforcement: overdue dalam toleransi menghasilkan warning/reminder; overdue melewati toleransi atau melanggar limit nominal/jumlah dokumen memblokir kredit baru; owner/admin berpermission dapat override lewat approval object; cash sale dan pembayaran piutang tetap boleh;
   - risk/outstanding customer global across locations; origin location faktur immutable; transfer stok tidak memindahkan piutang;
   - due date wajib, default global awal 10 hari configurable, customer default dapat menimpa, perubahan transaksi berpermission dan teraudit;
   - `total_tendered` dipisah dari `total_financed`; kredit bukan uang masuk;
   - pembayaran piutang dipisah menjadi counter vs backoffice; counter cash wajib open drawer; backoffice transfer boleh tanpa drawer; kanal `affects_cash_drawer` tidak boleh backoffice;
   - backdating `received_at` boleh karena praktik transfer langsung ke pemilik, sedangkan `recorded_at` timestamp server immutable; threshold/permission backdating configurable;
   - capability `credit-sale` dan `receivable-payment` dipisah, server-side, coverage total;
   - tipe/tier pelanggan configurable; institusi/contact person first-class.
7. **Reminder final mengikuti lane desain reminder.** V1 internal owner/admin/staff; in-app digest source of truth dan wajib; Windows Task Scheduler lokal opsional-primer; Telegram Bot opt-in; privacy ringkas default; email fallback; WhatsApp/SMS bukan inti; default 07:00 waktu lokal lokasi dengan IANA timezone default `Asia/Jakarta`.
8. **Retur/deposit/refund tetap capability berikutnya.** Direction owner fleksibel/configurable: cash, deposit, atau potong piutang. Itu tidak diimplementasikan diam-diam dalam receivables core.
9. **Migration opening balance disiapkan sejak schema/contract, tetapi import production adalah migration slice permission-gated dan teraudit.**
10. **Klarifikasi `credit_enabled=false` 2026-12-03.** Flag itu hard stop untuk kasir, tetapi exception sekali pakai boleh ada melalui owner/admin approval. POS membuat approval request terikat customer, amount, isi/hash transaksi, cashier, device/location, dan reason. Owner/admin harus melihat konteks dan approve eksplisit. Sistem boleh menerbitkan one-time code sebagai transport/UX, tetapi authority tetap approval object server-side. Kode sekali pakai, cepat expired (5–15 menit configurable), terikat transaksi exact, invalid bila nominal/cart berubah, wrong attempts dibatasi, consume atomic, dan semua request/approve/reject/use/expired/revoked teraudit. Tidak ada master/reusable/unbound code. Setelah transaksi exception selesai, customer tetap `credit_enabled=false`.

## Alternatif yang ditolak owner

1. **Membangun core piutang dulu dengan actor trust-based.** Ditolak karena permission-sensitive dan membuka piutang/payment fiktif.
2. **Operational-ledger-only.** Ditolak karena piutang adalah klaim finansial yang harus berkonsekuensi pada akun piutang dan kas/bank secara double-entry.
3. **Hardcode policy toko owner.** Ditolak karena KasirSendiri adalah produk POS generik; policy harus configurable.
4. **Membangun semua capability sekaligus.** Ditolak secara praktik: configurable bukan berarti semua fitur dibangun serentak. Production-grade berarti dependency benar, semantics eksplisit, dan tidak ada fitur palsu.
5. **Satu spec piutang monolitik.** Ditolak karena boundary identity, accounting, customer policy, receivables, reminder, settlement, dan migration berbeda dan dapat diverifikasi terpisah.

## Konsekuensi

- `docs/specs/2026-12-02-credit-receivables-capability-map.md` menjadi indeks module boundary/build order yang harus disetujui owner sebelum spec detail modul baru dilanjutkan.
- `docs/specs/2026-12-02-piutang-pelanggan-kredit.md` direvisi menjadi kontrak target `receivables-core`; decision points lama menjadi keputusan final, bukan pertanyaan terbuka.
- Implementasi receivables tetap terkunci sampai `identity-access` dan `accounting-core` production-grade tersedia sebagai dependency nyata.
- Slice payment/inventory yang sudah implemented harus dianggap belum production-auth. `identity-access` harus menyertakan retrofit enforcement endpoint existing dan coverage total.
- Semua implementation PR masa depan harus membuktikan journal balanced, permission server-side, audit trail, atomicity, dan reversal-only correction sesuai modul yang relevan.
- Lane ini tetap docs-only. Tidak ada merge tanpa owner gate eksplisit.
