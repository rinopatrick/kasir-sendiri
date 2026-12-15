Touch-up final operator runbook di HEAD 71e764f. Repo kasir-sendiri, base origin/main 71e764f. Baca AGENTS.md dan docs/ops/exact-money-production-migration-runbook.md (versi current sudah jujur — jangan rusak itu).

Tugas:
1. Verifikasi HEAD aktual dengan git rev-parse HEAD, update target commit di dokumen ke commit current.
2. Baca implementasi BARU src/db/exact-money-production-migration.ts pasca fix R9-01 — control-DDL steps sekarang menempuh provenance/artifact/owner boundary. Update matriks capability dan langkah operator sesuai implementasi FINAL ini: exact CLI invocation per step termasuk flags wajib baru bila ada.
3. Update section backup lane coherence pasca fix R9-02 — semantic validation sekarang enforced.
4. Setiap command dalam runbook diverifikasi executable (jalankan --help atau dry-run bila aman).
5. Pertahankan kejujuran dokumen: bila masih ada gate yang sengaja fail-closed untuk lane evidence-backed, dokumentasikan sebagai behavior intended + cara owner mengeksekusi dengan evidence lengkap.
6. Daftar persiapan fisik owner tetap ada: maintenance window decision, USB rotation, hardware drill.
Commit dokumen — thread tanpa commit dianggap gagal.
