/**
 * Panel utama 3D Preview di kolom kanan Workspace.
 * Mengelola seluruh state visualisasi sesuai docs/03-UI-UX-DESIGN.md Bagian 7:
 * - Empty, Processing (loading lazy chunk), Ready, Partial, Unsupported, dan Error (via ErrorBoundary).
 * - Menyediakan tombol Reset Camera dan kontrol Transform (Position X/Y/Z & Scale) untuk perakitan part.
 */
import { lazy, Suspense, useState } from "react";
import type { GeometryStatus, SceneAssemblyData } from "../geometry";
import type { AmigurumiPart, PartTransform } from "../parts";
import { SceneErrorBoundary } from "./SceneErrorBoundary";

const LazyThreeAmigurumiCanvas = lazy(async () => {
  const mod = await import("./ThreeAmigurumiCanvas");
  return { default: mod.ThreeAmigurumiCanvas };
});

interface ScenePreviewPanelProps {
  assembly: SceneAssemblyData;
  activePart: AmigurumiPart | null;
  isDraftInvalid: boolean;
  onSelectPart: (partId: string) => void;
  onUpdatePartTransform: (partId: string, nextTransform: PartTransform) => void;
  useWebGlCanvas?: boolean;
}

const STATUS_BADGE: Record<GeometryStatus, { label: string; style: string }> = {
  empty: { label: "Empty", style: "border-stone-200 bg-stone-100 text-stone-700" },
  ready: { label: "Ready", style: "border-emerald-200 bg-emerald-50 text-emerald-800" },
  partial: { label: "Partial", style: "border-amber-300 bg-amber-50 text-amber-900" },
  unsupported: { label: "Unsupported", style: "border-amber-300 bg-amber-50 text-amber-900" },
  error: { label: "Error", style: "border-red-300 bg-red-50 text-red-800" },
};

function isJsdomEnvironment(): boolean {
  return typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent);
}

export function ScenePreviewPanel({
  assembly,
  activePart,
  isDraftInvalid,
  onSelectPart,
  onUpdatePartTransform,
  useWebGlCanvas,
}: ScenePreviewPanelProps) {
  const [resetSignal, setResetSignal] = useState(0);
  const badge = STATUS_BADGE[assembly.status];
  const shouldRenderWebGl = useWebGlCanvas ?? !isJsdomEnvironment();

  const renderableParts = assembly.parts.filter(
    (part) =>
      part.visible && (part.geometry.status === "ready" || part.geometry.status === "partial"),
  );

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
    onUpdatePartTransform(activePart.id, {
      position: [0, activePart.order * 1.2, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    });
  };

  const resetKey = renderableParts
    .map((part) => `${part.id}:${part.geometry.rings.length}:${part.geometry.height}`)
    .join("|");

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-stone-900">3D Preview</h2>
          <span
            aria-label="3D preview status"
            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${badge.style}`}
          >
            {badge.label}
          </span>
        </div>

        <button
          type="button"
          disabled={renderableParts.length === 0}
          onClick={() => setResetSignal((prev) => prev + 1)}
          className="rounded-md border border-stone-300 bg-white px-2 py-1 text-[11px] font-medium text-stone-700 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Reset Camera
        </button>
      </div>

      {isDraftInvalid && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-950">
          Preview uses the last valid pattern while text draft contains syntax errors.
        </p>
      )}

      {assembly.status === "empty" || assembly.status === "unsupported" ? (
        <div
          role="region"
          aria-label="3D preview viewport"
          className="flex h-[420px] flex-col items-center justify-center rounded-xl border border-dashed border-stone-300 bg-stone-50 p-6 text-center lg:h-[520px]"
        >
          <p className="text-xs font-semibold text-stone-800">
            {assembly.status === "unsupported"
              ? "Unsupported Pattern for 3D"
              : "No 3D Shape to Display"}
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
            {assembly.message ??
              "Add supported circular Round instructions to generate a 3D approximation."}
          </p>
        </div>
      ) : (
        <div role="region" aria-label="3D preview viewport" className="space-y-2">
          {shouldRenderWebGl ? (
            <SceneErrorBoundary resetKey={resetKey}>
              <Suspense
                fallback={
                  <div className="flex h-[420px] items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-xs text-stone-600 lg:h-[520px]">
                    Loading 3D scene...
                  </div>
                }
              >
                <LazyThreeAmigurumiCanvas
                  parts={assembly.parts}
                  activePartId={activePart?.id ?? null}
                  resetCameraSignal={resetSignal}
                  onSelectPart={onSelectPart}
                />
              </Suspense>
            </SceneErrorBoundary>
          ) : (
            /* Ringkasan scene aksesibel saat berjalan di lingkungan tanpa WebGL (mis. jsdom test) */
            <div className="flex min-h-[320px] flex-col justify-between rounded-xl border border-stone-200 bg-[#f5f1eb] p-4 text-xs text-stone-700 lg:min-h-[420px]">
              <p className="font-medium text-stone-800">
                3D Approximation Active ({renderableParts.length}{" "}
                {renderableParts.length === 1 ? "part" : "parts"} rendered)
              </p>
              <ul aria-label="Rendered 3D parts" className="space-y-1.5 overflow-y-auto">
                {renderableParts.map((part) => (
                  <li
                    key={part.id}
                    className="flex items-center justify-between rounded border border-stone-200 bg-white/90 px-2 py-1"
                  >
                    <span className="flex items-center gap-1.5 font-medium text-stone-900">
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 rounded-full border border-stone-300"
                        style={{ backgroundColor: part.color }}
                      />
                      {part.name}
                    </span>
                    <span className="font-mono text-[11px] text-stone-600">
                      {part.geometry.shapeClassification} · pos({part.transform.position.join(", ")}
                      )
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-stone-500">
                Drag to rotate, scroll to zoom. Output is a geometric approximation.
              </p>
            </div>
          )}

          {shouldRenderWebGl && (
            <p className="text-[11px] text-stone-500">
              Drag to orbit · Scroll to zoom · Click a part to select. Preview is an approximation.
            </p>
          )}
        </div>
      )}

      {assembly.warnings.length > 0 && (
        <ul
          aria-label="3D preview warnings"
          className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-950"
        >
          {assembly.warnings.map((warning, idx) => (
            <li key={idx}>Warning: {warning}</li>
          ))}
        </ul>
      )}

      {/* Kontrol posisi & skala eksplisit untuk merakit beberapa part (FR-09 / T-09) */}
      {activePart && (
        <div className="space-y-2 border-t border-stone-200 pt-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-stone-800">
              Part Transform · {activePart.name}
            </h3>
            <button
              type="button"
              onClick={handleResetTransform}
              className="rounded border border-stone-200 px-2 py-0.5 text-[11px] text-stone-600 hover:bg-stone-100"
            >
              Reset
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(["X", "Y", "Z"] as const).map((axisLabel, idx) => {
              const axisIndex = idx as 0 | 1 | 2;
              return (
                <label key={axisLabel} className="flex flex-col text-[11px] text-stone-600">
                  <span>Pos {axisLabel}</span>
                  <input
                    type="number"
                    step="0.2"
                    aria-label={`${activePart.name} Position ${axisLabel}`}
                    value={activePart.transform.position[axisIndex]}
                    onChange={(event) => handleAxisChange(axisIndex, event.target.value)}
                    className="mt-0.5 rounded border border-stone-300 bg-white px-2 py-1 text-xs text-stone-900"
                  />
                </label>
              );
            })}

            <label className="flex flex-col text-[11px] text-stone-600">
              <span>Scale</span>
              <input
                type="number"
                step="0.1"
                min="0.2"
                max="5"
                aria-label={`${activePart.name} Scale`}
                value={activePart.transform.scale[0]}
                onChange={(event) => handleUniformScaleChange(event.target.value)}
                className="mt-0.5 rounded border border-stone-300 bg-white px-2 py-1 text-xs text-stone-900"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
