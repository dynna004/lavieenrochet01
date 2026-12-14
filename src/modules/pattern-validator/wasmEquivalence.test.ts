/**
 * Equivalence Test Harness (Phase 7):
 * Memverifikasi bahwa engine kandidat (adapter WASM / implementasi Rust) menghasilkan
 * perilaku parse, serialize, stitch count, dan diagnostik yang 100% setara dengan
 * `typeScriptPatternEngine` di seluruh 12 shared fixtures, serta menguji keamanan batas error WASM.
 */
import { PATTERN_ENGINE_CONTRACT_VERSION, typeScriptPatternEngine } from "./engine";
import { PATTERN_FIXTURES } from "./fixtures";
import type { PatternEngine } from "./types";
import {
  createWasmPatternEngine,
  resolvePatternEngine,
  type RawWasmPatternEngineExports,
} from "./wasmAdapter";

/**
 * Helper pembuktian kesetaraan perilaku dua `PatternEngine` pada seluruh `PATTERN_FIXTURES`.
 * Dapat dipanggil langsung menggunakan ekspor WASM sungguhan setelah `wasm-pack build`.
 */
export function assertEngineEquivalence(candidate: PatternEngine, reference: PatternEngine): void {
  expect(candidate.contractVersion).toBe(reference.contractVersion);

  for (const fixture of PATTERN_FIXTURES) {
    const refParse = reference.parse(fixture.input, `doc_${fixture.id}`);
    const candParse = candidate.parse(fixture.input, `doc_${fixture.id}`);

    expect(candParse.ok).toBe(refParse.ok);

    if (!refParse.ok || !candParse.ok) {
      const refCodes = refParse.diagnostics.map((d) => `${d.severity}:${d.code}`).sort();
      const candCodes = candParse.diagnostics.map((d) => `${d.severity}:${d.code}`).sort();
      expect(candCodes).toEqual(refCodes);
      continue;
    }

    // Kesetaraan hasil serialisasi kanonis
    expect(candidate.serialize(candParse.document)).toBe(reference.serialize(refParse.document));

    // Kesetaraan hasil validasi dan perhitungan stitch antar-round
    const refVal = reference.validate(refParse.document);
    const candVal = candidate.validate(candParse.document);

    expect(candVal.valid).toBe(refVal.valid);
    expect(candVal.finalStitchCount).toBe(refVal.finalStitchCount);
    expect(candVal.totalStitchesWorked).toBe(refVal.totalStitchesWorked);
    expect(candVal.errorCount).toBe(refVal.errorCount);
    expect(candVal.warningCount).toBe(refVal.warningCount);

    expect(
      candVal.rounds.map((r) => ({
        containerType: r.containerType,
        number: r.number,
        inputCount: r.inputCount,
        consumedStitches: r.consumedStitches,
        producedStitches: r.producedStitches,
        calculatedCount: r.calculatedCount,
        declaredCount: r.declaredCount,
      })),
    ).toEqual(
      refVal.rounds.map((r) => ({
        containerType: r.containerType,
        number: r.number,
        inputCount: r.inputCount,
        consumedStitches: r.consumedStitches,
        producedStitches: r.producedStitches,
        calculatedCount: r.calculatedCount,
        declaredCount: r.declaredCount,
      })),
    );

    const refDiagCodes = refVal.diagnostics.map((d) => `${d.severity}:${d.code}`).sort();
    const candDiagCodes = candVal.diagnostics.map((d) => `${d.severity}:${d.code}`).sort();
    expect(candDiagCodes).toEqual(refDiagCodes);
  }
}

/** Simulasi ekspor JSON wasm-bindgen yang menyalurkan ke referensi untuk menguji adapter & JSON contract. */
function createLoopbackWasmBridge(): RawWasmPatternEngineExports {
  return {
    contract_version: () => PATTERN_ENGINE_CONTRACT_VERSION,
    parse_pattern_json: (text, existingDocId) =>
      JSON.stringify(typeScriptPatternEngine.parse(text, existingDocId)),
    serialize_pattern_json: (documentJson) => {
      const doc = JSON.parse(documentJson);
      return JSON.stringify({ ok: true, text: typeScriptPatternEngine.serialize(doc) });
    },
    validate_pattern_json: (documentJson) => {
      const doc = JSON.parse(documentJson);
      return JSON.stringify(typeScriptPatternEngine.validate(doc));
    },
  };
}

describe("WASM Pattern Engine Adapter & Equivalence Suite (Phase 7)", () => {
  it("passes full 12-fixture equivalence checks across the JSON WASM boundary", () => {
    const wasmAdapter = createWasmPatternEngine(createLoopbackWasmBridge());
    expect(wasmAdapter.engineName).toBe("rust-wasm");
    assertEngineEquivalence(wasmAdapter, typeScriptPatternEngine);
  });

  it("rejects mismatched WASM contract versions and falls back cleanly to TypeScript engine", () => {
    const outdatedWasm: RawWasmPatternEngineExports = {
      ...createLoopbackWasmBridge(),
      contract_version: () => PATTERN_ENGINE_CONTRACT_VERSION + 1,
    };

    expect(() => createWasmPatternEngine(outdatedWasm)).toThrow(/Incompatible WASM/);

    const resolved = resolvePatternEngine(outdatedWasm);
    expect(resolved.engine.engineName).toBe("typescript-reference");
    expect(resolved.fallbackReason).toContain("Incompatible WASM");

    const defaultResolved = resolvePatternEngine(null);
    expect(defaultResolved.engine.engineName).toBe("typescript-reference");
  });

  it("catches malformed JSON and runtime errors across the WASM boundary safely", () => {
    const brokenWasm: RawWasmPatternEngineExports = {
      contract_version: () => PATTERN_ENGINE_CONTRACT_VERSION,
      parse_pattern_json: () => "{corrupted-json",
      serialize_pattern_json: () => {
        throw new Error("WASM trap");
      },
      validate_pattern_json: () => "null",
    };

    const engine = createWasmPatternEngine(brokenWasm);

    const parseRes = engine.parse("Round 1: MR 6 SC (6)");
    expect(parseRes.ok).toBe(false);
    if (!parseRes.ok) {
      expect(parseRes.diagnostics[0].code).toBe("WASM_BOUNDARY_ERROR");
    }

    const validDoc = typeScriptPatternEngine.parse("Round 1: MR 6 SC (6)");
    if (!validDoc.ok) throw new Error("unexpected");

    // Serializer falls back deterministically rather than crashing
    expect(engine.serialize(validDoc.document)).toBe("Round 1: MR 6 SC (6)");

    // Validator returns structured boundary error rather than throwing
    const valRes = engine.validate(validDoc.document);
    expect(valRes.valid).toBe(false);
    expect(valRes.diagnostics[0].code).toBe("WASM_BOUNDARY_ERROR");
  });
});

