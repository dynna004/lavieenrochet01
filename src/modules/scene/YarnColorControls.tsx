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
              list={YARN_PALETTE_DATALIST_ID}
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

      {/* Palet Warna Tersimpan (My Palette) */}
      {onSavePaletteColor && (
        <div className="space-y-2 border-t border-stone-200/80 pt-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-stone-800">My Palette</span>
            <span className="text-[10px] text-stone-500">
              {savedPalette.length} {savedPalette.length === 1 ? "saved" : "saved"}
            </span>
          </div>

          <form onSubmit={handleSaveSubmit} className="flex items-center gap-1.5">
            <input
              type="color"
              aria-label="Color to save in palette"
              title={`Color to save (${draftHex})`}
              value={draftHex}
              onChange={(event) => {
                setDraftHex(event.target.value.toLowerCase());
                setSaveError(null);
              }}
              className="h-7 w-7 shrink-0 cursor-pointer rounded border border-stone-300 bg-white p-0.5"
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
              placeholder="Name color (e.g. Pink)"
              className="min-w-0 flex-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-[11px] text-stone-900 placeholder:text-stone-400 focus:border-amber-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!draftName.trim()}
              className="shrink-0 rounded-md border border-amber-700 bg-amber-700 px-2 py-1 text-[11px] font-medium text-white transition hover:bg-amber-800 disabled:cursor-not-allowed disabled:border-stone-300 disabled:bg-stone-200 disabled:text-stone-500"
            >
              Save Color
            </button>
          </form>

          {saveError && (
            <p role="alert" className="text-[11px] text-red-700">
              {saveError}
            </p>
          )}

          {savedPalette.length === 0 ? (
            <p className="text-[11px] leading-relaxed text-stone-500">
              Mix a color, give it a name, and click Save Color to reuse it anytime.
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
                        ? "border-amber-600 bg-amber-50/90 text-amber-950"
                        : "border-stone-200 bg-stone-50 text-stone-800 hover:border-stone-300"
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
                        className="h-4 w-4 shrink-0 rounded-full border border-stone-300 shadow-2xs"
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
                      className="rounded px-1 font-mono text-[10px] text-stone-500 transition hover:bg-stone-200/80 hover:text-stone-900"
                    >
                      {isCopied ? "✓" : "#"}
                    </button>

                    {onRemovePaletteColor && (
                      <button
                        type="button"
                        aria-label={`Delete saved color ${swatch.name}`}
                        title={`Remove ${swatch.name}`}
                        onClick={() => onRemovePaletteColor(swatch.id)}
                        className="rounded-full px-1 text-[11px] leading-none text-stone-400 transition hover:bg-red-100 hover:text-red-700"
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
