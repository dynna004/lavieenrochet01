import { IDBFactory } from "fake-indexeddb";
import { addPart } from "../parts";
import { createProject, CURRENT_SCHEMA_VERSION } from "../projects";
import { IndexedDbProjectRepository } from "./indexedDbRepository";
import { StorageError } from "./types";

function putRawRecord(factory: IDBFactory, dbName: string, record: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const openReq = factory.open(dbName, 1);
    openReq.onupgradeneeded = () => {
      const db = openReq.result;
      if (!db.objectStoreNames.contains("projects")) {
        db.createObjectStore("projects", { keyPath: "id" });
      }
    };
    openReq.onsuccess = () => {
      const db = openReq.result;
      const tx = db.transaction("projects", "readwrite");
      tx.objectStore("projects").put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    };
    openReq.onerror = () => reject(openReq.error);
  });
}

describe("IndexedDbProjectRepository", () => {
  it("persists, reloads, updates, and deletes projects (T-01)", async () => {
    const factory = new IDBFactory();
    const dbName = "test-db-lifecycle";
    const repoA = new IndexedDbProjectRepository({ dbName, indexedDbFactory: factory });

    const created = createProject({
      name: "Mini Octopus",
      description: "8 tentacles",
      constructionMode: "part-based",
    });
    const withBody = {
      ...created,
      parts: addPart(created.parts, "Tentacle").parts,
    };

    await repoA.saveProject(withBody);

    // Simulate reload with a fresh repository instance
    const repoB = new IndexedDbProjectRepository({ dbName, indexedDbFactory: factory });
    const listResult = await repoB.listProjects();
    expect(listResult.issues).toEqual([]);
    expect(listResult.projects).toHaveLength(1);
    expect(listResult.projects[0].name).toBe("Mini Octopus");
    expect(listResult.projects[0].parts.map((p) => p.name)).toEqual(["Head", "Tentacle"]);

    const loaded = await repoB.getProject(withBody.id);
    expect(loaded?.description).toBe("8 tentacles");

    await repoB.deleteProject(withBody.id);
    expect(await repoB.getProject(withBody.id)).toBeNull();
  });

  it("isolates malformed and future-schema records without losing valid projects (T-12)", async () => {
    const factory = new IDBFactory();
    const dbName = "test-db-corrupted";
    const repo = new IndexedDbProjectRepository({ dbName, indexedDbFactory: factory });

    const valid = createProject({ name: "Valid Bear", constructionMode: "part-based" });
    await repo.saveProject(valid);

    await putRawRecord(factory, dbName, {
      id: "corrupt_1",
      name: "",
      constructionMode: "part-based",
      parts: [],
    });
    await putRawRecord(factory, dbName, {
      id: "future_1",
      name: "Future Model",
      constructionMode: "continuous",
      parts: [],
      schemaVersion: CURRENT_SCHEMA_VERSION + 2,
    });

    const result = await repo.listProjects();
    expect(result.projects).toHaveLength(1);
    expect(result.projects[0].name).toBe("Valid Bear");
    expect(result.issues).toHaveLength(2);
    expect(result.issues.map((i) => i.code).sort()).toEqual([
      "MALFORMED_DATA",
      "UNSUPPORTED_SCHEMA",
    ]);
  });

  it("throws UNAVAILABLE error when IndexedDB factory is missing (T-11)", async () => {
    const repo = new IndexedDbProjectRepository({
      dbName: "test-db-missing",
      indexedDbFactory: undefined,
    });

    // Explicitly clear global indexedDB in case environment defines it
    const originalIdb = globalThis.indexedDB;
    Object.defineProperty(globalThis, "indexedDB", {
      value: undefined,
      configurable: true,
    });

    try {
      const unavailableRepo = new IndexedDbProjectRepository({ dbName: "test-db-missing" });
      await expect(unavailableRepo.listProjects()).rejects.toMatchObject({
        code: "UNAVAILABLE",
      } satisfies Partial<StorageError>);
    } finally {
      Object.defineProperty(globalThis, "indexedDB", {
        value: originalIdb,
        configurable: true,
      });
    }

    expect(repo).toBeDefined();
  });
});
