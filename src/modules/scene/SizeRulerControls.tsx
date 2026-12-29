/**
 * Panel kontrol Alat Ukur Tinggi Asli & Kalibrasi Benang (Height & Size) di sidebar kiri.
 * Menggunakan tata letak ringkas 3 kolom untuk dimensi utama dan istilah yang mudah dipahami
 * oleh perajut (satuan cm/mm/in, cakupan seluruh boneka vs part aktif, rentang round,
 * pilihan benang/hakpen, dan penyesuaian langsung dengan tinggi hasil rajutan nyata).
 */
import { useEffect, useState, type FormEvent } from "react";
import {
  calibrateScHeightMmFromTargetCm,
  cmToUnitValue,
  MAX_SC_HEIGHT_MM,
  MIN_SC_HEIGHT_MM,
  unitValueToCm,
  YARN_GAUGE_PRESETS,
  type SceneMeasurementResult,
} from "../geometry";
import {
  DEFAULT_MEASUREMENT_CONFIG,
  DEFAULT_SC_HEIGHT_MM,
  type MeasurementConfig,
  type MeasurementScope,
  type MeasurementUnit,
} from "../projects";

const UNIT_OPTIONS: ReadonlyArray<{ value: MeasurementUnit; label: string }> = [
  { value: "cm", label: "cm" },
  { value: "mm", label: "mm" },
  { value: "in", label: "in" },
];

interface SizeRulerControlsProps {
  config?: MeasurementConfig;
  measurement: SceneMeasurementResult;
  isPartBased: boolean;
  canSelectRoundRange: boolean;
  availableRounds: number[];
  fromRound: number | null;
  toRound: number | null;
  onChangeConfig: (nextConfig: MeasurementConfig) => void;
  onChangeRoundRange: (fromRound: number | null, toRound: number | null) => void;
}

export function SizeRulerControls({
  config,
  measurement,
  isPartBased,
  canSelectRoundRange,
  availableRounds,
  fromRound,
  toRound,
  onChangeConfig,
  onChangeRoundRange,
}: SizeRulerControlsProps) {
  const activeConfig: MeasurementConfig = config ?? DEFAULT_MEASUREMENT_CONFIG;
  const hasCustomCalibration = Math.abs(activeConfig.scHeightMm - DEFAULT_SC_HEIGHT_MM) > 0.01;
  const hasCustomRange = fromRound !== null || toRound !== null;
  const isExpanded = activeConfig.showRuler || hasCustomCalibration || hasCustomRange;

  const [calibrationDraft, setCalibrationDraft] = useState("");
  const [calibrationFeedback, setCalibrationFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (measurement.hasMeasurement) {
      const currentInUnit = cmToUnitValue(measurement.heightCm, activeConfig.unit);
      const decimals = activeConfig.unit === "in" ? 2 : 1;
      setCalibrationDraft(currentInUnit.toFixed(decimals));
    } else {
      setCalibrationDraft("");
    }
    setCalibrationFeedback(null);
  }, [measurement.heightCm, measurement.hasMeasurement, activeConfig.unit]);

  const minRound = availableRounds.length > 0 ? availableRounds[0] : 1;
  const maxRound = availableRounds.length > 0 ? availableRounds[availableRounds.length - 1] : 1;
  const effectiveFrom = fromRound ?? minRound;
  const effectiveTo = toRound ?? maxRound;

  const handleToggleRuler = () => {
    onChangeConfig({
      ...activeConfig,
      showRuler: !activeConfig.showRuler,
    });
  };

  const handleUnitChange = (unit: MeasurementUnit) => {
    onChangeConfig({
      ...activeConfig,
      unit,
    });
  };

  const handleScopeChange = (scope: MeasurementScope) => {
    onChangeConfig({
      ...activeConfig,
      scope,
    });
    if (scope === "assembly") {
      onChangeRoundRange(null, null);
    }
  };

  const handleApplyCalibration = (event: FormEvent) => {
    event.preventDefault();
    if (!measurement.hasMeasurement || measurement.heightUnits <= 0.0001) {
      return;
    }

    const parsed = Number.parseFloat(calibrationDraft);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setCalibrationFeedback("Enter a positive height value.");
      return;
    }

    const targetCm = unitValueToCm(parsed, activeConfig.unit);
    const nextScHeightMm = calibrateScHeightMmFromTargetCm(measurement.heightUnits, targetCm);
    if (nextScHeightMm === null) {
      setCalibrationFeedback("Unable to adjust size for current model.");
      return;
    }

    onChangeConfig({
      ...activeConfig,
      scHeightMm: nextScHeightMm,
    });
    setCalibrationFeedback(`Updated (1 SC ≈ ${nextScHeightMm.toFixed(2)} mm)`);
  };

  const handleResetGauge = () => {
    onChangeConfig({
      ...activeConfig,
      scHeightMm: DEFAULT_SC_HEIGHT_MM,
    });
    setCalibrationFeedback(null);
  };

  const activePresetId =
    YARN_GAUGE_PRESETS.find(
      (preset) => Math.abs(preset.scHeightMm - activeConfig.scHeightMm) < 0.03,
    )?.id ?? "custom";

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            Height &amp; Size
          </h3>
          <p className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
            {measurement.hasMeasurement
              ? `${measurement.formattedHeight} tall · ${measurement.formattedWidth} wide`
              : "Estimate finished toy size"}
          </p>
        </div>

        <button
          type="button"
          aria-pressed={activeConfig.showRuler}
          aria-label="Toggle 3D height ruler"
          onClick={handleToggleRuler}
          className={`h-7 shrink-0 rounded-lg border px-2.5 text-[11px] font-medium transition ${
            activeConfig.showRuler
              ? "border-neutral-900 bg-neutral-900 text-white hover:bg-neutral-800 dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
              : "border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
          }`}
        >
          {activeConfig.showRuler ? "Ruler On" : "Show Ruler"}
        </button>
      </div>

      {isExpanded && (
        <div className="space-y-3 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
          {/* Ringkasan 3 Kolom: Tinggi, Lebar, Tebal */}
          <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-2.5 dark:border-neutral-700 dark:bg-neutral-800/70">
            <div className="grid grid-cols-3 divide-x divide-neutral-200 text-center dark:divide-neutral-700">
              <div className="px-1">
                <span className="block text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                  Height
                </span>
                <span
                  aria-label="Estimated real-world height"
                  className="mt-0.5 block font-mono text-xs font-bold text-neutral-900 dark:text-neutral-100"
                >
                  {measurement.hasMeasurement ? measurement.formattedHeight : "—"}
                </span>
              </div>
              <div className="px-1">
                <span className="block text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                  Width
                </span>
                <span className="mt-0.5 block font-mono text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                  {measurement.hasMeasurement ? measurement.formattedWidth : "—"}
                </span>
              </div>
              <div className="px-1">
                <span className="block text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                  Depth
                </span>
                <span className="mt-0.5 block font-mono text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                  {measurement.hasMeasurement ? measurement.formattedDepth : "—"}
                </span>
              </div>
            </div>
            <p className="mt-2 border-t border-neutral-200/70 pt-1.5 text-center text-[10px] text-neutral-500 dark:border-neutral-700/70 dark:text-neutral-400">
              {measurement.targetLabel}
              {measurement.roundRangeLabel ? ` (${measurement.roundRangeLabel})` : ""} ·{" "}
              {measurement.rowsPer10Cm} rows / 10 cm
            </p>
          </div>

          {/* Pilihan Satuan & Cakupan Pengukuran */}
          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Measurement unit"
              className="grid flex-1 grid-cols-3 gap-0.5 rounded-lg bg-neutral-100 p-0.5 dark:bg-neutral-800"
            >
              {UNIT_OPTIONS.map((opt) => {
                const isSelected = activeConfig.unit === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleUnitChange(opt.value)}
                    className={`rounded-md py-1 text-[11px] font-medium transition ${
                      isSelected
                        ? "bg-neutral-900 text-white shadow-2xs dark:bg-neutral-100 dark:text-neutral-900"
                        : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {isPartBased && (
              <div
                role="group"
                aria-label="Measurement scope"
                className="grid flex-1 grid-cols-2 gap-0.5 rounded-lg bg-neutral-100 p-0.5 dark:bg-neutral-800"
              >
                <button
                  type="button"
                  aria-pressed={activeConfig.scope === "assembly"}
                  onClick={() => handleScopeChange("assembly")}
                  className={`rounded-md py-1 text-[10px] font-medium transition ${
                    activeConfig.scope === "assembly"
                      ? "bg-neutral-900 text-white shadow-2xs dark:bg-neutral-100 dark:text-neutral-900"
                      : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
                  }`}
                >
                  All Parts
                </button>
                <button
                  type="button"
                  aria-pressed={activeConfig.scope === "active-part"}
                  onClick={() => handleScopeChange("active-part")}
                  className={`rounded-md py-1 text-[10px] font-medium transition ${
                    activeConfig.scope === "active-part"
                      ? "bg-neutral-900 text-white shadow-2xs dark:bg-neutral-100 dark:text-neutral-900"
                      : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
                  }`}
                >
                  This Part
                </button>
              </div>
            )}
          </div>

          {/* Ukur Rentang Round Tertentu */}
          {canSelectRoundRange && availableRounds.length > 1 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Measure Specific Rounds
                </span>
                {hasCustomRange && (
                  <button
                    type="button"
                    onClick={() => onChangeRoundRange(null, null)}
                    className="rounded-md border border-neutral-300 bg-white px-2 py-0.5 text-[10px] font-medium text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                  >
                    Full
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-[10px] text-neutral-500 dark:text-neutral-400">
                  <span>From</span>
                  <select
                    aria-label="Measure from round"
                    value={effectiveFrom}
                    onChange={(event) => {
                      const nextFrom = Number.parseInt(event.target.value, 10);
                      onChangeRoundRange(nextFrom, Math.max(nextFrom, effectiveTo));
                    }}
                    className="h-7 rounded-md border border-neutral-300 bg-white px-2 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
                  >
                    {availableRounds.map((r) => (
                      <option key={r} value={r}>
                        Round {r}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[10px] text-neutral-500 dark:text-neutral-400">
                  <span>To</span>
                  <select
                    aria-label="Measure to round"
                    value={effectiveTo}
                    onChange={(event) => {
                      const nextTo = Number.parseInt(event.target.value, 10);
                      onChangeRoundRange(Math.min(effectiveFrom, nextTo), nextTo);
                    }}
                    className="h-7 rounded-md border border-neutral-300 bg-white px-2 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
                  >
                    {availableRounds.map((r) => (
                      <option key={r} value={r}>
                        Round {r}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}

          {/* Pilihan Ketebalan Benang & Ukuran Hakpen */}
          <label className="flex flex-col gap-1 text-[11px]">
            <span className="font-medium text-neutral-700 dark:text-neutral-300">
              Yarn &amp; Hook Size
            </span>
            <select
              aria-label="Yarn gauge preset"
              value={activePresetId}
              onChange={(event) => {
                const chosen = YARN_GAUGE_PRESETS.find(
                  (preset) => preset.id === event.target.value,
                );
                if (!chosen) return;
                onChangeConfig({
                  ...activeConfig,
                  scHeightMm: chosen.scHeightMm,
                });
                setCalibrationFeedback(null);
              }}
              className="h-7 rounded-md border border-neutral-300 bg-white px-2 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
            >
              {YARN_GAUGE_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
              {activePresetId === "custom" && (
                <option value="custom">
                  Custom ({activeConfig.scHeightMm.toFixed(2)} mm / stitch)
                </option>
              )}
            </select>
          </label>

          {/* Slider Tinggi 1 Tusukan SC */}
          <label className="flex flex-col gap-1 text-[11px]">
            <span className="flex items-center justify-between">
              <span className="font-medium text-neutral-700 dark:text-neutral-300">
                Single Stitch Height
              </span>
              <span className="font-mono text-[10px] font-semibold text-neutral-800 dark:text-neutral-200">
                {activeConfig.scHeightMm.toFixed(2)} mm
              </span>
            </span>
            <input
              type="range"
              min={MIN_SC_HEIGHT_MM}
              max={12}
              step={0.05}
              aria-label="Single crochet stitch height in mm"
              value={Math.min(12, Math.max(MIN_SC_HEIGHT_MM, activeConfig.scHeightMm))}
              onChange={(event) => {
                const parsed = Number.parseFloat(event.target.value);
                if (!Number.isFinite(parsed)) return;
                onChangeConfig({
                  ...activeConfig,
                  scHeightMm: Number(Math.min(MAX_SC_HEIGHT_MM, parsed).toFixed(2)),
                });
                setCalibrationFeedback(null);
              }}
              className="accent-neutral-900 dark:accent-neutral-200"
            />
          </label>

          {/* Sesuaikan dengan Tinggi Rajutan Nyata */}
          {measurement.hasMeasurement && (
            <form onSubmit={handleApplyCalibration} className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <label
                  htmlFor="calibrate-real-height"
                  className="font-medium text-neutral-700 dark:text-neutral-300"
                >
                  Match Real Height ({activeConfig.unit})
                </label>
                {hasCustomCalibration && (
                  <button
                    type="button"
                    onClick={handleResetGauge}
                    className="rounded-md border border-neutral-300 bg-white px-2 py-0.5 text-[10px] font-medium text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                  >
                    Reset Default
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  id="calibrate-real-height"
                  type="number"
                  step={activeConfig.unit === "in" ? "0.05" : "0.1"}
                  min="0.1"
                  aria-label="Calibrate actual height"
                  value={calibrationDraft}
                  onChange={(event) => setCalibrationDraft(event.target.value)}
                  className="h-7 min-w-0 flex-1 rounded-md border border-neutral-300 bg-white px-2 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
                />
                <button
                  type="submit"
                  className="h-7 shrink-0 rounded-md border border-neutral-900 bg-neutral-900 px-3 text-[11px] font-medium text-white transition hover:bg-neutral-800 dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
                >
                  Apply
                </button>
              </div>
              {calibrationFeedback && (
                <p className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                  {calibrationFeedback}
                </p>
              )}
            </form>
          )}

          <p className="text-[10px] leading-snug text-neutral-500 dark:text-neutral-400">
            {measurement.disclaimer}
          </p>
        </div>
      )}
    </div>
  );
}
