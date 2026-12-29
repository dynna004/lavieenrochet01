/**
 * Panel utama 3D Preview bergaya Studio Modern (Revisi 2).
 * - Viewport 3D mengisi penuh ruang tengah dengan floating HUD transparan di sudut atas & bawah.
 * - Menyediakan toggle mode grafis: "Yarn Stitches" (simpul 3D instanced) vs "Smooth" (geometris).
 * - Menyediakan Round Growth Slider agar pengguna bisa melihat amigurumi tumbuh dari Round 1..N.
 * - Menangani seluruh state eksplisit (Empty, Loading, Ready, Partial, Unsupported, Error).
 */
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import type { GeometryStatus, SceneAssemblyData, SceneMeasurementResult } from "../geometry";
import type { AmigurumiPart } from "../parts";
import type { StuffingMode } from "../projects";
import { Fallback2DPreview } from "./Fallback2DPreview";
import { SceneErrorBoundary } from "./SceneErrorBoundary";
import type { RenderStyleMode } from "./ThreeAmigurumiCanvas";

const LazyThreeAmigurumiCanvas = lazy(async () => {
  const mod = await import("./ThreeAmigurumiCanvas");
  return { default: mod.ThreeAmigurumiCanvas };
});

interface ScenePreviewPanelProps {
  assembly: SceneAssemblyData;
  activePart: AmigurumiPart | null;
  isDraftInvalid: boolean;
  stuffingMode?: StuffingMode;
  onChangeStuffingMode?: (nextMode: StuffingMode) => void;
  measurement?: SceneMeasurementResult;
  showRuler?: boolean;
  onToggleRuler?: () => void;
  isUpsideDown?: boolean;
  onToggleUpsideDown?: () => void;
  visibleRoundsLimit?: number | null;
  onChangeVisibleRoundsLimit?: (limit: number | null) => void;
  onSelectPart: (partId: string) => void;
  useWebGlCanvas?: boolean;
}

const STUFFING_MODE_OPTIONS: ReadonlyArray<{
  value: StuffingMode;
  label: string;
  title: string;
}> = [
  {
    value: "auto",
    label: "Auto",
    title: "Otomatis: alas datar saat terbuka, bulat isi dakron saat ada DEC",
  },
  {
    value: "stuffed",
    label: "Dakron",
    title: "Selalu bulat isi dakron (kubah kepala MR membulat sejak Round awal sebelum DEC)",
  },
  {
    value: "open",
    label: "Open",
    title: "Selalu beralas datar terbuka seperti mangkok atau wadah",
  },
];

const STATUS_BADGE: Record<GeometryStatus, { label: string; style: string }> = {
  empty: { label: "Empty", style: "border-stone-200 bg-white/90 text-stone-700" },
  ready: { label: "Ready", style: "border-emerald-200 bg-emerald-50/95 text-emerald-800" },
  partial: { label: "Partial", style: "border-amber-300 bg-amber-50/95 text-amber-900" },
  unsupported: { label: "Unsupported", style: "border-amber-300 bg-amber-50/95 text-amber-900" },
  error: { label: "Error", style: "border-red-300 bg-red-50/95 text-red-800" },
};

function isJsdomEnvironment(): boolean {
  return typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent);
}

export function ScenePreviewPanel({
  assembly,
  activePart,
  isDraftInvalid,
  stuffingMode = "auto",
  onChangeStuffingMode,
  measurement,
  showRuler = false,
  onToggleRuler,
  isUpsideDown = false,
  onToggleUpsideDown,
  visibleRoundsLimit: controlledVisibleRoundsLimit,
  onChangeVisibleRoundsLimit,
  onSelectPart,
  useWebGlCanvas,
}: ScenePreviewPanelProps) {
  const [resetSignal, setResetSignal] = useState(0);
  const [renderMode, setRenderMode] = useState<RenderStyleMode>("stitches");
  const badge = STATUS_BADGE[assembly.status];
  const shouldRenderWebGl = useWebGlCanvas ?? !isJsdomEnvironment();

  const renderableParts = useMemo(
    () =>
      assembly.parts.filter(
        (part) =>
          part.visible && (part.geometry.status === "ready" || part.geometry.status === "partial"),
      ),
    [assembly.parts],
  );

  // Jumlah round terbanyak di antara part yang terlihat untuk batas maksimum Round Growth Slider
  const maxAvailableRounds = useMemo(
    () => Math.max(0, ...renderableParts.map((part) => part.geometry.rings.length)),
    [renderableParts],
  );

  const [uncontrolledVisibleRoundsLimit, setUncontrolledVisibleRoundsLimit] = useState<
    number | null
  >(null);
  const visibleRoundsLimit =
    controlledVisibleRoundsLimit !== undefined
      ? controlledVisibleRoundsLimit
      : uncontrolledVisibleRoundsLimit;
  const setVisibleRoundsLimit = onChangeVisibleRoundsLimit ?? setUncontrolledVisibleRoundsLimit;

  // Reset slider ke tampil penuh ("All") jika jumlah round berubah drastis atau part kosong
  useEffect(() => {
    setVisibleRoundsLimit(null);
  }, [maxAvailableRounds, setVisibleRoundsLimit]);

  const effectiveVisibleRounds =
    visibleRoundsLimit !== null && maxAvailableRounds > 0
      ? Math.min(visibleRoundsLimit, maxAvailableRounds)
      : maxAvailableRounds;

  const resetKey = renderableParts
    .map((part) => `${part.id}:${part.geometry.rings.length}:${part.geometry.height}`)
    .join("|");

  return (
    <div className="relative flex min-h-[460px] flex-1 flex-col">
      {/* Floating HUD atas: status, toggle mode Yarn Stitches / Smooth, dan Reset Camera */}
      <div className="pointer-events-none absolute top-3 right-3 left-3 z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl border border-stone-200/80 bg-white/85 px-2.5 py-1.5 shadow-xs backdrop-blur-md">
          <h2 className="text-xs font-semibold tracking-tight text-stone-900">3D Studio</h2>
          <span
            aria-label="3D preview status"
            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${badge.style}`}
          >
            {badge.label}
          </span>

          {renderableParts.length > 0 && (
            <div
              role="group"
              aria-label="3D render mode"
              className="ml-1 flex rounded-lg bg-stone-100 p-0.5"
            >
              <button
                type="button"
                aria-pressed={renderMode === "stitches"}
                onClick={() => setRenderMode("stitches")}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                  renderMode === "stitches"
                    ? "bg-amber-700 text-white shadow-2xs"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                Yarn Stitches
              </button>
              <button
                type="button"
                aria-pressed={renderMode === "smooth"}
                onClick={() => setRenderMode("smooth")}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                  renderMode === "smooth"
                    ? "bg-amber-700 text-white shadow-2xs"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                Smooth
              </button>
            </div>
          )}

          {onChangeStuffingMode && (
            <div
              role="group"
              aria-label="3D stuffing mode"
              className="ml-1 flex rounded-lg bg-stone-100 p-0.5"
            >
              {STUFFING_MODE_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  title={option.title}
                  aria-pressed={stuffingMode === option.value}
                  onClick={() => onChangeStuffingMode(option.value)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                    stuffingMode === option.value
                      ? "bg-amber-700 text-white shadow-2xs"
                      : "text-stone-600 hover:text-stone-900"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          {onToggleUpsideDown && (
            <button
              type="button"
              aria-pressed={isUpsideDown}
              title={
                isUpsideDown
                  ? "Currently flipped (Round 1 / MR at bottom). Click to put Round 1 / MR back on top."
                  : "Flip model upside down (Round 1 / MR at top ↔ bottom)"
              }
              onClick={onToggleUpsideDown}
              className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-medium shadow-xs backdrop-blur-md transition ${
                isUpsideDown
                  ? "border-amber-700 bg-amber-700 text-white hover:bg-amber-800"
                  : "border-stone-200/80 bg-white/85 text-stone-800 hover:bg-white"
              }`}
            >
              ⇅ Upside Down
            </button>
          )}
          {measurement?.hasMeasurement && onToggleRuler && (
            <button
              type="button"
              aria-pressed={showRuler}
              aria-label="Toggle 3D ruler HUD"
              title="Toggle 3D height ruler overlay"
              onClick={onToggleRuler}
              className={`rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-semibold shadow-xs backdrop-blur-md transition ${
                showRuler
                  ? "border-amber-700 bg-amber-700 text-white hover:bg-amber-800"
                  : "border-stone-200/80 bg-white/85 text-stone-800 hover:bg-white"
              }`}
            >
              ↕ {measurement.formattedHeight}
            </button>
          )}
          <button
            type="button"
            disabled={renderableParts.length === 0}
            onClick={() => setResetSignal((prev) => prev + 1)}
            className="rounded-xl border border-stone-200/80 bg-white/85 px-3 py-1.5 text-[11px] font-medium text-stone-800 shadow-xs backdrop-blur-md transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            Reset Camera
          </button>
        </div>
      </div>

      {/* Overlay ringkasan ukuran fisik saat mode penggaris tinggi 3D aktif */}
      {showRuler && measurement?.hasMeasurement && (
        <div className="pointer-events-none absolute top-14 right-3 z-10 flex justify-end">
          <div
            aria-label="3D height measurement readout"
            className="rounded-xl border border-amber-300/90 bg-white/92 px-3 py-1.5 text-[11px] text-stone-800 shadow-xs backdrop-blur-md"
          >
            <span className="font-mono font-bold text-amber-900">
              H {measurement.formattedHeight}
            </span>
            <span className="mx-1.5 text-stone-300">|</span>
            <span className="font-mono text-stone-700">
              W {measurement.formattedWidth} × D {measurement.formattedDepth}
            </span>
            {measurement.roundRangeLabel && (
              <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-900">
                {measurement.roundRangeLabel}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Pemberitahuan draft teks invalid di bawah HUD atas */}
      {isDraftInvalid && (
        <div className="pointer-events-none absolute top-14 right-3 left-3 z-10 flex justify-center">
          <p className="rounded-lg border border-amber-300 bg-amber-50/95 px-3 py-1 text-[11px] font-medium text-amber-950 shadow-xs backdrop-blur">
            Preview uses the last valid pattern while text draft contains syntax errors.
          </p>
        </div>
      )}

      {/* Area Viewport Utama */}
      {assembly.status === "empty" || assembly.status === "unsupported" ? (
        <div
          role="region"
          aria-label="3D preview viewport"
          className="flex h-full min-h-[460px] flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-stone-300 bg-[radial-gradient(circle_at_50%_35%,#fbf8f3_0%,#f1ebe2_100%)] p-8 text-center"
        >
          <p className="text-sm font-semibold text-stone-800">
            {assembly.status === "unsupported"
              ? "Unsupported Pattern for 3D"
              : "No 3D Shape to Display"}
          </p>
          <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-stone-600">
            {assembly.message ??
              "Add supported circular Round instructions to generate a 3D crochet preview."}
          </p>
        </div>
      ) : (
        <div
          role="region"
          aria-label="3D preview viewport"
          className="flex h-full min-h-[460px] flex-1 flex-col"
        >
          {shouldRenderWebGl ? (
            <SceneErrorBoundary
              resetKey={resetKey}
              fallbackContent={
                <Fallback2DPreview
                  parts={assembly.parts}
                  activePartId={activePart?.id ?? null}
                  maxVisibleRounds={visibleRoundsLimit ?? undefined}
                  measurement={measurement}
                  showRuler={showRuler}
                  onSelectPart={onSelectPart}
                />
              }
            >
              <Suspense
                fallback={
                  <div className="flex h-full min-h-[460px] items-center justify-center rounded-xl border border-stone-200 bg-[#f5f1eb] text-xs text-stone-600">
                    Loading 3D crochet scene...
                  </div>
                }
              >
                <LazyThreeAmigurumiCanvas
                  parts={assembly.parts}
                  activePartId={activePart?.id ?? null}
                  renderMode={renderMode}
                  maxVisibleRounds={visibleRoundsLimit ?? undefined}
                  rulerOverlay={showRuler ? (measurement?.rulerOverlay ?? null) : null}
                  resetCameraSignal={resetSignal}
                  onSelectPart={onSelectPart}
                />
              </Suspense>
            </SceneErrorBoundary>
          ) : (
            /* Ringkasan scene aksesibel saat berjalan di lingkungan tanpa WebGL (jsdom test) */
            <div className="flex h-full min-h-[380px] flex-1 flex-col justify-between rounded-xl border border-stone-200 bg-[#f5f1eb] p-4 pt-14 pb-16 text-xs text-stone-700">
              <p className="font-medium text-stone-800">
                3D Approximation Active ({renderableParts.length}{" "}
                {renderableParts.length === 1 ? "part" : "parts"} rendered · mode: {renderMode}
                {stuffingMode !== "auto" ? ` · fill: ${stuffingMode}` : ""}
                {showRuler && measurement?.hasMeasurement
                  ? ` · ruler(${measurement.formattedHeight})`
                  : ""}
                )
              </p>
              <ul aria-label="Rendered 3D parts" className="my-3 space-y-1.5 overflow-y-auto">
                {renderableParts.map((part) => (
                  <li
                    key={part.id}
                    className="flex items-center justify-between rounded-lg border border-stone-200 bg-white/90 px-2.5 py-1.5"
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
                      {part.geometry.shapeClassification}
                      {part.safetyEyes?.enabled
                        ? ` · eyes(${part.safetyEyes.sizeMm}mm @R${part.safetyEyes.roundNumber})`
                        : ""}
                      {part.stitchMarker?.showMarker
                        ? ` · bor(${part.stitchMarker.startAngleDeg}°, ${part.stitchMarker.spiralDriftStitches}st/r)`
                        : ""}
                      {" · "}pos({part.transform.position.join(", ")})
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-stone-500">
                Drag to rotate, scroll to zoom. Output is a geometric crochet approximation.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Floating HUD bawah: Round Growth Slider + petunjuk kontrol kamera */}
      {renderableParts.length > 0 && (
        <div className="pointer-events-none absolute right-3 bottom-3 left-3 z-10 flex flex-wrap items-center justify-between gap-2">
          {maxAvailableRounds > 1 ? (
            <div className="pointer-events-auto flex items-center gap-2.5 rounded-xl border border-stone-200/80 bg-white/88 px-3 py-1.5 text-[11px] text-stone-700 shadow-xs backdrop-blur-md">
              <label htmlFor="round-growth-slider" className="font-semibold text-stone-800">
                Growth
              </label>
              <input
                id="round-growth-slider"
                type="range"
                min={1}
                max={maxAvailableRounds}
                value={effectiveVisibleRounds}
                aria-label="Round growth preview"
                onChange={(event) => setVisibleRoundsLimit(Number.parseInt(event.target.value, 10))}
                className="w-28 accent-amber-700"
              />
              <span className="min-w-[64px] font-mono text-[11px] font-medium text-stone-800">
                R{effectiveVisibleRounds} / {maxAvailableRounds}
              </span>
              {visibleRoundsLimit !== null && visibleRoundsLimit < maxAvailableRounds && (
                <button
                  type="button"
                  onClick={() => setVisibleRoundsLimit(null)}
                  className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-700 hover:bg-stone-200"
                >
                  All
                </button>
              )}
            </div>
          ) : (
            <span />
          )}

          <span className="hidden rounded-lg bg-white/75 px-2.5 py-1 text-[11px] text-stone-600 backdrop-blur-sm sm:inline">
            Drag to orbit · Scroll to zoom · Click part to select
          </span>
        </div>
      )}

      {assembly.warnings.length > 0 && (
        <ul
          aria-label="3D preview warnings"
          className="mt-2 space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-950"
        >
          {assembly.warnings.map((warning, idx) => (
            <li key={idx}>Warning: {warning}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
