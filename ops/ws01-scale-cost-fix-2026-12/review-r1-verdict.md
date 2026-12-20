# Review R1 verdict — WS-01 scale-cost fix (independent adversarial review)

**Verdict round-1: NEEDS-CHANGES — 2 blockers. Semua blocker sudah ditutup di commit perbaikan ini.**

## Blockers (closed)

### B1 — CLOSED. D3 rejection message tersanitasi jadi `invalid request`
`unit cost harus maksimal dua digit minor…` tidak ada di SAFE_VALIDATION_MESSAGES sehingga kasir tidak tahu apa yang harus diperbaiki. **Fix:** pesan ditambahkan ke SAFE_VALIDATION_MESSAGES (http.ts) + regression test HTTP di exact-money-api-contract.test.ts.

### B2 — CLOSED. Regex klasifikasi melewatkan `legacy_precision_unsupported` / `not exact evidence` / `evidence invalid`
Kondisi dirty-row yang sama menghasilkan pesan berbeda di jalur sales-returns/reversal/fraud-evidence dan masih tampil sebagai 400. **Fix:** regex diperluas: `/exact .*evidence (unavailable|cannot be represented|invalid|missing)|exact quantity evidence required|legacy_precision_unsupported|not exact evidence/`. Reviewer memverifikasi tidak ada false positive caller-error untuk suffix ini.

## Non-blocking notes — disposisi

1. SELECT reversal authority-active (EM-9) follow-up: conditioning pada isExactMoneyAuthorityActive — **diteruskan ke lane EM-9**, didokumentasikan di LANE-STATUS.
2. insertMovement invariant skip retired mode — **CLOSED**: check kini unconditional.
3. Defense-in-depth test tidak mengexercise throw — **CLOSED**: rename jujur (invariant outcome guarantee).
4. Tidak ada test reversal fail-closed spec 4.5 — **CLOSED**: test baru dengan INSERT baris warisan dirty langsung, assert throw `exact inventory cost evidence unavailable`.
5. Nilai archive-cutoff 1.304/1.306667/0.784 **independently recomputed — benar**.
6. Floor-check cross-multiplication **verified exact, no epsilon**.
7. Behavior change rollout note: legacy path fail-closed pada baris apapun dengan qty_scaled NULL — spec-mandated, vacuously safe (tidak ada DB produksi).
8. Scope discipline OK — perubahan terbatas pada file yang diizinkan lane.
9. `cost unknown:*` tetap 400 — defensible, keputusan owner bila ingin direklasifikasi.

Reviewer: independent adversarial subagent (read-only), 2026-12-20.
