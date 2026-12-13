# 0020 — Exact-money serial lock owner/window identity

Status: accepted sebagai implementation-boundary decision untuk fix RB-01, 2026-12-13.
Authority: menafsirkan D7 pada `docs/decisions/0017-exact-money-migration-execution-owner-decisions.md`; tidak membuka ulang decision owner dan tidak melemahkan maintenance-window/single-writer posture.

## Context

D7 mensyaratkan explicit owner-triggered maintenance window, semua writer lain berhenti, satu writer process, dan two-process writer rehearsal. Implementasi produksi memakai dua invocation yang memang berbeda peran:

1. `exact-money-operator-entrypoint.ts` mengobservasi quiet window, membuat backup/restore evidence, dan menyegel artifact;
2. `exact-money-production-migration.ts` kemudian mengeksekusi DDL mutation sebagai migration writer.

Pada HEAD sebelum fix, canonical validator membandingkan `serial_integration_lock.body.lockOwnerProcess` dengan process literal migration executor. Karena evidence CLI menulis `exact-money-operator-cli` sedangkan migration CLI berjalan sebagai `exact-money-production-migration-cli`, artifact genuine selalu ditolak. Sebaliknya artifact yang dimarkah migration CLI dapat pass walaupun tidak dapat dihasilkan oleh evidence CLI produksi. Ini circular dependency RB-01 dan juga menunjukkan bahwa string process bukan ownership identity yang benar.

## Decision

Identity pemilik serial integration lock adalah **owner actor + installation identity + execution window**:

- `body.migrationActor` harus sama dengan actor migration yang divalidasi sebagai active owner dengan session aktif pada device aktif;
- artifact sudah wajib installation/schema/app/backup-bound dan execution-window exact; serial lock tetap wajib `windowId` dan `lockId` yang sama dengan maintenance attestation;
- `body.lockOwnerProcess` bukan ownership boundary. Field itu adalah metadata provenance yang menyatakan process yang mengakuisisi evidence lock;
- packaged production migration gate mewajibkan metadata akuisisi tersebut persis `exact-money-operator-cli`, sehingga artifact yang dimarkah `exact-money-production-migration-cli` atau process lain ditolak pada boundary produksi;
- migration executor tetap mencatat process aktual `exact-money-production-migration-cli` pada report evidence.

Single-writer protection tetap berarti satu SQLite writer pada epoch mutasi dan evidence quiet-window/rehearsal yang fail-closed; ia tidak berarti evidence generation dan migration execution harus merupakan process literal yang sama. `BEGIN IMMEDIATE` pada migration implementation tetap menjadi write-exclusion boundary, dan dua migration CLI bersamaan harus terserialisasi menjadi tepat satu winner.

## Alternatives considered

### Menandai evidence CLI sebagai `exact-money-production-migration-cli`

Ditolak. Itu membuat artifact berbohong tentang process yang benar-benar mengakuisisi evidence dan mengaburkan audit trail.

### Menyatukan evidence generation dan migration execution dalam satu CLI invocation

Ditolak untuk fix ini. Peran evidence-sealing dan DDL execution sengaja terpisah agar artifact/backup/restore boundary diverifikasi sebelum mutation. Penggabungan adalah redesign operasional yang lebih besar dan tidak diperlukan untuk menutup RB-01.

### Mempertahankan equality process literal

Ditolak. Equality tersebut membuat production flow mustahil tanpa forgery/wrapper dan tidak menambah proteksi nyata: process string artifact adalah attestasi file, bukan signature. Proteksi nyata tetap owner/session/device, installation/window/backup binding, provenance gate, immutable report chain, dan database write exclusion.

### Menghapus pemeriksaan process sama sekali

Ditolak. Walaupun bukan ownership, process akuisisi adalah provenance operasional yang berguna dan packaged production lane harus menolak artifact yang mengaku diakuisisi oleh migration executor atau process lain.

## Consequences

- Artifact genuine dari evidence CLI produksi dapat dikonsumsi oleh migration CLI produksi sebagai dua invocation dari owner yang sama dalam installation/window yang sama.
- Artifact cross-owner, cross-installation, wrong-window, wrong backup/schema/app, atau artifact yang mengaku diakuisisi process selain evidence CLI produksi tetap fail-closed.
- Process string tidak boleh lagi diajarkan sebagai ownership identity di runbook. Operator tidak boleh mengedit artifact; evidence harus digenerate ulang melalui lane sah.
- Artifacts bersifat window-bound dan tidak reusable; perubahan format/semantics artifact tidak perlu backward-compatible melintasi implementation upgrade karena evidence harus digenerate fresh pada maintenance window yang sama.
