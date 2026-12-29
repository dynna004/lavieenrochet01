/**
 * Validasi dan migrasi skema data proyek yang dibaca dari IndexedDB.
 * Berfungsi sebagai "penjaga gerbang" agar data lama (schemaVersion 0) otomatis diperbarui,
 * sementara data rusak atau versi masa depan ditolak secara aman dengan panduan pemulihan.
 */
import {
  DEFAULT_PART_COLORS,
  DEFAULT_PART_ROTATION,
  DEFAULT_PART_Y_STEP,
  DEFAULT_SAFETY_EYES,
  DEFAULT_STITCH_MARKER,
  type AmigurumiPart,
  type SafetyEyesConfig,
  type StitchMarkerConfig,
  type Vector3Tuple,
} from "../parts";
import { createEmptyPatternDocument, type PatternDocument } from "../pattern-domain";
import {
  CURRENT_SCHEMA_VERSION,
  DEFAULT_MEASUREMENT_CONFIG,
  type ConstructionMode,
  type MeasurementConfig,
  type MeasurementScope,
  type MeasurementUnit,
  type Project,
  type StuffingMode,
} from "../projects";
import { StorageError } from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isVector3Tuple(value: unknown): value is Vector3Tuple {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((item) => typeof item === "number" && Number.isFinite(item))
  );
}

function isConstructionMode(value: unknown): value is ConstructionMode {
  return value === "part-based" || value === "continuous";
}

function validateStuffingMode(value: unknown): StuffingMode | undefined {
  if (value === "auto" || value === "stuffed" || value === "open") {
    return value;
  }
  return undefined;
}

/** Memvalidasi konfigurasi alat ukur tinggi & kalibrasi benang dari penyimpanan lokal secara aman. */
function validateMeasurementConfig(value: unknown): MeasurementConfig | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const showRuler =
    typeof value.showRuler === "boolean" ? value.showRuler : DEFAULT_MEASUREMENT_CONFIG.showRuler;
  const unit: MeasurementUnit =
    value.unit === "cm" || value.unit === "mm" || value.unit === "in"
      ? value.unit
      : DEFAULT_MEASUREMENT_CONFIG.unit;
  const scHeightMm =
    typeof value.scHeightMm === "number" && Number.isFinite(value.scHeightMm)
      ? Math.min(25, Math.max(1, Number(value.scHeightMm.toFixed(4))))
      : DEFAULT_MEASUREMENT_CONFIG.scHeightMm;
  const scope: MeasurementScope =
    value.scope === "assembly" || value.scope === "active-part"
      ? value.scope
      : DEFAULT_MEASUREMENT_CONFIG.scope;

  return {
    showRuler,
    unit,
    scHeightMm,
    scope,
  };
}

/** Memvalidasi konfigurasi opsional Safety Eyes dari penyimpanan lokal secara aman. */
function validateSafetyEyes(value: unknown): SafetyEyesConfig | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const enabled = typeof value.enabled === "boolean" ? value.enabled : DEFAULT_SAFETY_EYES.enabled;
  const roundNumber =
    typeof value.roundNumber === "number" &&
    Number.isFinite(value.roundNumber) &&
    value.roundNumber >= 1
      ? Number(value.roundNumber.toFixed(2))
      : DEFAULT_SAFETY_EYES.roundNumber;
  const stitchSpacing =
    typeof value.stitchSpacing === "number" &&
    Number.isFinite(value.stitchSpacing) &&
    value.stitchSpacing >= 1
      ? Math.min(24, Math.max(1, value.stitchSpacing))
      : DEFAULT_SAFETY_EYES.stitchSpacing;
  const sizeMm =
    typeof value.sizeMm === "number" && Number.isFinite(value.sizeMm) && value.sizeMm >= 4
      ? Math.min(20, Math.max(4, value.sizeMm))
      : DEFAULT_SAFETY_EYES.sizeMm;
  const color =
    typeof value.color === "string" && value.color.trim().length > 0
      ? value.color.trim()
      : DEFAULT_SAFETY_EYES.color;
  const facingAngleDeg =
    typeof value.facingAngleDeg === "number" && Number.isFinite(value.facingAngleDeg)
      ? Math.min(180, Math.max(-180, value.facingAngleDeg))
      : DEFAULT_SAFETY_EYES.facingAngleDeg;

  return {
    enabled,
    roundNumber,
    stitchSpacing,
    sizeMm,
    color,
    facingAngleDeg,
  };
}

/** Memvalidasi konfigurasi opsional Titik Awal Round (Stitch Marker) & Geser Spiral dari penyimpanan lokal. */
function validateStitchMarker(value: unknown): StitchMarkerConfig | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const showMarker =
    typeof value.showMarker === "boolean" ? value.showMarker : DEFAULT_STITCH_MARKER.showMarker;
  const startAngleDeg =
    typeof value.startAngleDeg === "number" && Number.isFinite(value.startAngleDeg)
      ? Math.min(180, Math.max(-180, Number(value.startAngleDeg.toFixed(1))))
      : DEFAULT_STITCH_MARKER.startAngleDeg;
  const spiralDriftStitches =
    typeof value.spiralDriftStitches === "number" && Number.isFinite(value.spiralDriftStitches)
      ? Math.min(0.5, Math.max(-0.5, Number(value.spiralDriftStitches.toFixed(2))))
      : DEFAULT_STITCH_MARKER.spiralDriftStitches;
  const markerColor =
    typeof value.markerColor === "string" && value.markerColor.trim().length > 0
      ? value.markerColor.trim()
      : DEFAULT_STITCH_MARKER.markerColor;

  return {
    showMarker,
    startAngleDeg,
    spiralDriftStitches,
    markerColor,
  };
}

function validatePatternDocument(value: unknown): PatternDocument {
  if (!isRecord(value)) {
    throw new StorageError(
      "MALFORMED_DATA",
      "Stored pattern document is not an object.",
      "Create a new project or remove the corrupted record from browser storage.",
    );
  }

  if (typeof value.id !== "string" || value.id.trim().length === 0) {
    throw new StorageError(
      "MALFORMED_DATA",
      "Stored pattern document is missing a valid id.",
      "Create a new project or remove the corrupted record from browser storage.",
    );
  }

  if (!Array.isArray(value.instructions)) {
    throw new StorageError(
      "MALFORMED_DATA",
      "Stored pattern document instructions must be an array.",
      "Create a new project or remove the corrupted record from browser storage.",
    );
  }

  return {
    id: value.id,
    instructions: value.instructions,
    metadata: isRecord(value.metadata)
      ? {
          notes: typeof value.metadata.notes === "string" ? value.metadata.notes : undefined,
          source: typeof value.metadata.source === "string" ? value.metadata.source : undefined,
        }
      : undefined,
  };
}

function validatePart(value: unknown, fallbackOrder: number): AmigurumiPart {
  if (!isRecord(value)) {
    throw new StorageError(
      "MALFORMED_DATA",
      "Stored project contains an invalid part entry.",
      "Create a new project or remove the corrupted record from browser storage.",
    );
  }

  if (typeof value.id !== "string" || value.id.trim().length === 0) {
    throw new StorageError(
      "MALFORMED_DATA",
      "Stored part is missing a valid id.",
      "Create a new project or remove the corrupted record from browser storage.",
    );
  }

  if (typeof value.name !== "string" || value.name.trim().length === 0) {
    throw new StorageError(
      "MALFORMED_DATA",
      "Stored part is missing a valid name.",
      "Create a new project or remove the corrupted record from browser storage.",
    );
  }

  const pattern = validatePatternDocument(value.pattern);

  const transformRecord = isRecord(value.transform) ? value.transform : null;
  const position: Vector3Tuple =
    transformRecord && isVector3Tuple(transformRecord.position)
      ? transformRecord.position
      : [0, (fallbackOrder + 1) * DEFAULT_PART_Y_STEP, 0];
  const rotation: Vector3Tuple =
    transformRecord && isVector3Tuple(transformRecord.rotation)
      ? transformRecord.rotation
      : [...DEFAULT_PART_ROTATION];
  const scale: Vector3Tuple =
    transformRecord && isVector3Tuple(transformRecord.scale) ? transformRecord.scale : [1, 1, 1];

  const appearanceRecord = isRecord(value.appearance) ? value.appearance : null;
  const color =
    appearanceRecord && typeof appearanceRecord.color === "string" && appearanceRecord.color.trim()
      ? appearanceRecord.color
      : DEFAULT_PART_COLORS[fallbackOrder % DEFAULT_PART_COLORS.length];
  const safetyEyes = appearanceRecord ? validateSafetyEyes(appearanceRecord.safetyEyes) : undefined;
  const stitchMarker = appearanceRecord
    ? validateStitchMarker(appearanceRecord.stitchMarker)
    : undefined;

  const order =
    typeof value.order === "number" && Number.isInteger(value.order) && value.order >= 0
      ? value.order
      : fallbackOrder;

  const visible = typeof value.visible === "boolean" ? value.visible : true;

  return {
    id: value.id,
    name: value.name.trim(),
    pattern,
    transform: { position, rotation, scale },
    appearance: {
      color,
      ...(safetyEyes ? { safetyEyes } : {}),
      ...(stitchMarker ? { stitchMarker } : {}),
    },
    order,
    visible,
  };
}

/**
 * Memvalidasi dan memigrasi 1 record mentah (`unknown`) dari IndexedDB menjadi objek `Project` yang aman.
 * Melempar `StorageError` ("UNSUPPORTED_SCHEMA" atau "MALFORMED_DATA") jika tidak dapat dipulihkan.
 */
export function migrateProjectRecord(raw: unknown): Project {
  if (!isRecord(raw)) {
    throw new StorageError(
      "MALFORMED_DATA",
      "Stored project record is corrupted and cannot be read.",
      "Other projects remain safe. You may continue working or delete the corrupted entry.",
    );
  }

  const rawVersion = raw.schemaVersion;
  if (rawVersion !== undefined) {
    if (typeof rawVersion !== "number" || !Number.isInteger(rawVersion) || rawVersion < 0) {
      throw new StorageError(
        "MALFORMED_DATA",
        "Stored project has an invalid schemaVersion value.",
        "This record cannot be migrated automatically. Keep a backup before clearing browser storage.",
      );
    }

    if (rawVersion > CURRENT_SCHEMA_VERSION) {
      throw new StorageError(
        "UNSUPPORTED_SCHEMA",
        `Project uses schema version ${rawVersion}, which is newer than supported version ${CURRENT_SCHEMA_VERSION}.`,
        "Update Amigurumi 3D Studio to a newer version before opening this project.",
      );
    }
  }

  if (typeof raw.id !== "string" || raw.id.trim().length === 0) {
    throw new StorageError(
      "MALFORMED_DATA",
      "Stored project is missing a valid id.",
      "Create a new project or remove the corrupted entry from local storage.",
    );
  }

  if (typeof raw.name !== "string" || raw.name.trim().length === 0) {
    throw new StorageError(
      "MALFORMED_DATA",
      "Stored project is missing a valid name.",
      "Create a new project or remove the corrupted entry from local storage.",
    );
  }

  if (!isConstructionMode(raw.constructionMode)) {
    throw new StorageError(
      "MALFORMED_DATA",
      "Stored project has an unsupported construction mode.",
      "Create a new project or remove the corrupted entry from local storage.",
    );
  }

  if (!Array.isArray(raw.parts)) {
    throw new StorageError(
      "MALFORMED_DATA",
      "Stored project parts field is not an array.",
      "Create a new project or remove the corrupted entry from local storage.",
    );
  }

  const migratedParts = raw.parts
    .map((part, index) => validatePart(part, index))
    .sort((a, b) => a.order - b.order)
    .map((part, index) => ({ ...part, order: index }));

  const continuousPattern =
    raw.continuousPattern !== undefined
      ? validatePatternDocument(raw.continuousPattern)
      : createEmptyPatternDocument();

  const appearanceRecord = isRecord(raw.appearance) ? raw.appearance : null;
  const defaultColor =
    appearanceRecord &&
    typeof appearanceRecord.defaultColor === "string" &&
    appearanceRecord.defaultColor.trim().length > 0
      ? appearanceRecord.defaultColor
      : DEFAULT_PART_COLORS[0];
  const projectSafetyEyes = appearanceRecord
    ? validateSafetyEyes(appearanceRecord.safetyEyes)
    : undefined;
  const projectStitchMarker = appearanceRecord
    ? validateStitchMarker(appearanceRecord.stitchMarker)
    : undefined;
  const projectStuffingMode = appearanceRecord
    ? validateStuffingMode(appearanceRecord.stuffingMode)
    : undefined;
  const projectMeasurement = appearanceRecord
    ? validateMeasurementConfig(appearanceRecord.measurement)
    : undefined;
  const projectContinuousUpsideDown =
    appearanceRecord && typeof appearanceRecord.continuousUpsideDown === "boolean"
      ? appearanceRecord.continuousUpsideDown
      : undefined;

  const fallbackIso = new Date().toISOString();
  const createdAt = typeof raw.createdAt === "string" ? raw.createdAt : fallbackIso;
  const updatedAt = typeof raw.updatedAt === "string" ? raw.updatedAt : createdAt;

  return {
    id: raw.id,
    name: raw.name.trim(),
    description:
      typeof raw.description === "string" && raw.description.trim().length > 0
        ? raw.description.trim()
        : undefined,
    constructionMode: raw.constructionMode,
    parts: migratedParts,
    continuousPattern,
    appearance: {
      defaultColor,
      ...(projectSafetyEyes ? { safetyEyes: projectSafetyEyes } : {}),
      ...(projectStitchMarker ? { stitchMarker: projectStitchMarker } : {}),
      ...(projectStuffingMode ? { stuffingMode: projectStuffingMode } : {}),
      ...(projectMeasurement ? { measurement: projectMeasurement } : {}),
      ...(projectContinuousUpsideDown !== undefined
        ? { continuousUpsideDown: projectContinuousUpsideDown }
        : {}),
    },
    schemaVersion: CURRENT_SCHEMA_VERSION,
    createdAt,
    updatedAt,
  };
}
