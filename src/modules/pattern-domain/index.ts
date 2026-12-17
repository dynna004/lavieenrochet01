export { createEmptyPatternDocument } from "./factories";
export {
  addChildToContainer,
  addRoundOrRow,
  arePatternDocumentsSemanticallyEqual,
  createInlineBlock,
  duplicateRoundOrRow,
  moveNodeByDirection,
  removeNodeById,
  reorderContainerChildren,
  reorderTopLevelNodes,
  updateNodeById,
  type InlineBlockPreset,
} from "./operations";
export type {
  BaseNode,
  DiagnosticSeverity,
  PatternDiagnostic,
  PatternDocument,
  PatternDocumentMetadata,
  PatternNode,
  StitchKind,
  StitchLoop,
} from "./types";
