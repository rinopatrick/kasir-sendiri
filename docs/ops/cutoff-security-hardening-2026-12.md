# Cutoff security hardening — closure design adversarial round 21

Tanggal: 2026-12  
Lane: `plan-archive-cutoff-security-hardening`  
Status: **design closure siap-implementasi; belum implementation**

Sumber: `docs/reviews/adversarial-round21-2026-12.md`; desain induk `docs/ops/archive-cutoff-migration-design-2026-12.md`; cutoff authoritative `docs/ops/cutoff-window-analysis-2026-12.md`.

**Verdict:** archive-cutoff tetap NO-GO sampai kontrol P0 di bawah executable. Archive-cutoff tetap satu-satunya arah viable karena monolithic EM6 terbukti gagal pada skala produksi, tetapi desain lama belum aman.

## Prinsip mengikat

1. Satu frozen snapshot, satu partition oracle; baseline dan exact-copy tidak boleh memakai snapshot/predicate berbeda.
2. Ingestion identity/highwater adalah membership proof; `created_at` host hanya classification input.
3. Setiap row fact tepat satu partition: exact activity, baseline effect, reference copy, archive-only detail, atau quarantine.
4. Baseline adalah genesis state, bukan activity row.
5. Archive read-only harus ditegakkan kode dan byte evidence, bukan prosedur operator.
6. Signature adalah seal atas evidence yang sudah independently recomputed, bukan pengganti validasi.
7. Crossing report fail-closed bila projection/manifest/reconciliation belum lengkap.
8. Cutoff awal authoritative adalah **14 hari kalender**; opsi 6/13/24 bulan deprecated.

## R21-01 — canonical partition function v1

Definisikan frozen snapshot `S` berisi `T0` UTC inclusive-exact, interpretasi business-date Asia/Jakarta, freeze instant, archive byte/semantic digest, schema/app/selection versions, dan per-table final ingestion highwater `H_T`. Universe setiap table adalah rows dengan ingestion key `<=H_T`.

Classifier deterministic pada snapshot yang sama:

```text
REJECT_QUARANTINED   malformed timestamp / critical conversion impossible
REFERENCE_COPY       row lama hanya untuk referential/evidence closure, bukan activity
EXACT_ACTIVITY_COPY  canonical_business_time >= T0 dan eligible hot/copy-forward
BASELINE_EFFECT      canonical_business_time < T0 dan mempengaruhi opening state
ARCHIVE_ONLY_DETAIL  historis, tidak live-referenced, tidak masuk opening state
```

Online pre-copy hanya staging optimization. Final closeout wajib recompute classifier pada final frozen snapshot; tidak boleh baseline timestamp + delta rowid atau kombinasi predicate lain. Invariants executable: disjointness, completeness, no double representation, conservation totals qty/debit/credit/value, deterministic ordering/hash, snapshot pinning, dan zero unresolved quarantine untuk GO.

Backdating/postdating tidak dapat “ditahu” sebagai waktu sebenarnya bila host clock berbohong, tetapi tidak boleh menghasilkan double-count/gap. Final recomputation membuat row backdated tetap exactly-once; ingestion highwater/row digest mencegah penyisipan setelah seal; anomaly scan melaporkan timestamp invalid, future-dated, ordering inversion, dan cluster sekitar freeze. Migration input hardening harus menambah validasi ISO/range/plausibility untuk writes baru; legacy malformed rows fail/quarantine, tidak diperbaiki diam-diam.

Fixture wajib mengulang oracle R21: purchase `+10`, sale `-4` ingestion baru tetapi backdated, sale `-2` valid post-cutoff; final qty oracle `4`. Implementation harus menolak regresi menjadi hasil double-count `0` atau gap `8`, serta menguji exact-`T0`, postdated, `not-a-date`, `1970`, `9999`, dan reference-closure rows.

## R21-02 — fully-evidenced opening baseline

Baseline moving average tidak dapat economically-inert karena menentukan valuation/COGS masa depan. Closure yang benar adalah fully-evidenced baseline plus forensic/economic gate.

Untuk tiap `(item,location)` baseline menyimpan qty exact, costed quantity/cost sum yang cukup melanjutkan moving average, algorithm version, source movement aggregate digest/count/highwater, per-location conservation linkage, exception status, dan canonical hash. Accounting/clearing baseline menyimpan opening account balances, unresolved clearing lots, customer receivable open positions, source digest, dan algorithm version.

Sebelum signing, engine menghasilkan deterministic exception report untuk: positive/negative adjustment pairs dalam `N` hari sebelum freeze; qty-zero value-delta; revaluation spikes/drops; over-costed dan under-costed simetris; impossible/negative denominator; per-location conservation mismatch; manual/high-permission adjustments dalam freeze window; dan cost state non-zero setelah depleted-to-zero. Critical exception harus mempunyai resolution `accepted-explained`, `corrected-before-freeze`, atau `excluded-by-domain-rule` dengan actor/owner witness.

Owner approval dipisah: technical hash approval dan economic baseline approval. Manifest verify gagal bila salah satu hilang. Fixture R21 wajib membuktikan dua adjustment legitimate yang menaikkan valuation 60.000 pada qty sama tetap reconcile secara hash tetapi menandai exception dan menolak signing sampai economic approval eksplisit.

## R21-03 — federated exact reporting bridge

Arsitektur: sealed archive read-only → deterministic archive exact projection builder → versioned projection artifact+manifest → boundary-aware federated report router bersama exact operational DB.

Router menormalisasi `(reportType, grain, fromUtc, toUtc, asOfUtc?, filters, formatVersion)` dan mengklasifikasi `ARCHIVE_ONLY`, `EXACT_ONLY`, atau `CROSSING`. Crossing wajib dua leg deterministic; aggregate hanya exact minor/scaled units; detail rows membawa `sourceBoundary: archive|exact`, artifact id, row identity, conversion version. Tidak ada raw SQL union legacy REAL dengan exact minor units.

Baseline tidak pernah activity row. Running balance yang mulai sebelum `T0` memakai archive opening at `from`, archive activity `[from,T0)`, dan exact activity `[T0,to]`; exact opening baseline tidak ditambah lagi. As-of `>=T0` memakai exact baseline + exact activity; as-of `<T0` archive authoritative.

Crossing export menyertakan cutoff, timezone interpretation, boundary/projection/exact artifact hashes, conversion/report versions, row count/hash per leg, reconciliation totals. Projection missing/corrupt/incomplete atau manifest mismatch menghasilkan machine-readable fail-closed, bukan silent truncation.

Acceptance oracle: fixture multi-tahun; crossing GL, inventory valuation/stock card/detail, dan export reconcile exact ke full-conversion oracle; pre/post-only benar; baseline tidak double-count; provenance terlihat; negative projection tests fail-closed.

## R21-04 — archive read-only enforcement

Seal procedure: checkpoint/backup konsisten dan close sebelum seal; pastikan tidak ada `-wal`/`-shm` pending; hash canonical DB copy, semantic snapshot, row digest, size, schema/app identity, seal actor/witness; lalu sign. Setelah hash/signature tidak ada byte mutation.

Implementasi wajib menyediakan dedicated `openArchiveReadOnly` yang membuka SQLite `readOnly:true`, tidak memakai `openDurableKasirDatabase`, tidak menjalankan write pragmas/migration/checkpoint/repair, dan tidak membuat process-lock sidecar di archive directory. Reporting/projection membaca verified copy-on-read bila memungkinkan; sealed original bukan working file. Hash-before/hash-after setiap session; mismatch fail-closed. OS read-only permission hanya defense-in-depth.

Acceptance: logical write ditolak; open/read/close zero byte mutation; tidak ada sidecar baru; satu byte corrupt menyebabkan verification fail sebelum query; restore/read drill PASS.

## R21-05 — canonical signed boundary manifest v1

Manifest tidak boleh berisi boolean self-assertion seperti `baselineEquationReconciles:true`. Ia harus memuat measurements, equations, digests, artifact roles, dan provenance yang direcompute verifier.

Field critical minimum: schema version; environment `production|rehearsal|fixture`; installation identity; execution window; actor/owner approver; git/app/schema/conversion/report/selection/baseline algorithm versions; exact `T0` UTC + business timezone interpretation; canonical selection predicate; ingestion key definition dan low/final highwater; per-table row counts/digests; archive/exact/projection artifact content ids; baseline input/output/exception/resolution digests; technical dan economic approval ids; validation/oracle artifact digests; trusted Ed25519 fingerprint/key epoch/witness transcript id; owner decision reference; rollback/quarantine policy.

Path lokal hanya diagnostic. Artifact identity content-addressed dan role-labelled (`archive`, `exact-target`, `projection`, `validation`, `approval`); basename tidak authoritative.

Pipeline verifier: parse schema → reject missing critical/unknown version → validate environment/roles → recompute content digests → recompute partition/count/hash/baseline equations independently → validate approvals/witness/key custody → validate projection completeness → baru verify Ed25519 canonical bytes. Signing dilakukan hanya setelah validation pass. Tests wajib: valid pass; byte tamper fail; false semantic claim fail; missing critical fail; wrong environment/role fail; basename collision insufficient; wrong/unwitnessed fingerprint fail.

## R21-06 — cutoff governance reconciliation

Final recommendation: **14 hari kalender** dihitung mundur dari exact UTC `T0`, plus state/reference closure penuh. **30 hari** hanya ceiling alternatif maksimum jika measurement production dan rehearsal pasca-EM6 membuktikan volume aman. **6/13/24 bulan deprecated** sebagai cutoff migration options. 13 bulan tetap requirement reporting federated/perbandingan tahunan, bukan hot migration volume.

Alasan: 13 bulan ±313–316 ribu sale documents pada average disclosed, di atas deterministic failure 100k/250k; high envelope ±1,58 juta, jauh di atas fatal 500k. Empat belas hari bukan magic safe number, tetapi meminimalkan volume sementara federation memang wajib untuk data 10 tahun. Jika owner menolak 14 hari, amendment eksplisit dengan measurement dan rehearsal proof diperlukan; default tetap NO-GO.

## Sequencing dan GO gate

Urutan implementation: canonical partition oracle → archive read-only substrate → baseline forensic gate → federated bridge oracle → canonical manifest/signing verifier → owner/runbook alignment.

Archive-cutoff production GO hanya bila semua fixture/negative tests pass, bridge reconcile ke full-conversion oracle, read-only drill zero byte mutation, baseline exception workflow berjalan, independent verifier menolak false/missing/wrong-context manifest, owner-facing docs konsisten pada 14 hari, dan `npm run verify` PASS pada HEAD implementation.
