# Copy-Forward Amendments R3 — traceability dan residual owner gate

Tanggal: 2026-12-18
Lane: `plan-copyforward-amendments-r3`
Repo/worktree: `kasir-sendiri`, branch `x/plan-copyforward-amendments-r3`
Base/anchor terverifikasi: `141f1f6620571a999f34deb33866501c3b954c94` (`integrate/keeper`)
Sumber review: `docs/reviews/copy-forward-adversarial-r2-2026-12.md`
Design authoritative: `docs/ops/copy-forward-engine-design-2026-12.md` section 21
Lane implementation prompt: `lane-prompts/post-migration/21-copy-forward-engine.md`

## 1. Scope dan batas perubahan

Dokumen ini adalah traceability authoritative untuk amendment R3 terhadap WS-03d copy-forward execution engine. Ini **bukan** implementation authorization, bukan production GO, dan bukan pengganti owner decision.

Perubahan yang dilakukan lane ini bersifat docs-only:

1. menambahkan/menormatifkan implementation contract-pack R3 di `docs/ops/copy-forward-engine-design-2026-12.md` section 21;
2. menyinkronkan dispatch requirement di `lane-prompts/post-migration/21-copy-forward-engine.md`;
3. membuat traceability/residual owner gate ini di `docs/reviews/copy-forward-amendments-r3-2026-12.md`.

Freeze ditegakkan: tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`. `npm ci` hanya membuat `node_modules/` lokal agar verification dapat dieksekusi; manifest/lockfile tidak diubah.

## 2. Sinkronisasi boundary/federated R3

Pada base yang diverifikasi, material archive-boundary dan federated bridge yang tersedia di tree adalah dokumen R2/current mereka; tidak ditemukan file amendment R3 authoritative terpisah untuk boundary/federated yang sudah masuk anchor ini. Lane ini membaca dokumen tersebut read-only dan tidak mengeditnya.

Sinkronisasi yang dilakukan adalah consumer-contract alignment di copy-forward R3:

- `E0` dinormatifkan sebagai economic/business-effect cutoff; `P0` sebagai physical baseline-input cut; `H` sebagai final physical freeze/ingestion boundary. Alias historis `T0` tidak lagi menjadi istilah authoritative baru.
- Enum migration partition `BASELINE_EFFECT`, `EXACT_ACTIVITY_COPY`, `REFERENCE_COPY`, `ARCHIVE_ONLY`, `QUARANTINE` dipetakan eksplisit ke consumer/serving vocabulary federated (`BASELINE_ONLY`, `COPY_FORWARD_ACTIVITY`, `EXACT_NEW`, `REFERENCE_COPY`, `ARCHIVE_ONLY`, `QUARANTINED`). `COPY_FORWARD_ACTIVITY` bukan label generik untuk semua copy-forward rows.
- Canonicalization/CFRVE-1 copy-forward diamendemen sebagai profile boundary canonicalization suite (`u32be`) agar tidak membentuk encoding kedua yang tidak kompatibel.
- Signature/trust envelope copy-forward menunjuk `archive-cutoff-trust-bundle.v1`; Lane 21 tidak memilih kriptografi atau trust chain sendiri.
- Baseline contract meminta row-level membership oracle agar timing `P0` berbeda dari final highwater `H` dapat diverifikasi. Ini menjembatani gap yang diidentifikasi adversarial review terhadap derivasi baseline archive tanpa mengedit dokumen archive.

## 3. Keputusan amendment R3

Section 21 design sekarang authoritative dan menutup contract-pack minimum berikut:

| Contract | Lokasi authoritative | Status amendment |
|---|---|---|
| Unified dual-clock/enum vocabulary | design §21.1 `CF-LANG-1` | closed pada level spec |
| Baseline membership oracle | design §21.2 `CF-BMO-1` | closed pada level spec |
| Mutable matrix dan inserted-mutable form | design §21.3 `CF-MUT-1` | closed pada level spec |
| Resolver inventory generated from HEAD | design §21.4 `CF-RES-2` | closed pada level spec; implementation wajib regenerate machine inventory |
| Machine artifact schemas/envelope | design §21.5 `CF-SCHEMA-SET-1` | closed pada level spec |
| Finalization recovery rename window | design §21.6 `CF-FIN-REC-1` | closed pada level spec |
| Attachment freeze/scan protocol | design §21.7 `CF-ATT-FREEZE-1` | closed pada level spec |
| Production-shaped scale fixture | design §21.8 `CF-SCALE-PROD-1` | closed pada level spec |
| Schema normalization/index metadata/migration matrix | design §21.9 `CF-SCHEMA-NORM-1` | closed pada level spec |

“Closed pada level spec” berarti finding yang meminta contract amendment telah diberi contract executable/normative. Ini **tidak** berarti implementation sudah ada, tests sudah lulus, artifact produksi sudah tersedia, atau owner gate sudah dibuka.

## 4. Traceability fatal findings CF-F1..CF-F8

| Finding | Verdict R2 | R3 disposition | Evidence amendment |
|---|---|---|---|
| CF-F1 selective mutable rows missed by reconcile forms | partial | **closed spec / implementation pending** | §21.3 menambah form `inserted_mutable_selected_delta`, column-level mutable/immutable matrix, drawer variance lifecycle, immutable-field drift fail-closed, transition validation, dan fixture transition matrix. |
| CF-F2 selective-table omissions/selection semantics | partial | **closed spec / implementation pending** | §21.3/§21.5 mewajibkan matrix machine-readable dengan closed predicate AST dan schema; §21.4 mengganti resolver prose dengan inventory generated from HEAD. |
| CF-F3 ingestion vs business-time boundary | partial | **closed spec / implementation pending** | §21.1 mendefinisikan `E0/P0/H` dan alias `T0`; §21.2 menambah row-level oracle sehingga late-backdated tidak lagi hanya digest heuristic. Exact-`E0` inclusive economic boundary tetap eksplisit. |
| CF-F4 downstream partition representation/consumer contract | partial | **closed spec / implementation pending** | §21.1 memberi enum mapping consumer; §21.5 menormatifkan artifact schemas dan signature envelope. Implementasi EM6/EM7/bridge tetap downstream hard gate, bukan completion Lane 21 sendirian. |
| CF-F5 baseline equations insufficient/ambiguous | unresolved | **closed spec / implementation pending** | §21.2 menormatifkan physical baseline-input cut `P0`, oracle rows per source row/grain, disposition `INCLUDED_IN_BASELINE`, `PRESENT_AT_P0_NO_BASELINE_EFFECT`, `LATE_BACKDATED_ECONOMIC`, `POST_E0`, dan nil key canonicalization. Effect algebra tetap harus executable dalam implementation. |
| CF-F6 highwater/idempotency uniqueness and ownership | resolved R2 | **tetap closed** | R3 tidak membuka ulang ownership; artifact schema highwater/idempotency handoff diperkuat di §21.5. Runtime enforcement tetap owner/downstream gate. |
| CF-F7 finalization atomicity/crash matrix | partial | **closed spec / implementation pending** | §21.6 menambah ordered publish protocol, journal hash-chain, `verify/adopt existing final manifest`, temp retry unique-name, corruption fail-closed, dan crash matrix yang mencakup rename-vs-journal-fsync window. |
| CF-F8 attachment byte availability/security | partial | **closed spec / implementation pending** | §21.7 menambah freeze write posture, scan A/B delta, retry/stop policy, canonical object id rules, orphan/missing/quarantine treatment, dan `ArchiveAttachmentAccess.v1` service contract. Owner access strategy tetap residual gate. |

## 5. Traceability 12 required amendments dari review R2

| Required amendment R2 | Verdict R2 | R3 disposition | Lokasi/status |
|---|---|---|---|
| 1. Mutable selective reconcile spec | partial | **closed spec / implementation pending** | §21.3 `CF-MUT-1`; Lane prompt implementation order dan acceptance diperbarui untuk inserted mutable row, immutable-field drift, transition matrix, dan drawer variance. |
| 2. Per-table canonical selection matrix | partial | **closed spec / implementation pending** | §21.5 mensyaratkan `copyforward-selection-matrix.v1` machine schema; Lane prompt mewajibkan closed predicate AST, enum version, resolver refs, dan fixture ids. |
| 3. Boundary canonicalization spec | partial | **closed spec / implementation pending** | §21.1 `CF-LANG-1`; exact timestamp matrix Lane prompt kini memakai `E0/P0/H` dan exact-`E0` inclusive hot. |
| 4. Signed row-partition manifest + downstream consumer contract | partial | **closed spec / implementation pending** | §21.1 enum mapping; §21.5 artifact envelope/schema. Consumer implementation tetap downstream gate. |
| 5. Baseline artifact schema/equations | unresolved | **closed spec / implementation pending** | §21.2 `CF-BMO-1`; manifest + rows JSONL oracle adalah hard input. Digest-only membership dinyatakan tidak cukup. |
| 6. Executable highwater/id enforcement plan | resolved | **tetap closed** | R3 hanya memperkuat machine typing/envelope di §21.5; enforcement runtime tetap di luar Lane 21 completion. |
| 7. Finalization state machine/crash matrix | partial | **closed spec / implementation pending** | §21.6 `CF-FIN-REC-1`; Lane prompt mengganti referensi ke recovery contract R3. |
| 8. Attachment snapshot/resolver/security spec | partial | **closed spec / implementation pending** | §21.7 `CF-ATT-FREEZE-1`; Lane prompt meminta zero-window proof/scan delta dan archive access contract. |
| 9. Canonical database value encoding | partial | **closed spec / implementation pending** | §21.5 mendefinisikan typed-value tuple/profile boundary, byte-exact TEXT/BLOB access, metadata descriptor digest, dan kompatibilitas canonicalization. |
| 10. Memory/disk complexity and measurement model | resolved | **tetap closed / scale-quality strengthened** | §21.8 menambah production-shaped fixture minima, environmental failure fields, RSS/heap/external/arrayBuffers/cursor/temp-store/WAL/evidence/attachment peaks. |
| 11. Schema inventory/migration-load proof | partial | **closed spec / implementation pending** | §21.9 `CF-SCHEMA-NORM-1`; exact SQL digest plus structured descriptors, `index_xinfo`, generated/hidden columns, migration-load fixture matrix, golden vectors. |
| 12. Lane prompt dependency rewrite | resolved | **tetap closed / R3 synchronized** | Lane prompt tetap non-circular dan kini menunjuk section 21 R3 sebagai implementation contract-pack authoritative. |

## 6. Traceability serangan baru R2-A..R2-I

| Serangan R2 | R3 disposition | Evidence amendment |
|---|---|---|
| R2-A vocabulary/enum interop hole | **closed spec** | §21.1: `E0/P0/H` glossary, migration partition enum, consumer serving enum, dan mapping table eksplisit. |
| R2-B late-backdated exactly-once not executable | **closed spec** | §21.2: row-level baseline membership oracle + canonical key + disposition; implementation must fail-closed when oracle absent. |
| R2-C resolver semantics incomplete | **closed spec** | §21.4: inventory generated from HEAD untuk audit/fraud/attachment/posting object types, non-entity events, null ids, unknown policy, numeric-vs-TEXT normalization. |
| R2-D mutable reconcile algebra incomplete | **closed spec** | §21.3: inserted-mutable form, immutable/mutable columns, transitions, closure/lifecycle tables. |
| R2-E artifact contracts prose/divergent | **closed spec** | §21.5: machine schema inventory, canonical JSON, digest/signature envelope, compatibility rules. |
| R2-F finalization rename/journal ordering window | **closed spec** | §21.6: ordered publication dan recovery reconciliation by existing final manifest plus journal hash-chain. |
| R2-G attachment snapshot boundary absent | **closed spec** | §21.7: write-freeze posture, scan A/B, delta policy, canonical object IDs, archive access contract. |
| R2-H residual test-shape scale gap | **closed spec** | §21.8: production-shaped fixture dimensions, adverse closure/lineage/churn/attachment/audit distributions, measurement/failure fields. |
| R2-I schema normalizer undefined | **closed spec** | §21.9: `CF-SCHEMA-NORM-1`, exact-SQL digest + structured descriptor, `index_xinfo`, migration-load matrix, golden vectors. |

## 7. Yang sengaja tidak ditutup oleh docs amendment ini

Amendment R3 tidak mengklaim hal-hal berikut:

1. implementasi engine sudah ada atau lulus test;
2. artifact production nyata (`baseline-artifact.v1`, boundary manifest, signed oracle, attachment inventory) sudah ada;
3. consumer EM6/EM7/federated bridge sudah boundary-aware;
4. runtime first-write highwater enforcement sudah dibuktikan;
5. production rehearsal WS-04 sudah dilakukan;
6. owner decision untuk migration/cutover sudah diberikan.

Semua item itu tetap implementation/downstream/production gates. Jika input artifact atau owner decision belum ada pada saat Lane 21 dieksekusi, engine wajib fail-closed pada production-shaped seal dan hanya boleh diuji dengan signed synthetic fixtures.

## 8. Residual owner gate exact

Dua belas keputusan berikut tetap milik owner dan tidak boleh diputuskan agent atau implementation lane. Ini adalah residual gate setelah amendment R3; amendment hanya membuat kontrak/opsi/artifact dependency lebih eksplisit.

| # | Owner decision exact | Artifact/evidence yang harus tersedia sebelum implementasi production-shaped seal | Status setelah R3 |
|---:|---|---|---|
| 1 | Apakah active auth sessions tetap tidak copy atau ada exception tertentu. Default desain: tidak copy/force re-auth. | Signed owner decision + selection fixture yang menyatakan `auth_sessions`/`pairing_codes` disposition; negative test untuk silent copy. | **OPEN — owner** |
| 2 | Apakah backup key epochs/config reuse atau rotate total pasca-cutover. | Owner decision + backup/config handling matrix + evidence retention/rotation expectation. | **OPEN — owner** |
| 3 | Root artifact production dan path panjang yang owner-approved. | Approved root/path ceiling; preflight report path lengths, filesystem type, symlink/hardlink capabilities, case/unicode behavior. | **OPEN — owner** |
| 4 | Retention/encryption/destruction policy untuk copy produksi. | Data-protection decision, retention window, encryption-at-rest/key custody, secure destruction procedure dan evidence format. | **OPEN — owner** |
| 5 | Budget freeze/closeout dan margin waktu berdasarkan rehearsal aktual. | Rehearsal timing/memory/disk/WAL measurements dan owner-approved freeze window plus margin. | **OPEN — owner** |
| 6 | Remediation runtime untuk global idempotency registry dan rowid/highwater allocator bila existing runtime service tidak cukup. | Runtime ownership decision, allocator/registry implementation plan, first-write no-reuse proof requirement, downstream owner signoff. | **OPEN — owner** |
| 7 | Returnable-sale strategy: federated operational resolver, signed evidence capsule, copy closure dengan threshold, atau max-return-age policy. | Explicit strategy choice, threshold/max age if relevant, resolver/capsule contract owner, hard-stop budget evidence, fixture expectation. | **OPEN — owner** |
| 8 | Active-opname precondition: close/cancel, per-session baseline, atau delta copy. | Chosen policy per active session class; owner-approved evidence of stock-opname continuity and reconciliation behavior. | **OPEN — owner** |
| 9 | Stale/open cash session disposition dan apakah per-session signed baseline pernah diizinkan. | Policy for stale/open sessions, signed baseline permission boundary if any, reconciliation evidence requirements. | **OPEN — owner** |
| 10 | Final fraud scan coverage versus unscanned-archive-tail quarantine acceptance. | Final scan coverage evidence or explicit owner acceptance for quarantined unscanned tail plus quarantine manifest semantics. | **OPEN — owner** |
| 11 | Closure-inflation GO/RENEGOTIATE/FALLBACK/NO-GO thresholds dan freeze-time budget. | Production-shaped closure inflation measurements, threshold table signed by owner, fallback behavior authorization. | **OPEN — owner** |
| 12 | Future/postdated business-date entity policy dan archive-object attachment access strategy. | Policy for postdated/malformed business time classes plus approved `ArchiveAttachmentAccess.v1` operational owner/access mode. | **OPEN — owner** |

Tambahan precondition non-substitusi: Patrick tetap harus membuka implementation freeze WS-03d dan menyatakan sequencing terhadap WS-01, WS-02/Lane 18, WS-03b/c atau Lane 19, WS-03e, WS-04, dan WS-05. Ini precondition dispatch, bukan salah satu dari dua belas domain decisions di atas.

## 9. Lane prompt synchronization checklist

`lane-prompts/post-migration/21-copy-forward-engine.md` telah disinkronkan untuk:

1. menunjuk section 21 R3 sebagai implementation contract-pack authoritative;
2. membaca review traceability ini;
3. memakai vocabulary `E0/P0/H` dan exact-`E0` inclusive hot;
4. memakai resolver contract `CF-RES-2`, bukan prose `CF-RESOLVER-1` lama;
5. memakai finalization recovery R3, bukan referensi state machine R2 yang belum menutup rename window;
6. mewajibkan artifact machine-readable: selection matrix, membership oracle rows/manifest, partition manifest/complement, mutable matrix, resolver inventory, key/highwater handoff, finalization journal, attachment inventory/copy manifest, scale fixture report, schema signature artifact;
7. menjaga non-circular dependency contract: downstream EM6/federated/runtime first-write proof bukan completion criterion tunggal Lane 21, tetapi input contract dan hard gate harus eksplisit;
8. mempertahankan fail-closed behavior bila owner decisions/input artifacts belum ada.

## 10. Verification lane amendment ini

Perintah dan hasil aktual pada worktree ini:

```text
npm ci
exit 0
8 packages are looking for funding
found 0 vulnerabilities

npm run verify
exit 0
tests 1941
pass 1941
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 55228.4623
```

Catatan verification: `npm run verify` awal gagal sebelum dependency install karena `node_modules` tidak ada dan `tsc` tidak tersedia (`'tsc' is not recognized as an internal or external command`). Setelah `npm ci` lockfile-respecting, `npm run verify` hijau. Karena perubahan lane ini docs-only, verification hijau membuktikan baseline repo tetap sehat; ia bukan verification implementasi copy-forward engine.

## 11. Final disposition

Amendment R3 menutup semua required contract amendments pada level dokumen/spesifikasi. Lane 21 implementation dapat didispatch secara teknis terhadap synthetic signed fixtures setelah precondition implementasi dibuka, tetapi **production seal/cutover tetap blocked** oleh owner gates di section 8, artifact production nyata, downstream consumer implementation, dan WS-04 rehearsal.

Tidak ada klaim production readiness. Tidak ada klaim owner GO. Tidak ada push.
