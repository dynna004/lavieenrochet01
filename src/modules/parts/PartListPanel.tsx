import { useState, type FormEvent } from "react";
import type { ConstructionMode } from "../projects/types";
import { SUGGESTED_PART_NAMES, type AmigurumiPart } from "./types";

interface PartListPanelProps {
  constructionMode: ConstructionMode;
  parts: AmigurumiPart[];
  activePartId: string | null;
  onChangeConstructionMode: (mode: ConstructionMode) => void;
  onSelectPart: (partId: string) => void;
  onAddPart: (name: string) => void;
  onRenamePart: (partId: string, nextName: string) => void;
  onDuplicatePart: (partId: string) => void;
  onReorderPart: (partId: string, direction: "up" | "down") => void;
  onTogglePartVisibility: (partId: string) => void;
  onRemovePart: (partId: string) => void;
}

export function PartListPanel({
  constructionMode,
  parts,
  activePartId,
  onChangeConstructionMode,
  onSelectPart,
  onAddPart,
  onRenamePart,
  onDuplicatePart,
  onReorderPart,
  onTogglePartVisibility,
  onRemovePart,
}: PartListPanelProps) {
  const [isAdding, setIsAdding] = useState(false);
  const [newPartName, setNewPartName] = useState("");
  const [addError, setAddError] = useState<string | null>(null);

  const [renamingPartId, setRenamingPartId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);

  const handleAddSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = newPartName.trim();
    if (!trimmed) {
      setAddError("Please enter a part name.");
      return;
    }

    onAddPart(trimmed);
    setNewPartName("");
    setAddError(null);
    setIsAdding(false);
  };

  const startRenaming = (part: AmigurumiPart) => {
    setRenamingPartId(part.id);
    setRenameValue(part.name);
    setRenameError(null);
  };

  const handleRenameSubmit = (event: FormEvent, partId: string) => {
    event.preventDefault();
    const trimmed = renameValue.trim();
    if (!trimmed) {
      setRenameError("Part name cannot be empty.");
      return;
    }

    onRenamePart(partId, trimmed);
    setRenamingPartId(null);
    setRenameValue("");
    setRenameError(null);
  };

  return (
    <aside
      aria-label="Parts panel"
      className="flex flex-col gap-4 rounded-xl border border-neutral-200 bg-white p-4 shadow-2xs dark:border-neutral-800 dark:bg-neutral-900"
    >
      <div>
        <span className="text-xs font-semibold tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
          Construction Mode
        </span>
        <div
          role="group"
          aria-label="Construction mode"
          className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-800"
        >
          <button
            type="button"
            aria-pressed={constructionMode === "part-based"}
            onClick={() => onChangeConstructionMode("part-based")}
            className={`rounded-md px-2 py-1.5 text-xs font-medium transition ${
              constructionMode === "part-based"
                ? "bg-white text-neutral-900 shadow-2xs dark:bg-neutral-700 dark:text-neutral-100"
                : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
            }`}
          >
            Part-Based
          </button>
          <button
            type="button"
            aria-pressed={constructionMode === "continuous"}
            onClick={() => onChangeConstructionMode("continuous")}
            className={`rounded-md px-2 py-1.5 text-xs font-medium transition ${
              constructionMode === "continuous"
                ? "bg-white text-neutral-900 shadow-2xs dark:bg-neutral-700 dark:text-neutral-100"
                : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
            }`}
          >
            Continuous
          </button>
        </div>
      </div>

      {constructionMode === "continuous" ? (
        <div className="space-y-3 border-t border-neutral-200 pt-3 dark:border-neutral-800">
          <div className="rounded-lg border border-neutral-300 bg-neutral-100 p-3 dark:border-neutral-700 dark:bg-neutral-800">
            <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
              Active Target
            </p>
            <p className="mt-0.5 text-sm font-medium text-neutral-900 dark:text-neutral-100">
              Continuous Pattern
            </p>
          </div>
          <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
            All rounds and rows belong to one continuous pattern sequence. Switching back to
            Part-Based mode keeps your saved parts intact ({parts.length}{" "}
            {parts.length === 1 ? "part" : "parts"} preserved).
          </p>
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-3 border-t border-neutral-200 pt-3 dark:border-neutral-800">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              Parts ({parts.length})
            </h2>
            <button
              type="button"
              onClick={() => {
                setIsAdding((prev) => !prev);
                setAddError(null);
              }}
              className="rounded-md bg-neutral-900 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
            >
              {isAdding ? "Cancel" : "Add Part"}
            </button>
          </div>

          {isAdding && (
            <form
              onSubmit={handleAddSubmit}
              className="space-y-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-700 dark:bg-neutral-800/70"
            >
              <label
                htmlFor="new-part-name"
                className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
              >
                Part Name
              </label>
              <input
                id="new-part-name"
                type="text"
                value={newPartName}
                onChange={(event) => {
                  setNewPartName(event.target.value);
                  if (addError) setAddError(null);
                }}
                placeholder="e.g. Body, Left Arm"
                className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 placeholder:text-neutral-400 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-500"
              />
              {addError && (
                <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                  {addError}
                </p>
              )}

              <div className="flex flex-wrap gap-1 pt-0.5">
                {SUGGESTED_PART_NAMES.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => {
                      setNewPartName(suggestion);
                      setAddError(null);
                    }}
                    className="rounded border border-neutral-300 bg-white px-2 py-0.5 text-[11px] text-neutral-700 transition hover:bg-neutral-100 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-700"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                className="w-full rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
              >
                Create Part
              </button>
            </form>
          )}

          {parts.length === 0 ? (
            <div className="rounded-lg border border-dashed border-neutral-300 bg-neutral-50 p-4 text-center dark:border-neutral-700 dark:bg-neutral-800/50">
              <p className="text-xs text-neutral-600 dark:text-neutral-400">
                No parts yet. Click <strong>Add Part</strong> to start building.
              </p>
            </div>
          ) : (
            <ul aria-label="Amigurumi parts" className="space-y-2">
              {parts.map((part, index) => {
                const isActive = part.id === activePartId;
                const isRenaming = renamingPartId === part.id;

                return (
                  <li
                    key={part.id}
                    className={`rounded-lg border p-2.5 transition ${
                      isActive
                        ? "border-neutral-800 bg-neutral-100/90 dark:border-neutral-400 dark:bg-neutral-800"
                        : "border-neutral-200 bg-white hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700"
                    }`}
                  >
                    {isRenaming ? (
                      <form
                        onSubmit={(event) => handleRenameSubmit(event, part.id)}
                        className="space-y-2"
                      >
                        <label htmlFor={`rename-part-${part.id}`} className="sr-only">
                          Rename {part.name}
                        </label>
                        <input
                          id={`rename-part-${part.id}`}
                          type="text"
                          value={renameValue}
                          onChange={(event) => {
                            setRenameValue(event.target.value);
                            if (renameError) setRenameError(null);
                          }}
                          className="w-full rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-900 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100"
                        />
                        {renameError && (
                          <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                            {renameError}
                          </p>
                        )}
                        <div className="flex gap-1.5">
                          <button
                            type="submit"
                            aria-label="Save part name"
                            className="rounded bg-neutral-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingPartId(null);
                              setRenameError(null);
                            }}
                            className="rounded border border-neutral-300 bg-white px-2 py-1 text-[11px] text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="space-y-2">
                        <button
                          type="button"
                          aria-current={isActive ? "true" : undefined}
                          onClick={() => onSelectPart(part.id)}
                          className={`flex w-full items-center gap-2 text-left ${
                            part.visible ? "" : "opacity-60"
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className="h-3 w-3 shrink-0 rounded-full border border-neutral-300 dark:border-neutral-600"
                            style={{ backgroundColor: part.appearance.color }}
                          />
                          <span className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
                            {part.name}
                          </span>
                          {!part.visible && (
                            <span className="ml-auto rounded bg-neutral-200 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300">
                              Hidden
                            </span>
                          )}
                        </button>

                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            aria-label={
                              part.visible ? `Hide ${part.name} in 3D` : `Show ${part.name} in 3D`
                            }
                            aria-pressed={part.visible}
                            onClick={() => onTogglePartVisibility(part.id)}
                            className="rounded border border-neutral-200 bg-white px-1.5 py-0.5 text-[11px] text-neutral-700 transition hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-700"
                          >
                            {part.visible ? "Hide" : "Show"}
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${part.name} up`}
                            disabled={index === 0}
                            onClick={() => onReorderPart(part.id, "up")}
                            className="rounded border border-neutral-200 bg-white px-1.5 py-0.5 text-[11px] text-neutral-700 transition hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-700"
                          >
                            Up
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${part.name} down`}
                            disabled={index === parts.length - 1}
                            onClick={() => onReorderPart(part.id, "down")}
                            className="rounded border border-neutral-200 bg-white px-1.5 py-0.5 text-[11px] text-neutral-700 transition hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-700"
                          >
                            Down
                          </button>
                          <button
                            type="button"
                            aria-label={`Duplicate ${part.name}`}
                            onClick={() => onDuplicatePart(part.id)}
                            className="rounded border border-neutral-300 bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-800 transition hover:bg-neutral-200 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                          >
                            Duplicate
                          </button>
                          <button
                            type="button"
                            aria-label={`Rename ${part.name}`}
                            onClick={() => startRenaming(part)}
                            className="rounded border border-neutral-200 bg-white px-1.5 py-0.5 text-[11px] text-neutral-700 transition hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-700"
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${part.name}`}
                            onClick={() => onRemovePart(part.id)}
                            className="rounded border border-red-200 bg-white px-1.5 py-0.5 text-[11px] text-red-700 transition hover:bg-red-50 dark:border-red-900/70 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-red-950/50"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </aside>
  );
}
