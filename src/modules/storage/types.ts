import type { Project } from "../projects";

export type StorageErrorCode =
  | "UNAVAILABLE"
  | "READ_FAILED"
  | "WRITE_FAILED"
  | "DELETE_FAILED"
  | "MALFORMED_DATA"
  | "UNSUPPORTED_SCHEMA";

export class StorageError extends Error {
  readonly code: StorageErrorCode;
  readonly recoveryHint: string;

  constructor(code: StorageErrorCode, message: string, recoveryHint: string) {
    super(message);
    this.name = "StorageError";
    this.code = code;
    this.recoveryHint = recoveryHint;
  }
}

export interface CorruptedRecordNotice {
  recordId?: string;
  code: "MALFORMED_DATA" | "UNSUPPORTED_SCHEMA";
  message: string;
  recoveryHint: string;
}

export interface ListProjectsResult {
  projects: Project[];
  issues: CorruptedRecordNotice[];
}

export interface ProjectRepository {
  listProjects(): Promise<ListProjectsResult>;
  getProject(id: string): Promise<Project | null>;
  saveProject(project: Project): Promise<void>;
  deleteProject(id: string): Promise<void>;
}
