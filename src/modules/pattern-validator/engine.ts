/**
 * Implementasi referensi PatternEngine berbasis TypeScript (MVP / Phase 4).
 * Di Phase 7 nanti, adapter Rust/WASM akan mengimplementasikan antarmuka `PatternEngine`
 * yang sama sehingga UI tidak perlu diubah dan kedua engine dapat diuji kesetaraannya.
 */
import { parsePatternText } from "../pattern-parser";
import { serializePattern } from "../pattern-serializer";
import type { PatternEngine } from "./types";
import { validatePatternDocument } from "./validatePattern";

export const PATTERN_ENGINE_CONTRACT_VERSION = 1;

export const typeScriptPatternEngine: PatternEngine = {
  engineName: "typescript-reference",
  contractVersion: PATTERN_ENGINE_CONTRACT_VERSION,
  parse: (text, existingDocId) => parsePatternText(text, existingDocId),
  serialize: (document) => serializePattern(document),
  validate: (document) => validatePatternDocument(document),
};

