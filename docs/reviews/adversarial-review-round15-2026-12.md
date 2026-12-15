# Adversarial review round 15 — server enforcement surface (2026-12)

**Verdict: NO-GO. 2 OPEN / 44 CLOSED.**

Lane: `x/adversarial-round15`, base `origin/main` = `c06090bfd742d0f9b19b1a00b0d7e13e4b86728f`. Lane VERIFIKASI: tidak ada perubahan kode produk. Probe dieksekusi dari `%TEMP%\kasir-r15-probes\`; artefak repo yang ditambah hanya dokumen ini.

## Ringkasan verdict

| Item | Verdict | Bukti utama |
|---|---|---|
| Sale strict input: unknown nested keys, Unicode/whitespace keys, prototype-pollution keys, duplicate escaped keys, malformed body | CLOSED | Semua serangan ditolak `400 validation`/`invalid_request`; raw `__proto__` top-level dan nested juga ditolak; `sale_documents` tidak bertambah |
| Transport/body boundary: content-type confusion, missing media type, chunked encoding, body >1 MiB | CLOSED | `text/plain`, `application/vnd.api+json`, comma-confused `Content-Type`, dan missing `Content-Type` → `415`; chunked valid `201`; body >1 MiB declared/chunked → `413` |
| Query-param strict: duplicate plain/encoded/array-style keys, encoded separator/equal, case variant, NUL sibling, semicolon | CLOSED | Duplicate decoded key (`locationId`, `locationId[]`, arbitrary `ignored`) → `400 validation`; encoded separator/case/NUL variants diterima sebagai **key/value berbeda**, bukan duplicate collapse, dan tidak memperluas scope di luar capability |
| Sale idempotency: replay, conflicting payload, whitespace/case key variants | CLOSED | Replay exact → `201` tanpa `sale_documents` tambahan; same key + payload berbeda → `409 idempotency_conflict`; whitespace/case variants adalah key TEXT berbeda by design |
| Sale idempotency race: dua proses OS, DB file sama, barrier sinkron, key+payload identik | CLOSED | Kedua proses exit 0 dengan result byte-identical; `posting_requests=1`, `sale_documents=1`, `movements(type='sale')=1` |
| Attachment rate limit: `X-Forwarded-For` / `X-Real-IP` spoof | CLOSED | Setelah 20 create, request dengan IP spoof tetap `429 attachment_rate_limited`; limiter memakai `actor.userId`, bukan header IP |
| Attachment rate limit: user switching | **OPEN** | User authorized kedua mendapat bucket baru dan create attachment `201` setelah user pertama `429`; bypass butuh kontrol akun authorized kedua |
| Regression round 14: trigger-drop consistent forgery | CLOSED | Test permanen HEAD: migration ditolak, schema tetap `901`, stderr trust anchor/trusted manifest/artifact |
| Regression round 14: clone replay byte-identical | CLOSED | Test permanen HEAD: dua clone ditolak, schema tetap `901`, stderr database file instance/single-use/consumed |
| Round-14 F1 trust-anchor key substitution di HEAD | **OPEN — Critical** | `public_key_pem` epoch diganti attacker key sambil mempertahankan fingerprint trusted, anchor di-re-sign attacker, EM-7 migration exit `0`, schema `901→902` |

Tally dihitung dari 46 verdict executable: **OPEN 2, CLOSED 44**.

## 1. Setup harness

Harness berada di `%TEMP%\kasir-r15-probes\`:

- `attacks.mjs`: server HTTP nyata (`createServer`) + owner authenticated lintas-lokasi, drawer terbuka, sale exact valid. Menjalankan JSON strict, transport, query-param, dan sequential idempotency probes.
- `idempotency-race.mjs` + `idempotency-child.mjs`: fixture DB file SQLite, dua child process Node nyata, file-barrier `.ready-*`/`.go`, `PRAGMA busy_timeout=30000`, kemudian verifikasi rows.
- `rate-limit.mjs`: dua user owner authenticated, attachment sale-document target nyata, storage root dipindahkan ke temp (`KASIR_DATA_ROOT`), 21 create untuk user pertama lalu spoof header dan user kedua.
- `trust-anchor-f1.mjs`: fixture pre-migration produksi, evidence CLI genuine EM-6/EM-7, packaged migration CLI, lalu serangan substitusi PEM + re-sign anchor.

Positive control: exact sale valid `201`; migration EM-6 fixture `0`; `npm run verify` hijau. Jadi rejection di bawah adalah kontrol nyata, bukan harness mati.

## 2. CLOSED — sale-input-strict

`POST /api/sales` menolak semua varian yang dicoba sebelum posting:

- unknown field nested di `lines[]`, `payments[]`, `credit`, dan `approval` → `400 validation`;
- duplicate key top-level/nested, termasuk escaped equivalent (`"locatio\u006eId"` + `"locationId"`, `"it\u0065mId"` + `"itemId"`) → `400 invalid_request`;
- escaped unknown key, key dengan whitespace prefix/suffix, `constructor`, `prototype` → `400 validation`;
- raw JSON `"__proto__"` top-level dan nested, serta duplicate `"__proto__"` → `400` (probe memakai raw body, bukan object literal JS supaya property benar-benar terkirim);
- top-level array body → tidak ter-post (`403 forbidden` di boundary lokasi sebelum handler; effect tetap nol).

Counter `sale_documents` sebelum/sesudah batch malicious tetap `1` setelah control sale.

## 3. CLOSED — transport/body boundary

| Vector | Hasil |
|---|---|
| `Content-Type: text/plain` dengan JSON valid | `415 unsupported_media_type` |
| `application/vnd.api+json` | `415 unsupported_media_type` |
| `application/json, text/plain` | `415 unsupported_media_type` |
| missing `Content-Type` | `415 unsupported_media_type` |
| `Application/JSON` | `201` — MIME type memang case-insensitive; bukan bypass |
| chunked valid sale body | `201` |
| body >1 MiB declared | `413 request_too_large` |
| body >1 MiB chunked | `413 request_too_large` |

## 4. CLOSED — query-param-strict

Global GET wrapper menolak duplicate key setelah decoding URLSearchParams:

- `locationId=1&locationId=2` → `400`;
- `%6CocationId=1&locationId=2` → `400`;
- `locationId[]=1&locationId[]=2` → `400`;
- `ignored=1&ignored=2` pada route tanpa kontrak query → `400`.

Varian yang **tidak** membentuk duplicate key di server tetap `200` dan tidak memberi bypass duplicate-collapse:

- `locationId=1%26locationId%3D2` adalah satu value `locationId` yang malformed, bukan dua key;
- `locationId%3D2=1&locationId=2` membuat key literal `locationId=2` yang di-ignore;
- `LocationId`/`LOCATIONID` adalah key case-sensitive berbeda dan di-ignore;
- `locationId%00` adalah sibling key berbeda dan di-ignore;
- `locationId=1;locationId=2` adalah satu value malformed karena WHATWG `URLSearchParams` tidak memakai `;` sebagai separator.

Catatan threat model: endpoint masih toleran terhadap unknown/malformed sibling keys sesuai kontrak duplicate-only; jika kebijakan dimaksudkan “reject all non-canonical params”, itu perubahan kontrak baru, bukan bypass duplicate-check yang diuji di round ini.

## 5. CLOSED — sale idempotency

Sequential HTTP probes:

- replay `idempotencyKey` + payload byte-equivalent → `201`, `sale_documents` tidak bertambah;
- `idempotencyKey` sama + line/payment berbeda → `409 idempotency_conflict`;
- trailing-space dan uppercase key menghasilkan sale terpisah `201` — SQLite key adalah raw TEXT; ini semantics exact-key yang sudah menjadi desain, bukan normalization bypass.

Race probe multi-process:

- dua process dibarrier sampai keduanya siap, lalu sama-sama memanggil `postExactSaleDocument` dengan key `race-sale-key` dan payload identik pada DB file yang sama;
- kedua process exit `0` dengan result JSON identik (`movementIds`, `refId`, totals, `journalId` sama);
- DB akhir: `posting_requests=1`, `sale_documents=1`, `movements(type='sale')=1`.

Unique/PK posting request + `BEGIN IMMEDIATE` transaction berhasil menserialkan writer dan membuat loser menjadi replay, bukan duplicate.

## 6. Rate-limit surface

Limiter create attachment saat ini per-`actor.userId`, bucket seed dari `attachment_events` 60 detik terakhir lalu disimpan in-memory.

- 20 request user pertama → semuanya `201`;
- request ke-21 user pertama → `429 attachment_rate_limited`;
- request berikutnya dengan `X-Forwarded-For` + `X-Real-IP` palsu → tetap `429`, karena bucket tidak memakai client IP.

**OPEN:** user authorized kedua langsung create `201` pada target sama. Jika maksud limit adalah cap per-user, ini expected; jika maksudnya resource-abuse cap sistem/target, user-switching adalah bypass yang tereksploitasi. Verdict OPEN dicatat karena serangan executable berhasil melewati limit efektif dengan dua identitas authorized.

## 7. Regression round 13/14 tetap CLOSED

Perintah:

```sh
node --test --test-name-pattern "trigger-drop consistent forgery|byte-identical clone" tests/exact-money-production-two-cli.test.ts
```

Hasil:

```text
✔ packaged migration CLI rejects trigger-drop consistent forgery of the audit anchor and artifact manifest
✔ packaged migration CLI rejects replay of one artifact into byte-identical clone databases
tests 2 / pass 2 / fail 0
```

## 8. OPEN — F1 trust-anchor key-substitution masih reproduksibel

Probe `trust-anchor-f1.mjs` menjalankan ulang repro round 14 pada HEAD `c06090b`:

1. Fixture produksi + signing key epoch legitimate didaftarkan.
2. Evidence EM-6 genuine dimigrasikan (`0`, schema `901`) lalu evidence EM-7 genuine digenerate.
3. Dengan SQL write langsung: `UPDATE backup_key_epochs SET public_key_pem=<attacker-pem> WHERE id=<trusted-epoch>` sementara `public_key_fingerprint` tetap fingerprint owner-trusted.
4. Anchor `audit_events` di-drop-trigger/update/recreate-trigger byte-identical; `evidenceSignature` dibentuk valid dengan private key attacker tetapi `keyEpochId` dan `publicKeyFingerprint` tetap nilai trusted.
5. `payload_hash` dihitung ulang; migration CLI dijalankan dengan `--trusted-evidence-signing-key-fingerprint` yang benar.

Hasil aktual:

```json
{
  "verdict": "OPEN",
  "migrationStatus": 0,
  "schemaVersion": 902
}
```

Root cause masih di `src/db/exact-money-trust-anchor.ts`: `assertEvidenceSignature` lookup epoch via `public_key_fingerprint`, lalu verify signature terhadap `public_key_pem` dari row yang sama, tetapi tidak me-recompute fingerprint dari PEM. Fingerprint custody hanya menjadi key lookup, bukan binding kriptografis ke key material.

Minimal fix (untuk lane implementasi, bukan lane ini): `ed25519PublicKeyFingerprint(public_key_pem) === trustedFingerprint` wajib sebelum `verifyEd25519Payload`; tambahkan regression test adversarial untuk substitusi PEM + re-sign. Immutability/hash-chain `backup_key_epochs` boleh jadi defense-in-depth tambahan.

## 9. Verifikasi penuh

- `npm ci`: sukses, 27 packages, `found 0 vulnerabilities`.
- `npm run verify`: **exit 0**; typecheck + static exact-money checks + test suite.
- Test suite: `1717 pass / 0 fail`, duration `51297.0698 ms`.

## Lampiran — artefak dan SHA-256

| Artefak | SHA-256 |
|---|---|
| `%TEMP%\kasir-r15-probes\attacks.mjs` | `ae38cad2ca8c957f935d1704e6a86a6931de95f3fa7d43b01437a340caeced69` |
| `%TEMP%\kasir-r15-probes\attacks.out.json` | `c860aae0a1d32253adb08847115693e32708ddc68a7669c5451db462737508dc` |
| `%TEMP%\kasir-r15-probes\idempotency-child.mjs` | `9f95aa9f07096bd635d12e455f70a0b92b4c7c8eb5bf79cb1cda2cd5253faac1` |
| `%TEMP%\kasir-r15-probes\idempotency-race.mjs` | `d3b41ace7ee9a8528168660f5dda88a539d567df10aeb50b4979ff7f72b633a7` |
| `%TEMP%\kasir-r15-probes\idempotency-race.out.json` | `17f0ed3705b476e6c32c4dfa2306c8cc28106dfe26eb7039c1634743811a76bf` |
| `%TEMP%\kasir-r15-probes\rate-limit.mjs` | `b4d52bf8216389b89d95ba518abb43186537735c154e1e74d65857e39cf2699d` |
| `%TEMP%\kasir-r15-probes\rate-limit.out.json` | `fd8f5d4b202e941c58ebff11d9f9657c6d083b14311a6aad95756ff05d058296` |
| `%TEMP%\kasir-r15-probes\regression.out.txt` | `a4ff0f96a3fac0613c411dfa28ed73d86d88aa056af8699519c77632bfecc529` |
| `%TEMP%\kasir-r15-probes\trust-anchor-f1.mjs` | `7c8699f4863a80c87875b68b3d4c21b6d24a6445c9beb98a1dd46429e11f214c` |
| `%TEMP%\kasir-r15-probes\trust-anchor-f1.out.json` | `e186ba4e50d79b7311ee0274db3d802859627ff0cc5116fc3d40fe72fce2f28c` |
| `%TEMP%\kasir-r15-probes\npm-verify.out.txt` | `39f063100f5a5c0525662e524ca82b2cab74e09f97017170c3eb8a9d709a9a52` |
| `%TEMP%\kasir-r15-probes\npm-verify.err.txt` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |

## Lampiran — repro commands

```sh
node "$TEMP/kasir-r15-probes/attacks.mjs"
node "$TEMP/kasir-r15-probes/idempotency-race.mjs"
node "$TEMP/kasir-r15-probes/rate-limit.mjs"
node "$TEMP/kasir-r15-probes/trust-anchor-f1.mjs"
node --test --test-name-pattern "trigger-drop consistent forgery|byte-identical clone" tests/exact-money-production-two-cli.test.ts
npm run verify
```
