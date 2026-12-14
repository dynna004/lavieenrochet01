/**
 * Adapter TypeScript untuk menghubungkan modul Rust/WebAssembly (`crates/pattern-engine`)
 * ke antarmuka `PatternEngine` yang dipakai aplikasi.
 *
 * Prinsip keamanan batas (boundary safety):
 * - Memeriksa kecocokan `contract_version()` sebelum mengaktifkan modul WASM.
 * - Membungkus semua pemanggilan WASM dan `JSON.parse` dengan `try/catch` agar error
 *   dari batas WASM tidak pernah menjatuhkan editor UI.
 * - Menyediakan `resolvePatternEngine()` yang otomatis fallback ke `typeScriptPatternEngine`
 *   apabila bundel WASM belum dikompilasi atau tidak kompatibel.
 */
import type { PatternDocument } from "../pattern-domain";
import type { ParseResult } from "../pattern-parser";
import { PATTERN_ENGINE_CONTRACT_VERSION, typeScriptPatternEngine } from "./engine";
import type { PatternEngine, PatternValidationResult } from "./types";

/** Bentuk ekspor mentah yang dihasilkan `wasm-bindgen` dari `crates/pattern-engine/src/lib.rs`. */
export interface RawWasmPatternEngineExports {
  contract_version(): number;
  parse_pattern_json(text: string, existingDocId?: string): string;
  serialize_pattern_json(documentJson: string): string;
  validate_pattern_json(documentJson: string): string;
}

/**
 * Membungkus modul WASM mentah menjadi implementasi `PatternEngine` yang aman.
 * Melempar Error jika versi kontrak WASM tidak cocok dengan versi yang diharapkan TypeScript.
 */
export function createWasmPatternEngine(wasmExports: RawWasmPatternEngineExports): PatternEngine {
  const version = wasmExports.contract_version();
  if (version !== PATTERN_ENGINE_CONTRACT_VERSION) {
    throw new Error(
      `Incompatible WASM pattern engine contract version: expected ${PATTERN_ENGINE_CONTRACT_VERSION}, received ${version}.`,
    );
  }

  return {
    engineName: "rust-wasm",
    contractVersion: version,

    parse(text: string, existingDocId?: string): ParseResult {
      try {
        const rawJson = wasmExports.parse_pattern_json(text, existingDocId);
        const parsed = JSON.parse(rawJson) as ParseResult;
        if (typeof parsed !== "object" || parsed === null || typeof parsed.ok !== "boolean") {
          throw new Error("Malformed ParseResult payload from WASM engine.");
        }
        return parsed;
      } catch (error) {
        return {
          ok: false,
          diagnostics: [
            {
              code: "WASM_BOUNDARY_ERROR",
              severity: "error",
              message:
                error instanceof Error
                  ? `WASM parse failed safely: ${error.message}`
                  : "WASM parse failed safely due to an unknown error.",
            },
          ],
        };
      }
    },

    serialize(document: PatternDocument): string {
      try {
        const rawJson = wasmExports.serialize_pattern_json(JSON.stringify(document));
        const parsed = JSON.parse(rawJson) as
          { ok: true; text: string } | { ok: false; error?: string };
        if (parsed.ok && typeof parsed.text === "string") {
          return parsed.text;
        }
        throw new Error(parsed.ok ? "Missing text in WASM serializer response." : parsed.error);
      } catch {
        // Fallback deterministik ke serializer referensi jika batas WASM gagal
        return typeScriptPatternEngine.serialize(document);
      }
    },

    validate(document: PatternDocument): PatternValidationResult {
      try {
        const rawJson = wasmExports.validate_pattern_json(JSON.stringify(document));
        const parsed = JSON.parse(rawJson) as PatternValidationResult;
        if (
          typeof parsed !== "object" ||
          parsed === null ||
          typeof parsed.valid !== "boolean" ||
          !Array.isArray(parsed.rounds)
        ) {
          throw new Error("Malformed PatternValidationResult payload from WASM engine.");
        }
        return parsed;
      } catch (error) {
        return {
          valid: false,
          rounds: [],
          finalStitchCount: 0,
          totalStitchesWorked: 0,
          diagnostics: [
            {
              code: "WASM_BOUNDARY_ERROR",
              severity: "error",
              message:
                error instanceof Error
                  ? `WASM validation failed safely: ${error.message}`
                  : "WASM validation failed safely due to an unknown error.",
            },
          ],
          errorCount: 1,
          warningCount: 0,
        };
      }
    },
  };
}

/**
 * Memilih engine aktif: memakai Rust/WASM jika modul tersedia & cocok versi kontraknya,
 * atau otomatis fallback ke `typeScriptPatternEngine` agar aplikasi tetap berjalan mulus.
 */
export function resolvePatternEngine(wasmExports?: RawWasmPatternEngineExports | null): {
  engine: PatternEngine;
  fallbackReason?: string;
} {
  if (!wasmExports) {
    return {
      engine: typeScriptPatternEngine,
      fallbackReason: "WASM bundle not loaded; using TypeScript reference engine.",
    };
  }

  try {
    return {
      engine: createWasmPatternEngine(wasmExports),
    };
  } catch (error) {
    return {
      engine: typeScriptPatternEngine,
      fallbackReason:
        error instanceof Error ? error.message : "Failed to initialize WASM pattern engine.",
    };
  }
}
