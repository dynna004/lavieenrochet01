export { createEmptyPatternDocument } from "./factories";
export {
  addChildToContainer,
  addRoundOrRow,
  arePatternDocumentsSemanticallyEqual,
  createInlineBlock,
  duplicateRoundOrRow,
  moveContainerToPosition,
  moveNodeByDirection,
  removeNodeById,
  renumberDocumentContainers,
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
