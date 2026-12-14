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
      className="flex flex-col gap-4 rounded-xl border border-stone-200 bg-white p-4 shadow-2xs"
    >
      <div>
        <span className="text-xs font-semibold tracking-wide text-stone-500 uppercase">
          Construction Mode
        </span>
        <div
          role="group"
          aria-label="Construction mode"
          className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-stone-100 p-1"
        >
          <button
            type="button"
            aria-pressed={constructionMode === "part-based"}
            onClick={() => onChangeConstructionMode("part-based")}
            className={`rounded-md px-2 py-1.5 text-xs font-medium transition ${
              constructionMode === "part-based"
                ? "bg-white text-stone-900 shadow-2xs"
                : "text-stone-600 hover:text-stone-900"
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
                ? "bg-white text-stone-900 shadow-2xs"
                : "text-stone-600 hover:text-stone-900"
            }`}
          >
            Continuous
          </button>
        </div>
      </div>

      {constructionMode === "continuous" ? (
        <div className="space-y-3 border-t border-stone-200 pt-3">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
            <p className="text-xs font-semibold text-amber-950">Active Target</p>
            <p className="mt-0.5 text-sm font-medium text-amber-900">Continuous Pattern</p>
          </div>
          <p className="text-xs leading-relaxed text-stone-600">
            All rounds and rows belong to one continuous pattern sequence. Switching back to
            Part-Based mode keeps your saved parts intact ({parts.length}{" "}
            {parts.length === 1 ? "part" : "parts"} preserved).
          </p>
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-3 border-t border-stone-200 pt-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-stone-900">Parts ({parts.length})</h2>
            <button
              type="button"
              onClick={() => {
                setIsAdding((prev) => !prev);
                setAddError(null);
              }}
              className="rounded-md bg-amber-700 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-amber-800"
            >
              {isAdding ? "Cancel" : "Add Part"}
            </button>
          </div>

          {isAdding && (
            <form
              onSubmit={handleAddSubmit}
              className="space-y-2 rounded-lg border border-stone-200 bg-stone-50 p-3"
            >
              <label htmlFor="new-part-name" className="block text-xs font-medium text-stone-700">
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
                className="w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
              />
              {addError && (
                <p role="alert" className="text-xs text-red-700">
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
                    className="rounded border border-stone-300 bg-white px-2 py-0.5 text-[11px] text-stone-700 transition hover:bg-stone-100"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                className="w-full rounded-md bg-amber-700 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-amber-800"
              >
                Create Part
              </button>
            </form>
          )}

          {parts.length === 0 ? (
            <div className="rounded-lg border border-dashed border-stone-300 bg-stone-50 p-4 text-center">
              <p className="text-xs text-stone-600">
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
                        ? "border-amber-600 bg-amber-50/70"
                        : "border-stone-200 bg-white hover:border-stone-300"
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
                          className="w-full rounded border border-stone-300 bg-white px-2 py-1 text-xs text-stone-900"
                        />
                        {renameError && (
                          <p role="alert" className="text-xs text-red-700">
                            {renameError}
                          </p>
                        )}
                        <div className="flex gap-1.5">
                          <button
                            type="submit"
                            aria-label="Save part name"
                            className="rounded bg-amber-700 px-2 py-1 text-[11px] font-medium text-white hover:bg-amber-800"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingPartId(null);
                              setRenameError(null);
                            }}
                            className="rounded border border-stone-300 bg-white px-2 py-1 text-[11px] text-stone-700 hover:bg-stone-100"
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
                            className="h-3 w-3 shrink-0 rounded-full border border-stone-300"
                            style={{ backgroundColor: part.appearance.color }}
                          />
                          <span className="truncate text-sm font-medium text-stone-900">
                            {part.name}
                          </span>
                          {!part.visible && (
                            <span className="ml-auto rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-500">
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
                            className="rounded border border-stone-200 bg-white px-1.5 py-0.5 text-[11px] text-stone-700 transition hover:bg-stone-100"
                          >
                            {part.visible ? "Hide" : "Show"}
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${part.name} up`}
                            disabled={index === 0}
                            onClick={() => onReorderPart(part.id, "up")}
                            className="rounded border border-stone-200 bg-white px-1.5 py-0.5 text-[11px] text-stone-700 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Up
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${part.name} down`}
                            disabled={index === parts.length - 1}
                            onClick={() => onReorderPart(part.id, "down")}
                            className="rounded border border-stone-200 bg-white px-1.5 py-0.5 text-[11px] text-stone-700 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Down
                          </button>
                          <button
                            type="button"
                            aria-label={`Duplicate ${part.name}`}
                            onClick={() => onDuplicatePart(part.id)}
                            className="rounded border border-amber-200 bg-amber-50/70 px-1.5 py-0.5 text-[11px] font-medium text-amber-900 transition hover:bg-amber-100"
                          >
                            Duplicate
                          </button>
                          <button
                            type="button"
                            aria-label={`Rename ${part.name}`}
                            onClick={() => startRenaming(part)}
                            className="rounded border border-stone-200 bg-white px-1.5 py-0.5 text-[11px] text-stone-700 transition hover:bg-stone-100"
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${part.name}`}
                            onClick={() => onRemovePart(part.id)}
                            className="rounded border border-red-200 bg-white px-1.5 py-0.5 text-[11px] text-red-700 transition hover:bg-red-50"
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
