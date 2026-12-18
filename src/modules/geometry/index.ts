export { buildSceneAssembly } from "./buildSceneAssembly";
export {
  calibrateScHeightMmFromTargetCm,
  clampScHeightMm,
  cmToUnitValue,
  computePartLocalBounds,
  computeSceneMeasurement,
  formatRealLength,
  MAX_SC_HEIGHT_MM,
  MIN_SC_HEIGHT_MM,
  SCENE_UNIT_SC_HEIGHT,
  SCENE_UNIT_SC_WIDTH,
  scHeightMmToCmPerUnit,
  transformBoundingBox,
  unitValueToCm,
  YARN_GAUGE_PRESETS,
  type BoundingBox3D,
  type HeightRulerOverlayData,
  type HeightRulerTick,
  type PartLocalBoundsOptions,
  type SceneMeasurementOptions,
  type SceneMeasurementResult,
  type YarnGaugePreset,
} from "./measurement";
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
