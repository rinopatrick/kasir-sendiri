# 0026 — Exact-money evidence export/archive streaming row digest

Tanggal: 2026-12-15

## Konteks

ADR 0025 memindahkan semantic snapshot EM-6/EM-7 ke streaming per-row SHA-256 chain. Rehearsal r2 membuktikan defect class yang sama masih tersisa pada artefak export/archive EM-8 dan EM-10: generator masih mematerialisasi row database lalu memanggil `canonicalJson` approval-payload. Pada 120 row `customer_credit_policies`, total object-key bytes melewati budget 8.192; pada audit event sah dengan `after_json` >2.048 karakter, string budget approval terlampaui. Budget approval tidak boleh dinaikkan dan artefak database tidak boleh memakai boundary hostile-payload yang salah.

## Keputusan

Export/archive evidence EM-8/EM-10 memakai kontrak streaming row digest **formatVersion 1**:

1. Query export tetap deterministic `ORDER BY rowid` dan dibaca melalui `statement.iterate()`; array row tidak lagi dimaterialisasi.
2. Setiap row diserialkan dengan canonical database row encoding yang sama seperti semantic snapshot formatVersion 2: key column terurut, integer SQLite bigint memakai `{ "bigint": "<decimal>" }`, number finite shortest-round-trip, string JSON exact, boolean/null literal. Tipe yang tidak canonical fail-closed.
3. Setiap row di-hash SHA-256; digest fixed-length dimasukkan berurutan ke SHA-256 chain dengan domain separation `kasir-sendiri/exact-money-evidence-export/v1\0<artifact-kind>\0`.
4. Artefak menyimpan `rowHash` kompatibel plus metadata `rowDigest`: algorithm, ordering, valueEncoding, rowCount, checksum, canonicalBytes, maxRowBytes. Artefak tidak menyimpan array `rows`; mode eksplisit `streaming-row-digest`, `rowsMaterialized=false`.
5. Budget `canonicalJson` approval payload tidak berubah. Artifact root kecil tetap divalidasi seperti sebelumnya.

Digest-only tidak menghapus evidence isi database: byte backup pre-update yang diverifikasi dan restore drill tetap bagian wajib chain; artefak export/archive berfungsi sebagai tamper-evident commitment terhadap row exact yang ikut owner review/arsip. Menanamkan seluruh rows di artefak JSON akan membuat artefak tumbuh sebesar database dan melanggar tujuan scale-linear.

## Konsekuensi

- Memory konstan per row; waktu linear terhadap row yang memang diekspor.
- 120 credit-policy rows dan audit string >2.048 karakter dapat di-commit tanpa menaikkan approval budget.
- Perubahan nilai, tipe bigint/string, urutan rowid, penambahan, atau penghapusan row mengubah checksum.
- Artifact lama tidak diemulasikan lintas appVersion; evidence memang sudah terikat schema/app/window/backup.
- Validator slice memvalidasi struktur kontrak `rowDigest` (`exportMode`, checksum/rowHash, algorithm, ordering, valueEncoding, serta counter non-negatif konsisten) selain binding integritas artefak dan flags owner. Rekomendasi lanjutan terpisah: pertimbangkan recompute scoped digest terhadap live database bila boundary audit-event generator dibuat eksplisit.

## Alternatif yang ditolak

- Menaikkan budget `canonicalJson`: ditolak; budget hostile payload bukan capacity planning database.
- Canonical JSON tanpa budget untuk seluruh tabel: memory/artefak sebesar database.
- Chunk manifest rows mentah: feasible tetapi masih menyalin data backup ke artefak dan menambah permukaan format; tidak dibutuhkan untuk commitment evidence.
