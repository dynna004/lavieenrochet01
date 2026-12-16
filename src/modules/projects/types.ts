/**
 * Kontrak data utama untuk entitas `Project` yang disimpan di IndexedDB.
 * `CURRENT_SCHEMA_VERSION` dinaikkan setiap kali ada perubahan struktur data tersimpan.
 */
import type { AmigurumiPart, SafetyEyesConfig, StitchMarkerConfig } from "../parts";
import type { PatternDocument } from "../pattern-domain";

export const CURRENT_SCHEMA_VERSION = 1;

/** Mode konstruksi: bagian terpisah (Head, Body, dll.) atau satu pola berkelanjutan. */
export type ConstructionMode = "part-based" | "continuous";

export interface ProjectAppearance {
  defaultColor: string;
  safetyEyes?: SafetyEyesConfig;
  stitchMarker?: StitchMarkerConfig;
}

export interface Project {
  id: string;
  name: string;
  description?: string;
  constructionMode: ConstructionMode;
  parts: AmigurumiPart[];
  continuousPattern?: PatternDocument;
  appearance: ProjectAppearance;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProjectInput {
  name: string;
  description?: string;
  constructionMode: ConstructionMode;
}
