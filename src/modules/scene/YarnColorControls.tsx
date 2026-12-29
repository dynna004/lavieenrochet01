/**
 * Komponen pengatur warna benang untuk part aktif maupun mode Continuous (FR-10 / Phase 6),
 * dilengkapi "My Palette" untuk menyimpan warna racikan sendiri beserta namanya agar bisa
 * langsung dipakai ulang kapan saja (klik terapkan ke part atau salin tag `[#hex]` ke Text Editor).
 */
import { useEffect, useState, type FormEvent } from "react";
import { YARN_COLOR_PRESETS, YARN_PALETTE_DATALIST_ID, type SavedYarnColor } from "./yarnColors";

interface YarnColorControlsProps {
  targetLabel: string;
  color: string;
  onChangeColor: (nextColor: string) => void;
  savedPalette?: SavedYarnColor[];
  onSavePaletteColor?: (name: string, hex: string) => { error?: string } | void;
  onRemovePaletteColor?: (swatchId: string) => void;
}

export function YarnColorControls({
  targetLabel,
  color,
  onChangeColor,
  savedPalette = [],
  onSavePaletteColor,
  onRemovePaletteColor,
}: YarnColorControlsProps) {
  const normalizedColor = color.toLowerCase();
  const [draftName, setDraftName] = useState("");
  const [draftHex, setDraftHex] = useState(normalizedColor);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Ikuti warna aktif terbaru saat pengguna memilih/meramu warna di picker utama
  useEffect(() => {
    setDraftHex(normalizedColor);
  }, [normalizedColor]);

  const handleSaveSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!onSavePaletteColor) return;
    const result = onSavePaletteColor(draftName, draftHex);
    if (result?.error) {
      setSaveError(result.error);
      return;
    }
    setSaveError(null);
    setDraftName("");
  };

  const handleCopyTag = async (swatch: SavedYarnColor) => {
    const tag = `[${swatch.hex}]`;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(tag);
      }
      setCopiedId(swatch.id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === swatch.id ? null : prev));
      }, 1400);
    } catch {
      // Abaikan jika browser membatasi clipboard API
    }
  };

  return (
    <div className="space-y-3">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
              Yarn Color
            </h3>
            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
              <span className="truncate">{targetLabel}</span>
              <code className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                {normalizedColor}
              </code>
            </p>
          </div>

          <label className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-2 text-[11px] font-medium text-neutral-700 transition hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700">
            <span>Pick</span>
            <input
              type="color"
              list={YARN_PALETTE_DATALIST_ID}
              aria-label={`Custom yarn color for ${targetLabel}`}
              value={normalizedColor}
              onChange={(event) => onChangeColor(event.target.value)}
              className="h-4 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
            />
          </label>
        </div>

        <div
          role="group"
          aria-label={`Preset yarn colors for ${targetLabel}`}
          className="grid grid-cols-7 gap-2 pt-0.5"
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
                className={`h-6 w-6 justify-self-center rounded-full border transition ${
                  isSelected
                    ? "scale-110 border-neutral-900 ring-2 ring-neutral-500 ring-offset-1 dark:border-neutral-100 dark:ring-neutral-400 dark:ring-offset-neutral-900"
                    : "border-neutral-300 hover:scale-105 dark:border-neutral-600"
                }`}
                style={{ backgroundColor: preset.hex }}
              />
            );
          })}
        </div>
      </div>

      {/* Palet Warna Tersimpan (My Palette) */}
      {onSavePaletteColor && (
        <div className="space-y-2 border-t border-neutral-200/80 pt-2.5 dark:border-neutral-800">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-neutral-800 dark:text-neutral-200">
              My Palette
            </span>
            <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
              {savedPalette.length} saved
            </span>
          </div>

          <form onSubmit={handleSaveSubmit} className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                aria-label="Color to save in palette"
                title={`Color to save (${draftHex})`}
                value={draftHex}
                onChange={(event) => {
                  setDraftHex(event.target.value.toLowerCase());
                  setSaveError(null);
                }}
                className="h-7 w-7 shrink-0 cursor-pointer rounded-md border border-neutral-300 bg-white p-0.5 dark:border-neutral-700 dark:bg-neutral-800"
              />
              <input
                type="text"
                aria-label="Saved color name"
                value={draftName}
                maxLength={32}
                onChange={(event) => {
                  setDraftName(event.target.value);
                  if (saveError) setSaveError(null);
                }}
                placeholder="Name color (e.g. Baby Pink)"
                className="h-7 min-w-0 flex-1 rounded-md border border-neutral-300 bg-white px-2 text-[11px] text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-600 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-neutral-400"
              />
              <button
                type="submit"
                disabled={!draftName.trim()}
                className="h-7 shrink-0 rounded-md border border-neutral-900 bg-neutral-900 px-2.5 text-[11px] font-medium text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:border-neutral-300 disabled:bg-neutral-200 disabled:text-neutral-500 dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white dark:disabled:border-neutral-700 dark:disabled:bg-neutral-800 dark:disabled:text-neutral-500"
              >
                Save Color
              </button>
            </div>
          </form>

          {saveError && (
            <p role="alert" className="text-[11px] text-red-700 dark:text-red-400">
              {saveError}
            </p>
          )}

          {savedPalette.length === 0 ? (
            <p className="text-[11px] leading-relaxed text-neutral-500 dark:text-neutral-400">
              Save favorite yarn shades here to reuse across parts.
            </p>
          ) : (
            <div
              role="group"
              aria-label="Saved yarn color palette"
              className="flex flex-wrap gap-1.5"
            >
              {savedPalette.map((swatch) => {
                const isSelected = swatch.hex.toLowerCase() === normalizedColor;
                const isCopied = copiedId === swatch.id;
                return (
                  <div
                    key={swatch.id}
                    className={`inline-flex max-w-full items-center gap-1 rounded-full border py-0.5 pr-1 pl-1 text-[11px] transition ${
                      isSelected
                        ? "border-neutral-800 bg-neutral-200/80 text-neutral-900 dark:border-neutral-400 dark:bg-neutral-700 dark:text-neutral-100"
                        : "border-neutral-200 bg-neutral-50 text-neutral-800 hover:border-neutral-300 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:border-neutral-600"
                    }`}
                  >
                    <button
                      type="button"
                      aria-label={`Apply saved color ${swatch.name}`}
                      aria-pressed={isSelected}
                      title={`Apply ${swatch.name} (${swatch.hex})`}
                      onClick={() => onChangeColor(swatch.hex)}
                      className="inline-flex min-w-0 items-center gap-1.5 pr-0.5 text-left"
                    >
                      <span
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 rounded-full border border-neutral-300 shadow-2xs dark:border-neutral-600"
                        style={{ backgroundColor: swatch.hex }}
                      />
                      <span className="truncate font-medium">{swatch.name}</span>
                    </button>

                    <button
                      type="button"
                      aria-label={`Copy text tag for ${swatch.name}`}
                      title={
                        isCopied
                          ? `Copied [${swatch.hex}]!`
                          : `Copy [${swatch.hex}] for Text Editor`
                      }
                      onClick={() => void handleCopyTag(swatch)}
                      className="rounded px-1 font-mono text-[10px] text-neutral-500 transition hover:bg-neutral-200/80 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-neutral-100"
                    >
                      {isCopied ? "✓" : "#"}
                    </button>

                    {onRemovePaletteColor && (
                      <button
                        type="button"
                        aria-label={`Delete saved color ${swatch.name}`}
                        title={`Remove ${swatch.name}`}
                        onClick={() => onRemovePaletteColor(swatch.id)}
                        className="rounded-full px-1 text-[11px] leading-none text-neutral-400 transition hover:bg-red-100 hover:text-red-700 dark:text-neutral-500 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
