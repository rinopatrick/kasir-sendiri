# Audit gap delivery reminder piutang — 2026-12-14

## Ringkasan eksekutif

**Verdict: GAP MATERIAL.** Jalur reminder piutang saat ini memang mempunyai outbox lokal dan dedupe harian, tetapi satu-satunya transport yang benar-benar mengirim keluar aplikasi adalah **Telegram Bot API `sendMessage` untuk recipient internal**. Tidak ada implementasi email/SMTP, WhatsApp, SMS, Web Push, print/PDF khusus reminder, atau delivery customer-facing. In-app digest adalah read/pull UI permission-based, bukan transport outbound dan bukan recipient outbox yang dapat dibuat.

Dua jawaban operasional penting:

1. **Scale harness tidak menguji transport delivery sama sekali.** Harness produksi menguji read endpoint piutang/open-items dan write operations inti POS, tetapi tidak men-seed reminder recipient, tidak menjalankan `/api/piutang/reminders/run`, tidak memakai fake/real Telegram adapter, dan tidak mengukur fanout outbox, retry, dedupe, atau failure delivery. Benchmark piutang yang lebih sempit hanya mengukur read digest.
2. **Gap untuk toko di Bengkulu bukan hanya “belum ada WhatsApp API”.** Bahkan untuk reminder internal, owner/staff harus adopsi Telegram, memasukkan chat ID manual, memasang token lewat environment, dan menyiapkan Windows Task Scheduler sendiri. Untuk penagihan ke pelanggan — konteks di mana WhatsApp adalah channel dominan — aplikasi tidak punya recipient customer, consent/opt-in, template, nomor WhatsApp ternormalisasi, deep-link `wa.me`, copy message, bukti invoice, ataupun automated send. Kontak pelanggan memang ada di master data, tetapi tidak masuk view digest/reminder.

Kesimpulan lane: **jangan menganggap reminder delivery production-ready untuk operasional Bengkulu.** Implementasi saat ini adalah fondasi internal Telegram yang belum selesai operasionalnya, bukan sistem penagihan customer-facing.

## Metadata audit

- Tanggal: 2026-12-14
- Branch audit: `x/audit-reminder-delivery`
- Base assignment: `origin/main` = `200af5214b0cb8ca686d139e1816f07f8b5deb86`
- Worktree audit HEAD: `8d6a93328abf66918a5415afca9571ee0f51a454`
- Scope sifat: read-only audit. Tidak ada perubahan implementation, tidak ada real network send, tidak ada token/credential yang dibaca atau diminta.
- Catatan base: worktree tertinggal dari `origin/main`; `git diff HEAD..origin/main` pada scope reminder/scale/design hanya mengubah `src/server/http.ts` untuk backup API, bukan reminder. Nomor baris `src/server/http.ts` dalam dokumen ini memakai isi `origin/main`; nomor baris file lain tidak berubah pada diff tersebut.
- Metode: static trace kode, schema, HTTP routes, CLI, UI, design docs, unit/integration tests, dan scale harness; negative search untuk `whatsapp`, `wa.me`, `smtp`, `nodemailer`, `sendmail`, `web push`, `sms gateway`, dan `twilio` di `src/`/`package.json` menghasilkan nol hit implementation. Negative search untuk delivery reminder di `scripts/scale` dan `tests/scale` juga nol hit.

## 1. Peta jalur delivery current

### 1.1 Read/in-app digest — pull UI, bukan outbound delivery

```text
GET /api/piutang/reminders/digest
  -> permission piutang.reminder.view + location scope
  -> readInAppDigest(...)
  -> receivable_reminder_open_items
  -> buildDigest(...)
  -> UI Piutang menampilkan bucket/item/priority customers
```

Evidence utama:

- Route digest terdaftar sebagai read endpoint permission `piutang.reminder.view`: `src/server/http.ts:2940` (base `origin/main`).
- Handler hanya membaca digest: `src/server/http.ts:1425` (base `origin/main`).
- View sumber `receivable_reminder_open_items` berisi invoice, customer id/name, location, tanggal, amount, status; tidak ada phone/contact: `src/db/receivables-migration.ts:272-285` dan rebuild exact-money `src/db/exact-money-em10-retirement.ts:312-325`.
- UI Piutang menampilkan digest dan follow-up manual; tidak ada tombol copy/print/WhatsApp pada item reminder di surface ini: `src/client/screens/PiutangScreen.tsx:276-292`.

Kesimpulan jalur ini: in-app digest berguna saat user membuka aplikasi, tetapi **tidak mengirim apa pun**, tidak membuat delivery/outbox, dan tidak dapat dianggap delivery transport.

### 1.2 External run — Telegram-only, sinkron dalam proses run

```text
Trigger:
  A. npm run piutang:reminder:daily
     -> node src/receivable-reminders/cli.ts --daily
     -> triggerType scheduled
  B. POST /api/piutang/reminders/run
     -> permission piutang.reminder.configure
     -> triggerType manual

runExternalReminderDelivery(...)
  -> readOpenItems(openOnly)
  -> revalidatePendingOutbox(...)
  -> list active recipients, filter channel === 'telegram'
  -> build per-recipient digest + render text
  -> if sender missing: fail run before delivery rows
  -> createDeliveryWithOutbox(...) INSERT delivery pending + outbox pending
  -> await injected sender(message, recipient)
       production sender = telegramSenderFromEnv(...)
       -> POST https://api.telegram.org/bot<TOKEN>/sendMessage
          JSON { chat_id, text, disable_web_page_preview: true }
  -> mark delivery/outbox sent or failed
  -> insert receivable_reminder_runs audit row
```

Evidence utama:

- npm script hanya menjalankan CLI harian: `package.json:16`.
- CLI membangun sender dari environment dan memanggil `runExternalReminderDelivery` dengan trigger `scheduled`: `src/receivable-reminders/cli.ts:38-65`.
- Endpoint manual membangun `telegramSenderFromEnv` lalu memanggil service yang sama dengan trigger `manual`: `src/server/http.ts:1498-1508` dan route permission `src/server/http.ts:2947` (base `origin/main`).
- Service memfilter recipient aktif ke Telegram saja: `src/receivable-reminders/service.ts:372`.
- Jika ada plan tetapi sender tidak tersedia, run dicatat `failed` sebelum delivery/outbox dibuat: `src/receivable-reminders/service.ts:391-395`.
- Delivery/outbox dibuat dalam transaksi lokal: `src/receivable-reminders/store.ts:247-274`.
- Satu send Telegram langsung di-await dalam loop recipient; setelah berhasil `markDelivery(..., 'sent')`, gagal `markDelivery(..., 'failed')`: `src/receivable-reminders/service.ts:437-445`.
- Egress aktual adalah HTTP POST ke Telegram Bot API: `src/receivable-reminders/telegram.ts:18-25`; token diambil dari `KASIR_PIUTANG_TELEGRAM_BOT_TOKEN`: `src/receivable-reminders/telegram.ts:50-54`.

Konsekuensi arsitektur: ini adalah **outbox-assisted direct send**, bukan queue worker independen. Outbox dibuat lalu langsung dikirim dalam proses/endpoint yang sama. Tidak ada daemon/background drainer yang nantinya memindai pending outbox dan mengirimnya di luar run reminder berikutnya.

### 1.3 Recipient/channel reality

Schema mengizinkan dua channel pada recipient/delivery/outbox: `'in_app'` dan `'telegram'`: `src/db/schema.ts:430`, `src/db/schema.ts:514`, `src/db/schema.ts:536`. Namun implementation runtime menyempitkan itu menjadi Telegram-only:

- Pembuatan recipient `in_app` eksplisit ditolak: `src/receivable-reminders/service.ts:164`.
- Recipient Telegram wajib `telegramChatId` manual sampai pairing flow ada: `src/receivable-reminders/service.ts:165`.
- API client create recipient hard-code `channel: 'telegram'`: `src/client/piutang-api.ts:22`.
- UI juga hard-code channel Telegram: `src/client/screens/PiutangScreen.tsx:62`, `src/client/screens/PiutangScreen.tsx:190`.

Jadi `'in_app'` di schema saat ini adalah reserved/dead-end untuk delivery recipient, walau digest in-app permission-based tetap ada sebagai UI read model.

## 2. Inventaris transport aktual

| Transport | Status implementation aktual | Titik keluar nyata | Evidence | Catatan audit |
|---|---|---|---|---|
| Telegram Bot API | **Ada, production path satu-satunya** | `POST https://api.telegram.org/bot<token>/sendMessage` | `src/receivable-reminders/telegram.ts:18-25` | Hanya text digest; token env; recipient chat ID manual. |
| In-app digest | Ada sebagai read UI, **bukan outbound transport** | Browser user membaca endpoint digest | `src/server/http.ts:2940`; service rejection `src/receivable-reminders/service.ts:164` | Tidak ada recipient outbox `in_app` yang dapat dibuat. |
| Email/SMTP | **Tidak ada** | — | negative search `smtp`, `nodemailer`, `sendmail` nol hit di `src/`/`package.json` | Design menyebut email adapter sebagai fallback opt-in/roadmap: `docs/design/reminder-notifikasi-piutang.md:260-272`. |
| WhatsApp resmi | **Tidak ada** | — | negative search `whatsapp`, `wa.me` nol hit di `src/` | Design menolak sebagai inti karena recurring cost: `docs/design/reminder-notifikasi-piutang.md:45`, `:106-115`, `:319`. |
| WhatsApp tidak resmi/automasi WA Web | **Tidak ada** | — | negative search nol hit | Design menolak karena risiko terms/akun: `docs/design/reminder-notifikasi-piutang.md:46`, `:108`. |
| SMS | **Tidak ada** | — | negative search `sms gateway`, `twilio` nol hit | Design menolak untuk inti karena biaya: `docs/design/reminder-notifikasi-piutang.md:45-47`, `:319`. |
| Web Push/PWA push | **Tidak ada** | — | negative search `web push` nol hit | Design menilai tidak cocok local-first murni tanpa server/relay: `docs/design/reminder-notifikasi-piutang.md:41`. |
| Print/PDF/copy digest reminder | **Tidak ada di jalur reminder** | — | tidak ada affordance copy/print di `PiutangScreen` reminder; `window.print` yang ada berada di modul lain dan bukan delivery reminder | Design menyebut copy/print digest hanya sebagai pelengkap murah: `docs/design/reminder-notifikasi-piutang.md:113`. |
| Customer-facing collection message | **Tidak ada sama sekali** | — | plan eksplisit out of scope: `docs/superpowers/plans/2026-12-06-piutang-reminder.md:21`, `:31` | Termasuk WhatsApp ke pelanggan, invoice/bukti, consent, template, opt-out. |

**Jawaban Q1:** transport yang benar-benar mengirim keluar hanya **Telegram Bot API**. Tidak ada SMTP/email, WhatsApp, SMS, Web Push, atau print/PDF sebagai delivery transport. Print/export yang mungkin ada di area lain aplikasi bukan bagian jalur reminder dan tidak dihubungkan ke outbox.

## 3. Apakah ada transport terimplementasi tetapi tidak teruji di scale harness?

**Ya. Telegram terimplementasi, tetapi tidak diuji oleh scale harness. Lebih kuat lagi: tidak ada transport delivery sama sekali yang diuji di scale harness.**

Evidence scale harness:

- Profil rehearsal memasukkan `piutang-open-items` sebagai benchmark read: `scripts/scale/rehearse-production-scale.ts:33` dan pemanggilan endpoint `/api/piutang/open-items`: `scripts/scale/rehearse-production-scale.ts:392-408`.
- Test contract harness hanya mewajibkan benchmark read `kasir-bootstrap-catalog`, `piutang-open-items`, `kartu-stok`, `report-trial-balance`, `report-income-statement`: `tests/scale/production-scale-rehearsal-harness.test.ts:34`.
- Write operations yang diukur adalah drawer, sale exact cash/mixed-credit/idempotency, receivable payment, transfer concurrent batch, opname posting, drawer close; contoh daftar expectation ada di `tests/scale/production-scale-rehearsal-harness.test.ts:59` dan implementasi write list di `scripts/scale/rehearse-production-scale.ts:444-675`.
- Benchmark piutang yang lebih sempit mengukur `/api/piutang/reminders/digest`: `scripts/scale/benchmark-piutang-p1-3.ts:290`. Itu tetap **read path**, bukan delivery write/send path.
- Seed customers memang mengisi kolom `phone`: `scripts/scale/seed-production-scale.ts:387-388`, tetapi tidak ada seed `receivable_reminder_recipients` dan tidak ada outbox/delivery reminder.
- Negative search `runExternalReminderDelivery`, `sendTelegramMessage`, `telegramSender`, `receivable_reminder_recipients`, `receivable_reminder_outbox`, dan `/api/piutang/reminders/run` di `scripts/scale`/`tests/scale` menghasilkan nol hit.

Nuansa penting: unit/integration tests sudah menguji logic Telegram sender dengan mock/fake fetch dan service retry/dedupe, misalnya `tests/receivable-reminders-service.test.ts` dan `tests/receivable-reminders-cli.test.ts`. Gap yang diaudit di sini spesifik **coverage skala/operasional production-scale**, bukan klaim bahwa unit test tidak ada.

Artinya pada skala data besar belum ada evidence untuk:

- latency/throughput fanout banyak recipient dan banyak item dalam satu digest;
- ukuran pesan Telegram saat ribuan dokumen overdue masuk digest;
- waktu transaksi SQLite saat insert delivery+outbox besar;
- perilaku retry same-day pada scale data;
- dedupe logical key di bawah data produksi;
- failure partial antar-recipient;
- absence token/sender pada run terjadwal;
- memory/server impact endpoint manual run.

**Jawaban Q2:** ya — Telegram adalah transport terimplementasi tetapi tidak teruji di scale harness; tidak ada transport lain yang bisa dinilai karena memang tidak diimplementasikan.

## 4. Gap operasional untuk toko di Bengkulu

### 4.1 Gap level internal owner/staff: Telegram-only tidak cocok sebagai satu-satunya push channel

Design memang memilih Telegram sebagai kanal eksternal utama V1 karena gratis dan mobile push baik: `docs/design/reminder-notifikasi-piutang.md:44`. Itu keputusan yang masuk akal secara biaya, tetapi operasional Bengkulu tetap memiliki adoption gap bila owner/staff dominan memakai WhatsApp dan tidak memakai Telegram.

Hambatan konkret saat ini:

1. **Pairing belum ada.** UI menyatakan chat ID manual; wizard pairing sengaja ditunda: `src/client/screens/PiutangScreen.tsx:347`. Schema `receivable_reminder_pairing_codes` ada: `src/db/schema.ts:456`, tetapi tidak ada flow produksi yang memakainya.
2. **Token custody masih environment manual.** Sender hanya aktif jika `KASIR_PIUTANG_TELEGRAM_BOT_TOKEN` ada: `src/receivable-reminders/telegram.ts:50-54`. Design merekomendasikan wizard token/test koneksi: `docs/design/reminder-notifikasi-piutang.md:282-290`, tetapi belum terimplementasi.
3. **Scheduler belum dibuat aplikasi.** UI sendiri menyatakan slice belum membuat/mengubah Windows Task Scheduler dan operator harus menyiapkan task/CLI: `src/client/screens/PiutangScreen.tsx:329`.
4. **`sendTime` hanya disimpan, tidak dieksekusi engine.** Search menunjukkan `sendTime` hanya divalidasi/disimpan/ditampilkan (`src/receivable-reminders/service.ts:121`, `src/receivable-reminders/store.ts:129-145`, `src/client/screens/PiutangScreen.tsx:324`); tidak ada penggunaan di `runExternalReminderDelivery` atau CLI untuk menahan/menjadwalkan jam kirim. Waktu aktual sepenuhnya tergantung kapan operator/Task Scheduler menjalankan CLI atau user menekan manual run.
5. **Trigger `app_open` dimodelkan tetapi tidak dipakai.** Schema mengizinkan `trigger_type` `'app_open'`: `src/db/schema.ts:549`; service type juga menerimanya: `src/receivable-reminders/service.ts:343-348`. Namun tidak ada caller app-open di server/client. In-app digest dibaca saat UI dibuka, tetapi tidak melakukan catch-up external delivery.
6. **Status operasional tidak terlihat persistent di UI.** Manual run menampilkan hasil sesaat: `src/client/screens/PiutangScreen.tsx:217`, tetapi tidak ada surface delivery/run history, last sent/error, atau scheduler missed-run status seperti yang diminta design `docs/design/reminder-notifikasi-piutang.md:278`.

Dampak: meskipun owner bersedia memakai Telegram, reminder masih mudah tidak pernah terkirim karena setup tersebar di luar aplikasi. Ini adalah gap activation, bukan sekadar gap channel.

### 4.2 Gap level customer-facing: tidak ada jalur penagihan WhatsApp ke pelanggan

Design V1 memang sengaja internal-only. Evidence:

- “aplikasi tidak perlu mengirim pesan ke pelanggan pada V1”: `docs/design/reminder-notifikasi-piutang.md:222`.
- Customer-facing reminders dipisahkan sebagai V2 karena consent/template/bukti/relasi pelanggan: `docs/design/reminder-notifikasi-piutang.md:298`.
- Plan implementation juga mengecualikan customer-facing reminder: `docs/superpowers/plans/2026-12-06-piutang-reminder.md:21`, `:31`.

Namun untuk kebutuhan operasional Bengkulu, gap persisnya adalah:

1. **Tidak ada customer recipient model.** `receivable_reminder_recipients` menunjuk user/staff (`user_id`, display name, telegram chat id), bukan customer/contact person.
2. **Kontak tidak masuk digest.** Master `customers` punya `phone`/`email`: `src/db/customer-credit-migration.ts:41-50`; `customer_contact_persons` punya phone/email/primary contact: `src/db/customer-credit-migration.ts:82-88`. Tetapi view `receivable_reminder_open_items` hanya membawa customer id/name dan amount/status, tanpa phone/contact: `src/db/receivables-migration.ts:272-285`.
3. **Tidak ada normalisasi nomor WhatsApp Indonesia.** Tidak ada canonicalisasi `08…`/`+62…`, validasi nomor, deteksi duplikat, maupun status “nomor ini benar WhatsApp”.
4. **Tidak ada consent/opt-in/opt-out.** Untuk pesan customer-facing, consent dan preferensi channel belum dimodelkan.
5. **Tidak ada template collection message.** Tidak ada template per bucket H-7/H-1/jatuh tempo/overdue, bahasa bisnis, variabel invoice/due date/outstanding, atau mode ringkas/detail untuk pelanggan.
6. **Tidak ada bukti invoice/link/PDF.** Pesan collection umumnya membutuhkan referensi invoice dan evidence; jalur reminder tidak menghasilkan artefak itu.
7. **Tidak ada deep-link manual.** Bahkan workflow aman seperti “klik untuk buka WhatsApp dengan text prefilled” atau “copy pesan” tidak ada. Staff harus membaca digest, mencari kontak manual di master customer, membuka WhatsApp sendiri, menulis pesan sendiri, lalu kembali mencatat outcome follow-up di aplikasi.
8. **Tidak ada automated WhatsApp provider.** Tidak ada Meta WhatsApp Business API adapter, webhook status delivery, rate limit, template approval, atau error handling provider.

Dengan demikian jawaban untuk Bengkulu bukan “tinggal tambahkan adapter WhatsApp”. Yang hilang adalah seluruh domain customer-facing collection. Adapter resmi hanya lapisan transport terakhir.

### 4.3 Gap bukti dan actionability Telegram

Beberapa gap kualitas delivery juga terlihat:

- `sendTelegramMessage` mengembalikan `messageId`: `src/receivable-reminders/telegram.ts:43`, tetapi `telegramSenderFromEnv` membuang hasilnya dan schema delivery tidak punya provider message id/external reference. Status `sent` hanya klaim lokal bahwa API call tidak throw, bukan bukti provider yang dapat direkonsiliasi.
- Message digest berisi literal `[Buka Piutang] [Tindaklanjuti]`: `src/receivable-reminders/engine.ts:201`, tetapi payload Telegram hanya `chat_id`, `text`, `disable_web_page_preview`; tidak ada URL, inline keyboard, deep link, atau action button: `src/receivable-reminders/telegram.ts:21-25`. Jadi teks terlihat actionable padahal tidak actionable.
- UI tidak menampilkan riwayat delivery/run persistent, sehingga operator sulit membuktikan reminder terakhir benar-benar terkirim atau gagal karena token/jaringan/chat ID.

### 4.4 Gap integritas outbox exact-money/retry

Ini bukan gap channel, tetapi penting karena berada tepat di jalur outbox delivery dan dapat menjadi blocker migrasi/production correctness.

Evidence:

- Insert awal outbox sudah exact-aware: `insertOutboxItem` menulis `amount` dan `amount_minor` bila kolom exact ada: `src/receivable-reminders/store.ts:113-121`.
- Retry path tidak memakai helper itu. `prepareReminderDeliveryRetry` mengupdate hanya kolom legacy `amount` dan menginsert row baru dengan column list yang juga hanya memuat `amount`, bukan `amount_minor`: `src/receivable-reminders/store.ts:292-324`.
- Setelah retirement exact-only EM10, schema baru outbox hanya memuat `amount_minor` dan tidak memuat `amount`; checklist final melarang kolom `amount`: `src/db/exact-money-em10-retirement.ts:219-246`, `src/db/exact-money-em10-retirement.ts:427`, serta test retirement memastikan `amount` hilang di `tests/exact-money-em10-retirement.test.ts:262`.
- Ada juga ambiguity semantic legacy: conversion catalog memperlakukan `receivable_reminder_outbox_items.amount` sebagai `real_major_decimal`: `src/db/exact-money-conversion.ts:38`, sedangkan runtime `legacyOutboxRealAmount` menulis `outstandingAmountMinor` sebagai integer minor units langsung ke `amount`: `src/receivable-reminders/store.ts:103-121`.

Dampak paling langsung: jika retry same-day menambahkan invoice baru ke digest, row baru dapat kehilangan exact evidence pada schema dual-write, dan pada schema post-EM10 SQL retry dapat gagal karena masih menyebut kolom `amount`. Unit test retry yang ada meng-cover reaktivasi row lama, tetapi tidak tampak meng-cover penambahan row baru pada exact/post-retirement schema.

## 5. Gap analysis ringkas per pertanyaan assignment

| Pertanyaan | Jawaban evidence-based |
|---|---|
| Transport apa yang benar-benar mengirim keluar? | Telegram Bot API `sendMessage` saja, ke recipient internal dengan chat ID manual. Tidak ada email/SMTP, WhatsApp, SMS, Web Push, print/PDF khusus reminder, atau customer-facing send. |
| Apakah ada transport implemented tetapi tidak teruji di scale harness? | Ya. Telegram implemented tetapi scale harness tidak mengeksekusinya. Tidak ada recipient seeding, endpoint run, fake sender, fanout outbox, retry, dedupe, atau failure-path scale measurement. Benchmark digest hanya read path. |
| Apa gap persisnya untuk operasional toko di Bengkulu? | Internal: Telegram adoption + manual token/chat ID/scheduler membuat push belum operasional sederhana. Customer-facing: tidak ada WhatsApp collection workflow sama sekali — recipient, consent, normalized number, template, evidence invoice, deep-link/copy, provider send, delivery status semuanya belum ada. Kontak customer ada tetapi tidak masuk digest/action flow. |

## 6. Rekomendasi prioritas untuk lane implementasi

Implementasi tidak dilakukan di lane audit ini. Urutan rekomendasi berikut memisahkan quick operational win dari domain besar customer-facing.

### P0 — Tutup correctness outbox exact/retry sebelum menambah channel baru

1. Perbaiki `prepareReminderDeliveryRetry` agar memakai jalur exact-aware yang sama dengan insert awal, termasuk update/insert `amount_minor` dan kompatibilitas schema post-EM10.
2. Putuskan dan dokumentasikan semantic legacy `amount` untuk outbox: minor-unit shadow atau major-decimal legacy. Saat ini runtime dan conversion catalog membaca semantic berbeda. Jangan biarkan ambiguity ini masuk migration produksi.
3. Tambahkan regression test yang explicitly menambahkan invoice baru saat retry, pada schema pre-exact, dual-write, dan post-EM10/exact-only.

### P1 — Jadikan delivery internal Telegram benar-benar operasional

1. Implementasikan scheduler setup wizard/user-level Task Scheduler atau minimal generate install/uninstall/test command yang teruji, sesuai design. Jangan hanya menyimpan `sendTime` tanpa enforcement.
2. Tambahkan pairing bot Telegram berbasis kode sekali pakai, atau sengaja hapus/tandai schema pairing sebagai deferred agar tidak meniru capability.
3. Tambahkan token setup/test connection/custody guidance yang aman, bukan hanya env var manual.
4. Tambahkan run/delivery status persistent di UI: last run, last success, last error, sent count, pending/failed deliveries, missed run karena PC mati.
5. Simpan provider message id/external reference dan/atau response evidence yang aman untuk rekonsiliasi.
6. Buat action dalam Telegram benar-benar actionable (deep link/inline keyboard) atau ubah copy agar tidak menjanjikan aksi yang tidak tersedia.
7. Definisikan perilaku `app_open`/catch-up dengan jelas: external catch-up atau hanya in-app digest; saat ini trigger term dimodelkan tetapi tidak dipakai.

### P1 — Tambahkan transport delivery ke scale harness tanpa real network

1. Seed beberapa active Telegram recipients pada profile production-scale.
2. Jalankan delivery melalui endpoint atau service dengan **fake sender/adapter** yang no-network tetapi mengembalikan latency/failure terkontrol.
3. Ukur dan assert: delivery/outbox row count, dedupe run kedua, retry maksimum, skipped paid/cancelled, partial recipient failure, dan waktu fanout.
4. Tambahkan failure drill untuk token absent dan Telegram HTTP error/rate-limit-like response.
5. Tambahkan benchmark baca digest tetap terpisah dari benchmark write/delivery agar regresi mudah diatribusi.

### P2 — Bangun workflow WhatsApp manual-assist dulu, sebelum automation berbayar

Ini adalah pragmatic path untuk Bengkulu yang tidak melanggar constraint gratis/tidak memakai automation tidak resmi:

1. Tambahkan kontak pelanggan/contact person ke read model piutang/reminder dengan permission dan privacy yang jelas.
2. Normalisasi nomor telepon ke format Indonesia internasional (`+62…`) sebagai data tampilan/deep-link, tanpa mengubah data mentah.
3. Sediakan “copy message” per invoice/customer dan/atau `wa.me` deep-link yang membuka WhatsApp dengan teks prefilled.
4. Setelah staff mengirim manual dari WhatsApp mereka, sediakan quick action catat outcome follow-up yang sudah ada (`contacted`, `promise_to_pay`, dll.).
5. Tambahkan template manual per bucket dan mode bahasa bisnis yang sopan; jangan mengklaim automated delivery karena tidak ada send API.
6. Instrument/audit bahwa deep-link/copy dibuat, tetapi jangan menyimpan nomor/message berlebih di log eksternal.

Ini menutup banyak kebutuhan lapangan tanpa recurring cost dan tanpa risiko akun dari automation WhatsApp tidak resmi.

### P3 — Desain customer-facing WhatsApp resmi sebagai domain V2 terpisah

Jika bisnis memutuskan automated customer-facing collection:

1. Tulis spec terpisah: recipient resolution customer/contact person, consent, opt-out, template approval, privacy, bahasa, invoice evidence, rate limit, quiet hours, retry policy, delivery/read webhook, dan audit.
2. Evaluasi Meta WhatsApp Business API resmi sebagai add-on berbayar; jangan gunakan automation WA Web tidak resmi untuk fitur inti.
3. Buat provider adapter abstraction baru alih-alih memaksakan model recipient internal Telegram.
4. Tambahkan scale/chaos harness provider: rate limit, webhook duplicate/out-of-order, template rejection, invalid number, opt-out, dan reconciliation.

### P3 — Pertimbangkan fallback murah non-WA

1. Copy/print digest internal, sesuai design pelengkap murah.
2. Email adapter opt-in bila owner menolak Telegram; perlakukan sebagai fallback, bukan dependency inti.
3. Ringkas/detail privacy controls harus konsisten di semua fallback.

## 7. Rekomendasi batas produk yang perlu diputuskan owner

Sebelum implementasi lane lain, ada keputusan produk yang tidak boleh diasumsikan oleh engineer:

1. Apakah reminder piutang di Bengkulu targetnya **awareness internal owner/staff** atau **collection langsung ke pelanggan**? Keduanya berbeda domain.
2. Jika internal, apakah Telegram wajib dipertahankan, atau cukup manual-assist WhatsApp karena channel dominan?
3. Apakah biaya recurring WhatsApp Business API resmi dapat diterima sebagai add-on? Jika tidak, jangan janjikan automated customer send.
4. Apakah owner bersedia memakai proses manual-assist (copy/deep-link + catat outcome) sebagai V1.5 yang gratis dan aman?
5. Apa retention/privacy boundary untuk nomor telepon, nama customer, outstanding amount, dan isi pesan di log delivery?

## 8. Batasan audit

- Audit tidak mengirim network request nyata ke Telegram atau provider mana pun.
- Audit tidak membuka/memeriksa credential bot, OS Task Scheduler host, atau database produksi.
- Klaim absence berbasis static search pada tree ini; tidak menutup kemungkinan operator menjalankan integrasi manual di luar repo.
- Analisis performa scale adalah gap evidence, bukan claim bahwa path delivery pasti lambat; memang belum diukur.
- Nomor baris dapat bergeser setelah commit baru, tetapi semua referensi merujuk tree/base yang dicatat di metadata.
