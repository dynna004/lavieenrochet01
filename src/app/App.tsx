/**
 * Komponen root aplikasi — pusat kendali state proyek, navigasi Dashboard <-> Workspace,
 * serta penghubung antara aksi UI, logika domain, dan penyimpanan lokal IndexedDB.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addPart,
  duplicatePart,
  removePart,
  renamePart,
  reorderPart,
  togglePartVisibility,
  updatePartColor,
  updatePartTransform,
  type PartTransform,
} from "../modules/parts";
import type { PatternDocument } from "../modules/pattern-domain";
import {
  createProject,
  DashboardView,
  switchConstructionMode,
  touchProject,
  updateProjectDefaultColor,
  updateProjectMetadata,
  WorkspaceView,
  type ConstructionMode,
  type CreateProjectInput,
  type Project,
  type SaveStatus,
} from "../modules/projects";
import {
  IndexedDbProjectRepository,
  StorageError,
  type CorruptedRecordNotice,
  type ProjectRepository,
} from "../modules/storage";

interface AppProps {
  repository?: ProjectRepository;
}

interface UiStorageError {
  message: string;
  recoveryHint: string;
}

function toUiStorageError(error: unknown, fallbackMessage: string): UiStorageError {
  if (error instanceof StorageError) {
    return {
      message: error.message,
      recoveryHint: error.recoveryHint,
    };
  }

  return {
    message: error instanceof Error ? error.message : fallbackMessage,
    recoveryHint: "Your in-memory changes remain intact. Try saving again.",
  };
}

export function App({ repository }: AppProps) {
  // Dependency Injection: default pakai IndexedDB asli, atau terima repo tiruan saat testing
  const repo = useMemo(() => repository ?? new IndexedDbProjectRepository(), [repository]);

  const [projects, setProjects] = useState<Project[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState<UiStorageError | null>(null);
  const [corruptedIssues, setCorruptedIssues] = useState<CorruptedRecordNotice[]>([]);

  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activePartId, setActivePartId] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [saveError, setSaveError] = useState<UiStorageError | null>(null);
  // Mencegah pemanggilan setState jika komponen sudah unmount saat Promise storage selesai
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadProjects = useCallback(async () => {
    setIsLoading(true);
    setDashboardError(null);
    try {
      const result = await repo.listProjects();
      if (!isMountedRef.current) return;
      setProjects(result.projects);
      setCorruptedIssues(result.issues);
    } catch (error) {
      if (!isMountedRef.current) return;
      setDashboardError(toUiStorageError(error, "Failed to load projects from browser storage."));
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [repo]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const activeProject = useMemo(
    () => projects.find((project) => project.id === activeProjectId) ?? null,
    [projects, activeProjectId],
  );

  /**
   * Menyimpan proyek ke IndexedDB.
   * Jika penyimpanan gagal (mis. kuota penuh), state di memori TIDAK dihapus agar pekerjaan aman,
   * lalu status berubah menjadi "error" dengan tombol Retry Save (skenario T-11).
   */
  const persistProject = useCallback(
    async (projectToSave: Project) => {
      setSaveStatus("saving");
      setSaveError(null);
      try {
        await repo.saveProject(projectToSave);
        if (!isMountedRef.current) return;
        setSaveStatus("saved");
      } catch (error) {
        if (!isMountedRef.current) return;
        setSaveStatus("error");
        setSaveError(toUiStorageError(error, "Failed to save project."));
      }
    },
    [repo],
  );

  const commitActiveProjectUpdate = useCallback(
    (updater: (current: Project) => Project) => {
      if (!activeProject) {
        return;
      }

      const nextProject = updater(activeProject);
      setProjects((prev) =>
        prev
          .map((item) => (item.id === nextProject.id ? nextProject : item))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      );
      void persistProject(nextProject);
    },
    [activeProject, persistProject],
  );

  const handleCreateProject = async (input: CreateProjectInput) => {
    const created = createProject(input);
    setProjects((prev) => [created, ...prev]);
    setActiveProjectId(created.id);
    setActivePartId(created.parts[0]?.id ?? null);
    await persistProject(created);
  };

  const handleOpenProject = (projectId: string) => {
    const target = projects.find((project) => project.id === projectId);
    if (!target) {
      return;
    }

    setActiveProjectId(target.id);
    setActivePartId(target.parts[0]?.id ?? null);
    setSaveStatus("saved");
    setSaveError(null);
  };

  const handleRenameProjectFromDashboard = async (
    projectId: string,
    name: string,
    description?: string,
  ) => {
    const target = projects.find((project) => project.id === projectId);
    if (!target) {
      return;
    }

    const updated = updateProjectMetadata(target, name, description);
    setProjects((prev) =>
      prev
        .map((item) => (item.id === updated.id ? updated : item))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    );

    try {
      await repo.saveProject(updated);
      setDashboardError(null);
    } catch (error) {
      setDashboardError(toUiStorageError(error, "Failed to save renamed project."));
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    try {
      await repo.deleteProject(projectId);
      setProjects((prev) => prev.filter((item) => item.id !== projectId));
      if (activeProjectId === projectId) {
        setActiveProjectId(null);
        setActivePartId(null);
      }
      setDashboardError(null);
    } catch (error) {
      setDashboardError(toUiStorageError(error, "Failed to delete project."));
    }
  };

  const handleChangeConstructionMode = (mode: ConstructionMode) => {
    commitActiveProjectUpdate((current) => switchConstructionMode(current, mode));
    if (mode === "part-based" && activeProject && !activePartId) {
      setActivePartId(activeProject.parts[0]?.id ?? null);
    }
  };

  const handleAddPart = (name: string) => {
    if (!activeProject) {
      return;
    }

    const { parts, createdPart } = addPart(activeProject.parts, name);
    setActivePartId(createdPart.id);
    commitActiveProjectUpdate((current) =>
      touchProject({
        ...current,
        parts,
      }),
    );
  };

  const handleRenamePart = (partId: string, nextName: string) => {
    commitActiveProjectUpdate((current) =>
      touchProject({
        ...current,
        parts: renamePart(current.parts, partId, nextName),
      }),
    );
  };

  /** Menduplikasi part (beserta pola & warna) dan langsung memilih salinan barunya. */
  const handleDuplicatePart = (partId: string) => {
    if (!activeProject) {
      return;
    }

    const result = duplicatePart(activeProject.parts, partId);
    if (!result) {
      return;
    }

    setActivePartId(result.duplicatedPart.id);
    commitActiveProjectUpdate((current) =>
      touchProject({
        ...current,
        parts: result.parts,
      }),
    );
  };

  const handleReorderPart = (partId: string, direction: "up" | "down") => {
    commitActiveProjectUpdate((current) =>
      touchProject({
        ...current,
        parts: reorderPart(current.parts, partId, direction),
      }),
    );
  };

  const handleRemovePart = (partId: string) => {
    if (!activeProject) {
      return;
    }

    const { parts, nextActivePartId } = removePart(activeProject.parts, partId, activePartId);
    setActivePartId(nextActivePartId);
    commitActiveProjectUpdate((current) =>
      touchProject({
        ...current,
        parts,
      }),
    );
  };

  /** Memperbarui transformasi 3D part tertentu dan menyimpannya ke IndexedDB. */
  const handleUpdatePartTransform = useCallback(
    (partId: string, nextTransform: PartTransform) => {
      commitActiveProjectUpdate((current) =>
        touchProject({
          ...current,
          parts: updatePartTransform(current.parts, partId, nextTransform),
        }),
      );
    },
    [commitActiveProjectUpdate],
  );

  /** Mengubah warna benang satu part tanpa mengubah data pola (FR-10 / T-10). */
  const handleUpdatePartColor = useCallback(
    (partId: string, nextColor: string) => {
      commitActiveProjectUpdate((current) =>
        touchProject({
          ...current,
          parts: updatePartColor(current.parts, partId, nextColor),
        }),
      );
    },
    [commitActiveProjectUpdate],
  );

  /** Mengubah warna benang pada mode Continuous tanpa mengubah data pola (FR-10). */
  const handleUpdateContinuousColor = useCallback(
    (nextColor: string) => {
      commitActiveProjectUpdate((current) => updateProjectDefaultColor(current, nextColor));
    },
    [commitActiveProjectUpdate],
  );

  /** Menampilkan atau menyembunyikan part tertentu di 3D Preview. */
  const handleTogglePartVisibility = useCallback(
    (partId: string) => {
      commitActiveProjectUpdate((current) =>
        touchProject({
          ...current,
          parts: togglePartVisibility(current.parts, partId),
        }),
      );
    },
    [commitActiveProjectUpdate],
  );

  /**
   * Memperbarui `PatternDocument` milik target aktif (part aktif pada mode part-based,
   * atau `continuousPattern` pada mode continuous) lalu otomatis menyimpannya ke IndexedDB.
   */
  const handleUpdateActivePattern = useCallback(
    (nextPattern: PatternDocument) => {
      commitActiveProjectUpdate((current) => {
        if (current.constructionMode === "continuous") {
          return touchProject({
            ...current,
            continuousPattern: nextPattern,
          });
        }

        if (!activePartId) {
          return current;
        }

        return touchProject({
          ...current,
          parts: current.parts.map((part) =>
            part.id === activePartId ? { ...part, pattern: nextPattern } : part,
          ),
        });
      });
    },
    [activePartId, commitActiveProjectUpdate],
  );

  if (activeProject) {
    return (
      <WorkspaceView
        project={activeProject}
        activePartId={activePartId}
        saveStatus={saveStatus}
        saveError={saveError}
        onBackToDashboard={() => {
          setActiveProjectId(null);
          setActivePartId(null);
          setSaveError(null);
        }}
        onSaveNow={() => persistProject(activeProject)}
        onRenameProject={(name) =>
          commitActiveProjectUpdate((current) =>
            updateProjectMetadata(current, name, current.description),
          )
        }
        onChangeConstructionMode={handleChangeConstructionMode}
        onSelectPart={setActivePartId}
        onAddPart={handleAddPart}
        onRenamePart={handleRenamePart}
        onDuplicatePart={handleDuplicatePart}
        onReorderPart={handleReorderPart}
        onTogglePartVisibility={handleTogglePartVisibility}
        onRemovePart={handleRemovePart}
        onUpdatePartTransform={handleUpdatePartTransform}
        onUpdatePartColor={handleUpdatePartColor}
        onUpdateContinuousColor={handleUpdateContinuousColor}
        onUpdateActivePattern={handleUpdateActivePattern}
      />
    );
  }

  return (
    <DashboardView
      projects={projects}
      isLoading={isLoading}
      storageError={dashboardError}
      corruptedIssues={corruptedIssues}
      onCreateProject={handleCreateProject}
      onOpenProject={handleOpenProject}
      onRenameProject={handleRenameProjectFromDashboard}
      onDeleteProject={handleDeleteProject}
      onRetryLoad={loadProjects}
    />
  );
}
