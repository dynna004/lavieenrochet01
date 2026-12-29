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
  updatePartSafetyEyes,
  updatePartStitchMarker,
  updatePartTransform,
  type PartTransform,
  type SafetyEyesConfig,
  type StitchMarkerConfig,
} from "../modules/parts";
import type { PatternDocument } from "../modules/pattern-domain";
import {
  createProject,
  DashboardView,
  switchConstructionMode,
  touchProject,
  updateProjectContinuousUpsideDown,
  updateProjectDefaultColor,
  updateProjectMeasurement,
  updateProjectMetadata,
  updateProjectSafetyEyes,
  updateProjectStitchMarker,
  updateProjectStuffingMode,
  WorkspaceView,
  type ConstructionMode,
  type CreateProjectInput,
  type MeasurementConfig,
  type Project,
  type SaveStatus,
  type StuffingMode,
} from "../modules/projects";
import {
  IndexedDbProjectRepository,
  StorageError,
  type CorruptedRecordNotice,
  type ProjectRepository,
} from "../modules/storage";
import {
  applyThemeToDocument,
  canRedo,
  canUndo,
  createHistory,
  getInitialTheme,
  pushHistory,
  redoHistory,
  replacePresent,
  saveThemePreference,
  undoHistory,
  type HistoryState,
  type ThemeMode,
} from "../shared";

interface AppProps {
  repository?: ProjectRepository;
}

interface UiStorageError {
  message: string;
  recoveryHint: string;
}

interface WorkspaceSnapshot {
  project: Project;
  activePartId: string | null;
}

function resolveValidPartId(project: Project, candidatePartId: string | null): string | null {
  if (candidatePartId && project.parts.some((part) => part.id === candidatePartId)) {
    return candidatePartId;
  }
  return project.parts[0]?.id ?? null;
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
  const [workspaceHistory, setWorkspaceHistory] = useState<HistoryState<WorkspaceSnapshot> | null>(
    null,
  );
  const workspaceHistoryRef = useRef<HistoryState<WorkspaceSnapshot> | null>(null);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [saveError, setSaveError] = useState<UiStorageError | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());
  // Mencegah pemanggilan setState jika komponen sudah unmount saat Promise storage selesai
  const isMountedRef = useRef(true);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === "dark" ? "light" : "dark";
      saveThemePreference(next);
      return next;
    });
  }, []);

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

  const resetWorkspaceHistory = useCallback((project: Project | null, partId: string | null) => {
    const nextHistory = project
      ? createHistory<WorkspaceSnapshot>({
          project,
          activePartId: resolveValidPartId(project, partId),
        })
      : null;
    workspaceHistoryRef.current = nextHistory;
    setWorkspaceHistory(nextHistory);
    setHistoryRevision(0);
  }, []);

  const commitActiveProjectUpdate = useCallback(
    (
      updater: (current: Project) => Project,
      resolveNextActivePartId?: (
        currentProject: Project,
        nextProject: Project,
        currentPartId: string | null,
      ) => string | null,
    ) => {
      const currentHistory = workspaceHistoryRef.current;
      if (!currentHistory) {
        return;
      }

      const currentProject = currentHistory.present.project;
      const nextProject = updater(currentProject);
      if (nextProject === currentProject) {
        return;
      }

      const nextPartId = resolveNextActivePartId
        ? resolveNextActivePartId(currentProject, nextProject, currentHistory.present.activePartId)
        : resolveValidPartId(nextProject, currentHistory.present.activePartId);

      const nextHistory = pushHistory(currentHistory, {
        project: nextProject,
        activePartId: nextPartId,
      });

      workspaceHistoryRef.current = nextHistory;
      setWorkspaceHistory(nextHistory);
      setActivePartId(nextPartId);
      setProjects((prev) =>
        prev
          .map((item) => (item.id === nextProject.id ? nextProject : item))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      );
      void persistProject(nextProject);
    },
    [persistProject],
  );

  const handleSelectPart = useCallback((partId: string) => {
    setActivePartId(partId);
    const currentHistory = workspaceHistoryRef.current;
    if (currentHistory && currentHistory.present.activePartId !== partId) {
      const updatedHistory = replacePresent(currentHistory, {
        ...currentHistory.present,
        activePartId: partId,
      });
      workspaceHistoryRef.current = updatedHistory;
      setWorkspaceHistory(updatedHistory);
    }
  }, []);

  const applyHistoryTransition = useCallback(
    (transition: (history: HistoryState<WorkspaceSnapshot>) => HistoryState<WorkspaceSnapshot>) => {
      const currentHistory = workspaceHistoryRef.current;
      if (!currentHistory) {
        return;
      }

      const nextHistory = transition(currentHistory);
      if (nextHistory === currentHistory) {
        return;
      }

      const restoredProject = touchProject(nextHistory.present.project);
      const nextPartId = resolveValidPartId(restoredProject, nextHistory.present.activePartId);
      const syncedHistory = replacePresent(nextHistory, {
        project: restoredProject,
        activePartId: nextPartId,
      });

      workspaceHistoryRef.current = syncedHistory;
      setWorkspaceHistory(syncedHistory);
      setActivePartId(nextPartId);
      setHistoryRevision((prev) => prev + 1);
      setProjects((prev) =>
        prev
          .map((item) => (item.id === restoredProject.id ? restoredProject : item))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      );
      void persistProject(restoredProject);
    },
    [persistProject],
  );

  const handleUndo = useCallback(() => {
    applyHistoryTransition(undoHistory);
  }, [applyHistoryTransition]);

  const handleRedo = useCallback(() => {
    applyHistoryTransition(redoHistory);
  }, [applyHistoryTransition]);

  const handleCreateProject = async (input: CreateProjectInput) => {
    const created = createProject(input);
    const initialPartId = created.parts[0]?.id ?? null;
    setProjects((prev) => [created, ...prev]);
    setActiveProjectId(created.id);
    setActivePartId(initialPartId);
    resetWorkspaceHistory(created, initialPartId);
    await persistProject(created);
  };

  const handleOpenProject = (projectId: string) => {
    const target = projects.find((project) => project.id === projectId);
    if (!target) {
      return;
    }

    const initialPartId = target.parts[0]?.id ?? null;
    setActiveProjectId(target.id);
    setActivePartId(initialPartId);
    resetWorkspaceHistory(target, initialPartId);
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
        resetWorkspaceHistory(null, null);
      }
      setDashboardError(null);
    } catch (error) {
      setDashboardError(toUiStorageError(error, "Failed to delete project."));
    }
  };

  const handleChangeConstructionMode = (mode: ConstructionMode) => {
    commitActiveProjectUpdate(
      (current) => switchConstructionMode(current, mode),
      (_prev, next, currentPartId) =>
        mode === "part-based" ? resolveValidPartId(next, currentPartId) : currentPartId,
    );
  };

  const handleAddPart = (name: string) => {
    let createdPartId: string | null = null;
    commitActiveProjectUpdate(
      (current) => {
        const { parts, createdPart } = addPart(current.parts, name);
        createdPartId = createdPart.id;
        return touchProject({
          ...current,
          parts,
        });
      },
      () => createdPartId,
    );
  };

  const handleRenamePart = (partId: string, nextName: string) => {
    commitActiveProjectUpdate((current) => {
      const existing = current.parts.find((part) => part.id === partId);
      if (existing && existing.name === nextName.trim()) {
        return current;
      }

      return touchProject({
        ...current,
        parts: renamePart(current.parts, partId, nextName),
      });
    });
  };

  /** Menduplikasi part (beserta pola & warna) dan langsung memilih salinan barunya. */
  const handleDuplicatePart = (partId: string) => {
    let duplicatedPartId: string | null = null;
    commitActiveProjectUpdate(
      (current) => {
        const result = duplicatePart(current.parts, partId);
        if (!result) {
          return current;
        }
        duplicatedPartId = result.duplicatedPart.id;
        return touchProject({
          ...current,
          parts: result.parts,
        });
      },
      (_prev, next, currentPartId) => duplicatedPartId ?? resolveValidPartId(next, currentPartId),
    );
  };

  const handleReorderPart = (partId: string, direction: "up" | "down") => {
    commitActiveProjectUpdate((current) => {
      const reordered = reorderPart(current.parts, partId, direction);
      if (reordered === current.parts) {
        return current;
      }

      return touchProject({
        ...current,
        parts: reordered,
      });
    });
  };

  const handleRemovePart = (partId: string) => {
    let nextSelectedPartId: string | null = null;
    commitActiveProjectUpdate(
      (current) => {
        const currentPartId = workspaceHistoryRef.current?.present.activePartId ?? activePartId;
        const { parts, nextActivePartId } = removePart(current.parts, partId, currentPartId);
        nextSelectedPartId = nextActivePartId;
        return touchProject({
          ...current,
          parts,
        });
      },
      () => nextSelectedPartId,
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

  /** Memperbarui konfigurasi Mata Amigurumi (Safety Eyes) pada satu part. */
  const handleUpdatePartSafetyEyes = useCallback(
    (partId: string, nextEyes: SafetyEyesConfig) => {
      commitActiveProjectUpdate((current) =>
        touchProject({
          ...current,
          parts: updatePartSafetyEyes(current.parts, partId, nextEyes),
        }),
      );
    },
    [commitActiveProjectUpdate],
  );

  /** Memperbarui konfigurasi Titik Awal Round (Stitch Marker) & Geser Spiral pada satu part. */
  const handleUpdatePartStitchMarker = useCallback(
    (partId: string, nextMarker: StitchMarkerConfig) => {
      commitActiveProjectUpdate((current) =>
        touchProject({
          ...current,
          parts: updatePartStitchMarker(current.parts, partId, nextMarker),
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

  /** Memperbarui konfigurasi Mata Amigurumi (Safety Eyes) pada mode Continuous. */
  const handleUpdateContinuousSafetyEyes = useCallback(
    (nextEyes: SafetyEyesConfig) => {
      commitActiveProjectUpdate((current) => updateProjectSafetyEyes(current, nextEyes));
    },
    [commitActiveProjectUpdate],
  );

  /** Memperbarui konfigurasi Titik Awal Round (Stitch Marker) & Geser Spiral pada mode Continuous. */
  const handleUpdateContinuousStitchMarker = useCallback(
    (nextMarker: StitchMarkerConfig) => {
      commitActiveProjectUpdate((current) => updateProjectStitchMarker(current, nextMarker));
    },
    [commitActiveProjectUpdate],
  );

  /** Membalik orientasi atas/bawah (`Upside Down`) untuk mode Continuous. */
  const handleUpdateContinuousUpsideDown = useCallback(
    (upsideDown: boolean) => {
      commitActiveProjectUpdate((current) =>
        updateProjectContinuousUpsideDown(current, upsideDown),
      );
    },
    [commitActiveProjectUpdate],
  );

  /** Memperbarui mode bentuk pengisian dakron 3D (`auto` | `stuffed` | `open`). */
  const handleUpdateStuffingMode = useCallback(
    (nextMode: StuffingMode) => {
      commitActiveProjectUpdate((current) => updateProjectStuffingMode(current, nextMode));
    },
    [commitActiveProjectUpdate],
  );

  /** Memperbarui konfigurasi alat ukur tinggi asli & kalibrasi benang. */
  const handleUpdateMeasurement = useCallback(
    (nextMeasurement: MeasurementConfig) => {
      commitActiveProjectUpdate((current) => updateProjectMeasurement(current, nextMeasurement));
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

        const targetPartId = workspaceHistoryRef.current?.present.activePartId ?? activePartId;
        if (!targetPartId) {
          return current;
        }

        return touchProject({
          ...current,
          parts: current.parts.map((part) =>
            part.id === targetPartId ? { ...part, pattern: nextPattern } : part,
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
        canUndo={canUndo(workspaceHistory)}
        canRedo={canRedo(workspaceHistory)}
        historyRevision={historyRevision}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onBackToDashboard={() => {
          setActiveProjectId(null);
          setActivePartId(null);
          resetWorkspaceHistory(null, null);
          setSaveError(null);
        }}
        onSaveNow={() => persistProject(activeProject)}
        onRenameProject={(name) =>
          commitActiveProjectUpdate((current) =>
            name.trim() === current.name
              ? current
              : updateProjectMetadata(current, name, current.description),
          )
        }
        onChangeConstructionMode={handleChangeConstructionMode}
        onSelectPart={handleSelectPart}
        onAddPart={handleAddPart}
        onRenamePart={handleRenamePart}
        onDuplicatePart={handleDuplicatePart}
        onReorderPart={handleReorderPart}
        onTogglePartVisibility={handleTogglePartVisibility}
        onRemovePart={handleRemovePart}
        onUpdatePartTransform={handleUpdatePartTransform}
        onUpdatePartColor={handleUpdatePartColor}
        onUpdatePartSafetyEyes={handleUpdatePartSafetyEyes}
        onUpdatePartStitchMarker={handleUpdatePartStitchMarker}
        onUpdateContinuousColor={handleUpdateContinuousColor}
        onUpdateContinuousSafetyEyes={handleUpdateContinuousSafetyEyes}
        onUpdateContinuousStitchMarker={handleUpdateContinuousStitchMarker}
        onUpdateContinuousUpsideDown={handleUpdateContinuousUpsideDown}
        onUpdateStuffingMode={handleUpdateStuffingMode}
        onUpdateMeasurement={handleUpdateMeasurement}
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
      theme={theme}
      onToggleTheme={handleToggleTheme}
      onCreateProject={handleCreateProject}
      onOpenProject={handleOpenProject}
      onRenameProject={handleRenameProjectFromDashboard}
      onDeleteProject={handleDeleteProject}
      onRetryLoad={loadProjects}
    />
  );
}
