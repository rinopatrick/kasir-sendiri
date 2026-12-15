Kamu lane fix/em-evidence-trigger-hardening untuk repo kasir-sendiri, base origin/main. Baca AGENTS.md, TDD (test gagal dulu), npm run verify hijau, commit bertahap. Jangan tanya owner.

DUA TUGAS exact-money, satu domain:

1. TRIGGER-DROP FORGERY (dari adversarial round13): clone replay dan trigger-drop consistent forgery masih exit 0 — evidence lane hanya tamper-evident dalam one-host trust domain. r11-replay-single-use-r3 baru saja merged dan menutup replay-clone. Investigasi apakah trigger-drop consistent forgery (attacker drops audit triggers lalu forge artifact konsisten) dapat ditolak secara teknis: misalnya anchor chain yang mencatat keberadaan trigger, continuity requirement, atau marker yang tidak bisa di-forward. Bila terbukti tidak bisa dipertahankan teknis dalam one-host domain, dokumentasikan boundary PERSIS di docs/decisions/ + pastikan runbook compensating controls akurat — tapi coba dulu fix teknisnya dengan serius.

2. FLAKY TEST HARDENING: tests/exact-money-em7-migration.test.ts "denies a real concurrent database writer" flake di full suite (pass isolated) — timing-sensitive 6.5s. Perkeras: retry/backoff/timing budget yang robust untuk CI parallelism TANPA melemahkan assertion semantics-nya.

SCOPE FILE: src/db/exact-money-* evidence/validation + tests exact-money. JANGAN sentuh: UI, fraud, piutang, server boot.

REQUIREMENT: negative probe replay/forgery harus ditolak fail-closed; positive chain probe (tests/exact-money-positive-chain-probe.test.ts) tetap hijau.