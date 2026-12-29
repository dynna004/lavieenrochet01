import { useState, type FormEvent } from "react";
import { ThemeToggleButton, type ThemeMode } from "../../shared";
import type { CorruptedRecordNotice } from "../storage";
import type { ConstructionMode, CreateProjectInput, Project } from "./types";

interface DashboardViewProps {
  projects: Project[];
  isLoading: boolean;
  storageError: { message: string; recoveryHint: string } | null;
  corruptedIssues: CorruptedRecordNotice[];
  theme?: ThemeMode;
  onToggleTheme?: () => void;
  onCreateProject: (input: CreateProjectInput) => Promise<void>;
  onOpenProject: (projectId: string) => void;
  onRenameProject: (projectId: string, name: string, description?: string) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onRetryLoad: () => Promise<void>;
}

function formatUpdatedAt(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return "Unknown date";
  }

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function DashboardView({
  projects,
  isLoading,
  storageError,
  corruptedIssues,
  theme = "light",
  onToggleTheme,
  onCreateProject,
  onOpenProject,
  onRenameProject,
  onDeleteProject,
  onRetryLoad,
}: DashboardViewProps) {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [constructionMode, setConstructionMode] = useState<ConstructionMode>("part-based");
  const [createError, setCreateError] = useState<string | null>(null);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameName, setRenameName] = useState("");
  const [renameDescription, setRenameDescription] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleCreateSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = projectName.trim();
    if (!trimmedName) {
      setCreateError("Project name is required.");
      return;
    }

    setCreateError(null);
    await onCreateProject({
      name: trimmedName,
      description: projectDescription.trim() || undefined,
      constructionMode,
    });

    setProjectName("");
    setProjectDescription("");
    setConstructionMode("part-based");
    setIsCreateOpen(false);
  };

  const startRename = (project: Project) => {
    setRenamingId(project.id);
    setRenameName(project.name);
    setRenameDescription(project.description ?? "");
    setRenameError(null);
    setConfirmDeleteId(null);
  };

  const handleRenameSubmit = async (event: FormEvent, projectId: string) => {
    event.preventDefault();
    const trimmedName = renameName.trim();
    if (!trimmedName) {
      setRenameError("Project name is required.");
      return;
    }

    setRenameError(null);
    await onRenameProject(projectId, trimmedName, renameDescription.trim() || undefined);
    setRenamingId(null);
  };

  const handleConfirmDelete = async (projectId: string) => {
    await onDeleteProject(projectId);
    setConfirmDeleteId(null);
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <header className="border-b border-neutral-200 bg-white/90 backdrop-blur dark:border-neutral-800 dark:bg-neutral-900/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-6 py-4">
          <div className="flex items-center gap-3">
            <div
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-neutral-900 text-sm font-semibold text-white shadow-xs dark:bg-neutral-100 dark:text-neutral-900"
            >
              A3D
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
                Amigurumi 3D Studio
              </h1>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Pattern-first crochet editor and 3D approximation workspace
              </p>
            </div>
          </div>

          <nav aria-label="Primary navigation" className="flex items-center gap-2.5">
            {onToggleTheme && <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />}
            <button
              type="button"
              onClick={() => {
                setIsCreateOpen((prev) => !prev);
                setCreateError(null);
              }}
              className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
            >
              {isCreateOpen ? "Close Form" : "Create New Project"}
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-10">
        {storageError && (
          <div
            role="alert"
            className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200"
          >
            <div>
              <p className="font-semibold">Local storage error: {storageError.message}</p>
              <p className="mt-1 text-xs text-red-800 dark:text-red-300">
                {storageError.recoveryHint}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onRetryLoad()}
              className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-800 transition hover:bg-red-100 dark:border-red-800 dark:bg-neutral-900 dark:text-red-200 dark:hover:bg-red-950/70"
            >
              Retry
            </button>
          </div>
        )}

        {corruptedIssues.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <p className="font-semibold">
              {corruptedIssues.length} stored{" "}
              {corruptedIssues.length === 1 ? "record could" : "records could"} not be loaded safely
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-amber-900 dark:text-amber-300">
              {corruptedIssues.map((issue, idx) => (
                <li key={issue.recordId ?? idx}>
                  <span className="font-medium">{issue.message}</span> {issue.recoveryHint}
                </li>
              ))}
            </ul>
          </div>
        )}

        {isCreateOpen && (
          <section
            aria-labelledby="create-project-heading"
            className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs dark:border-neutral-800 dark:bg-neutral-900"
          >
            <h2
              id="create-project-heading"
              className="text-lg font-semibold text-neutral-900 dark:text-neutral-100"
            >
              Create New Project
            </h2>
            <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
              Choose whether to organize your amigurumi as separate parts or one continuous pattern.
            </p>

            <form onSubmit={(event) => void handleCreateSubmit(event)} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="project-name"
                  className="block text-sm font-medium text-neutral-800 dark:text-neutral-200"
                >
                  Project Name
                </label>
                <input
                  id="project-name"
                  type="text"
                  value={projectName}
                  onChange={(event) => {
                    setProjectName(event.target.value);
                    if (createError) setCreateError(null);
                  }}
                  placeholder="e.g. Little Bear Amigurumi"
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                />
                {createError && (
                  <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-400">
                    {createError}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="project-description"
                  className="block text-sm font-medium text-neutral-800 dark:text-neutral-200"
                >
                  Description{" "}
                  <span className="font-normal text-neutral-500 dark:text-neutral-400">
                    (optional)
                  </span>
                </label>
                <textarea
                  id="project-description"
                  rows={2}
                  value={projectDescription}
                  onChange={(event) => setProjectDescription(event.target.value)}
                  placeholder="Notes about yarn weight, hook size, or design goals"
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                />
              </div>

              <fieldset>
                <legend className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
                  Construction Mode
                </legend>
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                      constructionMode === "part-based"
                        ? "border-neutral-800 bg-neutral-100/80 dark:border-neutral-400 dark:bg-neutral-800"
                        : "border-neutral-200 bg-white hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700"
                    }`}
                  >
                    <input
                      type="radio"
                      name="constructionMode"
                      value="part-based"
                      checked={constructionMode === "part-based"}
                      onChange={() => setConstructionMode("part-based")}
                      className="mt-0.5 accent-neutral-900 dark:accent-neutral-100"
                    />
                    <div>
                      <span className="block text-sm font-medium text-neutral-900 dark:text-neutral-100">
                        Part-Based Construction
                      </span>
                      <span className="block text-xs text-neutral-600 dark:text-neutral-400">
                        Build separate parts such as Head, Body, Arms, and Ears.
                      </span>
                    </div>
                  </label>

                  <label
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                      constructionMode === "continuous"
                        ? "border-neutral-800 bg-neutral-100/80 dark:border-neutral-400 dark:bg-neutral-800"
                        : "border-neutral-200 bg-white hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700"
                    }`}
                  >
                    <input
                      type="radio"
                      name="constructionMode"
                      value="continuous"
                      checked={constructionMode === "continuous"}
                      onChange={() => setConstructionMode("continuous")}
                      className="mt-0.5 accent-neutral-900 dark:accent-neutral-100"
                    />
                    <div>
                      <span className="block text-sm font-medium text-neutral-900 dark:text-neutral-100">
                        Continuous Pattern
                      </span>
                      <span className="block text-xs text-neutral-600 dark:text-neutral-400">
                        Author one continuous crochet sequence from start to finish.
                      </span>
                    </div>
                  </label>
                </div>
              </fieldset>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreateOpen(false);
                    setCreateError(null);
                  }}
                  className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 transition hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
                >
                  Create Project
                </button>
              </div>
            </form>
          </section>
        )}

        <section aria-labelledby="projects-heading" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2
                id="projects-heading"
                className="text-2xl font-semibold text-neutral-900 dark:text-neutral-100"
              >
                Your Projects
              </h2>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                Projects are persisted locally in IndexedDB on this browser.
              </p>
            </div>
            <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              {projects.length} {projects.length === 1 ? "project" : "projects"}
            </span>
          </div>

          {isLoading ? (
            <div className="rounded-2xl border border-neutral-200 bg-white p-10 text-center text-sm text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
              Loading saved projects...
            </div>
          ) : projects.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-neutral-300 bg-white p-10 text-center shadow-2xs dark:border-neutral-700 dark:bg-neutral-900">
              <h3 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
                No projects yet
              </h3>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                Create your first amigurumi project to organize parts, author crochet patterns, and
                inspect 3D approximations locally in your browser.
              </p>
              <div className="mt-6">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(true)}
                  className="rounded-lg bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
                >
                  Start Your First Project
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {projects.map((project) => {
                const isRenaming = renamingId === project.id;
                const isConfirmingDelete = confirmDeleteId === project.id;

                return (
                  <article
                    key={project.id}
                    className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xs transition hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700"
                  >
                    {isRenaming ? (
                      <form
                        onSubmit={(event) => void handleRenameSubmit(event, project.id)}
                        className="space-y-3"
                      >
                        <div>
                          <label
                            htmlFor={`rename-project-${project.id}`}
                            className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
                          >
                            Project Name
                          </label>
                          <input
                            id={`rename-project-${project.id}`}
                            type="text"
                            value={renameName}
                            onChange={(event) => {
                              setRenameName(event.target.value);
                              if (renameError) setRenameError(null);
                            }}
                            className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-sm text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
                          />
                          {renameError && (
                            <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-400">
                              {renameError}
                            </p>
                          )}
                        </div>
                        <div>
                          <label
                            htmlFor={`rename-desc-${project.id}`}
                            className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
                          >
                            Description
                          </label>
                          <textarea
                            id={`rename-desc-${project.id}`}
                            rows={2}
                            value={renameDescription}
                            onChange={(event) => setRenameDescription(event.target.value)}
                            className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
                          />
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="submit"
                            className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
                          >
                            Save Name
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingId(null)}
                            className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                              {project.name}
                            </h3>
                            <span className="shrink-0 rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 text-[11px] font-medium text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                              {project.constructionMode === "part-based"
                                ? `Part-Based (${project.parts.length})`
                                : "Continuous"}
                            </span>
                          </div>
                          {project.description && (
                            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                              {project.description}
                            </p>
                          )}
                          <p className="mt-3 text-[11px] text-neutral-500 dark:text-neutral-400">
                            Updated {formatUpdatedAt(project.updatedAt)}
                          </p>
                        </div>

                        <div className="mt-5 border-t border-neutral-100 pt-3 dark:border-neutral-800">
                          {isConfirmingDelete ? (
                            <div
                              role="alertdialog"
                              aria-label={`Confirm deletion of ${project.name}`}
                              className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-900/70 dark:bg-red-950/40"
                            >
                              <p className="text-xs font-medium text-red-900 dark:text-red-200">
                                Delete &ldquo;{project.name}&rdquo;? This cannot be undone.
                              </p>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handleConfirmDelete(project.id)}
                                  className="rounded-md bg-red-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-800 dark:bg-red-600 dark:hover:bg-red-500"
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => onOpenProject(project.id)}
                                className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
                              >
                                Open
                              </button>
                              <button
                                type="button"
                                aria-label={`Rename ${project.name}`}
                                onClick={() => startRename(project)}
                                className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                              >
                                Rename
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${project.name}`}
                                onClick={() => {
                                  setConfirmDeleteId(project.id);
                                  setRenamingId(null);
                                }}
                                className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-50 dark:border-red-900/70 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-red-950/50"
                              >
                                Delete
                              </button>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
