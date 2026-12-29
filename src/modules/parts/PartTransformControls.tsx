/**
 * Panel kontrol posisi, arah kemiringan, dan ukuran part 3D dengan bahasa yang ramah
 * pengguna (menggantikan istilah geometris Pos/Rot X/Y/Z dan Uniform Scale).
 */
import { useState } from "react";
import {
  createDefaultPartTransform,
  isTransformUpsideDown,
  toggleTransformUpsideDown,
} from "./partOperations";
import type { AmigurumiPart, PartTransform } from "./types";

interface PartTransformControlsProps {
  part: AmigurumiPart;
  onUpdateTransform: (partId: string, nextTransform: PartTransform) => void;
}

const POSITION_FIELDS: ReadonlyArray<{
  axisIndex: 0 | 1 | 2;
  axisCode: "X" | "Y" | "Z";
  label: string;
}> = [
  { axisIndex: 0, axisCode: "X", label: "Left / Right" },
  { axisIndex: 1, axisCode: "Y", label: "Up / Down" },
  { axisIndex: 2, axisCode: "Z", label: "Front / Back" },
];

const ROTATION_FIELDS: ReadonlyArray<{
  axisIndex: 0 | 1 | 2;
  axisCode: "X" | "Y" | "Z";
  label: string;
}> = [
  { axisIndex: 0, axisCode: "X", label: "Tilt Fwd" },
  { axisIndex: 1, axisCode: "Y", label: "Turn" },
  { axisIndex: 2, axisCode: "Z", label: "Tilt Side" },
];

export function PartTransformControls({ part, onUpdateTransform }: PartTransformControlsProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const isUpsideDown = isTransformUpsideDown(part.transform);
  const currentScale = part.transform.scale[0];

  const handlePositionChange = (axisIndex: 0 | 1 | 2, rawValue: string) => {
    const numeric = Number.parseFloat(rawValue);
    if (!Number.isFinite(numeric)) return;

    const nextPosition: [number, number, number] = [...part.transform.position];
    nextPosition[axisIndex] = numeric;

    onUpdateTransform(part.id, {
      ...part.transform,
      position: nextPosition,
    });
  };

  const handleRotationDegChange = (axisIndex: 0 | 1 | 2, rawValue: string) => {
    const degrees = Number.parseFloat(rawValue);
    if (!Number.isFinite(degrees)) return;

    const nextRotation: [number, number, number] = [...part.transform.rotation];
    nextRotation[axisIndex] = Number(((degrees * Math.PI) / 180).toFixed(4));

    onUpdateTransform(part.id, {
      ...part.transform,
      rotation: nextRotation,
    });
  };

  const applyUniformScale = (nextScale: number) => {
    const rounded = Number(nextScale.toFixed(1));
    if (!Number.isFinite(rounded) || rounded < 0.2 || rounded > 5) return;

    onUpdateTransform(part.id, {
      ...part.transform,
      scale: [rounded, rounded, rounded],
    });
  };

  const handleToggleUpsideDown = () => {
    onUpdateTransform(part.id, toggleTransformUpsideDown(part.transform));
  };

  const handleReset = () => {
    onUpdateTransform(part.id, createDefaultPartTransform(part.order));
  };

  return (
    <section
      aria-label="Part transform controls"
      className="space-y-3 rounded-xl border border-neutral-200 bg-white p-3.5 shadow-2xs dark:border-neutral-800 dark:bg-neutral-900"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            Position &amp; Size
          </h3>
          <p className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
            Arrange {part.name} in the 3D view
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {isExpanded && (
            <button
              type="button"
              onClick={handleReset}
              className="h-7 rounded-lg border border-neutral-300 bg-white px-2 text-[11px] font-medium text-neutral-700 transition hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
            >
              Reset
            </button>
          )}
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-label={isExpanded ? "Collapse Position & Size" : "Expand Position & Size"}
            onClick={() => setIsExpanded((prev) => !prev)}
            className="h-7 rounded-lg border border-neutral-300 bg-white px-2 text-[11px] font-medium text-neutral-700 transition hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
          >
            {isExpanded ? "Hide" : "Show"}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="space-y-3 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
          {/* Aksi cepat balik atas-bawah */}
          <button
            type="button"
            aria-label={`Flip ${part.name} upside down`}
            aria-pressed={isUpsideDown}
            onClick={handleToggleUpsideDown}
            className={`flex w-full items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
              isUpsideDown
                ? "border-neutral-900 bg-neutral-900 text-white hover:bg-neutral-800 dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
                : "border-neutral-300 bg-neutral-50 text-neutral-800 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800/80 dark:text-neutral-200 dark:hover:bg-neutral-700"
            }`}
          >
            <span aria-hidden="true">⇅</span>
            <span>{isUpsideDown ? "Flipped Upside Down" : "Flip Top / Bottom"}</span>
          </button>

          {/* Geser Posisi */}
          <div className="space-y-1.5">
            <span className="block text-[11px] font-medium text-neutral-700 dark:text-neutral-300">
              Move Part
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {POSITION_FIELDS.map((field) => (
                <label
                  key={field.axisCode}
                  className="flex flex-col gap-1 text-[10px] font-medium text-neutral-500 dark:text-neutral-400"
                >
                  <span className="truncate">{field.label}</span>
                  <input
                    type="number"
                    step="0.2"
                    aria-label={`${part.name} Position ${field.axisCode}`}
                    value={part.transform.position[field.axisIndex]}
                    onChange={(event) => handlePositionChange(field.axisIndex, event.target.value)}
                    className="h-7 w-full rounded-md border border-neutral-300 bg-white px-2 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Putar & Miringkan */}
          <div className="space-y-1.5">
            <span className="block text-[11px] font-medium text-neutral-700 dark:text-neutral-300">
              Turn &amp; Tilt (°)
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {ROTATION_FIELDS.map((field) => {
                const degValue = Math.round(
                  (part.transform.rotation[field.axisIndex] * 180) / Math.PI,
                );
                return (
                  <label
                    key={field.axisCode}
                    className="flex flex-col gap-1 text-[10px] font-medium text-neutral-500 dark:text-neutral-400"
                  >
                    <span className="truncate">{field.label}</span>
                    <input
                      type="number"
                      step="15"
                      aria-label={`${part.name} Rotation ${field.axisCode}`}
                      value={degValue}
                      onChange={(event) =>
                        handleRotationDegChange(field.axisIndex, event.target.value)
                      }
                      className="h-7 w-full rounded-md border border-neutral-300 bg-white px-2 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
                    />
                  </label>
                );
              })}
            </div>
          </div>

          {/* Ukuran Part */}
          <div className="flex items-center justify-between gap-2 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
            <span className="text-[11px] font-medium text-neutral-700 dark:text-neutral-300">
              Part Size
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label={`Decrease ${part.name} size`}
                disabled={currentScale <= 0.2}
                onClick={() => applyUniformScale(currentScale - 0.1)}
                className="flex h-7 w-7 items-center justify-center rounded-md border border-neutral-300 bg-white text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
              >
                −
              </button>
              <input
                type="number"
                step="0.1"
                min="0.2"
                max="5"
                aria-label={`${part.name} Scale`}
                value={currentScale}
                onChange={(event) => applyUniformScale(Number.parseFloat(event.target.value))}
                className="h-7 w-16 rounded-md border border-neutral-300 bg-white px-2 text-center text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
              />
              <button
                type="button"
                aria-label={`Increase ${part.name} size`}
                disabled={currentScale >= 5}
                onClick={() => applyUniformScale(currentScale + 0.1)}
                className="flex h-7 w-7 items-center justify-center rounded-md border border-neutral-300 bg-white text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
              >
                +
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
