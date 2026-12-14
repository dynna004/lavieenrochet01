/**
 * Implementasi penyimpanan lokal berbasis IndexedDB bawaan browser.
 * Membungkus API event/callback IndexedDB menjadi async/await (Promise) di balik
 * antarmuka `ProjectRepository` agar komponen React tidak terikat langsung ke IndexedDB.
 */
import type { Project } from "../projects";
import { migrateProjectRecord } from "./migration";
import {
  StorageError,
  type CorruptedRecordNotice,
  type ListProjectsResult,
  type ProjectRepository,
} from "./types";

const DEFAULT_DB_NAME = "amigurumi-3d-studio";
const DB_VERSION = 1;
const PROJECTS_STORE = "projects";

export interface IndexedDbRepositoryOptions {
  dbName?: string;
  indexedDbFactory?: IDBFactory;
}

export class IndexedDbProjectRepository implements ProjectRepository {
  private readonly dbName: string;
  private readonly factory?: IDBFactory;

  constructor(options: IndexedDbRepositoryOptions = {}) {
    this.dbName = options.dbName ?? DEFAULT_DB_NAME;
    this.factory =
      options.indexedDbFactory ?? (typeof indexedDB !== "undefined" ? indexedDB : undefined);
  }

  /** Membuka koneksi database dan membuat object store "projects" jika baru pertama kali dipakai. */
  private openDatabase(): Promise<IDBDatabase> {
    if (!this.factory) {
      return Promise.reject(
        new StorageError(
          "UNAVAILABLE",
          "IndexedDB is not available in this browser environment.",
          "Your work remains in memory for this session. Use a standard browser window with storage enabled to persist projects.",
        ),
      );
    }

    return new Promise((resolve, reject) => {
      let request: IDBOpenDBRequest;
      try {
        request = this.factory!.open(this.dbName, DB_VERSION);
      } catch (error) {
        reject(
          new StorageError(
            "UNAVAILABLE",
            error instanceof Error ? error.message : "Unable to open local database.",
            "Check browser storage permissions or exit private browsing mode.",
          ),
        );
        return;
      }

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(PROJECTS_STORE)) {
          db.createObjectStore(PROJECTS_STORE, { keyPath: "id" });
        }
      };

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = () => {
        reject(
          new StorageError(
            "UNAVAILABLE",
            request.error?.message ?? "Failed to open IndexedDB.",
            "Reload the page or verify browser storage permissions.",
          ),
        );
      };
    });
  }

  /**
   * Membaca seluruh proyek dari IndexedDB.
   * Setiap record melewati `migrateProjectRecord`; jika ada 1 record rusak, record itu dicatat
   * di `issues` tanpa menggagalkan pemuatan proyek lain yang valid (skenario T-12).
   */
  async listProjects(): Promise<ListProjectsResult> {
    const db = await this.openDatabase();
    try {
      const rawRecords = await new Promise<unknown[]>((resolve, reject) => {
        const tx = db.transaction(PROJECTS_STORE, "readonly");
        const store = tx.objectStore(PROJECTS_STORE);
        const request = store.getAll();

        request.onsuccess = () => resolve(request.result as unknown[]);
        request.onerror = () =>
          reject(
            new StorageError(
              "READ_FAILED",
              request.error?.message ?? "Failed to read projects from IndexedDB.",
              "Try reloading the page.",
            ),
          );
      });

      const projects: Project[] = [];
      const issues: CorruptedRecordNotice[] = [];

      for (const raw of rawRecords) {
        try {
          projects.push(migrateProjectRecord(raw));
        } catch (error) {
          const recordId =
            typeof raw === "object" &&
            raw !== null &&
            "id" in raw &&
            typeof (raw as { id?: unknown }).id === "string"
              ? (raw as { id: string }).id
              : undefined;

          if (
            error instanceof StorageError &&
            (error.code === "MALFORMED_DATA" || error.code === "UNSUPPORTED_SCHEMA")
          ) {
            issues.push({
              recordId,
              code: error.code,
              message: error.message,
              recoveryHint: error.recoveryHint,
            });
          } else {
            issues.push({
              recordId,
              code: "MALFORMED_DATA",
              message: "An unreadable project record was skipped.",
              recoveryHint: "Valid projects remain available. Remove corrupted records if needed.",
            });
          }
        }
      }

      projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return { projects, issues };
    } finally {
      db.close();
    }
  }

  async getProject(id: string): Promise<Project | null> {
    const db = await this.openDatabase();
    try {
      const raw = await new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction(PROJECTS_STORE, "readonly");
        const store = tx.objectStore(PROJECTS_STORE);
        const request = store.get(id);

        request.onsuccess = () => resolve(request.result);
        request.onerror = () =>
          reject(
            new StorageError(
              "READ_FAILED",
              request.error?.message ?? "Failed to load project from IndexedDB.",
              "Try returning to the dashboard and reopening the project.",
            ),
          );
      });

      if (raw === undefined || raw === null) {
        return null;
      }

      return migrateProjectRecord(raw);
    } finally {
      db.close();
    }
  }

  /** Menyimpan atau memperbarui (upsert) 1 proyek berdasarkan keyPath `id`. */
  async saveProject(project: Project): Promise<void> {
    const db = await this.openDatabase();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(PROJECTS_STORE, "readwrite");
        const store = tx.objectStore(PROJECTS_STORE);
        store.put(project);

        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(
            new StorageError(
              "WRITE_FAILED",
              tx.error?.message ?? "Failed to save project to IndexedDB.",
              "Your changes remain in memory. Retry saving or check available browser storage space.",
            ),
          );
        tx.onabort = () =>
          reject(
            new StorageError(
              "WRITE_FAILED",
              tx.error?.message ?? "Save transaction was aborted.",
              "Your changes remain in memory. Retry saving.",
            ),
          );
      });
    } finally {
      db.close();
    }
  }

  /** Menghapus proyek dari IndexedDB secara permanen berdasarkan `id`. */
  async deleteProject(id: string): Promise<void> {
    const db = await this.openDatabase();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(PROJECTS_STORE, "readwrite");
        const store = tx.objectStore(PROJECTS_STORE);
        store.delete(id);

        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(
            new StorageError(
              "DELETE_FAILED",
              tx.error?.message ?? "Failed to delete project from IndexedDB.",
              "Try deleting the project again.",
            ),
          );
        tx.onabort = () =>
          reject(
            new StorageError(
              "DELETE_FAILED",
              tx.error?.message ?? "Delete transaction was aborted.",
              "Try deleting the project again.",
            ),
          );
      });
    } finally {
      db.close();
    }
  }
}
