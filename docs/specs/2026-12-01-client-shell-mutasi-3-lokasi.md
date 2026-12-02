# Spec: Client Shell + Mutasi 3 Lokasi — V1

Status: approved oleh Patrick, 1 Des 2026. Siap masuk implementation plan.

## Objective

Membuat client shell pertama untuk operasional toko dengan tiga irisan yang saling membuktikan movement ledger:

1. **Kasir sederhana** — scan/input item, qty, lihat total, simpan penjualan.
2. **Stok 3 lokasi** — tabel manusiawi untuk utama/cabang/gudang, dengan drill-down ke movement rows.
3. **Transfer instan** — satu langkah atomik dari lokasi asal ke tujuan, tanpa status pending/in-transit.

User utama: kasir pagi dan pemilik sore. Sukses berarti kasir bisa input penjualan sederhana, pemilik bisa membaca stok lintas lokasi, dan transfer tidak menjadi angka magic.

## Deviasi timeline

Rencana awal client shell ada di hari 2–4. Realitanya posting engine didahulukan. Slice ini mengejar client shell pada rencana hari 5–7 tanpa mengorbankan gerbang kualitas.

## Keputusan yang sudah mengikat

- D1: online-first; offline hanya emergency continuity.
- D6: Node.js + TypeScript end-to-end.
- D8: moving average, negative stock block default, no discount cap, nilai asli.
- D9: familiarity-first + modern clean + anti-slop + evidence-grounded.

## Evidence grounding

- Kasir/menu: `docs/discovery/teardown-ketoko.md` resource `kasir.png`, `penjualan.png`, `transfer_item.png`, `gudang.png`, `item.png`.
- Keyboard/barcode input: `PengaturanUmumData.MODE_INPUT_KODEITEM_BARCODE` dan observasi scanner di `what-i-understand.md`.
- Tabel/report mental model: runtime Laporan Kasir di `teardown-round2.md` memakai filter user/dept/shift dan tabel numeric.
- Inventory/transfer catalog: `Laporan Item Transfer`, `Laporan Pesanan Item Transfer`, `Laporan Stok Alokasi` di parity matrix.
- UI evidence yang tersedia masih terbatas pada identifier/report/menu, bukan screenshot layout penuh. Karena itu slice ini meniru **arsitektur informasi** yang terbukti, bukan mengarang replika pixel-perfect.

## Scope V1

### 1. Shell aplikasi

- Web app lokal keyboard-first.
- Navigasi modul: Kasir, Stok, Transfer.
- Dense operational layout: tabel sebagai pusat layar, aksi dekat konteks.
- Visual modern bersih, tetapi struktur familiarity-first.
- Tidak ada hero marketing, gradient purple, decorative cards, atau UI generik.

### 2. Kasir sederhana

- Input item lewat barcode/SKU/nama exact sederhana.
- Input qty.
- Tabel lines: item, qty, harga, diskon, subtotal.
- Total berjalan.
- Simpan sebagai sale movement lewat posting engine.
- Price floor moving average dan permission price override mengikuti D8/posting engine.
- Belum ada payment split, customer, tax, receipt print, atau flexible token search F1.

### 3. Stok dan drill-down manusiawi

Tabel ringkasan per item:

- utama
- cabang
- gudang
- total

Klik angka/lokasi membuka **Kartu Stok** per item+lokasi, mengikuti behavioral reference `docs/discovery/behavior/kartu-stok.md`:

- filter bulan + tahun + gudang
- tanggal row memakai datetime sampai menit karena urutan beberapa transaksi dalam hari yang sama penting untuk investigasi
- kolom kantor/cabang per baris
- kolom tanggal, jenis manusiawi, no/ref, keterangan, masuk, keluar, saldo berjalan
- ringkasan saldo awal, total masuk, total keluar, saldo akhir
- aritmetika wajib rekonsiliasi: `saldo awal + masuk - keluar = saldo akhir`
- jenis memakai kata manusiawi (`penjualan`, `pembelian`, `transfer`), bukan kode cryptic
- nomor dokumen memakai pola `nomor-urut/tipe/cabang/periode` (contoh `39839/JL/UTM/1026`); kode tipe singkat sah sebagai identifier dokumen, tetapi tidak ditiru sebagai label kolom
- matrix overview semua item tetap ada sebagai peta; Kartu Stok adalah investigasi per item+lokasi

Requirement eksplisit: tabel manusiawi, bukan JSON.

### 4. Transfer instan

Workflow:

1. User mencatat transfer dari lokasi asal ke tujuan.
2. Posting langsung memindahkan stok secara atomik dari asal ke tujuan.
3. Tidak ada draft, status dikirim/diterima, atau in-transit.
4. Riwayat transfer diturunkan dari immutable movement rows ber-`ref_id`.
5. Kartu Stok tetap menampilkan transfer sebagai keluar di asal dan masuk di tujuan.

Ledger tetap immutable. Koreksi tetap reversal/adjust, bukan edit movement.

## Proposed technical direction

- Backend awal: Node TypeScript service layer memakai schema/posting engine yang sudah ada.
- Tidak perlu schema transfer header/status; movement ledger yang ada cukup.
- Frontend: web client TypeScript.
- Styling: CSS khusus operational UI; bukan template visual generik.

## Commands

- Verify: `npm run verify`
- Test: `npm test`
- Typecheck: `npm run typecheck`

## Project structure

- `src/db/` schema dan migrasi
- `src/posting.ts` business posting rules
- `src/client/` atau struktur baru yang diputuskan pada plan untuk shell/client
- `tests/` unit/integration tests
- `docs/specs/` spesifikasi modul
- `docs/parity-matrix.md` inventory parity

## Testing strategy

- TDD red-green-refactor untuk semua logic.
- Test service untuk transfer lifecycle dan stock derivation.
- Test UI/component atau integration test untuk tabel manusiawi dan drill-down.
- Verification minimal: `npm run verify`.
- Sebelum merge UI: review anti-slop wajib sesuai D9.

## Boundaries

### Always

- Movement immutable; koreksi lewat reversal/adjust.
- Gunakan posting engine, jangan bypass insert movement manual dari UI.
- Validate input dan idempotency di boundary service.
- Invoke `frontend-ui-engineering` + `no-ai-design-slop` untuk UI.
- Invoke `tdd` untuk implementasi/bugfix.

### Ask first

- Menambah dependency frontend/backend.
- Mengubah schema/migrasi.
- Mengubah CI.
- Mengubah permission model atau makna role.

### Never

- Copy decompiled Ketoko implementation.
- Menghapus/mengubah movement lama untuk membatalkan transaksi.
- Membuat JSON dump sebagai tampilan drill-down utama.
- Membuat generic AI UI/hero marketing di shell operasional.

## Success criteria

1. Kasir dapat membuat sale valid minimal satu item dan melihat total.
2. Sale yang melanggar floor/permission/negative stock ditolak dengan pesan manusiawi.
3. Stok utama/cabang/gudang dihitung dari movement rows, bukan kolom mutable.
4. Drill-down angka stok menampilkan movement rows dalam tabel yang bisa dibaca manusia.
5. Transfer instan menurunkan stok asal dan menaikkan tujuan dalam satu posting atomik.
6. Riwayat transfer dapat dilacak lewat ref movement rows.
7. Semua flow di atas tercakup test.
8. UI lolos review anti-slop sebelum merge.

## Out of scope V1

- Flexible unordered-token item search F1.
- Payment split/customer/tax/receipt printing.
- Offline emergency sync.
- Authentication nyata; actor tetap service input sementara.
- Multi-line reversal UX.
- Report laba/piutang/hutang.
- Hardware printing/customer display.
- Drag/drop dashboard.

## Iterasi berikutnya yang eksplisit

1. Kembalian kasir (`terima uang → hitung kembalian`).
2. `Buka Transaksi` dari row Kartu Stok ke detail dokumen sumber.

## Approved decisions

1. D10 workflow berstatus/in-transit **superseded** oleh D10A: transfer instan tanpa in-transit, berdasarkan evidence owner bahwa komputer toko adalah kaca spion pencatatan belakangan.
2. Frontend memakai React + Vite. Ini deviasi sah dari rencana vanilla demo tipis karena layar kasir padat-interaktif dan akan tumbuh besar.
3. Riwayat transfer diturunkan dari movement rows ber-ref; tidak ada transfer header/status terpisah.
4. Kasir V1 tunai tunggal tanpa payment detail. Iterasi berikutnya setelah slice ini wajib kembalian (`terima uang → hitung kembalian`), bukan backlog terbuka.
