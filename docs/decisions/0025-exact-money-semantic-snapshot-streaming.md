# 0025 — Exact-money semantic snapshot streaming hash-chain

Tanggal: 2026-12-15

## Konteks

Rehearsal EM-10 menemukan blocker produksi: pada database 400 item / 3.000 sale / 16.293 journal lines, evidence EM-6 berjalan 120.286,233 ms lalu exit 1 dengan error exact `canonical json object key bytes exceed maximum total`. Migrasi tidak pernah mulai. Penyebabnya bukan ukuran payload approval yang hostile, melainkan boundary yang salah: `buildExactMoneySemanticSnapshot` mematerialisasi seluruh row setiap tabel menjadi satu array lalu memanggil `canonicalJson`, serializer approval-payload yang sengaja mempunyai anti-DoS budget breadth, node, byte, string, dan total object-key bytes.

Budget approval tidak boleh dinaikkan begitu saja untuk menampung database: itu hanya memindahkan ledakan ke database yang lebih besar dan mencampurkan dua kontrak yang berbeda. Di sisi lain, semantic snapshot tetap harus tamper-evident, deterministic, exact terhadap bigint/REAL/string/null, serta tetap menjadi satu artifact canonical yang terikat installation/schema/app/window/backup seperti sebelumnya.

## Keputusan

Semantic snapshot memakai format snapshot **version 2**:

1. Setiap tabel dibaca sekali dengan `SELECT * ... ORDER BY rowid` melalui `statement.iterate()`; array seluruh tabel tidak lagi dimaterialisasi.
2. Setiap row diserialisasi deterministic dengan aturan canonical JSON yang relevan untuk row database: key column diurutkan ascending, number finite memakai shortest-round-trip `JSON.stringify`, string memakai escaping JSON exact, null/boolean memakai literal JSON, dan integer SQLite yang dibaca sebagai bigint memakai bentuk `{ "bigint": "<decimal>" }` yang sama dengan kontrak sebelumnya.
3. Setiap row di-hash menjadi digest SHA-256 fixed-length. Digest row kemudian dimasukkan berurutan ke hash chain per tabel yang diberi domain-separation `kasir-sendiri/exact-money-semantic-table/v1\0<table>\0`. Karena digest fixed-length, concatenation tidak ambiguous; urutan row, isi row, penambahan row, penghapusan row, dan substitusi antar-tabel semuanya mengubah checksum.
4. `rowCount` dihitung dari stream yang sama yang di-hash, sehingga count yang dilaporkan adalah count yang benar-benar masuk checksum.
5. Snapshot root tetap kecil—hanya `formatVersion`, `schemaVersion`, `appVersion`, dan per-table `{ rowCount, checksum }`—lalu tetap dicanonicalkan dengan `canonicalJson` dan di-hash menjadi checksum global. Artifact evidence tetap canonical JSON format 1 dan semantic anchoring installation/schema/app/window/backup tidak berubah.
6. Format snapshot dinaikkan ke version 2 karena makna `tables[table].checksum` berubah dari “hash canonical array seluruh row” menjadi “hash chain streaming per-row”. Version 1 tidak diemulasi; artifact lama tidak dipakai lintas versi aplikasi karena artifact juga terikat ketat ke `appVersion`.

`canonicalJson` untuk approval payload tidak berubah. Budget anti-DoS-nya tetap berlaku penuh pada approval payload, artifact root yang kecil, dan struktur bounded lainnya. Serializer database row tidak mewarisi cap string 2.048 byte atau cap total key bytes approval karena row database bisnis legitimate dapat melampaui cap payload approval tanpa menjadi hostile input; resource use kini linear terhadap data yang memang ada, bukan akumulatif dalam satu dokumen sebesar seluruh tabel.

## Alternatif yang ditolak

- **Menaikkan budget canonical JSON**: ditolak. Ini menunda failure ke database lebih besar, membuat artifact evidence tetap sebesar data mentah, dan mengaburkan boundary approval-payload.
- **Chunking per-range dengan manifest chunk**: feasible, tetapi menambah format manifest dan artifact bytes tanpa kebutuhan; hash chain per-row memberi granularity tamper-evidence yang lebih kuat dengan metadata tetap konstan.
- **Merkle tree order-independent**: ditolak untuk snapshot ini. Urutan `ORDER BY rowid` adalah bagian semantic snapshot lama, jadi chain order-sensitive lebih setia dan lebih sederhana daripada tree aggregation.
- **Canonical JSON tanpa budget untuk seluruh tabel**: tetap membutuhkan memori sebesar tabel/database dan artefak/hash input raksasa. Tidak memenuhi tujuan scale-linear operasional.

## Konsekuensi

- Memory snapshot menjadi konstan per row, bukan sebesar tabel; waktu tetap linear terhadap jumlah/ukuran row.
- Artifact semantic snapshot tetap kecil: pada realistic rehearsal final 33.068 row across semantic tables menghasilkan artifact JSON 5.057 byte.
- Snapshot gagal closed untuk non-finite number dan tipe SQLite yang tidak punya canonical representation. Tidak ada silent rounding, coercion, atau omission.
- Semua evidence harus dibuat dan divalidasi oleh versi aplikasi yang sama; ini memang sudah menjadi invariant artifact karena `appVersion` dibind pada semantic artifact.
- Bila masa depan menambah kolom BLOB atau nested binary semantics ke tabel semantic, format harus diperluas eksplisit dengan canonical byte encoding/version baru; tidak boleh improvisasi lossy.

## Bukti realistic rehearsal

Dataset rehearsal: 400 items, 3.000 sale documents, 16.293 journal lines, 33.068 total rows pada semantic tables.

| pengukuran | sebelum | sesudah |
|---|---:|---:|
| evidence EM-6 realistic end-to-end | 120.286,233 ms, exit 1 | 125.268,367 ms, exit 0 |
| error | `canonical json object key bytes exceed maximum total` | none |
| semantic snapshot direct median | tidak terukur end-to-end karena failure | 646,713 ms untuk 33.068 rows (5 samples: min 621,102 / max 700,347) |
| semantic artifact bytes | tidak ada | 5.057 bytes |

Interpretasi maintenance window: ±120 detik dari evidence EM-6 adalah quiet-writer observation minimum yang memang disengaja; pekerjaan semantic snapshot sendiri kini sub-detik pada dataset rehearsal. EM-6 selesai ±2,1 menit end-to-end dan karena itu masuk window maintenance yang wajar untuk slice pertama. Angka ini tidak boleh diekstrapolasi sebagai total window EM-6..EM-10 karena setiap evidence slice memang mempunyai quiet-observation/drill floor sendiri.
