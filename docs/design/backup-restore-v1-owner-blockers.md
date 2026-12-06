# Backup/restore V1 owner blockers and fail-closed seams

Status: implementation evidence for owner review, not production readiness.

## Implemented conservative posture

- Snapshot, manifest, copy, verification, drill, restore-incarnation, and continuity-marker primitives are local-only.
- Backup bytes are plaintext SQLite working copies only because encryption/key custody is undecided. They must remain in owner-protected local storage; portable/offsite plaintext use is not approved by this slice.
- Production restore/activation is not implemented. Activation continuity release is hard-blocked because non-mutating/no-seed startup control does not exist.
- Restore preparation requires installation match, current hash/byte match, a passing non-production restore-file drill, and either verified/risk-accepted authenticity or an explicit owner-written incident risk acceptance. A prior authenticity failure cannot be overridden.
- Network paths are refused for backup artifacts and drill scratch copies.

## Exact owner blockers

1. **Final G1 RPO tiering exact:** tier copy lokal/USB/offsite, maximum replication lag, dan staleness alert belum diputuskan. Tradeoff: tier ketat menurunkan data loss tetapi menambah media, waktu operator, dan false-positive alert.
2. **Final G2 production media floor exact:** rotasi dua USB, offline/write-protected/versioned copy, NAS/PC kedua, atau offsite encrypted belum diputuskan. Tradeoff: media lebih banyak meningkatkan survivability tetapi menambah prosedur dan risiko plaintext bila custody lemah.
3. **Final G4 unattended key architecture:** envelope/asymmetric encryption, OS-protected service key, rotasi, loss/compromise handling belum diputuskan. Tradeoff: unattended service memudahkan backup rutin; key di host dapat dicuri bersama artifact, sedangkan key owner-only membuat automation bergantung interaksi manusia.
4. **Final G5 exact capability matrix:** nama permission, service identity, manual create/list/verify/drill/copy/export/hold/restore, approval requirements, dan remote boundary belum final. Implementasi memakai `backup.create/read/verify/copy/drill/restore` owner-only sebagai skeleton konservatif; admin tidak mendapatkan default.
5. **Final G6 security-state detail:** reapply/preserve login throttle/lockout, ambiguous enrollment/approval state, credential rotation comparator, dan device trust evidence belum final. Tradeoff fail-closed: re-enroll/rotate lebih aman tetapi operasional toko berhenti lebih lama.
6. **Final G8 continuity mode exact:** scope continuity/continuity export lane, transaksi yang dilarang/queued, evidence release, dan kriteria keluar belum diputuskan. Implementasi hanya memakai `fail_closed` dan tidak menyediakan activation.
7. **Final G13 artifact scope dan first trusted device:** artefak non-SQLite, attachment masa depan, overlay/device secret reproduction, canonical recovery contract, witness/procedure first trusted device belum diputuskan. Secret tidak dibackup plaintext; reprovisioning tetap wajib.
8. **Final G16 durability/journal/sidecar lifecycle:** journal mode, `synchronous`, checkpoint behavior, process lock, power-loss/shutdown contract, performance/media wear belum diputuskan atau diuji pada packaging target. Implementasi memakai SQLite serialization dan tidak mengklaim crash/power-loss durability.
9. **Final G18 authenticity/provenance/chain-of-custody:** HMAC/signature key terpisah, trusted registry/catalog, write-protected evidence, owner-written exception, dan custody manifest/verification log belum diputuskan. Hash plaintext hanya mendeteksi accidental corruption/tamper sederhana, bukan malicious restore dengan kontrol metadata.
10. **Pertanyaan non-gate:** retention/archive read-only Ketoko setelah cutover dan exact attachment policy masa depan belum dijawab.

## Evidence from this slice

- Negative tests cover byte tamper, manifest metadata tamper, installation mismatch, schema/app incompatibility, network paths, missing drill evidence, and failed authenticity.
- Passing tests do not prove production readiness: durability, encryption, authenticity, first trusted device, startup quarantine, retention rotation, scheduler, and operational UI/API are outside this slice.
