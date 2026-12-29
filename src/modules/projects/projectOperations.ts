/**
 * Operasi murni untuk siklus hidup proyek: membuat proyek baru, memperbarui metadata,
 * dan mengganti mode konstruksi tanpa menghilangkan data pola yang sudah dibuat.
 */
import { createId } from "../../shared";
import {
  createPart,
  DEFAULT_PART_COLORS,
  type SafetyEyesConfig,
  type StitchMarkerConfig,
} from "../parts";
import { createEmptyPatternDocument } from "../pattern-domain";
import {
  CURRENT_SCHEMA_VERSION,
  type ConstructionMode,
  type CreateProjectInput,
  type MeasurementConfig,
  type Project,
  type StuffingMode,
} from "./types";

export function createProject(input: CreateProjectInput): Project {
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    throw new Error("Project name is required.");
  }

  const trimmedDescription = input.description?.trim();
  const now = new Date().toISOString();

  const initialParts = input.constructionMode === "part-based" ? [createPart("Head", 0)] : [];

  return {
    id: createId("proj"),
    name: trimmedName,
    description: trimmedDescription || undefined,
    constructionMode: input.constructionMode,
    parts: initialParts,
    continuousPattern: createEmptyPatternDocument(),
    appearance: {
      defaultColor: DEFAULT_PART_COLORS[0],
    },
    schemaVersion: CURRENT_SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
  };
}

export function touchProject(project: Project): Project {
  return {
    ...project,
    updatedAt: new Date().toISOString(),
  };
}

export function updateProjectMetadata(
  project: Project,
  name: string,
  description?: string,
): Project {
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error("Project name is required.");
  }

  const trimmedDescription = description?.trim();

  return touchProject({
    ...project,
    name: trimmedName,
    description: trimmedDescription || undefined,
  });
}

/**
 * Mengganti mode konstruksi (part-based <-> continuous).
 * Baik `parts` maupun `continuousPattern` tetap dipertahankan di objek Project
 * agar user dapat bolak-balik mode tanpa kehilangan data diam-diam.
 */
export function switchConstructionMode(project: Project, nextMode: ConstructionMode): Project {
  if (project.constructionMode === nextMode) {
    return project;
  }

  return touchProject({
    ...project,
    constructionMode: nextMode,
    continuousPattern: project.continuousPattern ?? createEmptyPatternDocument(),
  });
}

/**
 * Memperbarui warna benang default proyek (dipakai pada mode Continuous)
 * tanpa mengubah data pola crochet apa pun (FR-10).
 */
export function updateProjectDefaultColor(project: Project, color: string): Project {
  const trimmed = color.trim();
  if (!trimmed) {
    return project;
  }

  return touchProject({
    ...project,
    appearance: {
      ...project.appearance,
      defaultColor: trimmed,
    },
  });
}

/**
 * Memperbarui konfigurasi mata amigurumi (Safety Eyes) untuk mode Continuous
 * tanpa mengubah data pola crochet.
 */
export function updateProjectSafetyEyes(project: Project, safetyEyes: SafetyEyesConfig): Project {
  return touchProject({
    ...project,
    appearance: {
      ...project.appearance,
      safetyEyes: { ...safetyEyes },
    },
  });
}

/**
 * Memperbarui konfigurasi Titik Awal Round (Stitch Marker) & Geser Spiral untuk mode Continuous
 * tanpa mengubah data pola crochet.
 */
export function updateProjectStitchMarker(
  project: Project,
  stitchMarker: StitchMarkerConfig,
): Project {
  return touchProject({
    ...project,
    appearance: {
      ...project.appearance,
      stitchMarker: { ...stitchMarker },
    },
  });
}

/**
 * Memperbarui mode pengisian dakron 3D (`auto` | `stuffed` | `open`) tanpa mengubah data pola crochet.
 */
export function updateProjectStuffingMode(project: Project, stuffingMode: StuffingMode): Project {
  return touchProject({
    ...project,
    appearance: {
      ...project.appearance,
      stuffingMode,
    },
  });
}

/**
 * Memperbarui konfigurasi alat ukur tinggi asli & kalibrasi benang (`MeasurementConfig`)
 * tanpa mengubah data pola crochet.
 */
export function updateProjectMeasurement(
  project: Project,
  measurement: MeasurementConfig,
): Project {
  return touchProject({
    ...project,
    appearance: {
      ...project.appearance,
      measurement: { ...measurement },
    },
  });
}

/**
 * Membalik orientasi atas/bawah (`Upside Down`) untuk mode Continuous
 * tanpa mengubah data pola crochet.
 */
export function updateProjectContinuousUpsideDown(project: Project, upsideDown: boolean): Project {
  return touchProject({
    ...project,
    appearance: {
      ...project.appearance,
      continuousUpsideDown: upsideDown,
    },
  });
}
