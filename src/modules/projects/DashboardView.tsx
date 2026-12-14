interface DashboardViewProps {
  onOpenWorkspace: () => void;
}

export function DashboardView({ onOpenWorkspace }: DashboardViewProps) {
  return (
    <div className="min-h-screen bg-[#faf8f5] text-stone-900">
      <header className="border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-700 text-sm font-semibold text-white shadow-xs"
            >
              A3D
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-stone-900">
                Amigurumi 3D Studio
              </h1>
              <p className="text-xs text-stone-500">
                Pattern-first crochet editor and 3D approximation workspace
              </p>
            </div>
          </div>

          <nav aria-label="Primary navigation" className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenWorkspace}
              className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-amber-800"
            >
              Create New Project
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-12">
        <section aria-labelledby="projects-heading" className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 id="projects-heading" className="text-2xl font-semibold text-stone-900">
                Your Projects
              </h2>
              <p className="mt-1 text-sm text-stone-600">
                All projects are stored locally in your browser.
              </p>
            </div>
            <span className="inline-flex items-center rounded-full border border-stone-200 bg-stone-100 px-3 py-1 text-xs font-medium text-stone-700">
              Phase 1 Shell
            </span>
          </div>

          <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center shadow-2xs">
            <h3 className="text-lg font-semibold text-stone-900">No projects yet</h3>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-stone-600">
              Start by opening the workspace shell. Project creation, part management, and IndexedDB
              local persistence will be connected in Phase 2.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenWorkspace}
                className="rounded-lg bg-amber-700 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-amber-800"
              >
                Open Workspace Shell
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
