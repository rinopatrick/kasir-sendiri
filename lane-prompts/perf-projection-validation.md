Kamu lane perf/projection-validation untuk repo kasir-sendiri, base origin/main. READ-ONLY terhadap src business logic; output evidence doc + benchmark scripts. Baca AGENTS.md. Commit di branch lane. Jangan tanya owner.

TUGAS: perf/piutang-outstanding-projection baru saja merged — projection materialized menggantikan agregasi ad-hoc. Validasi klaim improvement-nya secara independen di dataset besar (100k sales pattern dari harness perf, lihat docs/reviews/scale-revalidation-2026-12.md untuk metodologi).

PROBE: benchmark open-items + aging endpoints sebelum/sesudah projection di dataset besar, terutama: apakah latency sekarang STABIL terhadap pertumbuhan allocations (regresi laten yang diprediksi harus hilang). Ukur write-path overhead projection pada posting sale (projection dipelihara transaksional — ada cost di write path, harus diukur jujur).

OUTPUT: docs/reviews/piutang-projection-validation-2026-12.md — angka before/after, verdict apakah regresi laten tertutup, dan write-overhead yang diintroduksi. Bila improvement tidak terbukti atau write-overhead tidak acceptable, laporkan apa adanya.