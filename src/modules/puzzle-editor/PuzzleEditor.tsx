/**
 * Puzzle Editor visual berbasis blok crochet (terinspirasi Scratch).
 * Menggunakan @dnd-kit untuk drag-and-drop urutan Round/Row maupun blok instruksi,
 * ditambah tombol keyboard Up/Down agar tetap aksesibel tanpa mouse.
 * Setiap perubahan langsung memanggil `onChange(nextDocument)` ke Canonical Pattern Model.
 */
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useEffect, useRef, useState } from "react";
import {
  addChildToContainer,
  addRoundOrRow,
  createInlineBlock,
  duplicateRoundOrRow,
  moveContainerToPosition,
  moveNodeByDirection,
  removeNodeById,
  reorderContainerChildren,
  reorderTopLevelNodes,
  updateNodeById,
  type InlineBlockPreset,
  type PatternDocument,
  type PatternNode,
  type StitchKind,
  type StitchLoop,
} from "../pattern-domain";
import { MAX_REPEAT_TIMES, MAX_STITCH_COUNT } from "../pattern-parser";
import type { RoundValidationMetrics } from "../pattern-validator";
import { YARN_PALETTE_DATALIST_ID } from "../scene";
import type { SyncStatus } from "../sync";
import { ValidatedNumberInput } from "./ValidatedNumberInput";

interface PuzzleEditorProps {
  document: PatternDocument;
  syncStatus: SyncStatus;
  roundMetrics?: Map<string, RoundValidationMetrics>;
  onChange: (nextDocument: PatternDocument) => void;
}

const PALETTE_ITEMS: { preset: InlineBlockPreset; label: string; style: string }[] = [
  {
    preset: "magicRing",
    label: "MR",
    style:
      "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200",
  },
  {
    preset: "SC",
    label: "SC",
    style:
      "border-neutral-300 bg-neutral-50 text-neutral-800 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200",
  },
  {
    preset: "HDC",
    label: "HDC",
    style:
      "border-neutral-300 bg-neutral-50 text-neutral-800 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200",
  },
  {
    preset: "DC",
    label: "DC",
    style:
      "border-neutral-300 bg-neutral-50 text-neutral-800 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200",
  },
  {
    preset: "SL_ST",
    label: "SL ST",
    style:
      "border-neutral-300 bg-neutral-50 text-neutral-800 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200",
  },
  {
    preset: "CH",
    label: "CH",
    style:
      "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800/70 dark:bg-sky-950/40 dark:text-sky-200",
  },
  {
    preset: "INC",
    label: "INC",
    style:
      "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200",
  },
  {
    preset: "DEC",
    label: "DEC",
    style:
      "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200",
  },
  {
    preset: "repeat",
    label: "Repeat",
    style:
      "border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-800/70 dark:bg-indigo-950/40 dark:text-indigo-200",
  },
];

const REPEAT_PALETTE_ITEMS = PALETTE_ITEMS.filter(
  (item) => item.preset !== "magicRing" && item.preset !== "repeat",
);

const STITCH_OPTIONS: { value: StitchKind; label: string }[] = [
  { value: "SC", label: "SC" },
  { value: "HDC", label: "HDC" },
  { value: "DC", label: "DC" },
  { value: "SL_ST", label: "SL ST" },
];

const LOOP_OPTIONS: { value: "" | StitchLoop; label: string }[] = [
  { value: "", label: "Both" },
  { value: "BLO", label: "BLO" },
  { value: "FLO", label: "FLO" },
];

function getLoopSelectClass(loop?: StitchLoop): string {
  if (loop === "BLO") {
    return "border-violet-400 bg-violet-50 font-semibold text-violet-900 dark:border-violet-700 dark:bg-violet-950/50 dark:text-violet-200";
  }
  if (loop === "FLO") {
    return "border-teal-400 bg-teal-50 font-semibold text-teal-900 dark:border-teal-700 dark:bg-teal-950/50 dark:text-teal-200";
  }
  return "border-neutral-300 bg-white text-neutral-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300";
}

function getBlockTheme(node: PatternNode): string {
  switch (node.type) {
    case "magicRing":
      return "border-amber-300 bg-amber-50/70 dark:border-amber-800/60 dark:bg-amber-950/25";
    case "chain":
      return "border-sky-300 bg-sky-50/70 dark:border-sky-800/60 dark:bg-sky-950/25";
    case "increase":
      return "border-emerald-300 bg-emerald-50/70 dark:border-emerald-800/60 dark:bg-emerald-950/25";
    case "decrease":
      return "border-rose-300 bg-rose-50/70 dark:border-rose-800/60 dark:bg-rose-950/25";
    case "repeat":
      return "border-indigo-300 bg-indigo-50/60 dark:border-indigo-800/60 dark:bg-indigo-950/25";
    default:
      return "border-neutral-300 bg-neutral-50/80 dark:border-neutral-700 dark:bg-neutral-800/70";
  }
}

interface SortableBlockProps {
  node: PatternNode;
  parentId: string;
  index: number;
  siblingCount: number;
  onUpdateNode: (nodeId: string, updater: (node: PatternNode) => PatternNode) => void;
  onRemoveNode: (nodeId: string) => void;
  onMoveNode: (parentId: string, nodeId: string, direction: "up" | "down") => void;
  onAddChild: (containerId: string, preset: InlineBlockPreset) => void;
  onReorderChildren: (containerId: string, activeId: string, overId: string) => void;
}

function SortableBlockItem({
  node,
  parentId,
  index,
  siblingCount,
  onUpdateNode,
  onRemoveNode,
  onMoveNode,
  onAddChild,
  onReorderChildren,
}: SortableBlockProps) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: node.id });
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const handleRepeatDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      onReorderChildren(node.id, String(active.id), String(over.id));
    }
  };

  const isColorableBlock =
    node.type === "stitch" ||
    node.type === "increase" ||
    node.type === "decrease" ||
    node.type === "repeat";
  const blockColor = isColorableBlock ? node.color : undefined;
  const blockLoop = isColorableBlock ? node.loop : undefined;
  const blockColorLabel =
    node.type === "stitch"
      ? `${node.count} ${node.kind}`
      : node.type === "increase"
        ? `${node.count} INC`
        : node.type === "decrease"
          ? `${node.count} DEC`
          : node.type === "repeat"
            ? `Repeat x${node.times}`
            : node.type;

  const blockStyle = blockColor
    ? { ...style, borderLeftWidth: "4px", borderLeftColor: blockColor }
    : style;

  return (
    <div
      ref={setNodeRef}
      style={blockStyle}
      className={`rounded-lg border p-2.5 ${getBlockTheme(node)}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-label={`Drag ${node.type} block`}
            {...attributes}
            {...listeners}
            className="touch-none cursor-grab rounded border border-neutral-300 bg-white px-1.5 py-0.5 text-[11px] text-neutral-500 hover:bg-neutral-100 active:cursor-grabbing dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-700"
          >
            ⋮⋮
          </button>

          {node.type === "magicRing" && (
            <span className="text-xs font-semibold text-amber-950 dark:text-amber-200">
              MR (Magic Ring)
            </span>
          )}

          {node.type === "stitch" && (
            <div className="flex items-center gap-1.5">
              <ValidatedNumberInput
                id={`count-${node.id}`}
                ariaLabel={`Stitch count for ${node.kind}`}
                value={node.count}
                min={1}
                max={MAX_STITCH_COUNT}
                onValidChange={(count) =>
                  onUpdateNode(node.id, (current) =>
                    current.type === "stitch" ? { ...current, count } : current,
                  )
                }
              />
              <select
                aria-label="Stitch kind"
                value={node.kind}
                onChange={(event) =>
                  onUpdateNode(node.id, (current) =>
                    current.type === "stitch"
                      ? { ...current, kind: event.target.value as StitchKind }
                      : current,
                  )
                }
                className="rounded border border-neutral-300 bg-white px-1.5 py-0.5 text-xs font-medium text-neutral-900 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-100"
              >
                {STITCH_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {node.type === "chain" && (
            <div className="flex items-center gap-1.5">
              <ValidatedNumberInput
                id={`chain-${node.id}`}
                ariaLabel="Chain count"
                value={node.count}
                min={1}
                max={MAX_STITCH_COUNT}
                onValidChange={(count) =>
                  onUpdateNode(node.id, (current) =>
                    current.type === "chain" ? { ...current, count } : current,
                  )
                }
              />
              <span className="text-xs font-semibold text-sky-950 dark:text-sky-200">CH</span>
            </div>
          )}

          {(node.type === "increase" || node.type === "decrease") && (
            <div className="flex items-center gap-1.5">
              <ValidatedNumberInput
                id={`mod-${node.id}`}
                ariaLabel={`${node.type === "increase" ? "Increase" : "Decrease"} count`}
                value={node.count}
                min={1}
                max={MAX_STITCH_COUNT}
                onValidChange={(count) =>
                  onUpdateNode(node.id, (current) =>
                    current.type === "increase" || current.type === "decrease"
                      ? { ...current, count }
                      : current,
                  )
                }
              />
              <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                {node.type === "increase" ? "INC" : "DEC"}
              </span>
            </div>
          )}

          {node.type === "repeat" && (
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-indigo-950 dark:text-indigo-200">
                Repeat
              </span>
              <span className="text-xs text-indigo-800 dark:text-indigo-300">×</span>
              <ValidatedNumberInput
                id={`repeat-${node.id}`}
                ariaLabel="Repeat times"
                value={node.times}
                min={1}
                max={MAX_REPEAT_TIMES}
                onValidChange={(times) =>
                  onUpdateNode(node.id, (current) =>
                    current.type === "repeat" ? { ...current, times } : current,
                  )
                }
              />
            </div>
          )}

          {node.type === "join" && (
            <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
              JOIN {node.method}
            </span>
          )}

          {node.type === "note" && (
            <span className="text-xs italic text-neutral-700 dark:text-neutral-300">
              # {node.text}
            </span>
          )}

          {/* Pemilih modifier loop (Both / BLO / FLO) per blok puzzle */}
          {isColorableBlock && (
            <select
              aria-label={`Loop for ${blockColorLabel} block`}
              title="Loop mode: Both loops (normal), BLO (Back Loop Only), or FLO (Front Loop Only)"
              value={blockLoop ?? ""}
              onChange={(event) => {
                const nextLoop = (event.target.value || undefined) as StitchLoop | undefined;
                onUpdateNode(node.id, (current) => {
                  if (
                    current.type === "stitch" ||
                    current.type === "increase" ||
                    current.type === "decrease" ||
                    current.type === "repeat"
                  ) {
                    if (nextLoop) {
                      return { ...current, loop: nextLoop };
                    }
                    const rest = { ...current };
                    delete rest.loop;
                    return rest;
                  }
                  return current;
                });
              }}
              className={`rounded border px-1.5 py-0.5 text-[11px] ${getLoopSelectClass(blockLoop)}`}
            >
              {LOOP_OPTIONS.map((option) => (
                <option key={option.label} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )}

          {/* Pemilih warna benang per blok puzzle (ganti warna di tengah 1 round/row) */}
          {isColorableBlock && (
            <span className="inline-flex items-center gap-1">
              <input
                type="color"
                list={YARN_PALETTE_DATALIST_ID}
                aria-label={`Color for ${blockColorLabel} block`}
                title={
                  blockColor
                    ? `Block yarn color: ${blockColor}`
                    : `Set custom yarn color for ${blockColorLabel} block`
                }
                value={blockColor ?? "#d97757"}
                onChange={(event) =>
                  onUpdateNode(node.id, (current) =>
                    current.type === "stitch" ||
                    current.type === "increase" ||
                    current.type === "decrease" ||
                    current.type === "repeat"
                      ? { ...current, color: event.target.value.toLowerCase() }
                      : current,
                  )
                }
                className={`h-5 w-5 cursor-pointer rounded border bg-white p-0.5 dark:bg-neutral-800 ${
                  blockColor
                    ? "border-neutral-700 ring-1 ring-neutral-400 dark:border-neutral-300 dark:ring-neutral-500"
                    : "border-neutral-300 opacity-70 hover:opacity-100 dark:border-neutral-600"
                }`}
              />
              {blockColor && (
                <button
                  type="button"
                  aria-label={`Reset color for ${blockColorLabel} block`}
                  title="Reset block to round/part yarn color"
                  onClick={() =>
                    onUpdateNode(node.id, (current) => {
                      if (
                        current.type === "stitch" ||
                        current.type === "increase" ||
                        current.type === "decrease" ||
                        current.type === "repeat"
                      ) {
                        const rest = { ...current };
                        delete rest.color;
                        return rest;
                      }
                      return current;
                    })
                  }
                  className="rounded border border-neutral-200 bg-white px-1 py-0.5 text-[10px] leading-none text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-neutral-200"
                >
                  ×
                </button>
              )}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Move block up"
            disabled={index === 0}
            onClick={() => onMoveNode(parentId, node.id, "up")}
            className="rounded border border-neutral-300 bg-white px-1.5 py-0.5 text-[11px] text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
          >
            Up
          </button>
          <button
            type="button"
            aria-label="Move block down"
            disabled={index === siblingCount - 1}
            onClick={() => onMoveNode(parentId, node.id, "down")}
            className="rounded border border-neutral-300 bg-white px-1.5 py-0.5 text-[11px] text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
          >
            Down
          </button>
          <button
            type="button"
            aria-label="Delete block"
            onClick={() => onRemoveNode(node.id)}
            className="rounded border border-red-200 bg-white px-1.5 py-0.5 text-[11px] text-red-700 hover:bg-red-50 dark:border-red-900/70 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-red-950/50"
          >
            Remove
          </button>
        </div>
      </div>

      {node.type === "repeat" && (
        <div className="mt-2.5 space-y-2 border-l-2 border-indigo-300 pl-3 dark:border-indigo-700">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleRepeatDragEnd}
          >
            <SortableContext
              items={node.children.map((child) => child.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-1.5">
                {node.children.map((child, childIndex) => (
                  <SortableBlockItem
                    key={child.id}
                    node={child}
                    parentId={node.id}
                    index={childIndex}
                    siblingCount={node.children.length}
                    onUpdateNode={onUpdateNode}
                    onRemoveNode={onRemoveNode}
                    onMoveNode={onMoveNode}
                    onAddChild={onAddChild}
                    onReorderChildren={onReorderChildren}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>

          <div className="flex flex-wrap items-center gap-1 pt-1">
            <span className="text-[11px] font-medium text-indigo-900 dark:text-indigo-200">
              Add to repeat:
            </span>
            {REPEAT_PALETTE_ITEMS.map((item) => (
              <button
                key={item.preset}
                type="button"
                onClick={() => onAddChild(node.id, item.preset)}
                className={`rounded border px-2 py-0.5 text-[11px] font-medium transition hover:opacity-85 ${item.style}`}
              >
                + {item.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface SortableRoundCardProps {
  node: Extract<PatternNode, { type: "round" | "row" }>;
  metrics?: RoundValidationMetrics;
  isRecentlyAdded?: boolean;
  index: number;
  totalTopLevel: number;
  totalSameType: number;
  onUpdateNode: (nodeId: string, updater: (node: PatternNode) => PatternNode) => void;
  onMoveContainerToPosition: (nodeId: string, targetPosition: number) => void;
  onDuplicateNode: (nodeId: string) => void;
  onRemoveNode: (nodeId: string) => void;
  onMoveTopLevel: (nodeId: string, direction: "up" | "down") => void;
  onMoveChild: (parentId: string, nodeId: string, direction: "up" | "down") => void;
  onAddChild: (containerId: string, preset: InlineBlockPreset) => void;
  onReorderChildren: (containerId: string, activeId: string, overId: string) => void;
}

function SortableRoundCard({
  node,
  metrics,
  isRecentlyAdded = false,
  index,
  totalTopLevel,
  totalSameType,
  onUpdateNode,
  onMoveContainerToPosition,
  onDuplicateNode,
  onRemoveNode,
  onMoveTopLevel,
  onMoveChild,
  onAddChild,
  onReorderChildren,
}: SortableRoundCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: node.id,
  });
  const cardElementRef = useRef<HTMLElement | null>(null);
  const [declaredInput, setDeclaredInput] = useState(
    node.declaredCount !== undefined ? String(node.declaredCount) : "",
  );
  const [declaredError, setDeclaredError] = useState<string | null>(null);

  useEffect(() => {
    setDeclaredInput(node.declaredCount !== undefined ? String(node.declaredCount) : "");
    setDeclaredError(null);
  }, [node.declaredCount]);

  // Otomatis scroll ke kartu Round/Row yang baru saja dibuat agar langsung terlihat di layar
  useEffect(() => {
    if (
      isRecentlyAdded &&
      cardElementRef.current &&
      typeof cardElementRef.current.scrollIntoView === "function"
    ) {
      cardElementRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [isRecentlyAdded]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const label = node.type === "round" ? "Round" : "Row";
  const roundErrors = metrics?.diagnostics.filter((d) => d.severity === "error") ?? [];
  const roundWarnings = metrics?.diagnostics.filter((d) => d.severity === "warning") ?? [];
  const countBadgeStyle =
    roundErrors.length > 0
      ? "border-red-300 bg-red-50 text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300"
      : roundWarnings.length > 0
        ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
        : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300";

  const handleDeclaredChange = (raw: string) => {
    setDeclaredInput(raw);
    const trimmed = raw.trim();
    if (trimmed === "") {
      setDeclaredError(null);
      onUpdateNode(node.id, (current) =>
        current.type === "round" || current.type === "row"
          ? { ...current, declaredCount: undefined }
          : current,
      );
      return;
    }

    if (!/^\d+$/.test(trimmed)) {
      setDeclaredError("Non-negative integer");
      return;
    }

    setDeclaredError(null);
    onUpdateNode(node.id, (current) =>
      current.type === "round" || current.type === "row"
        ? { ...current, declaredCount: Number.parseInt(trimmed, 10) }
        : current,
    );
  };

  const handleChildDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      onReorderChildren(node.id, String(active.id), String(over.id));
    }
  };

  return (
    <section
      ref={(el) => {
        setNodeRef(el);
        cardElementRef.current = el;
      }}
      style={style}
      aria-label={`${label} ${node.number}`}
      className={`rounded-xl border bg-white p-4 shadow-2xs transition dark:bg-neutral-900 ${
        isDragging
          ? "relative z-20 border-neutral-700 opacity-95 shadow-md dark:border-neutral-300"
          : isRecentlyAdded
            ? "border-neutral-700 ring-2 ring-neutral-300/80 dark:border-neutral-400 dark:ring-neutral-600/60"
            : "border-neutral-200 dark:border-neutral-800"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-3 dark:border-neutral-800">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-label={`Drag ${label} ${node.number}`}
            {...attributes}
            {...listeners}
            className="touch-none cursor-grab rounded border border-neutral-300 bg-neutral-50 px-1.5 py-0.5 text-xs text-neutral-500 hover:bg-neutral-100 active:cursor-grabbing dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-700"
          >
            ⋮⋮
          </button>
          <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            {label}
          </span>
          <ValidatedNumberInput
            id={`round-num-${node.id}`}
            ariaLabel={`${label} number`}
            title={`Ubah angka lalu tekan Enter untuk memindahkan urutan ${label} secara otomatis`}
            value={node.number}
            min={1}
            max={Math.max(totalSameType, node.number)}
            commitMode="blur-or-enter"
            onValidChange={(targetPosition) => onMoveContainerToPosition(node.id, targetPosition)}
          />
          <label
            htmlFor={`declared-${node.id}`}
            className="ml-2 text-xs text-neutral-600 dark:text-neutral-400"
          >
            Declared count:
          </label>
          <span className="inline-flex flex-col">
            <input
              id={`declared-${node.id}`}
              type="text"
              inputMode="numeric"
              placeholder="auto"
              value={declaredInput}
              aria-invalid={declaredError !== null}
              onChange={(event) => handleDeclaredChange(event.target.value)}
              className={`w-16 rounded border px-1.5 py-0.5 text-center text-xs ${
                declaredError
                  ? "border-red-500 bg-red-50 text-red-900 dark:border-red-500 dark:bg-red-950/50 dark:text-red-200"
                  : "border-neutral-300 bg-white text-neutral-900 placeholder:text-neutral-400 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
              }`}
            />
            {declaredError && (
              <span role="alert" className="text-[10px] text-red-700 dark:text-red-400">
                {declaredError}
              </span>
            )}
          </span>
          {metrics && (
            <span
              aria-label={`Calculated stitch count for ${label} ${node.number}`}
              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${countBadgeStyle}`}
            >
              {metrics.calculatedCount} st
            </span>
          )}
          {/* Pemilih modifier loop (Both / BLO / FLO) untuk seluruh Round/Row */}
          <select
            aria-label={`Loop for ${label} ${node.number}`}
            title={`Set default loop mode (Both / BLO / FLO) for ${label} ${node.number}`}
            value={node.loop ?? ""}
            onChange={(event) => {
              const nextLoop = (event.target.value || undefined) as StitchLoop | undefined;
              onUpdateNode(node.id, (current) => {
                if (current.type === "round" || current.type === "row") {
                  if (nextLoop) {
                    return { ...current, loop: nextLoop };
                  }
                  const rest = { ...current };
                  delete rest.loop;
                  return rest;
                }
                return current;
              });
            }}
            className={`rounded border px-1.5 py-0.5 text-[11px] ${getLoopSelectClass(node.loop)}`}
          >
            {LOOP_OPTIONS.map((option) => (
              <option key={option.label} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          {/* Pemilih warna benang khusus per Round/Row (motif belang / stripes) */}
          <span className="inline-flex items-center gap-1">
            <input
              type="color"
              list={YARN_PALETTE_DATALIST_ID}
              aria-label={`Color for ${label} ${node.number}`}
              title={
                node.color
                  ? `${label} ${node.number} color: ${node.color}`
                  : `Set custom yarn color for ${label} ${node.number}`
              }
              value={node.color ?? "#d97757"}
              onChange={(event) =>
                onUpdateNode(node.id, (current) =>
                  current.type === "round" || current.type === "row"
                    ? { ...current, color: event.target.value.toLowerCase() }
                    : current,
                )
              }
              className={`h-5 w-6 cursor-pointer rounded border p-0.5 ${
                node.color
                  ? "border-neutral-700 bg-neutral-100 dark:border-neutral-300 dark:bg-neutral-800"
                  : "border-neutral-300 bg-white opacity-70 dark:border-neutral-700 dark:bg-neutral-800"
              }`}
            />
            {node.color && (
              <button
                type="button"
                aria-label={`Reset color for ${label} ${node.number}`}
                title="Inherit part color"
                onClick={() =>
                  onUpdateNode(node.id, (current) =>
                    current.type === "round" || current.type === "row"
                      ? { ...current, color: undefined }
                      : current,
                  )
                }
                className="rounded border border-neutral-200 px-1 text-[10px] text-neutral-500 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-800"
              >
                ×
              </button>
            )}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={`Duplicate ${label} ${node.number}`}
            onClick={() => onDuplicateNode(node.id)}
            className="rounded border border-neutral-300 bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-800 hover:bg-neutral-200 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
          >
            Duplicate
          </button>
          <button
            type="button"
            aria-label={`Move ${label} ${node.number} up`}
            disabled={index === 0}
            onClick={() => onMoveTopLevel(node.id, "up")}
            className="rounded border border-neutral-200 bg-white px-2 py-0.5 text-xs text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800"
          >
            Up
          </button>
          <button
            type="button"
            aria-label={`Move ${label} ${node.number} down`}
            disabled={index === totalTopLevel - 1}
            onClick={() => onMoveTopLevel(node.id, "down")}
            className="rounded border border-neutral-200 bg-white px-2 py-0.5 text-xs text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800"
          >
            Down
          </button>
          <button
            type="button"
            aria-label={`Delete ${label} ${node.number}`}
            onClick={() => onRemoveNode(node.id)}
            className="rounded border border-red-200 bg-white px-2 py-0.5 text-xs text-red-700 hover:bg-red-50 dark:border-red-900/70 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-red-950/50"
          >
            Delete
          </button>
        </div>
      </div>

      {node.type === "row" && (
        <p className="mt-2 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] text-sky-900 dark:border-sky-900/70 dark:bg-sky-950/40 dark:text-sky-200">
          Flat Row — digunakan untuk rajutan datar. Gunakan <strong>Round</strong> jika ingin
          menambah lapisan ke model amigurumi 3D melingkar.
        </p>
      )}

      <div className="mt-3 space-y-2">
        {node.children.length === 0 ? (
          <p className="rounded-lg border border-dashed border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-500 dark:border-neutral-700 dark:bg-neutral-800/50 dark:text-neutral-400">
            No instruction blocks in this {label.toLowerCase()} yet. Add blocks below.
          </p>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleChildDragEnd}
          >
            <SortableContext
              items={node.children.map((child) => child.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-2">
                {node.children.map((child, childIndex) => (
                  <SortableBlockItem
                    key={child.id}
                    node={child}
                    parentId={node.id}
                    index={childIndex}
                    siblingCount={node.children.length}
                    onUpdateNode={onUpdateNode}
                    onRemoveNode={onRemoveNode}
                    onMoveNode={onMoveChild}
                    onAddChild={onAddChild}
                    onReorderChildren={onReorderChildren}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-neutral-100 pt-3 dark:border-neutral-800">
        <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
          Add block:
        </span>
        {PALETTE_ITEMS.map((item) => (
          <button
            key={item.preset}
            type="button"
            onClick={() => onAddChild(node.id, item.preset)}
            className={`rounded-md border px-2 py-1 text-xs font-medium transition hover:opacity-85 ${item.style}`}
          >
            + {item.label}
          </button>
        ))}
      </div>

      {metrics && metrics.diagnostics.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-neutral-100 pt-2.5 text-xs dark:border-neutral-800">
          {metrics.diagnostics.map((diag, diagIdx) => (
            <li
              key={`${diag.code}-${diagIdx}`}
              className={`rounded px-2 py-1 ${
                diag.severity === "error"
                  ? "border border-red-200 bg-red-50 text-red-900 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200"
                  : "border border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
              }`}
            >
              <span className="font-semibold uppercase">{diag.severity}</span>: {diag.message}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function PuzzleEditor({ document, syncStatus, roundMetrics, onChange }: PuzzleEditorProps) {
  const [lastAddedId, setLastAddedId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const totalRoundCount = document.instructions.filter((item) => item.type === "round").length;
  const totalRowCount = document.instructions.filter((item) => item.type === "row").length;

  const handleAddContainer = (type: "round" | "row") => {
    const { document: nextDoc, createdId } = addRoundOrRow(document, type);
    setLastAddedId(createdId);
    onChange(nextDoc);
  };

  const handleDuplicateContainer = (nodeId: string) => {
    const result = duplicateRoundOrRow(document, nodeId);
    if (!result) return;
    setLastAddedId(result.createdId);
    onChange(result.document);
  };

  const handleUpdateNode = (nodeId: string, updater: (node: PatternNode) => PatternNode) => {
    onChange(updateNodeById(document, nodeId, updater));
  };

  const handleMoveContainerToPosition = (nodeId: string, targetPosition: number) => {
    const nextDoc = moveContainerToPosition(document, nodeId, targetPosition);
    if (nextDoc !== document) {
      setLastAddedId(nodeId);
      onChange(nextDoc);
    }
  };

  const handleRemoveNode = (nodeId: string) => {
    onChange(removeNodeById(document, nodeId));
  };

  const handleAddChild = (containerId: string, preset: InlineBlockPreset) => {
    onChange(addChildToContainer(document, containerId, createInlineBlock(preset)));
  };

  const handleReorderChildren = (containerId: string, activeId: string, overId: string) => {
    onChange(reorderContainerChildren(document, containerId, activeId, overId));
  };

  const handleMoveTopLevel = (nodeId: string, direction: "up" | "down") => {
    onChange(moveNodeByDirection(document, null, nodeId, direction));
  };

  const handleMoveChild = (parentId: string, nodeId: string, direction: "up" | "down") => {
    onChange(moveNodeByDirection(document, parentId, nodeId, direction));
  };

  const handleTopLevelDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      onChange(reorderTopLevelNodes(document, String(active.id), String(over.id)));
    }
  };

  return (
    <div className="space-y-4">
      {syncStatus === "invalid" && (
        <div
          role="status"
          className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
        >
          Text Editor currently has an invalid draft. Puzzle Editor shows the last valid pattern.
          Making an edit here will replace the invalid text draft with the updated valid pattern.
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleAddContainer("round")}
            className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white shadow-2xs transition hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
          >
            + Add Round
          </button>
          <button
            type="button"
            onClick={() => handleAddContainer("row")}
            className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 transition hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
          >
            + Add Row
          </button>
        </div>
        <span className="text-xs text-neutral-500 dark:text-neutral-400">
          {document.instructions.length} {document.instructions.length === 1 ? "entry" : "entries"}
        </span>
      </div>

      {document.instructions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-8 text-center dark:border-neutral-700 dark:bg-neutral-800/50">
          <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
            Start building your pattern
          </p>
          <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
            Add a Round (for circular amigurumi) or a Row (for flat pieces), then insert crochet
            blocks.
          </p>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleTopLevelDragEnd}
        >
          <SortableContext
            items={document.instructions.map((node) => node.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="space-y-3">
              {document.instructions.map((node, index) => {
                if (node.type === "round" || node.type === "row") {
                  return (
                    <SortableRoundCard
                      key={node.id}
                      node={node}
                      metrics={roundMetrics?.get(node.id)}
                      isRecentlyAdded={node.id === lastAddedId}
                      index={index}
                      totalTopLevel={document.instructions.length}
                      totalSameType={node.type === "round" ? totalRoundCount : totalRowCount}
                      onUpdateNode={handleUpdateNode}
                      onMoveContainerToPosition={handleMoveContainerToPosition}
                      onDuplicateNode={handleDuplicateContainer}
                      onRemoveNode={handleRemoveNode}
                      onMoveTopLevel={handleMoveTopLevel}
                      onMoveChild={handleMoveChild}
                      onAddChild={handleAddChild}
                      onReorderChildren={handleReorderChildren}
                    />
                  );
                }

                if (node.type === "note") {
                  return (
                    <div
                      key={node.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800/70 dark:text-neutral-300"
                    >
                      <span className="italic"># {node.text}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveNode(node.id)}
                        className="rounded border border-red-200 bg-white px-2 py-0.5 text-[11px] text-red-700 hover:bg-red-50 dark:border-red-900/70 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-red-950/50"
                      >
                        Delete
                      </button>
                    </div>
                  );
                }

                return null;
              })}
            </div>
          </SortableContext>
        </DndContext>
      )}

      {/* Tombol tambah cepat di bagian bawah agar tidak perlu scroll kembali ke atas */}
      {document.instructions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
          <button
            type="button"
            onClick={() => handleAddContainer("round")}
            className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white shadow-2xs transition hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
          >
            + Add Round (3D)
          </button>
          <button
            type="button"
            onClick={() => handleAddContainer("row")}
            className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 transition hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
          >
            + Add Row (Flat)
          </button>
        </div>
      )}
    </div>
  );
}
