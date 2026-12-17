# Audit Keterbacaan Dokumen Owner — 2026-12

**Lane:** `docs-owner-grade5-readability`  
**Pembaca sasaran:** owner non-teknis dengan kemampuan membaca sekitar kelas 5 SD.  
**Nomor baris:** mengacu pada versi dokumen **sebelum revisi keterbacaan** di lane ini. Setelah dokumen diperbaiki, nomor baris dapat bergeser.

## Audit serupa yang sudah ada

`docs/reviews/` berisi banyak audit keamanan, migrasi, backup, browser, dan konsistensi dokumen. Tidak ditemukan audit keterbacaan owner/grade-5 sebelumnya, jadi laporan ini adalah baseline baru, bukan duplikat audit teknis.

## Ringkasan temuan

Ketiga dokumen sudah akurat dan hati-hati, tetapi masih ditulis seperti dokumen teknisi. Masalah utama:

1. Istilah Inggris/teknis sering dipakai tanpa definisi: `HEAD`, `evidence`, `custody`, `signing key`, `tamper-evident`, `residual risk`, `scope`, `settlement`, `immutable`, dan `fail-closed`.
2. Banyak kalimat memuat beberapa syarat, risiko, dan tindakan sekaligus. Owner harus membaca ulang untuk tahu apa yang harus dilakukan.
3. Beberapa langkah melompat dari konsep teknis langsung ke keputusan bisnis tanpa jembatan sederhana.
4. Beberapa istilah Inggris tidak perlu karena ada padanan Indonesia yang jelas. Istilah yang benar-benar nama tombol, path, command, atau nilai teknis tetap harus dipertahankan exact.

## Temuan per dokumen

### `docs/ops/owner-execution-playbook.md`

| Lokasi | Jenis temuan | Bukti dan dampak |
|---|---|---|
| `docs/ops/owner-execution-playbook.md:3` | Terlalu banyak istilah dalam satu kalimat | “custody fisik”, “drill hardware/power”, dan “window” muncul sebelum dijelaskan. Pembaca baru tidak tahu apakah itu benda, kegiatan, atau waktu. |
| `docs/ops/owner-execution-playbook.md:5` | Kalimat terlalu panjang dan melompat | Satu paragraf mencampur dokumen pendamping, empat script, peran owner, database, dan penghentian window. Instruksi utama owner tidak menonjol. |
| `docs/ops/owner-execution-playbook.md:13` | Jargon CLI/artifact | “evidence/migration CLI” dan “bermutasi” tidak dijelaskan. Owner bisa mengira ini pesan aplikasi biasa. |
| `docs/ops/owner-execution-playbook.md:21` | Istilah Inggris tidak dijelaskan | “trust boundary”, “evidence”, “custody key”, “external anchoring”, dan “DPAPI host” dipakai dalam satu baris tabel. |
| `docs/ops/owner-execution-playbook.md:22` | Konsep waktu tidak sederhana | “evidence slice”, “floor observasi”, “troubleshooting”, dan “smoke test” menyembunyikan fakta penting: migrasi perlu waktu kosong yang cukup. |
| `docs/ops/owner-execution-playbook.md:25` | Ancaman teknis sulit dibayangkan | “integrity/scope”, “logout/abandon”, “same-origin JavaScript”, dan `localStorage` tidak dijelaskan dalam bahasa akibat bisnisnya. |
| `docs/ops/owner-execution-playbook.md:32` | Satu paragraf memuat terlalu banyak cabang | Hitungan USB, catalog, paper backup, removable media, dan validasi software digabung. Owner mudah salah membeli jumlah USB. |
| `docs/ops/owner-execution-playbook.md:57` | Syarat teknis tidak diterjemahkan | NTFS, ACL owner-only, exFAT/FAT32, dan penolakan `export-signing-key` muncul tanpa penjelasan sederhana tentang alasan format USB. |
| `docs/ops/owner-execution-playbook.md:151` | Instruksi penting tetapi padat | “Plaintext copy”, “evidence generation”, dan “key hasil production activation” menuntut pengetahuan teknis. |
| `docs/ops/owner-execution-playbook.md:288` | Batasan penting disampaikan dalam jargon | “owner-supported”, “standalone recovery”, dan nama script dicampur; pesan sederhananya adalah mesin cadangan belum boleh dianggap siap. |
| `docs/ops/owner-execution-playbook.md:311` | Instruksi maintainer bocor ke dokumen owner | “byte-identical”, “marker”, “fenced PowerShell”, dan “commit yang sama” relevan untuk teknisi, bukan owner. Perlu tanda bahwa bagian ini untuk operator. |
| `docs/ops/owner-execution-playbook.md:404` | Hasil uji tidak dijelaskan sederhana | “structural/database smoke” dan “flow bisnis POS end-to-end” tidak menjelaskan apa yang sudah dan belum dibuktikan. |
| `docs/ops/owner-execution-playbook.md:435` | Instruksi darurat padat | STOP memang jelas, tetapi larangan teknis digabung tanpa daftar pendek yang mudah dibaca saat panik. |

### `docs/ops/owner-decision-packet-2026-12.md`

| Lokasi | Jenis temuan | Bukti dan dampak |
|---|---|---|
| `docs/ops/owner-decision-packet-2026-12.md:3` | Istilah dasar tidak dijelaskan | “evidence”, “trade-off”, dan “agent” dipakai sebelum pembaca tahu model dokumen ini. |
| `docs/ops/owner-decision-packet-2026-12.md:5` | Istilah git/release | “Implementation baseline freeze” dan hash `762dc17` tidak dijelaskan sebagai versi aplikasi yang menjadi patokan. |
| `docs/ops/owner-decision-packet-2026-12.md:11` | Paragraf terlalu teknis | “evidence chain”, “audit anchor”, “semantic snapshot”, “operator evidence”, “tamper-evident”, serangan round, dan “boundary arsitektural” bertumpuk. |
| `docs/ops/owner-decision-packet-2026-12.md:13` | Bukti teknis sulit dipahami | “di-sign Ed25519”, “fingerprint key”, “forgery”, dan “exit 1” tidak memiliki padanan bisnis. |
| `docs/ops/owner-decision-packet-2026-12.md:19` | Risiko tidak memakai bahasa sehari-hari | “residual risk”, “physical access control”, “dual-control”, dan “kompromi fisik simultan” menghambat keputusan. |
| `docs/ops/owner-decision-packet-2026-12.md:31` | Bahasa campur | “Extrapolasi konservatif”, “overestimate”, dan “tabel r2” tidak jelas untuk owner. |
| `docs/ops/owner-decision-packet-2026-12.md:32` | Istilah proses tidak didefinisikan | “prudent”, “quiet-writer floor”, “protected backup”, “business smoke”, dan “restore contingency” muncul dalam satu kalimat. |
| `docs/ops/owner-decision-packet-2026-12.md:48` | Penjelasan fitur penuh jargon | “deep-link flow”, “screen”, “ternormalisasi”, “amount”, dan “due date exact” bisa diganti bahasa sederhana tanpa mengubah fakta. |
| `docs/ops/owner-decision-packet-2026-12.md:63` | Istilah kontrol tidak dipahami awam | “envelope integrity-tagged scope-bound”, “payload minimized”, “auto-clear”, dan “fail-closed” perlu definisi atau parafrase. |
| `docs/ops/owner-decision-packet-2026-12.md:65` | Risiko utama tersembunyi dalam istilah browser | “same-origin JS”, `localStorage`, “enkripsi client-side”, dan “key management eksternal” sulit dipahami; akibat bisnisnya harus muncul dulu. |
| `docs/ops/owner-decision-packet-2026-12.md:71` | Istilah sistem tidak diterjemahkan | “retention control-plane logic”, “revalidation”, “prune”, “scheduler”, dan “daemon” mengaburkan fakta bahwa backup belum berjalan otomatis. |
| `docs/ops/owner-decision-packet-2026-12.md:89` | Keputusan akhir memakai jargon release | “NO-GO”, “tertulis”, dan “HEAD frozen” penting, tetapi perlu bahasa langsung: belum boleh dipakai produksi. |

### `docs/ops/shift-operations-runbook.md`

| Lokasi | Jenis temuan | Bukti dan dampak |
|---|---|---|
| `docs/ops/shift-operations-runbook.md:4` | Istilah git tidak dijelaskan | “HEAD” dan hash panjang muncul di awal tanpa arti untuk kasir/owner. |
| `docs/ops/shift-operations-runbook.md:7` | Istilah proses tidak dijelaskan | “eskalasikan” dipakai tanpa padanan sederhana seperti “laporkan ke owner/admin”. |
| `docs/ops/shift-operations-runbook.md:13` | Istilah data sulit | “posted immutable” dan “reversal” tidak dijelaskan, padahal ini aturan harian utama. |
| `docs/ops/shift-operations-runbook.md:19` | Istilah akses teknis | “Template role” dan “bawaan HEAD” tidak langsung menjelaskan bahwa ini daftar izin awal aplikasi. |
| `docs/ops/shift-operations-runbook.md:35` | Istilah bisnis/teknis campur | “settlement refund”, “permission”, dan “server” dipakai tanpa kamus; akibat praktisnya baru muncul di akhir kalimat. |
| `docs/ops/shift-operations-runbook.md:59` | Ambigu bagi operator | “scope lokasi/perangkat” dan “Eskalasi” tidak memberi tindakan pertama yang jelas. |
| `docs/ops/shift-operations-runbook.md:77` | Istilah layar tidak universal | “override harga” dan “eskalasikan” dipakai tanpa definisi. |
| `docs/ops/shift-operations-runbook.md:105` | Istilah payment penting tetapi teknis | “settlement”, “mutasi”, “provider”, dan “valid” muncul dalam satu langkah. Risiko salah mengira bukti sebagai uang masuk tinggi. |
| `docs/ops/shift-operations-runbook.md:114` | Istilah penyimpanan draft teknis | “key submit” dan “scope user/device/lokasi/sesi laci” sulit dipahami kasir. |
| `docs/ops/shift-operations-runbook.md:150` | Pesan error panjang | Pesan exact harus dipertahankan, tetapi perlu penjelasan sesudahnya dalam bahasa sederhana. |
| `docs/ops/shift-operations-runbook.md:165` | Istilah catatan akuntansi | “dokumen immutable baru” tidak langsung menjelaskan bahwa struk asal tetap ada dan retur adalah catatan perbaikan resmi. |
| `docs/ops/shift-operations-runbook.md:187` | Aturan refund padat | Kondisi sesi, user, device, saldo, dan lokasi digabung dalam satu kalimat panjang. |
| `docs/ops/shift-operations-runbook.md:250` | Nama kolom exact bercampur jargon | Kolom memang harus exact, tetapi kata “Pengecualian selisih kas” dan “Ekspektasi” perlu penjelasan sederhana di sekitarnya. |
| `docs/ops/shift-operations-runbook.md:274` | Larangan teknis penting tetapi padat | “copy protected”, “offsite”, “protected v2”, dan “plaintext” muncul bersamaan; owner awam bisa salah menafsirkan tombol backup. |
| `docs/ops/shift-operations-runbook.md:284` | Istilah fraud teknis | **Rule**, **Severity**, **Observed**, **Threshold**, **Window**, dan **Evidence source** adalah label exact, tetapi artinya tidak dijelaskan. |
| `docs/ops/shift-operations-runbook.md:315` | Endpoint teknis bocor ke runbook operator | `GET /api/audit/export` exact boleh ada, tetapi perlu pembatas jelas bahwa operator non-teknis tidak perlu memahaminya. |

## Keputusan perbaikan

1. Tambahkan **Kamus singkat** di awal ketiga dokumen.
2. Tambahkan catatan bahwa nama tombol, path, command, pesan error, dan nilai teknis tetap ditulis exact walaupun memakai bahasa Inggris.
3. Sederhanakan paragraf pengantar dan bagian keputusan tanpa mengubah angka, tanggal, command, path, label tombol, atau fakta teknis.
4. Pecah instruksi panjang menjadi langkah/butir lebih kecil, terutama USB, keputusan D1–D6, bukti non-tunai, draft POS, backup, dan fraud review.
5. Beri tanda jelas untuk bagian yang ditujukan kepada operator/teknisi agar owner tidak merasa harus memahami command teknis.
