Kamu lane docs/runbook-final-v5 untuk repo kasir-sendiri, base origin/main 0102aad. READ-ONLY terhadap kode produksi. Baca AGENTS.md. Commit di branch lane. Jangan tanya owner.

TUGAS: regenerate exact-money production migration operator runbook di HEAD final. Temuan docs-drift-audit (docs/reviews/docs-drift-audit-2026-12.md): runbook sekarang gate status "GO bersyarat" tidak konsisten dengan round-12 NO-GO, dan implementation surface HEAD sudah berubah dari target 96a9c52 — validity rule runbook sendiri tidak pass.

FAKTA BARU: positive-chain-proof-2026-12.md PASS — chain produksi terbukti end-to-end. Runbook harus mencerminkan state evidence terkini.

REQUIREMENT:
1. Verifikasi setiap command/file/gate reference terhadap kode di HEAD — tidak ada referensi basi.
2. Gate status section akurat: cantumkan positive-chain PASS, status adversarial terbaru, dan syarat tersisa yang murni owner/fisik (maintenance window, USB rotation, hardware drill).
3. Executable oleh operator non-developer: langkah copy-paste exact, expected output, abort conditions.
4. Section "validity rule": runbook hanya valid untuk commit range tertentu — nyatakan eksplisit.
OUTPUT: update docs/runbooks/exact-money-production-migration-runbook.md (atau path current-nya) + note superseded untuk dokumen lama bila perlu.