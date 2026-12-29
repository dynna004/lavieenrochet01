/**
 * Merakit seluruh bagian amigurumi milik sebuah `Project` menjadi `SceneAssemblyData`.
 * - Mode `part-based`: memetakan tiap `AmigurumiPart` (lengkap dengan transform, warna, visibilitas).
 * - Mode `continuous`: memetakan satu `continuousPattern` utuh sebagai satu profil 3D tanpa
 *   memecahnya otomatis menjadi bagian anatomi (sesuai docs/05-DATA-MODEL.md Bagian 9).
 */
import { DEFAULT_PART_ROTATION, DEFAULT_PART_Y_STEP, type StitchMarkerConfig } from "../parts";
import { createEmptyPatternDocument } from "../pattern-domain";
import type { Project, StuffingMode } from "../projects";
import { generateGeometryFromPattern } from "./patternToGeometry";
import type {
  GeometryProfileOptions,
  GeometryStatus,
  SceneAssemblyData,
  ScenePartRenderItem,
} from "./types";

function mergePartGeometryOptions(
  baseOptions: GeometryProfileOptions | undefined,
  stitchMarker: StitchMarkerConfig | undefined,
  stuffingMode: StuffingMode | undefined,
): GeometryProfileOptions | undefined {
  if (!stitchMarker && !stuffingMode) {
    return baseOptions;
  }
  return {
    ...baseOptions,
    startAngleDeg: baseOptions?.startAngleDeg ?? stitchMarker?.startAngleDeg,
    spiralDriftStitches: baseOptions?.spiralDriftStitches ?? stitchMarker?.spiralDriftStitches,
    stuffingMode: baseOptions?.stuffingMode ?? stuffingMode,
  };
}

export function buildSceneAssembly(
  project: Project,
  options?: GeometryProfileOptions,
): SceneAssemblyData {
  const parts: ScenePartRenderItem[] = [];
  const warnings: string[] = [];

  if (project.constructionMode === "continuous") {
    const pattern = project.continuousPattern ?? createEmptyPatternDocument("continuous");
    const geometry = generateGeometryFromPattern(
      pattern,
      mergePartGeometryOptions(
        options,
        project.appearance.stitchMarker,
        project.appearance.stuffingMode,
      ),
    );
    warnings.push(...geometry.warnings);

    parts.push({
      id: "continuous",
      name: "Continuous Pattern",
      color: project.appearance.defaultColor,
      safetyEyes: project.appearance.safetyEyes,
      stitchMarker: project.appearance.stitchMarker,
      visible: true,
      transform: {
        position: [0, DEFAULT_PART_Y_STEP, 0],
        rotation: project.appearance.continuousUpsideDown ? [0, 0, 0] : [...DEFAULT_PART_ROTATION],
        scale: [1, 1, 1],
      },
      geometry,
    });

    const isRenderable = geometry.status === "ready" || geometry.status === "partial";
    return {
      status: geometry.status,
      parts,
      visiblePartCount: 1,
      renderablePartCount: isRenderable ? 1 : 0,
      warnings,
      message: geometry.message,
    };
  }

  for (const part of project.parts) {
    const geometry = generateGeometryFromPattern(
      part.pattern,
      mergePartGeometryOptions(
        options,
        part.appearance.stitchMarker,
        project.appearance.stuffingMode,
      ),
    );
    for (const warning of geometry.warnings) {
      warnings.push(`${part.name}: ${warning}`);
    }

    parts.push({
      id: part.id,
      name: part.name,
      color: part.appearance.color,
      safetyEyes: part.appearance.safetyEyes,
      stitchMarker: part.appearance.stitchMarker,
      visible: part.visible,
      transform: part.transform,
      geometry,
    });
  }

  const visibleParts = parts.filter((part) => part.visible);
  const renderableParts = visibleParts.filter(
    (part) => part.geometry.status === "ready" || part.geometry.status === "partial",
  );
  const unsupportedParts = visibleParts.filter((part) => part.geometry.status === "unsupported");
  const partialParts = visibleParts.filter((part) => part.geometry.status === "partial");

  let status: GeometryStatus = "empty";
  let message: string | undefined;

  if (renderableParts.length > 0) {
    status = partialParts.length > 0 || unsupportedParts.length > 0 ? "partial" : "ready";
    if (status === "partial") {
      message = "Some parts or flat Row entries could not be fully approximated in 3D.";
    }
  } else if (unsupportedParts.length > 0) {
    status = "unsupported";
    message = unsupportedParts[0].geometry.message;
  } else {
    status = "empty";
    message =
      visibleParts.length === 0
        ? "No visible parts to display."
        : "Add supported crochet rounds to any visible part to preview its 3D shape.";
  }

  return {
    status,
    parts,
    visiblePartCount: visibleParts.length,
    renderablePartCount: renderableParts.length,
    warnings,
    message,
  };
}
