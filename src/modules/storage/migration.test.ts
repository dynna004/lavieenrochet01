import { createProject, CURRENT_SCHEMA_VERSION } from "../projects";
import { migrateProjectRecord } from "./migration";
import { StorageError } from "./types";

describe("migrateProjectRecord", () => {
  it("accepts and normalizes a valid current-schema project", () => {
    const project = createProject({
      name: "Bunny",
      description: "Soft cotton bunny",
      constructionMode: "part-based",
    });

    const migrated = migrateProjectRecord(project);
    expect(migrated.id).toBe(project.id);
    expect(migrated.name).toBe("Bunny");
    expect(migrated.description).toBe("Soft cotton bunny");
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.parts).toHaveLength(1);
  });

  it("preserves valid measurement configuration and clamps out-of-range values safely", () => {
    const base = createProject({
      name: "Chick",
      constructionMode: "continuous",
    });

    const migratedValid = migrateProjectRecord({
      ...base,
      appearance: {
        ...base.appearance,
        measurement: {
          showRuler: true,
          unit: "mm",
          scHeightMm: 3.6,
          scope: "active-part",
        },
      },
    });
    expect(migratedValid.appearance.measurement).toEqual({
      showRuler: true,
      unit: "mm",
      scHeightMm: 3.6,
      scope: "active-part",
    });

    const migratedClamped = migrateProjectRecord({
      ...base,
      appearance: {
        ...base.appearance,
        measurement: {
          showRuler: "yes",
          unit: "yards",
          scHeightMm: 999,
          scope: "invalid",
        },
      },
    });
    expect(migratedClamped.appearance.measurement).toEqual({
      showRuler: false,
      unit: "cm",
      scHeightMm: 25,
      scope: "assembly",
    });
  });

  it("migrates a legacy schemaVersion 0 record with missing optional defaults", () => {
    const legacyRecord = {
      id: "proj_legacy",
      name: "Legacy Cat",
      constructionMode: "part-based",
      schemaVersion: 0,
      parts: [
        {
          id: "part_1",
          name: "Head",
          pattern: { id: "pat_1", instructions: [] },
        },
      ],
    };

    const migrated = migrateProjectRecord(legacyRecord);
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.parts[0].visible).toBe(true);
    expect(migrated.parts[0].order).toBe(0);
    expect(migrated.parts[0].appearance.color).toMatch(/^#/);
    expect(migrated.continuousPattern).toBeDefined();
    expect(migrated.appearance.defaultColor).toMatch(/^#/);
  });

  it("throws UNSUPPORTED_SCHEMA for a newer schema version", () => {
    const futureProject = {
      ...createProject({ name: "Future Bear", constructionMode: "continuous" }),
      schemaVersion: CURRENT_SCHEMA_VERSION + 5,
    };

    expect(() => migrateProjectRecord(futureProject)).toThrow(StorageError);
    try {
      migrateProjectRecord(futureProject);
    } catch (error) {
      expect(error).toBeInstanceOf(StorageError);
      expect((error as StorageError).code).toBe("UNSUPPORTED_SCHEMA");
      expect((error as StorageError).recoveryHint).toContain("Update");
    }
  });

  it("throws MALFORMED_DATA for corrupted records", () => {
    expect(() => migrateProjectRecord(null)).toThrow(StorageError);
    expect(() =>
      migrateProjectRecord({ id: "p1", name: "", constructionMode: "part-based", parts: [] }),
    ).toThrow(StorageError);
    expect(() =>
      migrateProjectRecord({ id: "p1", name: "Broken", constructionMode: "unknown", parts: [] }),
    ).toThrow(StorageError);
    expect(() =>
      migrateProjectRecord({
        id: "p1",
        name: "Broken Parts",
        constructionMode: "part-based",
        parts: "not-an-array",
      }),
    ).toThrow(StorageError);
  });
});
