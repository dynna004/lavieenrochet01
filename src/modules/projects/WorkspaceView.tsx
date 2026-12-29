/**
 * Workspace utama Amigurumi 3D Studio bergaya Studio 3D Modern (full-viewport di desktop).
 * - Kiri (260px, scroll internal): Parts list + Yarn Color + Part Transform.
 * - Tengah (paling besar, 1.45fr): 3D Studio Viewport penuh dengan floating HUD.
 * - Kanan (0.95fr, min 380px, scroll internal): Pattern Editor (Puzzle & Text).
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ThemeToggleButton, type ThemeMode } from "../../shared";
import { buildSceneAssembly, computeSceneMeasurement, suggestDefaultEyeRound } from "../geometry";
import {
  createDefaultPartTransform,
  isTransformUpsideDown,
  PartListPanel,
  toggleTransformUpsideDown,
  type PartTransform,
  type SafetyEyesConfig,
  type StitchMarkerConfig,
} from "../parts";
import { createEmptyPatternDocument, type PatternDocument } from "../pattern-domain";
import { typeScriptPatternEngine, type RoundValidationMetrics } from "../pattern-validator";
import { PuzzleEditor } from "../puzzle-editor";
import {
  addSavedYarnColor,
  removeSavedYarnColor,
  SafetyEyesControls,
  ScenePreviewPanel,
  SizeRulerControls,
  StitchMarkerControls,
  YARN_COLOR_PRESETS,
  YARN_PALETTE_DATALIST_ID,
  YarnColorControls,
  type SavedYarnColor,
} from "../scene";
import { loadSavedYarnPalette, saveYarnPalette } from "../storage";
import { usePatternSync } from "../sync";
import { TextEditorPanel } from "../text-editor";
import {
  DEFAULT_MEASUREMENT_CONFIG,
  type ConstructionMode,
  type MeasurementConfig,
  type Project,
  type StuffingMode,
} from "./types";

const SAMPLE_SPHERE_PATTERN = [
  "Round 1: MR 6 SC (6)",
  "Round 2: INC x6 (12)",
  "Round 3: (SC, INC) x6 (18)",
  "Round 4: (2 SC, INC) x6 (24)",
  "Round 5: 24 SC (24)",
  "Round 6: (2 SC, DEC) x6 (18)",
  "Round 7: (SC, DEC) x6 (12)",
  "Round 8: DEC x6 (6)",
].join("\n");

type EditorMode = "puzzle" | "text";

export type SaveStatus = "saved" | "saving" | "unsaved" | "error";

interface WorkspaceViewProps {
  project: Project;
  activePartId: string | null;
  saveStatus: SaveStatus;
  saveError: { message: string; recoveryHint: string } | null;
  canUndo: boolean;
  canRedo: boolean;
  historyRevision: number;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onBackToDashboard: () => void;
  onSaveNow: () => Promise<void>;
  onRenameProject: (name: string) => void;
  onChangeConstructionMode: (mode: ConstructionMode) => void;
  onSelectPart: (partId: string) => void;
  onAddPart: (name: string) => void;
  onRenamePart: (partId: string, nextName: string) => void;
  onDuplicatePart: (partId: string) => void;
  onReorderPart: (partId: string, direction: "up" | "down") => void;
  onTogglePartVisibility: (partId: string) => void;
  onRemovePart: (partId: string) => void;
  onUpdatePartTransform: (partId: string, nextTransform: PartTransform) => void;
  onUpdatePartColor: (partId: string, nextColor: string) => void;
  onUpdatePartSafetyEyes: (partId: string, nextEyes: SafetyEyesConfig) => void;
  onUpdatePartStitchMarker: (partId: string, nextMarker: StitchMarkerConfig) => void;
  onUpdateContinuousColor: (nextColor: string) => void;
  onUpdateContinuousSafetyEyes: (nextEyes: SafetyEyesConfig) => void;
  onUpdateContinuousStitchMarker: (nextMarker: StitchMarkerConfig) => void;
  onUpdateContinuousUpsideDown?: (upsideDown: boolean) => void;
  onUpdateStuffingMode: (nextMode: StuffingMode) => void;
  onUpdateMeasurement: (nextMeasurement: MeasurementConfig) => void;
  onUpdateActivePattern: (nextPattern: PatternDocument) => void;
}

const SAVE_STATUS_LABEL: Record<SaveStatus, string> = {
  saved: "Saved",
  saving: "Saving...",
  unsaved: "Unsaved changes",
  error: "Save failed — kept in memory",
};

const SAVE_STATUS_STYLE: Record<SaveStatus, string> = {
  saved:
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300",
  saving:
    "border-neutral-300 bg-neutral-100 text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300",
  unsaved:
    "border-neutral-300 bg-neutral-100 text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300",
  error:
    "border-red-300 bg-red-50 text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300",
};

function isEditableTextTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  if (target.isContentEditable || target.closest(".monaco-editor")) {
    return true;
  }

  const tagName = target.tagName.toLowerCase();
  if (tagName === "textarea") {
    return true;
  }

  if (tagName === "input") {
    const inputType = (target as HTMLInputElement).type.toLowerCase();
    return ![
      "button",
      "checkbox",
      "color",
      "file",
      "hidden",
      "image",
      "radio",
      "range",
      "reset",
      "submit",
    ].includes(inputType);
  }

  return false;
}

export function WorkspaceView({
  project,
  activePartId,
  saveStatus,
  saveError,
  canUndo,
  canRedo,
  historyRevision,
  theme = "light",
  onToggleTheme,
  onUndo,
  onRedo,
  onBackToDashboard,
  onSaveNow,
  onRenameProject,
  onChangeConstructionMode,
  onSelectPart,
  onAddPart,
  onRenamePart,
  onDuplicatePart,
  onReorderPart,
  onTogglePartVisibility,
  onRemovePart,
  onUpdatePartTransform,
  onUpdatePartColor,
  onUpdatePartSafetyEyes,
  onUpdatePartStitchMarker,
  onUpdateContinuousColor,
  onUpdateContinuousSafetyEyes,
  onUpdateContinuousStitchMarker,
  onUpdateContinuousUpsideDown,
  onUpdateStuffingMode,
  onUpdateMeasurement,
  onUpdateActivePattern,
}: WorkspaceViewProps) {
  const [editorMode, setEditorMode] = useState<EditorMode>("puzzle");
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(project.name);
  const [visibleRoundsLimit, setVisibleRoundsLimit] = useState<number | null>(null);
  const [measureFromRound, setMeasureFromRound] = useState<number | null>(null);
  const [measureToRound, setMeasureToRound] = useState<number | null>(null);
  const [savedPalette, setSavedPalette] = useState<SavedYarnColor[]>(() => loadSavedYarnPalette());

  const handleSavePaletteColor = useCallback(
    (name: string, hex: string) => {
      const result = addSavedYarnColor(savedPalette, name, hex);
      if (result.error) {
        return { error: result.error };
      }
      setSavedPalette(result.palette);
      saveYarnPalette(result.palette);
      return undefined;
    },
    [savedPalette],
  );

  const handleRemovePaletteColor = useCallback((swatchId: string) => {
    setSavedPalette((prev) => {
      const next = removeSavedYarnColor(prev, swatchId);
      saveYarnPalette(next);
      return next;
    });
  }, []);

  const datalistHexOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: Array<{ hex: string; label: string }> = [];
    for (const item of savedPalette) {
      const lower = item.hex.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        options.push({ hex: lower, label: item.name });
      }
    }
    for (const preset of YARN_COLOR_PRESETS) {
      const lower = preset.hex.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        options.push({ hex: lower, label: preset.name });
      }
    }
    return options;
  }, [savedPalette]);

  const activePart =
    project.constructionMode === "part-based"
      ? (project.parts.find((part) => part.id === activePartId) ?? null)
      : null;

  const fallbackEmptyPattern = useMemo(() => createEmptyPatternDocument("empty_target"), []);

  const hasActiveTarget = project.constructionMode === "continuous" || activePart !== null;

  const activePattern: PatternDocument =
    project.constructionMode === "continuous"
      ? (project.continuousPattern ?? fallbackEmptyPattern)
      : (activePart?.pattern ?? fallbackEmptyPattern);

  const targetKey =
    project.constructionMode === "continuous"
      ? `${project.id}:continuous`
      : `${project.id}:part:${activePart?.id ?? "none"}`;

  const { syncState, handlePuzzleChange, handleTextChange, flushTextDraft, handleNormalizeText } =
    usePatternSync({
      targetKey,
      canonicalDocument: activePattern,
      onCommitDocument: onUpdateActivePattern,
      externalResetRevision: historyRevision,
    });

  useEffect(() => {
    setTitleDraft(project.name);
    setIsEditingTitle(false);
  }, [project.name, historyRevision]);

  const validation = useMemo(
    () => typeScriptPatternEngine.validate(syncState.canonicalDocument),
    [syncState.canonicalDocument],
  );

  const {
    constructionMode,
    continuousPattern,
    parts: projectParts,
    appearance: {
      defaultColor: projectDefaultColor,
      safetyEyes: projectSafetyEyes,
      stitchMarker: projectStitchMarker,
      stuffingMode: projectStuffingMode,
      continuousUpsideDown: projectContinuousUpsideDown,
    },
  } = project;

  const sceneAssembly = useMemo(
    () =>
      buildSceneAssembly({
        id: "",
        name: "",
        constructionMode,
        continuousPattern,
        parts: projectParts,
        appearance: {
          defaultColor: projectDefaultColor,
          safetyEyes: projectSafetyEyes,
          stitchMarker: projectStitchMarker,
          stuffingMode: projectStuffingMode,
          continuousUpsideDown: projectContinuousUpsideDown,
        },
        schemaVersion: 1,
        createdAt: "",
        updatedAt: "",
      }),
    [
      constructionMode,
      continuousPattern,
      projectParts,
      projectDefaultColor,
      projectSafetyEyes,
      projectStitchMarker,
      projectStuffingMode,
      projectContinuousUpsideDown,
    ],
  );

  const activeScenePart = useMemo(() => {
    if (project.constructionMode === "continuous") {
      return sceneAssembly.parts[0] ?? null;
    }
    return sceneAssembly.parts.find((item) => item.id === activePart?.id) ?? null;
  }, [activePart?.id, project.constructionMode, sceneAssembly.parts]);

  const availableEyeRounds = useMemo(() => {
    if (!activeScenePart) {
      return [];
    }
    return activeScenePart.geometry.rings
      .filter((ring) => !ring.isChainOnly)
      .map((ring) => ring.roundNumber);
  }, [activeScenePart]);

  const suggestedEyeRound = useMemo(
    () => (activeScenePart ? suggestDefaultEyeRound(activeScenePart.geometry) : 1),
    [activeScenePart],
  );

  const measurementConfig = project.appearance.measurement ?? DEFAULT_MEASUREMENT_CONFIG;

  const visibleRenderableParts = useMemo(
    () =>
      sceneAssembly.parts.filter(
        (part) =>
          part.visible &&
          (part.geometry.status === "ready" || part.geometry.status === "partial") &&
          part.geometry.rings.length > 0,
      ),
    [sceneAssembly.parts],
  );

  const singleMeasuredPart = useMemo(() => {
    if (project.constructionMode === "continuous") {
      return visibleRenderableParts[0] ?? null;
    }
    if (measurementConfig.scope === "active-part" && activeScenePart) {
      return visibleRenderableParts.find((part) => part.id === activeScenePart.id) ?? null;
    }
    if (visibleRenderableParts.length === 1) {
      return visibleRenderableParts[0];
    }
    return null;
  }, [activeScenePart, measurementConfig.scope, project.constructionMode, visibleRenderableParts]);

  const availableMeasureRounds = useMemo(() => {
    if (!singleMeasuredPart) {
      return [];
    }
    const visibleRings =
      visibleRoundsLimit !== null
        ? singleMeasuredPart.geometry.rings.slice(0, Math.max(0, visibleRoundsLimit))
        : singleMeasuredPart.geometry.rings;
    const isChain = singleMeasuredPart.geometry.shapeClassification === "chain";
    const rings = isChain ? visibleRings : visibleRings.filter((ring) => !ring.isChainOnly);
    return rings.map((ring) => ring.roundNumber);
  }, [singleMeasuredPart, visibleRoundsLimit]);

  // Reset rentang round saat target part atau jumlah round berubah
  useEffect(() => {
    setMeasureFromRound(null);
    setMeasureToRound(null);
  }, [targetKey, singleMeasuredPart?.id, availableMeasureRounds.length]);

  const sceneMeasurement = useMemo(
    () =>
      computeSceneMeasurement(sceneAssembly, {
        config: measurementConfig,
        activePartId: activePart?.id ?? null,
        maxVisibleRounds: visibleRoundsLimit ?? undefined,
        fromRound: measureFromRound ?? undefined,
        toRound: measureToRound ?? undefined,
      }),
    [
      activePart?.id,
      measureFromRound,
      measureToRound,
      measurementConfig,
      sceneAssembly,
      visibleRoundsLimit,
    ],
  );

  const handleToggleRuler = useCallback(() => {
    onUpdateMeasurement({
      ...measurementConfig,
      showRuler: !measurementConfig.showRuler,
    });
  }, [measurementConfig, onUpdateMeasurement]);

  const roundMetricsMap = useMemo(() => {
    const map = new Map<string, RoundValidationMetrics>();
    for (const round of validation.rounds) {
      map.set(round.nodeId, round);
    }
    return map;
  }, [validation.rounds]);

  const activeDiagnostics =
    syncState.syncStatus === "invalid" ? syncState.diagnostics : validation.diagnostics;

  const activeTargetLabel =
    project.constructionMode === "continuous"
      ? "Continuous Pattern"
      : activePart
        ? activePart.name
        : "No part selected";

  const errorCount = activeDiagnostics.filter((item) => item.severity === "error").length;
  const warningCount = activeDiagnostics.filter((item) => item.severity === "warning").length;

  const handleSwitchEditorMode = (nextMode: EditorMode) => {
    if (editorMode === "text" && nextMode === "puzzle") {
      flushTextDraft();
    }
    setEditorMode(nextMode);
  };

  // Pintasan keyboard Workspace: Ctrl/Cmd+S (Save), Ctrl/Cmd+Z (Undo), Ctrl+Y / Ctrl+Shift+Z (Redo)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        flushTextDraft();
        void onSaveNow();
        return;
      }

      if (isEditableTextTarget(event.target)) {
        return;
      }

      if (key === "z" && !event.shiftKey) {
        if (canUndo) {
          event.preventDefault();
          onUndo();
        }
        return;
      }

      if ((key === "z" && event.shiftKey) || (key === "y" && !event.shiftKey)) {
        if (canRedo) {
          event.preventDefault();
          onRedo();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canRedo, canUndo, flushTextDraft, onRedo, onSaveNow, onUndo]);

  const handleLoadSampleSphere = () => {
    const parsed = typeScriptPatternEngine.parse(
      SAMPLE_SPHERE_PATTERN,
      syncState.canonicalDocument.id,
    );
    if (parsed.ok) {
      handlePuzzleChange(parsed.document);
    }
  };

  const handleTitleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      return;
    }

    onRenameProject(trimmed);
    setIsEditingTitle(false);
  };

  const handleAxisChange = (axisIndex: 0 | 1 | 2, rawValue: string) => {
    if (!activePart) return;
    const numeric = Number.parseFloat(rawValue);
    if (!Number.isFinite(numeric)) return;

    const nextPosition: [number, number, number] = [...activePart.transform.position];
    nextPosition[axisIndex] = numeric;

    onUpdatePartTransform(activePart.id, {
      ...activePart.transform,
      position: nextPosition,
    });
  };

  /** Mengatur rotasi part dalam derajat (dikonversi ke radian untuk Three.js) agar mudah menyambungkan part. */
  const handleRotationDegChange = (axisIndex: 0 | 1 | 2, rawValue: string) => {
    if (!activePart) return;
    const degrees = Number.parseFloat(rawValue);
    if (!Number.isFinite(degrees)) return;

    const nextRotation: [number, number, number] = [...activePart.transform.rotation];
    nextRotation[axisIndex] = Number(((degrees * Math.PI) / 180).toFixed(4));

    onUpdatePartTransform(activePart.id, {
      ...activePart.transform,
      rotation: nextRotation,
    });
  };

  const handleUniformScaleChange = (rawValue: string) => {
    if (!activePart) return;
    const numeric = Number.parseFloat(rawValue);
    if (!Number.isFinite(numeric) || numeric <= 0.1 || numeric > 5) return;

    onUpdatePartTransform(activePart.id, {
      ...activePart.transform,
      scale: [numeric, numeric, numeric],
    });
  };

  const handleResetTransform = () => {
    if (!activePart) return;
    onUpdatePartTransform(activePart.id, createDefaultPartTransform(activePart.order));
  };

  const isTargetUpsideDown =
    project.constructionMode === "continuous"
      ? Boolean(project.appearance.continuousUpsideDown)
      : activePart
        ? isTransformUpsideDown(activePart.transform)
        : false;

  const handleToggleUpsideDown = () => {
    if (project.constructionMode === "continuous") {
      onUpdateContinuousUpsideDown?.(!project.appearance.continuousUpsideDown);
      return;
    }
    if (!activePart) return;
    onUpdatePartTransform(activePart.id, toggleTransformUpsideDown(activePart.transform));
  };

  return (
    <div className="flex min-h-screen flex-col bg-neutral-100 text-neutral-900 lg:h-screen lg:overflow-hidden dark:bg-neutral-950 dark:text-neutral-100">
      {/* Top Studio Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-neutral-200 bg-white px-4 py-2.5 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              flushTextDraft();
              onBackToDashboard();
            }}
            className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
          >
            Dashboard
          </button>

          {isEditingTitle ? (
            <form onSubmit={handleTitleSubmit} className="flex items-center gap-2">
              <label htmlFor="workspace-project-name" className="sr-only">
                Project Name
              </label>
              <input
                id="workspace-project-name"
                type="text"
                value={titleDraft}
                onChange={(event) => setTitleDraft(event.target.value)}
                className="rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-sm font-semibold text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
              />
              <button
                type="submit"
                className="rounded-md bg-neutral-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  setTitleDraft(project.name);
                  setIsEditingTitle(false);
                }}
                className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                Cancel
              </button>
            </form>
          ) : (
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  {project.name}
                </h1>
                <button
                  type="button"
                  onClick={() => {
                    setTitleDraft(project.name);
                    setIsEditingTitle(true);
                  }}
                  className="rounded border border-neutral-200 px-2 py-0.5 text-[11px] font-medium text-neutral-600 transition hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  Rename
                </button>
              </div>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                {project.constructionMode === "part-based"
                  ? "Part-Based Construction"
                  : "Continuous Pattern"}
                {" · "}Active target:{" "}
                <strong className="text-neutral-700 dark:text-neutral-200">
                  {activeTargetLabel}
                </strong>
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <div className="flex items-center gap-1" role="group" aria-label="History controls">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-800 transition hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
            >
              ↶ Undo
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
              aria-label="Redo"
              className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-800 transition hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
            >
              ↷ Redo
            </button>
          </div>
          <span
            aria-live="polite"
            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${SAVE_STATUS_STYLE[saveStatus]}`}
          >
            {SAVE_STATUS_LABEL[saveStatus]}
          </span>
          <button
            type="button"
            onClick={() => {
              flushTextDraft();
              void onSaveNow();
            }}
            className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 transition hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
          >
            Save
          </button>
          {onToggleTheme && <ThemeToggleButton theme={theme} onToggle={onToggleTheme} compact />}
        </div>
      </header>

      {saveError && (
        <div
          role="alert"
          className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-900 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200"
        >
          <div>
            <span className="font-semibold">Unable to save locally: {saveError.message}</span>{" "}
            <span>{saveError.recoveryHint}</span>
          </div>
          <button
            type="button"
            onClick={() => void onSaveNow()}
            className="rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-800 hover:bg-red-100 dark:border-red-800 dark:bg-neutral-900 dark:text-red-200 dark:hover:bg-red-950/70"
          >
            Retry Save
          </button>
        </div>
      )}

      <div className="shrink-0 border-b border-neutral-200 bg-neutral-50 px-4 py-1.5 text-xs text-neutral-600 lg:hidden dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
        Desktop workspace recommended for side-by-side 3D studio and pattern editing.
      </div>

      {/*
       * Tata letak studio full-viewport 3 kolom:
       * - Kiri (260px): Parts + Yarn Color + Part Transform (scroll mandiri)
       * - Tengah (1.45fr — KOTAK PALING BESAR): 3D Studio Viewport penuh tanpa gangguan
       * - Kanan (0.95fr, min 380px): Pattern Editor (Puzzle & Text, scroll mandiri)
       */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 p-3 lg:grid-cols-[260px_minmax(0,1.45fr)_minmax(380px,0.95fr)]">
        {/* Kolom Kiri: Parts, Warna Benang, dan Transformasi Perakitan */}
        <div className="flex min-h-0 flex-col gap-3 lg:overflow-y-auto lg:pr-0.5">
          <PartListPanel
            constructionMode={project.constructionMode}
            parts={project.parts}
            activePartId={activePartId}
            onChangeConstructionMode={(mode) => {
              flushTextDraft();
              onChangeConstructionMode(mode);
            }}
            onSelectPart={(partId) => {
              flushTextDraft();
              onSelectPart(partId);
            }}
            onAddPart={(name) => {
              flushTextDraft();
              onAddPart(name);
            }}
            onRenamePart={onRenamePart}
            onDuplicatePart={(partId) => {
              flushTextDraft();
              onDuplicatePart(partId);
            }}
            onReorderPart={onReorderPart}
            onTogglePartVisibility={onTogglePartVisibility}
            onRemovePart={onRemovePart}
          />

          {/* Panel Appearance (Warna Benang + Palet Tersimpan) */}
          <section
            aria-label="Appearance controls"
            className="rounded-xl border border-neutral-200 bg-white p-3.5 shadow-2xs dark:border-neutral-800 dark:bg-neutral-900"
          >
            <datalist id={YARN_PALETTE_DATALIST_ID}>
              {datalistHexOptions.map((opt) => (
                <option key={opt.hex} value={opt.hex}>
                  {opt.label}
                </option>
              ))}
            </datalist>
            {project.constructionMode === "continuous" ? (
              <YarnColorControls
                targetLabel="Continuous Pattern"
                color={project.appearance.defaultColor}
                onChangeColor={onUpdateContinuousColor}
                savedPalette={savedPalette}
                onSavePaletteColor={handleSavePaletteColor}
                onRemovePaletteColor={handleRemovePaletteColor}
              />
            ) : activePart ? (
              <YarnColorControls
                targetLabel={activePart.name}
                color={activePart.appearance.color}
                onChangeColor={(nextColor) => onUpdatePartColor(activePart.id, nextColor)}
                savedPalette={savedPalette}
                onSavePaletteColor={handleSavePaletteColor}
                onRemovePaletteColor={handleRemovePaletteColor}
              />
            ) : (
              <p className="text-xs text-neutral-600 dark:text-neutral-400">
                Select or add a part to customize its yarn color.
              </p>
            )}
          </section>

          {/* Panel Mata Amigurumi (Safety Eyes 3D) */}
          {hasActiveTarget && (
            <section
              aria-label="Safety eyes controls"
              className="rounded-xl border border-neutral-200 bg-white p-3.5 shadow-2xs dark:border-neutral-800 dark:bg-neutral-900"
            >
              {project.constructionMode === "continuous" ? (
                <SafetyEyesControls
                  targetLabel="Continuous Pattern"
                  config={project.appearance.safetyEyes}
                  availableRounds={availableEyeRounds}
                  suggestedRound={suggestedEyeRound}
                  onChange={onUpdateContinuousSafetyEyes}
                />
              ) : activePart ? (
                <SafetyEyesControls
                  targetLabel={activePart.name}
                  config={activePart.appearance.safetyEyes}
                  availableRounds={availableEyeRounds}
                  suggestedRound={suggestedEyeRound}
                  onChange={(nextEyes) => onUpdatePartSafetyEyes(activePart.id, nextEyes)}
                />
              ) : null}
            </section>
          )}

          {/* Panel Titik Awal Round (Stitch Marker / BOR) & Geser Spiral */}
          {hasActiveTarget && (
            <section
              aria-label="Stitch marker controls"
              className="rounded-xl border border-neutral-200 bg-white p-3.5 shadow-2xs dark:border-neutral-800 dark:bg-neutral-900"
            >
              {project.constructionMode === "continuous" ? (
                <StitchMarkerControls
                  targetLabel="Continuous Pattern"
                  config={project.appearance.stitchMarker}
                  onChange={onUpdateContinuousStitchMarker}
                />
              ) : activePart ? (
                <StitchMarkerControls
                  targetLabel={activePart.name}
                  config={activePart.appearance.stitchMarker}
                  onChange={(nextMarker) => onUpdatePartStitchMarker(activePart.id, nextMarker)}
                />
              ) : null}
            </section>
          )}

          {/* Panel Alat Ukur Tinggi Asli & Kalibrasi Benang (Size & Height Ruler) */}
          <section
            aria-label="Size and height ruler controls"
            className="rounded-xl border border-neutral-200 bg-white p-3.5 shadow-2xs dark:border-neutral-800 dark:bg-neutral-900"
          >
            <SizeRulerControls
              config={measurementConfig}
              measurement={sceneMeasurement}
              isPartBased={project.constructionMode === "part-based"}
              canSelectRoundRange={singleMeasuredPart !== null}
              availableRounds={availableMeasureRounds}
              fromRound={measureFromRound}
              toRound={measureToRound}
              onChangeConfig={onUpdateMeasurement}
              onChangeRoundRange={(nextFrom, nextTo) => {
                setMeasureFromRound(nextFrom);
                setMeasureToRound(nextTo);
              }}
            />
          </section>

          {/* Panel Transform Part untuk perakitan multi-part (FR-09 / T-09) */}
          {activePart && (
            <section
              aria-label="Part transform controls"
              className="space-y-2.5 rounded-xl border border-neutral-200 bg-white p-3.5 shadow-2xs dark:border-neutral-800 dark:bg-neutral-900"
            >
              <div className="flex items-center justify-between gap-1.5">
                <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                  Transform · {activePart.name}
                </h3>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Flip ${activePart.name} upside down`}
                    aria-pressed={isTransformUpsideDown(activePart.transform)}
                    onClick={handleToggleUpsideDown}
                    className={`rounded border px-2 py-0.5 text-[11px] font-medium transition ${
                      isTransformUpsideDown(activePart.transform)
                        ? "border-neutral-900 bg-neutral-900 text-white hover:bg-neutral-800 dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
                        : "border-neutral-200 text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                    }`}
                  >
                    ⇅ Flip
                  </button>
                  <button
                    type="button"
                    onClick={handleResetTransform}
                    className="rounded border border-neutral-200 px-2 py-0.5 text-[11px] text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-800"
                  >
                    Reset
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(["X", "Y", "Z"] as const).map((axisLabel, idx) => {
                  const axisIndex = idx as 0 | 1 | 2;
                  return (
                    <label
                      key={axisLabel}
                      className="flex flex-col text-[11px] text-neutral-600 dark:text-neutral-400"
                    >
                      <span>Pos {axisLabel}</span>
                      <input
                        type="number"
                        step="0.2"
                        aria-label={`${activePart.name} Position ${axisLabel}`}
                        value={activePart.transform.position[axisIndex]}
                        onChange={(event) => handleAxisChange(axisIndex, event.target.value)}
                        className="mt-0.5 rounded border border-neutral-300 bg-white px-1.5 py-1 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
                      />
                    </label>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(["X", "Y", "Z"] as const).map((axisLabel, idx) => {
                  const axisIndex = idx as 0 | 1 | 2;
                  const degValue = Math.round(
                    (activePart.transform.rotation[axisIndex] * 180) / Math.PI,
                  );
                  return (
                    <label
                      key={axisLabel}
                      className="flex flex-col text-[11px] text-neutral-600 dark:text-neutral-400"
                    >
                      <span>Rot {axisLabel} (°)</span>
                      <input
                        type="number"
                        step="15"
                        aria-label={`${activePart.name} Rotation ${axisLabel}`}
                        value={degValue}
                        onChange={(event) => handleRotationDegChange(axisIndex, event.target.value)}
                        className="mt-0.5 rounded border border-neutral-300 bg-white px-1.5 py-1 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
                      />
                    </label>
                  );
                })}
              </div>

              <label className="flex items-center justify-between gap-2 text-[11px] text-neutral-600 dark:text-neutral-400">
                <span>Uniform Scale</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.2"
                  max="5"
                  aria-label={`${activePart.name} Scale`}
                  value={activePart.transform.scale[0]}
                  onChange={(event) => handleUniformScaleChange(event.target.value)}
                  className="w-20 rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
                />
              </label>
            </section>
          )}
        </div>

        {/* Kolom Tengah Terbesar: 3D Studio Viewport */}
        <section
          aria-label="3D preview and appearance"
          className="flex min-h-0 flex-col rounded-xl border border-neutral-200 bg-white p-2.5 shadow-2xs dark:border-neutral-800 dark:bg-neutral-900"
        >
          <ScenePreviewPanel
            assembly={sceneAssembly}
            activePart={activePart}
            isDraftInvalid={syncState.syncStatus === "invalid"}
            theme={theme}
            stuffingMode={project.appearance.stuffingMode ?? "auto"}
            onChangeStuffingMode={onUpdateStuffingMode}
            measurement={sceneMeasurement}
            showRuler={measurementConfig.showRuler}
            onToggleRuler={handleToggleRuler}
            isUpsideDown={isTargetUpsideDown}
            onToggleUpsideDown={hasActiveTarget ? handleToggleUpsideDown : undefined}
            visibleRoundsLimit={visibleRoundsLimit}
            onChangeVisibleRoundsLimit={setVisibleRoundsLimit}
            onSelectPart={(partId) => {
              flushTextDraft();
              onSelectPart(partId);
            }}
          />
        </section>

        {/* Kolom Kanan: Pattern Editor (Puzzle & Text) */}
        <main
          aria-label="Pattern editor"
          className="flex min-h-0 flex-col rounded-xl border border-neutral-200 bg-white shadow-2xs dark:border-neutral-800 dark:bg-neutral-900"
        >
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-neutral-200 px-3.5 py-2.5 dark:border-neutral-800">
            <div role="tablist" aria-label="Editor mode" className="flex gap-1">
              <button
                type="button"
                role="tab"
                id="tab-puzzle"
                aria-selected={editorMode === "puzzle"}
                aria-controls="panel-puzzle"
                onClick={() => handleSwitchEditorMode("puzzle")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  editorMode === "puzzle"
                    ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900"
                    : "text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                }`}
              >
                Puzzle Editor
              </button>
              <button
                type="button"
                role="tab"
                id="tab-text"
                aria-selected={editorMode === "text"}
                aria-controls="panel-text"
                onClick={() => handleSwitchEditorMode("text")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  editorMode === "text"
                    ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900"
                    : "text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                }`}
              >
                Text Editor
              </button>
            </div>
            <div className="flex items-center gap-2">
              {hasActiveTarget && syncState.canonicalDocument.instructions.length === 0 && (
                <button
                  type="button"
                  onClick={handleLoadSampleSphere}
                  className="rounded-lg border border-neutral-300 bg-neutral-100 px-2.5 py-1 text-xs font-medium text-neutral-800 transition hover:bg-neutral-200 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                >
                  Load Sample Sphere
                </button>
              )}
              <span className="rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 text-[11px] font-medium text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                Target: {activeTargetLabel}
              </span>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {!hasActiveTarget ? (
              <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-6 text-center dark:border-neutral-700 dark:bg-neutral-800/50">
                <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                  No Active Part Selected
                </h2>
                <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                  Add or select a part in the left panel, or switch to Continuous mode to author a
                  pattern.
                </p>
              </div>
            ) : editorMode === "puzzle" ? (
              <section id="panel-puzzle" role="tabpanel" aria-labelledby="tab-puzzle">
                <h2 className="mb-3 text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  Puzzle Editor · {activeTargetLabel}
                </h2>
                <PuzzleEditor
                  document={syncState.canonicalDocument}
                  syncStatus={syncState.syncStatus}
                  roundMetrics={roundMetricsMap}
                  onChange={handlePuzzleChange}
                />
              </section>
            ) : (
              <section id="panel-text" role="tabpanel" aria-labelledby="tab-text">
                <h2 className="mb-3 text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  Text Editor · {activeTargetLabel}
                </h2>
                <TextEditorPanel
                  draftText={syncState.draftText}
                  syncStatus={syncState.syncStatus}
                  diagnostics={activeDiagnostics}
                  theme={theme}
                  onChange={handleTextChange}
                  onFormatCanonical={handleNormalizeText}
                  onBlurFlush={() => flushTextDraft()}
                />
              </section>
            )}
          </div>
        </main>
      </div>

      {/* Slim Bottom Status Bar */}
      <footer
        aria-label="Workspace status"
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-neutral-200 bg-white px-4 py-1.5 text-[11px] text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400"
      >
        <span>
          Validation:{" "}
          {errorCount > 0 ? "Errors found" : warningCount > 0 ? "Valid with warnings" : "Valid"} (
          {errorCount} {errorCount === 1 ? "error" : "errors"}, {warningCount}{" "}
          {warningCount === 1 ? "warning" : "warnings"}) · Schema v{project.schemaVersion}
        </span>
        <span>
          Final Stitch Count: {validation.finalStitchCount} · Total Worked:{" "}
          {validation.totalStitchesWorked} · Sync: {syncState.syncStatus}
        </span>
      </footer>
    </div>
  );
}
