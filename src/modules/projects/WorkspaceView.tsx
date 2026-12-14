import { useEffect, useMemo, useState, type FormEvent } from "react";
import { buildSceneAssembly } from "../geometry";
import { PartListPanel, type PartTransform } from "../parts";
import { createEmptyPatternDocument, type PatternDocument } from "../pattern-domain";
import { typeScriptPatternEngine, type RoundValidationMetrics } from "../pattern-validator";
import { PuzzleEditor } from "../puzzle-editor";
import { ScenePreviewPanel, YarnColorControls } from "../scene";
import { usePatternSync } from "../sync";
import { TextEditorPanel } from "../text-editor";
import type { ConstructionMode, Project } from "./types";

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
  onBackToDashboard: () => void;
  onSaveNow: () => Promise<void>;
  onRenameProject: (name: string) => void;
  onChangeConstructionMode: (mode: ConstructionMode) => void;
  onSelectPart: (partId: string) => void;
  onAddPart: (name: string) => void;
  onRenamePart: (partId: string, nextName: string) => void;
  onReorderPart: (partId: string, direction: "up" | "down") => void;
  onTogglePartVisibility: (partId: string) => void;
  onRemovePart: (partId: string) => void;
  onUpdatePartTransform: (partId: string, nextTransform: PartTransform) => void;
  onUpdatePartColor: (partId: string, nextColor: string) => void;
  onUpdateContinuousColor: (nextColor: string) => void;
  onUpdateActivePattern: (nextPattern: PatternDocument) => void;
}

const SAVE_STATUS_LABEL: Record<SaveStatus, string> = {
  saved: "Saved",
  saving: "Saving...",
  unsaved: "Unsaved changes",
  error: "Save failed — kept in memory",
};

const SAVE_STATUS_STYLE: Record<SaveStatus, string> = {
  saved: "border-emerald-200 bg-emerald-50 text-emerald-800",
  saving: "border-amber-200 bg-amber-50 text-amber-900",
  unsaved: "border-stone-300 bg-stone-100 text-stone-700",
  error: "border-red-300 bg-red-50 text-red-800",
};

export function WorkspaceView({
  project,
  activePartId,
  saveStatus,
  saveError,
  onBackToDashboard,
  onSaveNow,
  onRenameProject,
  onChangeConstructionMode,
  onSelectPart,
  onAddPart,
  onRenamePart,
  onReorderPart,
  onTogglePartVisibility,
  onRemovePart,
  onUpdatePartTransform,
  onUpdatePartColor,
  onUpdateContinuousColor,
  onUpdateActivePattern,
}: WorkspaceViewProps) {
  const [editorMode, setEditorMode] = useState<EditorMode>("puzzle");
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(project.name);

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
    });

  const validation = useMemo(
    () => typeScriptPatternEngine.validate(syncState.canonicalDocument),
    [syncState.canonicalDocument],
  );

  // Bangun assembly 3D dari data Project kanonis (selalu memakai model valid terakhir)
  const sceneAssembly = useMemo(() => buildSceneAssembly(project), [project]);

  const roundMetricsMap = useMemo(() => {
    const map = new Map<string, RoundValidationMetrics>();
    for (const round of validation.rounds) {
      map.set(round.nodeId, round);
    }
    return map;
  }, [validation.rounds]);

  // Saat draft teks invalid (syntax error), tampilkan error parser; jika valid, tampilkan diagnostik validator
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

  // Pintasan keyboard Ctrl+S / Cmd+S untuk menyimpan segera dari mana saja di Workspace
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        flushTextDraft();
        void onSaveNow();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [flushTextDraft, onSaveNow]);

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

  return (
    <div className="flex min-h-screen flex-col bg-[#faf8f5] text-stone-900">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              flushTextDraft();
              onBackToDashboard();
            }}
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-700 transition hover:bg-stone-100"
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
                className="rounded-md border border-stone-300 px-2.5 py-1 text-sm font-semibold text-stone-900"
              />
              <button
                type="submit"
                className="rounded-md bg-amber-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-800"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  setTitleDraft(project.name);
                  setIsEditingTitle(false);
                }}
                className="rounded-md border border-stone-300 px-2.5 py-1 text-xs text-stone-700 hover:bg-stone-100"
              >
                Cancel
              </button>
            </form>
          ) : (
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold text-stone-900">{project.name}</h1>
                <button
                  type="button"
                  onClick={() => {
                    setTitleDraft(project.name);
                    setIsEditingTitle(true);
                  }}
                  className="rounded border border-stone-200 px-2 py-0.5 text-[11px] font-medium text-stone-600 transition hover:bg-stone-100"
                >
                  Rename
                </button>
              </div>
              <p className="text-xs text-stone-500">
                {project.constructionMode === "part-based"
                  ? "Part-Based Construction"
                  : "Continuous Pattern"}
                {" · "}Active target:{" "}
                <strong className="text-stone-700">{activeTargetLabel}</strong>
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span
            aria-live="polite"
            className={`rounded-full border px-2.5 py-1 font-medium ${SAVE_STATUS_STYLE[saveStatus]}`}
          >
            {SAVE_STATUS_LABEL[saveStatus]}
          </span>
          <button
            type="button"
            onClick={() => {
              flushTextDraft();
              void onSaveNow();
            }}
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 transition hover:bg-stone-100"
          >
            Save
          </button>
        </div>
      </header>

      {saveError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-900"
        >
          <div>
            <span className="font-semibold">Unable to save locally: {saveError.message}</span>{" "}
            <span>{saveError.recoveryHint}</span>
          </div>
          <button
            type="button"
            onClick={() => void onSaveNow()}
            className="rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-800 hover:bg-red-100"
          >
            Retry Save
          </button>
        </div>
      )}

      <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 lg:hidden">
        Desktop workspace recommended for side-by-side pattern editing and 3D inspection.
      </div>

      {/*
       * Tata letak desktop 3 kolom:
       * - Kiri (230px): daftar part & mode konstruksi
       * - Tengah (paling besar, 1.25fr): 3D Preview + Transform & Appearance
       * - Kanan (0.9fr, min 360px): Pattern Editor (Puzzle & Text)
       */}
      <div className="grid flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-[230px_minmax(0,1.25fr)_minmax(360px,0.9fr)]">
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
          onReorderPart={onReorderPart}
          onTogglePartVisibility={onTogglePartVisibility}
          onRemovePart={onRemovePart}
        />

        <section
          aria-label="3D preview and appearance"
          className="flex flex-col gap-4 rounded-xl border border-stone-200 bg-white p-4 shadow-2xs"
        >
          <ScenePreviewPanel
            assembly={sceneAssembly}
            activePart={activePart}
            isDraftInvalid={syncState.syncStatus === "invalid"}
            onSelectPart={(partId) => {
              flushTextDraft();
              onSelectPart(partId);
            }}
            onUpdatePartTransform={onUpdatePartTransform}
          />

          <div className="border-t border-stone-200 pt-3">
            {project.constructionMode === "continuous" ? (
              <YarnColorControls
                targetLabel="Continuous Pattern"
                color={project.appearance.defaultColor}
                onChangeColor={onUpdateContinuousColor}
              />
            ) : activePart ? (
              <YarnColorControls
                targetLabel={activePart.name}
                color={activePart.appearance.color}
                onChangeColor={(nextColor) => onUpdatePartColor(activePart.id, nextColor)}
              />
            ) : (
              <p className="text-xs text-stone-600">
                Select or add a part to customize its yarn color.
              </p>
            )}
          </div>
        </section>

        <main
          aria-label="Pattern editor"
          className="flex flex-col rounded-xl border border-stone-200 bg-white shadow-2xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-4 py-3">
            <div role="tablist" aria-label="Editor mode" className="flex gap-1">
              <button
                type="button"
                role="tab"
                id="tab-puzzle"
                aria-selected={editorMode === "puzzle"}
                aria-controls="panel-puzzle"
                onClick={() => handleSwitchEditorMode("puzzle")}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  editorMode === "puzzle"
                    ? "bg-amber-700 text-white"
                    : "text-stone-700 hover:bg-stone-100"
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
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  editorMode === "text"
                    ? "bg-amber-700 text-white"
                    : "text-stone-700 hover:bg-stone-100"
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
                  className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 transition hover:bg-amber-100"
                >
                  Load Sample Sphere
                </button>
              )}
              <span className="rounded-full border border-stone-200 bg-stone-50 px-2.5 py-0.5 text-xs font-medium text-stone-700">
                Target: {activeTargetLabel}
              </span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {!hasActiveTarget ? (
              <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 p-6 text-center">
                <h2 className="text-base font-semibold text-stone-900">No Active Part Selected</h2>
                <p className="mt-1 text-sm text-stone-600">
                  Add or select a part in the left panel, or switch to Continuous mode to author a
                  pattern.
                </p>
              </div>
            ) : editorMode === "puzzle" ? (
              <section id="panel-puzzle" role="tabpanel" aria-labelledby="tab-puzzle">
                <h2 className="mb-3 text-base font-semibold text-stone-900">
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
                <h2 className="mb-3 text-base font-semibold text-stone-900">
                  Text Editor · {activeTargetLabel}
                </h2>
                <TextEditorPanel
                  draftText={syncState.draftText}
                  syncStatus={syncState.syncStatus}
                  diagnostics={activeDiagnostics}
                  onChange={handleTextChange}
                  onFormatCanonical={handleNormalizeText}
                  onBlurFlush={() => flushTextDraft()}
                />
              </section>
            )}
          </div>
        </main>
      </div>

      <footer
        aria-label="Workspace status"
        className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 bg-white px-4 py-2 text-xs text-stone-600"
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
