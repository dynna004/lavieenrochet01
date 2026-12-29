/**
 * Panel kontrol Alat Ukur Tinggi Asli & Kalibrasi Benang (Size & Height Ruler) di sidebar kiri.
 * Memungkinkan pengguna:
 * - Melihat perkiraan tinggi, lebar, dan kedalaman fisik asli model (cm / mm / in).
 * - Menampilkan/menyembunyikan penggaris tinggi 3D (vertical caliper) di viewport 3D.
 * - Mengukur seluruh rakitan multi-part ("All Parts") atau 1 part aktif saja, termasuk rentang
 *   antar-round tertentu (mis. tinggi kepala R1–R9 vs total R1–R20).
 * - Memilih preset ketebalan benang & hakpen (default terkalibrasi ke pola anak ayam 20 round = 4.2 cm).
 * - Melakukan kalibrasi langsung dari tinggi nyata hasil rajutan pengguna sendiri.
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
      setCalibrationFeedback("Unable to calibrate current model.");
      return;
    }

    onChangeConfig({
      ...activeConfig,
      scHeightMm: nextScHeightMm,
    });
    setCalibrationFeedback(`Calibrated (1 SC ≈ ${nextScHeightMm.toFixed(2)} mm)`);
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
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            Size &amp; Height Ruler
          </h3>
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {measurement.hasMeasurement
              ? `Height: ${measurement.formattedHeight} · W ${measurement.formattedWidth}`
              : "Measure real-world height (cm / mm / in)"}
          </p>
        </div>

        <button
          type="button"
          aria-pressed={activeConfig.showRuler}
          aria-label="Toggle 3D height ruler"
          onClick={handleToggleRuler}
          className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
            activeConfig.showRuler
              ? "border-neutral-900 bg-neutral-900 text-white hover:bg-neutral-800 dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
              : "border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
          }`}
        >
          {activeConfig.showRuler ? "Ruler On" : "Show Ruler"}
        </button>
      </div>

      {isExpanded && (
        <div className="space-y-2.5 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
          {/* Ringkasan Dimensi Fisik (Tinggi, Lebar, Kedalaman) */}
          <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-2.5 dark:border-neutral-700 dark:bg-neutral-800/70">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                Est. Height
                {measurement.roundRangeLabel ? ` (${measurement.roundRangeLabel})` : ""}
              </span>
              <span
                aria-label="Estimated real-world height"
                className="font-mono text-base font-bold text-neutral-900 dark:text-neutral-100"
              >
                {measurement.hasMeasurement ? measurement.formattedHeight : "—"}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-neutral-600 dark:text-neutral-400">
              <span>
                Width:{" "}
                <strong className="font-mono text-neutral-800 dark:text-neutral-200">
                  {measurement.hasMeasurement ? measurement.formattedWidth : "—"}
                </strong>
              </span>
              <span>
                Depth:{" "}
                <strong className="font-mono text-neutral-800 dark:text-neutral-200">
                  {measurement.hasMeasurement ? measurement.formattedDepth : "—"}
                </strong>
              </span>
            </div>
            <p className="mt-1 text-[10px] text-neutral-500 dark:text-neutral-400">
              Target: {measurement.targetLabel} · {measurement.rowsPer10Cm} rows / 10 cm
            </p>
          </div>

          {/* Pilihan Satuan & Cakupan Pengukuran */}
          <div className="flex items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Measurement unit"
              className="grid flex-1 grid-cols-3 gap-1"
            >
              {UNIT_OPTIONS.map((opt) => {
                const isSelected = activeConfig.unit === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleUnitChange(opt.value)}
                    className={`rounded border py-0.5 text-[11px] font-medium transition ${
                      isSelected
                        ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
                        : "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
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
                className="grid flex-1 grid-cols-2 gap-1"
              >
                <button
                  type="button"
                  aria-pressed={activeConfig.scope === "assembly"}
                  onClick={() => handleScopeChange("assembly")}
                  className={`rounded border py-0.5 text-[10px] font-medium transition ${
                    activeConfig.scope === "assembly"
                      ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
                      : "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
                  }`}
                >
                  All Parts
                </button>
                <button
                  type="button"
                  aria-pressed={activeConfig.scope === "active-part"}
                  onClick={() => handleScopeChange("active-part")}
                  className={`rounded border py-0.5 text-[10px] font-medium transition ${
                    activeConfig.scope === "active-part"
                      ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
                      : "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
                  }`}
                >
                  Active
                </button>
              </div>
            )}
          </div>

          {/* Ukur Rentang Antar-Round (mis. R1–R9 kepala saja vs R1–R20 total) */}
          {canSelectRoundRange && availableRounds.length > 1 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-neutral-600 dark:text-neutral-400">
                <span>Measure Round Range</span>
                {hasCustomRange && (
                  <button
                    type="button"
                    onClick={() => onChangeRoundRange(null, null)}
                    className="rounded border border-neutral-200 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                  >
                    Full
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="flex flex-col text-[10px] text-neutral-500 dark:text-neutral-400">
                  <span>From</span>
                  <select
                    aria-label="Measure from round"
                    value={effectiveFrom}
                    onChange={(event) => {
                      const nextFrom = Number.parseInt(event.target.value, 10);
                      onChangeRoundRange(nextFrom, Math.max(nextFrom, effectiveTo));
                    }}
                    className="mt-0.5 rounded border border-neutral-300 bg-white px-1.5 py-1 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
                  >
                    {availableRounds.map((r) => (
                      <option key={r} value={r}>
                        Round {r}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col text-[10px] text-neutral-500 dark:text-neutral-400">
                  <span>To</span>
                  <select
                    aria-label="Measure to round"
                    value={effectiveTo}
                    onChange={(event) => {
                      const nextTo = Number.parseInt(event.target.value, 10);
                      onChangeRoundRange(Math.min(effectiveFrom, nextTo), nextTo);
                    }}
                    className="mt-0.5 rounded border border-neutral-300 bg-white px-1.5 py-1 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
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

          {/* Preset Ketebalan Benang & Ukuran Hakpen */}
          <div className="space-y-1">
            <label className="flex flex-col text-[11px] text-neutral-600 dark:text-neutral-400">
              <span>Yarn / Hook Gauge Preset</span>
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
                className="mt-0.5 rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
              >
                {YARN_GAUGE_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
                {activePresetId === "custom" && (
                  <option value="custom">
                    Custom Gauge ({activeConfig.scHeightMm.toFixed(2)} mm / SC)
                  </option>
                )}
              </select>
            </label>
          </div>

          {/* Slider Tinggi 1 SC (mm) */}
          <label className="flex flex-col text-[11px] text-neutral-600 dark:text-neutral-400">
            <span className="flex items-center justify-between">
              <span>1 SC Height</span>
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
              className="mt-1 accent-neutral-900 dark:accent-neutral-200"
            />
          </label>

          {/* Kalibrasi Langsung dari Tinggi Rajutan Asli */}
          {measurement.hasMeasurement && (
            <form onSubmit={handleApplyCalibration} className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-neutral-600 dark:text-neutral-400">
                <label htmlFor="calibrate-real-height">
                  Calibrate Current Height ({activeConfig.unit})
                </label>
                {hasCustomCalibration && (
                  <button
                    type="button"
                    onClick={handleResetGauge}
                    className="rounded border border-neutral-200 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                  >
                    Reset 4.2cm Ref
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
                  className="min-w-0 flex-1 rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
                />
                <button
                  type="submit"
                  className="shrink-0 rounded border border-neutral-900 bg-neutral-900 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-neutral-800 dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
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
