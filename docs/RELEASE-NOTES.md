# Amigurumi 3D Studio — Release Notes (MVP v0.1.0)

## Highlights (Phase 1 – Phase 8)

- **Project & Part Management (Phase 1–2):** Dashboard & Workspace berbasis React 19 + TypeScript + Vite + Tailwind CSS v4, persistensi lokal **IndexedDB** dengan `schemaVersion` & migrasi `0 → 1`, isolasi aman untuk record rusak/versi lebih baru, dan pelestarian data di memori saat storage gagal.
- **Canonical Model & Dual Synchronized Editors (Phase 3):** Satu `PatternDocument` kanonis, Puzzle Editor (`@dnd-kit` + kontrol keyboard), Text Editor (Monaco lokal *lazy-loaded* dengan *syntax highlighting* bahasa `crochet`), dan Synchronization Controller tanpa *update loop* yang menjaga *draft* teks invalid.
- **TypeScript Pattern Engine & Validation (Phase 4):** Parser + serializer deterministik, perhitungan stitch antar-round (`inputCount`, `consumed`, `produced`, `calculatedCount`), aturan `CH`/`SL ST` beserta peringatan, dan 12 *shared fixtures*.
- **Basic 3D Generation & Layout (Phase 5 + Revisi 1):** Pemeta pola ke `LatheGeometry` (bola, oval, silinder, kerucut, pola kontinu), scene Three.js / R3F / Drei *lazy-loaded* di kolom tengah terbesar, `SceneErrorBoundary`, kontrol orbit/zoom/reset kamera, dan transform `X/Y/Z` + `Scale` per part.
- **Appearance & Usability (Phase 6):** Pemilih warna benang preset + *custom color picker* untuk tiap part & mode *Continuous*, toggle `Show`/`Hide` visibilitas part, pintasan `Ctrl+S`, dan tombol *Load Sample Sphere*.
- **Rust/WASM Engine & Equivalence Harness (Phase 7):** Crate Rust lengkap di `crates/pattern-engine/` (`Cargo.toml`, `types.rs`, `serializer.rs`, `parser.rs`, `validator.rs`, `lib.rs` + `#[wasm_bindgen]` + unit test Rust), adapter TypeScript `wasmAdapter.ts`, `wasmEquivalence.test.ts`, dan panduan [RUST-WASM-GUIDE.md](./RUST-WASM-GUIDE.md).

---

## Test Report (MVP Verification)

```text
Milestone: Phase 1–8 (MVP v0.1.0)
Environment: Windows / Node.js v26.13.1 / npm 11.20.0 / Vitest 3.2.7 (jsdom + fake-indexeddb)
Tests executed: 56 automated tests across 11 test files (covering T-01 through T-12 + WASM equivalence harness)
Tests passed: 56
Tests failed: 0
Quality checks: prettier --check (Pass), eslint (0 errors, 0 warnings), tsc -b (Pass), vite build (Pass)
Known issues / limitations:
  - Rust toolchain (rustc, cargo, wasm-pack) is not yet installed on this machine, so `cargo test`
    and `wasm-pack build` must be run after installing rustup + wasm-pack (see docs/RUST-WASM-GUIDE.md).
  - End-to-end Chromium browser tests (Playwright) are not yet configured; all automated UI tests
    currently run under Vitest + jsdom + fake-indexeddb.
  - 3D generation approximates circular Round patterns via LatheGeometry; flat Row-only patterns are
    explicitly reported as Unsupported (or Partial when mixed with Rounds).
Manual checks: Vite dev server verified (HTTP 200); production bundle code-split verified
               (index ~110 kB gzip, ThreeAmigurumiCanvas ~255 kB gzip, MonacoCrochetEditor ~744 kB gzip).
Result: Pass with limitations (Rust toolchain build & Playwright E2E pending local toolchain setup)
```

