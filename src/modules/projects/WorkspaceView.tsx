import { useState } from "react";

type EditorMode = "puzzle" | "text";

interface WorkspaceViewProps {
  onBackToDashboard: () => void;
}

export function WorkspaceView({ onBackToDashboard }: WorkspaceViewProps) {
  const [editorMode, setEditorMode] = useState<EditorMode>("puzzle");

  return (
    <div className="flex min-h-screen flex-col bg-[#faf8f5] text-stone-900">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-700 transition hover:bg-stone-100"
          >
            Dashboard
          </button>
          <div>
            <h1 className="text-base font-semibold text-stone-900">Untitled Amigurumi Project</h1>
            <p className="text-xs text-stone-500">Part-Based Construction · Shell Preview</p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-800">
            Synced
          </span>
          <span className="rounded-full border border-stone-200 bg-stone-100 px-2.5 py-1 font-medium text-stone-700">
            Not saved yet
          </span>
        </div>
      </header>

      <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 lg:hidden">
        Desktop workspace recommended for side-by-side pattern editing and 3D inspection.
      </div>

      <div className="grid flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-[240px_minmax(0,1fr)_320px]">
        <aside
          aria-label="Parts panel"
          className="flex flex-col rounded-xl border border-stone-200 bg-white p-4 shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-stone-900">Parts</h2>
            <span className="text-xs text-stone-500">0 parts</span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-stone-600">
            Part list, active part selection, and continuous mode switching will be implemented in
            Phase 2.
          </p>
        </aside>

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
                onClick={() => setEditorMode("puzzle")}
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
                onClick={() => setEditorMode("text")}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  editorMode === "text"
                    ? "bg-amber-700 text-white"
                    : "text-stone-700 hover:bg-stone-100"
                }`}
              >
                Text Editor
              </button>
            </div>
            <span className="text-xs text-stone-500">Single Canonical Pattern Model</span>
          </div>

          <div className="flex-1 p-6">
            {editorMode === "puzzle" ? (
              <section id="panel-puzzle" role="tabpanel" aria-labelledby="tab-puzzle">
                <h2 className="text-base font-semibold text-stone-900">Puzzle Editor Shell</h2>
                <p className="mt-2 max-w-prose text-sm text-stone-600">
                  Visual crochet blocks (MR, CH, SC, HDC, DC, SL ST, INC, DEC, Repeat, Round) will
                  appear here in Phase 3.
                </p>
              </section>
            ) : (
              <section id="panel-text" role="tabpanel" aria-labelledby="tab-text">
                <h2 className="text-base font-semibold text-stone-900">Text Editor Shell</h2>
                <p className="mt-2 max-w-prose text-sm text-stone-600">
                  Monaco crochet notation editor with diagnostics and draft preservation will appear
                  here in Phase 3.
                </p>
                <pre className="mt-4 overflow-x-auto rounded-lg border border-stone-200 bg-stone-50 p-4 font-mono text-xs text-stone-700">
                  {`Round 1: MR 6 SC (6)\nRound 2: INC x6 (12)\nRound 3: (SC, INC) x6 (18)`}
                </pre>
              </section>
            )}
          </div>
        </main>

        <aside
          aria-label="3D preview and appearance"
          className="flex flex-col gap-4 rounded-xl border border-stone-200 bg-white p-4 shadow-2xs"
        >
          <div>
            <h2 className="text-sm font-semibold text-stone-900">3D Preview</h2>
            <div className="mt-3 flex h-56 items-center justify-center rounded-lg border border-dashed border-stone-300 bg-stone-50 p-4 text-center">
              <p className="text-xs leading-relaxed text-stone-600">
                Empty preview state. Add a supported pattern to render a 3D approximation in Phase
                5.
              </p>
            </div>
          </div>

          <div className="border-t border-stone-200 pt-4">
            <h3 className="text-sm font-semibold text-stone-900">Appearance</h3>
            <p className="mt-1 text-xs text-stone-600">
              Per-part yarn color controls will be connected in Phase 6.
            </p>
          </div>
        </aside>
      </div>

      <footer
        aria-label="Workspace status"
        className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 bg-white px-4 py-2 text-xs text-stone-600"
      >
        <span>Validation: Ready (0 errors, 0 warnings)</span>
        <span>Stitch Count: 0</span>
      </footer>
    </div>
  );
}
