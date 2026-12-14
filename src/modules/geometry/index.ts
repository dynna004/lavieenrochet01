export { buildSceneAssembly } from "./buildSceneAssembly";
export { classifyRingProfile, generateGeometryFromPattern } from "./patternToGeometry";
export {
  generateStitchInstances,
  MAX_STITCH_INSTANCES_PER_PART,
  sliceLathePointsByRounds,
  type StitchInstanceData,
} from "./stitchInstances";
export type {
  CrossSectionRing,
  ExpandedStitchOpKind,
  GeometryProfileOptions,
  GeometryStatus,
  PartGeometryData,
  SceneAssemblyData,
  ScenePartRenderItem,
  ShapeClassification,
} from "./types";
