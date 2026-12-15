Kamu lane fix/r6-security-posture-2 untuk repo KasirSendiri. Menutup sisa findings security dari `docs/reviews/adversarial-review-round6-2026-12.md` (verdict PARTIAL/medium untuk security posture gates) — BACA bagian security findings dokumen itu + `docs/reviews/security-posture-review-2026-12.md` untuk konteks gates asli.

## Tugas

1. **IPv6 wildcard bypass**: bind policy sekarang menolak wildcard canonical `0.0.0.0`/`::` tapi wildcard IPv6 non-canonical masih lolos (`0::`, `::0`, `0000::0000`, ipv4-mapped `::ffff:0.0.0.0` dsb). Implementasi semantic IP parser/normalizer untuk bind policy — bukan string matching. Negative tests untuk semua varian wildcard.
2. **Overlay interface allowlist**: bind policy harus membuktikan explicit overlay IP/interface (bila dikonfigurasi) — evaluasi desainnya dari threat model toko offline-first, dokumentasikan keputusan.
3. **Binary response header parity**: binary routes (attachment dsb) belum memakai baseline security headers terpusat yang dipasang di `writeJson`. Terapkan parity — semua response (JSON dan binary) membawa baseline headers.
4. **TLS/proxy/cookie contract**: dokumentasikan contract production yang executable-checkable (bukan kode penuh TLS — itu owner decision #6). Yang kamu kerjakan: test + enforcement untuk bagian yang bisa dienforce di kode sekarang (misalnya cookie Secure attributes bila ada cookie, proxy header trust policy yang eksplisit-ditolak-default). JANGAN memutuskan transport production — itu keputusan owner.

## Batasan keras
- Kerja HANYA di worktree branch ini. Dilarang push/merge/rebase/PR.
- **Commit adalah deliverable wajib**.
- Scope-mu: `src/server/` (router, bind policy, headers), tests server. JANGAN menyentuh exact-money migrations, payments/posting/read-models, client. Lane lain sedang bekerja di domain itu.
- Threat model: toko offline-first, single-operator — jangan over-engineer enterprise requirements; tapi bypass konkret harus tertutup.
- TDD red-green-refactor: negative tests (wildcard variants lolos bind check, binary response tanpa headers) gagal dulu.
- `npm install`/`npm ci` di worktree WAJIB di awal.

## Verifikasi wajib
- `npm run verify` hijau penuh.

## Laporan akhir
Ringkas bahasa Indonesia: perubahan, file, verify, keputusan owner tersisa.
