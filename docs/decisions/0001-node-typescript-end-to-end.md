# D6 — Node.js + TypeScript end-to-end

Status: diputuskan Patrick, 2026-11-30.

## Keputusan

Stack API/scaffold memakai Node.js + TypeScript, bukan Python stdlib atau JavaScript polos.

## Alasan

1. Satu bahasa end-to-end — browser memang wajib JavaScript.
2. Aturan validasi bisnis bisa ditulis sekali dan dipakai bersama oleh client offline maupun server — krusial untuk integritas stok.
3. Ecosystem dan tooling test TypeScript matang.
4. Sebahasa dengan proyek office.
