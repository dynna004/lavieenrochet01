# Panduan Rust & WebAssembly — Amigurumi 3D Studio (Phase 7)

Dokumen ini menjelaskan cara membangun, menguji, dan mempelajari crate **Rust + WebAssembly** di `crates/pattern-engine/`.

---

## 1. Prasyarat Instalasi (Windows)

Jika `rustc`, `cargo`, dan `wasm-pack` belum terinstal di komputer Anda:

1. **Instal Rust (`rustup`):**
   - Unduh dan jalankan installer resmi dari <https://rustup.rs>.
   - Ikuti petunjuk di layar (jika diminta *Visual Studio C++ Build Tools*, pilih instalasi default).
   - Tutup dan buka ulang terminal, lalu cek:
     ```powershell
     rustc --version
     cargo --version
     ```
2. **Tambahkan target WebAssembly:**
   ```powershell
   rustup target add wasm32-unknown-unknown
   ```
3. **Instal `wasm-pack`:**
   ```powershell
   cargo install wasm-pack
   wasm-pack --version
   ```

---

## 2. Menjalankan Unit Test & Build WebAssembly

Setelah prasyarat terinstal, jalankan perintah berikut dari root repositori:

- **Menjalankan seluruh unit test Rust (native):**
  ```powershell
  npm.cmd run rust:test
  # atau langsung:
  cargo test --manifest-path crates/pattern-engine/Cargo.toml
  ```

- **Mengompilasi crate Rust ke paket WebAssembly (`crates/pattern-engine/pkg/`):**
  ```powershell
  npm.cmd run wasm:build
  # atau langsung:
  wasm-pack build crates/pattern-engine --target web --out-dir pkg
  ```

---

## 3. Arsitektur Batas TypeScript ↔ Rust/WASM

Aplikasi menggunakan kontrak versi 1 (`PATTERN_ENGINE_CONTRACT_VERSION = 1`):

```text
React Workspace / Sync
        │
        ▼
  PatternEngine interface (TypeScript)
        ├── typeScriptPatternEngine  (referensi MVP, selalu siap dipakai)
        └── createWasmPatternEngine  (adapter JSON ke crates/pattern-engine)
                │
                ▼  JSON boundary (tanpa panic)
        crates/pattern-engine (Rust -> WebAssembly)
```

- Jika bundel WASM belum dikompilasi atau versi kontraknya berbeda, `resolvePatternEngine()` otomatis melakukan fallback ke `typeScriptPatternEngine` tanpa merusak aplikasi.
- Seluruh 12 *fixtures* di `src/modules/pattern-validator/fixtures.ts` digunakan oleh `assertEngineEquivalence()` di `src/modules/pattern-validator/wasmEquivalence.test.ts` untuk memverifikasi kesetaraan hasil antara implementasi Rust/WASM dan TypeScript.

---

## 4. Urutan Membaca Kode Rust (Untuk Belajar)

Semua file di `crates/pattern-engine/src/` sudah diberi komentar berbahasa Indonesia. Urutan belajar yang disarankan:

1. `crates/pattern-engine/Cargo.toml` — Struktur proyek Rust, `crate-type = ["cdylib", "rlib"]`, dan dependensi `serde` + `wasm-bindgen`.
2. `crates/pattern-engine/src/types.rs` — Belajar `struct`, `enum` bertag (`#[serde(tag = "type")]`), `Option<T>`, dan serialisasi JSON otomatis.
3. `crates/pattern-engine/src/serializer.rs` — Belajar *borrowing* (`&PatternDocument`, `&[PatternNode]`) dan *exhaustive `match`*.
4. `crates/pattern-engine/src/parser.rs` — Belajar lexer karakter UTF-8, `Vec<T>`, lifetime `'a`, dan *mutable borrow* `&mut Vec<PatternDiagnostic>`.
5. `crates/pattern-engine/src/validator.rs` — Belajar rekursi aman untuk grup `Repeat`, perhitungan stitch antar-round, serta pemisahan error vs warning.
6. `crates/pattern-engine/src/lib.rs` — Belajar ekspor `#[wasm_bindgen]`, penanganan error batas JSON tanpa `panic!`, dan penulisan `#[cfg(test)] mod tests`.

