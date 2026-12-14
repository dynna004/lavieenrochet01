# Amigurumi 3D Studio

**Amigurumi 3D Studio** adalah aplikasi web *local-first* untuk merancang, mengedit, memvalidasi, dan memvisualisasikan pola crochet amigurumi dalam bentuk aproksimasi 3D.

> **Core Principle:** One Pattern, Two Editors, One Synchronized System, and One 3D Visualization.

## Fitur MVP (v0.1.0)

- **Manajemen Proyek & Penyimpanan Lokal (IndexedDB):** Buat, buka, ubah nama, dan hapus proyek (dengan konfirmasi), lengkap dengan `schemaVersion`, migrasi data awal, serta isolasi aman bila terdapat record rusak.
- **Part-Based & Continuous Construction:** Susun amigurumi dari bagian terpisah (*Head, Body, Arm, Leg, Ear, Tail*) atau satu pola berkelanjutan, dan berpindah mode tanpa kehilangan data.
- **Dual Editor Tersinkronisasi:**
  - **Puzzle Editor (`@dnd-kit`):** Blok visual crochet (`Round`, `Row`, `MR`, `SC`, `HDC`, `DC`, `SL ST`, `CH`, `INC`, `DEC`, `Repeat`) dengan drag-and-drop dan kontrol keyboard.
  - **Text Editor (Monaco lokal):** Syntax highlighting bahasa `crochet`, tombol *Format Canonical*, serta perlindungan *draft* teks invalid agar tidak menimpa model valid terakhir.
- **TypeScript Pattern Engine & Validasi:** Perhitungan stitch per round (`inputCount`, `consumed`, `produced`, `calculatedCount`), validasi kesesuaian `declaredCount` & antar-round, aturan awal `CH`/`SL ST` beserta peringatan, serta 12 *shared test fixtures*.
- **3D Preview & Perakitan (Three.js / R3F / Drei):** Viewport 3D interaktif di kolom tengah terbesar, aproksimasi bentuk dasar (*sphere, oval, cylinder, cone*), orbit/zoom/reset kamera, transform posisi `X/Y/Z` & skala per part, `SceneErrorBoundary`, warna benang per part/kontinu, serta toggle `Show`/`Hide`.
- **Rust + WebAssembly Engine (Phase 7):** Crate `crates/pattern-engine/` siap dikompilasi ke WebAssembly dan diuji kesetaraannya di balik `wasmAdapter.ts`.

## Technology Stack

- **Frontend:** React 19, TypeScript 5, Vite 6, Tailwind CSS v4
- **Editors:** `@dnd-kit/core`, `@dnd-kit/sortable`, `@monaco-editor/react`, `monaco-editor` (lokal, *lazy-loaded*)
- **3D Rendering:** Three.js, React Three Fiber v9, Drei v10 (*lazy-loaded*)
- **Pattern Engine:** TypeScript (implementasi referensi MVP) + Rust / WebAssembly (`crates/pattern-engine/`, Phase 7)
- **Persistence:** IndexedDB (native browser API)
- **Testing & Quality:** Vitest, React Testing Library, `fake-indexeddb`, ESLint, Prettier

## Menjalankan Aplikasi Secara Lokal

> Catatan Windows PowerShell: gunakan `npm.cmd` jika PowerShell ExecutionPolicy memblokir `npm.ps1`.

```powershell
# 1. Instal dependensi
npm.cmd install

# 2. Jalankan dev server (buka URL Local yang tampil, misal http://localhost:5173)
npm.cmd run dev

# 3. Pemeriksaan kualitas & test
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run format:check
npm.cmd test

# 4. Production build
npm.cmd run build
```

## Rust & WebAssembly Engine

Lihat panduan lengkap instalasi toolchain Rust, `cargo test`, `wasm-pack build`, dan panduan belajar file Rust di [docs/RUST-WASM-GUIDE.md](./docs/RUST-WASM-GUIDE.md).

```powershell
npm.cmd run rust:test
npm.cmd run wasm:build
```

## Dokumentasi

- [Panduan Pengguna (User Guide)](./docs/USER-GUIDE.md)
- [Catatan Rilis & Laporan Pengujian MVP](./docs/RELEASE-NOTES.md)
- [Panduan Rust & WebAssembly](./docs/RUST-WASM-GUIDE.md)
- [Struktur Folder `src/`](./src/README.md)
- Dokumen perencanaan lengkap di folder [`docs/`](./docs/)
