/**
 * Komponen pengatur warna benang untuk part aktif maupun mode Continuous (FR-10 / Phase 6).
 * Perubahan warna langsung tercermin pada scene 3D dan tersimpan ke IndexedDB
 * tanpa memodifikasi `PatternDocument`.
 */
import { YARN_COLOR_PRESETS } from "./yarnColors";

interface YarnColorControlsProps {
  targetLabel: string;
  color: string;
  onChangeColor: (nextColor: string) => void;
}

export function YarnColorControls({ targetLabel, color, onChangeColor }: YarnColorControlsProps) {
  const normalizedColor = color.toLowerCase();

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-semibold text-stone-900">Yarn Color · {targetLabel}</h3>
          <code className="rounded bg-stone-100 px-1.5 py-0.5 text-[11px] text-stone-700">
            {normalizedColor}
          </code>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-stone-700">
          <span>Custom</span>
          <input
            type="color"
            aria-label={`Custom yarn color for ${targetLabel}`}
            value={normalizedColor}
            onChange={(event) => onChangeColor(event.target.value)}
            className="h-6 w-8 cursor-pointer rounded border border-stone-300 bg-white p-0.5"
          />
        </label>
      </div>

      <div
        role="group"
        aria-label={`Preset yarn colors for ${targetLabel}`}
        className="flex flex-wrap gap-1.5"
      >
        {YARN_COLOR_PRESETS.map((preset) => {
          const isSelected = preset.hex.toLowerCase() === normalizedColor;
          return (
            <button
              key={preset.hex}
              type="button"
              aria-label={`Set ${targetLabel} color to ${preset.name}`}
              aria-pressed={isSelected}
              title={`${preset.name} (${preset.hex})`}
              onClick={() => onChangeColor(preset.hex)}
              className={`h-6 w-6 rounded-full border transition ${
                isSelected
                  ? "scale-110 border-stone-900 ring-2 ring-amber-600 ring-offset-1"
                  : "border-stone-300 hover:scale-105"
              }`}
              style={{ backgroundColor: preset.hex }}
            />
          );
        })}
      </div>
    </div>
  );
}
