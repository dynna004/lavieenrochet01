export { buildSceneAssembly } from "./buildSceneAssembly";
export {
  classifyRingProfile,
  generateGeometryFromPattern,
  getStitchHeightMultiplier,
  interpolateRingCenterOffset,
  interpolateRingOvalScale,
  STITCH_HEIGHT_MULTIPLIER,
} from "./patternToGeometry";
export {
  computeSafetyEyePlacements,
  safetyEyeMmToRadius,
  suggestDefaultEyeRound,
  type SafetyEyePlacement,
} from "./safetyEyes";
export {
  computeStitchMarkerPlacements,
  type StitchMarkerOverlayData,
  type StitchMarkerPin,
} from "./stitchMarker";
export {
  generateExposedLoopInstances,
  generateStitchInstances,
  MAX_STITCH_INSTANCES_PER_PART,
  sliceLathePointsByRounds,
  type ExposedLoopInstanceData,
  type StitchInstanceData,
} from "./stitchInstances";
export type {
  CrossSectionRing,
  ExpandedStitchOperation,
  ExpandedStitchOpKind,
  GeometryProfileOptions,
  GeometryStatus,
  PartGeometryData,
  SceneAssemblyData,
  ScenePartRenderItem,
  ShapeClassification,
} from "./types";
