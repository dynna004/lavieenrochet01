export { PATTERN_ENGINE_CONTRACT_VERSION, typeScriptPatternEngine } from "./engine";
export { PATTERN_FIXTURES, type PatternFixture } from "./fixtures";
export type { PatternEngine, PatternValidationResult, RoundValidationMetrics } from "./types";
export { validatePatternDocument } from "./validatePattern";
export {
  createWasmPatternEngine,
  resolvePatternEngine,
  type RawWasmPatternEngineExports,
} from "./wasmAdapter";
