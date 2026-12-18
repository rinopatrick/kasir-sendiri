# EM-6 canonical characterization — 2026-12

Lane: `x/test-em6-canonical-characterization`  
Basis integrasi awal: `3b30058`  
Status: **golden input WS-02 ter-capture; implementasi `src/` tidak diubah**

## 1. Ruang lingkup dan metode

Dokumen ini merangkum characterization harness untuk canonical hashing EM-6 saat ini. Freeze lane dipatuhi: tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`; deliverable hanya berada di `tests/`, `ops/`, dan `docs/`.

`stableReportJson` di `src/db/exact-money-conversion.ts` adalah module-private. Karena itu seam observasi yang dipakai adalah exported `sha256Canonical` dari module yang sama; EM-6 memakai seam ini untuk report checksum dan source/hash evidence di `src/db/exact-money-em6-migration.ts`. Byte-exactness dibuktikan dengan cara:

1. oracle independen menuliskan canonical string expected per input;
2. artifact menyimpan string itu beserta UTF-8 byte length, UTF-8 hex, dan SHA-256 hex yang dihitung independen;
3. test memvalidasi internal artifact lalu membandingkan digest aktual `sha256Canonical(input)` terhadap digest oracle.

Dengan konstruksi ini, kesetaraan digest adalah bukti byte-exact pada canonical UTF-8 input untuk tujuan engineering compatibility. Ini tidak mengklaim membuktikan tidak adanya collision SHA-256 secara matematis.

## 2. Deliverable

| Path | Fungsi |
|---|---|
| `tests/exact-money-em6-canonical-characterization.test.ts` | Regression test byte-exact canonical matrix, error behavior, undefined omission, sparse-object equivalence, dan digest fixture kecil EM-6. |
| `ops/em6-canonical-characterization/generate.ts` | Generator canonical golden vectors, metadata fixture, dan EM-6 digest baseline. Mode default memakai fixture pinned; `--refresh-fixtures` sengaja membangun ulang fixture pinned. |
| `ops/em6-canonical-characterization/canonical-golden-vectors.json` | 26 golden vector byte-exact dengan oracle string, UTF-8 hex, byte length, dan digest. |
| `ops/em6-canonical-characterization/em6-small-fixture-harness.ts` | Harness in-memory yang men-deserialize fixture pinned, menyuntik precondition evidence deterministik, menjalankan EM-6, dan merangkum report menjadi digest baseline. |
| `ops/em6-canonical-characterization/em6-small-fixture-digest-baseline.json` | Baseline digest success dan conversion-failure, termasuk metadata fixture pinned. |
| `ops/em6-canonical-characterization/fixtures/*.sqlite.gz` | Dua database fixture SQLite pinned terkompresi gzip. |

Perintah regenerasi rutin:

```sh
node ops/em6-canonical-characterization/generate.ts
```

Perintah refresh fixture pinned yang eksplisit:

```sh
node ops/em6-canonical-characterization/generate.ts --refresh-fixtures
```

Mode default tidak membangun ulang fixture. Ini disengaja karena pembuatan fixture segar dari builder tidak diperlakukan sebagai byte-stable/rowid-stable representation; selama pengembangan harness, snapshot checksum berbasis scan fixture segar teramati bisa berubah walau shape skenario sama. Fixture pinned menghilangkan noise lingkungan itu dari input WS-02. Refresh fixture harus dianggap baseline rotation yang disengaja, bukan verification rutin.

## 3. Matrix canonical golden-vector

Artifact memuat 26 vector dalam kategori:

- `key-ordering-utf16`
- `unicode-escaping`
- `bigint-decimal-string`
- `finite-number-serialization`
- `undefined-omission`
- `nested-structure`
- `sparse-object`
- `sparse-array`
- `error-handling`

Setiap vector non-error memiliki `canonicalJson`, `canonicalUtf8Bytes`, `canonicalUtf8Hex`, dan `sha256`. Error vector memiliki object `error` dengan `name` dan `message`.

## 4. Hasil behavioral utama

### 4.1 Key ordering memakai UTF-16 code-unit ordering JavaScript

Ordering object key memakai comparator string JavaScript `<`/`>` pada key, yaitu ordering UTF-16 code unit, bukan ordering Unicode code point dan bukan ordering insertion.

Vector `key-order-utf16-code-units` menghasilkan byte canonical:

```json
{"a":5,"z":4,"\ud800":6,"😀":3,"":2,"￿":1}
```

SHA-256:

```text
bd991ee687533d1c6520c1d3cd6e4658a76502eb77659e7e6861bb41e8a4b4df
```

Urutan itu menunjukkan fakta penting UTF-16: key ASCII `a`/`z` mendahului key astral/non-ASCII yang dibandingkan per surrogate/code unit. Key lone high surrogate `\ud800` muncul sebelum emoji valid karena emoji dimulai dari high surrogate berbeda; ini bukan collation linguistik.

### 4.2 Unicode escaping persis mengikuti `JSON.stringify`

String diserialkan melalui `JSON.stringify` tanpa escaping Unicode printable. Konsekuensi ter-capture:

- control characters memakai escape pendek bila ada (`\n`, `\t`, `\b`, `\f`, `\r`);
- control lain memakai lowercase hex escape seperti `\u0000` dan `\u001f`;
- karakter printable non-ASCII seperti `é`, `水`, dan emoji valid dibiarkan sebagai UTF-8 literal;
- U+2028 LINE SEPARATOR dan U+2029 PARAGRAPH SEPARATOR juga dibiarkan literal;
- lone high/low surrogate di-escape sebagai `\ud800` / `\udfff`.

Vector `unicode-string-escaping-exact` mempunyai digest:

```text
88be924473a3a560eef41948f022c9aabab0e31c69ca3004f23e83838925b059
```

### 4.3 BigInt adalah decimal string kanonik

BigInt memakai `toString(10)` lalu dimasukkan sebagai **JSON string** tanpa suffix. `0n` menjadi `"0"`; negative bigint memakai satu minus ASCII di dalam string; nilai besar seperti `9007199254740993n` dan `123456789012345678901234567890n` tetap decimal penuh tanpa exponent.

### 4.4 Finite number memakai shortest-round-trip JavaScript

Finite number memakai `JSON.stringify(value)`. Perilaku signifikan:

- `-0` canonical menjadi `0`, sehingga `-0` dan `+0` identik dalam canonical bytes;
- `1e21` menjadi `1e+21`;
- `0.000001` menjadi bentuk fixed `0.000001`;
- `0.0000001` menjadi `1e-7`;
- `Number.MAX_SAFE_INTEGER`, `Number.MAX_VALUE`, dan `Number.MIN_VALUE` mengikuti spelling JavaScript ter-capture di artifact.

Vector negative zero:

```json
{"negativeZero":0,"positiveZero":0}
```

SHA-256:

```text
b0c2c07db4207dcf5a56bc72cec90fd46bf8c44406ccc432e3a2d67dc39504f1
```

`NaN`, `Infinity`, dan `-Infinity` melempar exact error:

```text
report numeric value must be finite
```

### 4.5 Undefined omission bergantung posisi

- Object property dengan value `undefined` di-omit sepenuhnya.
- Property absent dan property explicit `undefined` menghasilkan digest sama; regression test khusus membuktikan equivalence ini.
- Nested object/array tetap di-scan; omission tidak mengubah ordering sibling lain.
- `undefined` di root bukan omission dan melempar:

```text
report value is not deterministically serializable
```

- `undefined` explicit sebagai array element juga melempar error yang sama; tidak menjadi `null` seperti `JSON.stringify` array biasa. Ini berbeda dari array hole, yang tidak pernah memanggil serializer element.

### 4.6 Nested arrays/objects

Array mempertahankan ordering posisi. Object di dalam array tetap key-sorted recursively. Tidak ada whitespace. Struktur nested mixed array/object di artifact menunjukkan ordering array tetap insertion-position ordering sedangkan object keys selalu canonical-sorted.

### 4.7 Sparse object

Untuk object, absence dan `undefined` tidak dapat dibedakan setelah canonicalization. Field present-null tetap `null`; field absent atau explicit-undefined hilang. Cross-object comparison dalam artifact menunjukkan dua object dengan subset berbeda menjadi byte-identical bila satu-satunya perbedaan adalah absent vs explicit undefined.

### 4.8 Sparse array holes menghasilkan output invalid JSON

Ini perilaku mengejutkan yang harus masuk parity contract WS-02. Implementasi memakai `value.map((entry) => stableReportJson(entry)).join(',')`. `Array.prototype.map` me-skip hole, lalu `join` merender hole hasil map sebagai empty field; karena itu hole tidak melempar, sedangkan explicit `undefined` melempar. Byte output yang ter-capture adalah invalid JSON text, misalnya:

- sparse array length 1 dengan hole di index 0 → `[]`
- sparse array length 2 dengan dua holes → `[,]`
- hole/null/hole → `[,null,]`

Digest oracle untuk `[,]`:

```text
739bac5a700cb6ab872c1a898eeadc6f6d8839f4224a8db0525253efcf2384bd
```

Output ini invalid menurut JSON parser standar, tetapi tetap byte-defined dan hash-defined. Shape report EM-6 normal tidak seharusnya memuat sparse array; namun writer streaming yang mengklaim byte-compatible di level primitive harus memutuskan apakah mereproduksi perilaku ini atau explicitly fail-closed pada sparse input. Keputusan itu harus eksplisit, bukan accidental divergence.

### 4.9 Error behavior dan null

Artifact error-handling saat ini meng-capture lima kasus exact:

- `NaN` → `report numeric value must be finite`
- `Infinity` → `report numeric value must be finite`
- `-Infinity` → `report numeric value must be finite`
- root `undefined` → `report value is not deterministically serializable`
- explicit `undefined` sebagai array element → `report value is not deterministically serializable`

`null` bukan error dan bukan absence. Ia dipertahankan sebagai JSON `null`; regression vector mencakup object `{"presentNull":null}` serta boolean/null scalar object. Vector `null-is-preserved-not-absence` mempunyai digest:

```text
2973f473c6082b23e9a8ecf4b30f7d68c5a623471868b85aacf711a154908511
```

`function`, `symbol`, circular references, prototype pollution, non-enumerable properties, dan exotic object bukan bagian matrix ini karena shape report EM-6 adalah plain JSON-like object. Jika writer streaming nantinya menerima arbitrary object, area tersebut memerlukan characterization tambahan; jangan mengekstrapolasi pesan error untuk type unsupported dari vector yang tidak ada.

## 5. Small-fixture EM-6 digest baseline

Dua fixture pinned dipakai. Keduanya uncompressed SQLite sebesar 1.765.376 bytes.

| Skenario | Artifact | Uncompressed SHA-256 | Compressed bytes | Compressed SHA-256 |
|---|---|---:|---:|---|
| success | `fixtures/em6-pre-migration-clean.sqlite.gz` | `2c08421f4e8d0703f807e9f7a5761b522bec0591cabe8bf26708a599c479fa35` | 72.684 | `98960692acc6890d6246c5d83f5c046f56c2b3aec370b5c13745c70011a9eef0` |
| conversion failure | `fixtures/em6-pre-migration-dirty-float-noise.sqlite.gz` | `df8acda3ed26c269a57351fb407e9e5500e4605a8fc49aab51287787b0ec4c54` | 72.765 | `0d4ed17cc6fada3e05030ca9e433b1f684bf5354adc88d837443779d579f1f1a` |

Harness memakai clock deterministik `2026-12-17T12:00:00.000Z`, installation id/actor/process/backup id fixed, dan restore drill verification id fixed. Artifact path acak dari precondition evidence tidak masuk digest baseline.

Catatan amendemen r3: pinned JSON artifact `em6-small-fixture-digest-baseline.json` adalah satu-satunya authority machine-readable untuk scalar baseline. Tabel prose ini harus tetap konsisten dengannya; success memakai `schemaVersionAfter=901`, sedangkan conversion failure memakai `25`. Regression implementation wajib membandingkan scalar prose/expectation terhadap pinned artifact agar divergensi copy/paste tidak kembali terjadi.

### 5.1 Success fixture

| Field | Baseline |
|---|---|
| `status` | `pass` |
| `schemaVersionBefore` / `schemaVersionAfter` | `25` / `901` |
| report checksum | `755a4b8d7f1e895e75828665e5d690203c0c9be3aa86babce5acbd637021d8c7` |
| precondition evidence hash | `fdbea88b0c3c5b29b73da8823a0b4ac11d02f6120fae28e1eddec913fff77d29` |
| top-level rows | 77 |
| column reports | 14 |
| rejected rows | 0 |

Staging count baseline:

```json
{"movements":{"sourceRows":11,"stagingRows":11},"sale_documents":{"sourceRows":4,"stagingRows":4},"payment_allocations":{"sourceRows":4,"stagingRows":4},"cash_sessions":{"sourceRows":2,"stagingRows":2}}
```

### 5.2 Conversion-failure fixture

| Field | Baseline |
|---|---|
| `status` | `failed_closed` |
| `schemaVersionBefore` / `schemaVersionAfter` | `25` / `25` |
| report checksum | `8d18e2f13ebe3a8a8ba3d5898908373fe2758b33286ff1920c7fc672594d87d1` |
| precondition evidence hash | `0cfbe9e1593d4586745fdec8fe8b74e710e5a9e8c538ca46e54fcdcc61114eb2` |
| top-level rows | 81 |
| column reports | 14 |
| rejected rows | 3 |

Tiga rejected row semuanya berasal dari movement row `101` dan berujung `manual_correction_required`:

| column | source value | rejection reason |
|---|---|---|
| `qty` | `-0.30000000000000004` | `shortest-round-trip decimal exceeds target scale 6` |
| `unit_price` | `10000.000000000002` | `shortest-round-trip decimal exceeds target scale 2` |
| `discount_percent` | `33.300000000000004` | `shortest-round-trip decimal exceeds target scale 6` |

Failure ini adalah conversion failure fail-closed biasa, bukan precondition failure. Tidak ada cross-artifact evidence hash mismatch yang disuntikkan pada baseline ini.

## 6. Implikasi untuk WS-02 streaming

1. **Chunk boundary bukan input compatibility.** Canonical writer streaming boleh menulis bertahap, tetapi concatenation byte harus sama persis dengan output monolitik.
2. **UTF-16 key ordering wajib dipertahankan.** Natural sort, code-point sort, locale collation, atau insertion ordering akan mengubah digest.
3. **String escaping tidak boleh dinormalisasi.** Printable Unicode harus tetap literal UTF-8; mengganti ke `\uXXXX` mengubah bytes walau semantically equivalent JSON.
4. **`-0` collapse, exponent spelling, bigint decimal, dan undefined omission adalah observable behavior.**
5. **Sparse array adalah edge case byte-defined tetapi invalid JSON.** WS-02 harus memilih parity atau explicit rejection; jangan membiarkan implementasi chunking mengubahnya secara tidak sengaja.
6. **Report checksum mencakup row duplication/two-pass shape.** Streaming redesign tidak boleh menghilangkan row evidence yang saat ini ikut di-hash.
7. **Digest baseline fixture kecil adalah regression anchor.** Ia bukan bukti kapasitas produksi; WS-02 masih memerlukan scale/rehearsal evidence terpisah.

## 7. Verifikasi

Bootstrap lingkungan worktree awalnya tidak memiliki `node_modules`; direct `npm run typecheck -- --pretty false` gagal dengan exact error:

```text
'tsc' is not recognized as an internal or external command,
operable program or batch file.
```

`npm ci --ignore-scripts` kemudian menambahkan 27 package, audit 0 vulnerabilities, tanpa mengubah manifest/lockfile. Setelah itu verifikasi fresh pada state final harness adalah:

```text
npm run verify
exit code: 0
tests 1937
pass 1937
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 92786.5828
```

`npm run verify` mencakup `tsc --noEmit`, `node scripts/check-exact-money-static.ts`, dan full `npm test`. Static checker mencetak entri `baselined debt` yang memang sudah di-baseline dan process berakhir exit 0.

Verifikasi tambahan yang dijalankan selama pengembangan:

```text
node --test tests/exact-money-em6-canonical-characterization.test.ts
tests 5, pass 5, fail 0
```

Generator default juga dijalankan ulang setelah mode pinned fixture dipisahkan; checksum success/failure dan uncompressed fixture hash tetap sama dengan baseline di atas.

## 8. Commit deliverable

Harness, vectors, fixture pinned, dan regression test pertama di-commit sebagai:

```text
9857566 test(em6): characterize canonical hashing baseline
```

Commit lanjutan lane ini membawa refinements generator dan laporan review ini. Push tidak dilakukan sesuai instruksi lane.
