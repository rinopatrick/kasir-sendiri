Implementasikan fix untuk HIGH gaps round 11 — baca docs/reviews/adversarial-review-round11-2026-12.md section 1 item 2/4 + detail probe. Repo kasir-sendiri, base origin/main 168ebd3. Baca AGENTS.md, lifecycle TDD: repro test gagal dulu, implementasi, verify.

Masalah inti — circular/self-referential validation: migration actor dibaca dari artifact itu sendiri, window dibaca dari artifact itu sendiri, tidak ada trusted anchor. Terbukti pass: artifact rebound ke owner lain, acceptedBy='not-an-owner', window diganti konsisten, dan di EM-6 bahkan ownerAccepted=false/remainingWriterCount=99/idleObservationSeconds=0/reverseSqlRollback=true/singleWriter=false semuanya pass mencapai 901.

Yang harus dicapai — dua bagian:

BAGIAN 1 — trust anchor: evidence validation harus membandingkan artifact terhadap anchor independen, bukan isi artifact sendiri. Desain yang benar secara domain untuk single-store SQLite app — pertimbangkan: owner registry/installation identity yang sudah ada di database SEBELUM migration (bukan artifact-supplied) sebagai anchor; migration actor harus owner aktif yang terdaftar di db, window harus konsisten dengan record yang dibuat operator di db saat memulai maintenance window (operator-recorded window anchor), bukan claim artifact. Bila authentic anti-forgery terhadap host attacker memang di luar threat model, dokumentasikan eksplisit batas itu — tapi circular validation tetap harus diperbaiki karena ia bahkan tidak menangkap misuse/accidental forgery.
BAGIAN 2 — EM-6 parity: EM-6 destructive DDL harus menjalankan canonical semantic validation atas artifact evidence yang dikonsumsi, setara EM-7+ — ownerAccepted=true wajib, remainingWriterCount=0, idleObservationSeconds memenuhi minimum, reverseSqlRollback=false, singleWriter=true.

Negative tests: repro persis reviewer round 11 semuanya fail-closed. Positive: chain end-to-end legitimate (seperti probe reviewer item 1) tetap pass.
npm run verify hijau penuh (baseline 1579/1579). Commit deliverables — thread tanpa commits dianggap gagal.
