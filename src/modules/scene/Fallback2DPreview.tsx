/**
 * Pratinjau 2D Fallback berbasis SVG murni (0 beban GPU / tanpa WebGL).
 * Otomatis ditampilkan di dalam `SceneErrorBoundary` apabila WebGL2 di browser sedang
 * diblokir, crash, atau tidak tersedia — sehingga pengguna tetap dapat melihat siluet bentuk
 * amigurumi, warna belang per-round, mata safety eyes, dan ukuran tinggi aslinya.
 */
import { useMemo } from "react";
import type { ThemeMode } from "../../shared";
import {
  computeSafetyEyePlacements,
  interpolateRingCenterOffset,
  interpolateRingOvalScale,
  sliceLathePointsByRounds,
  type SceneMeasurementResult,
  type ScenePartRenderItem,
} from "../geometry";

interface Fallback2DPreviewProps {
  parts: ScenePartRenderItem[];
  activePartId: string | null;
  maxVisibleRounds?: number;
  measurement?: SceneMeasurementResult;
  showRuler?: boolean;
  theme?: ThemeMode;
  onSelectPart?: (partId: string) => void;
}

interface ProjectedPart2D {
  id: string;
  name: string;
  color: string;
  polygonPath: string;
  bands: Array<{
    key: string;
    points: string;
    fill: string;
  }>;
  eyes: Array<{
    key: string;
    cx: number;
    cy: number;
    r: number;
    color: string;
  }>;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function projectPartTo2D(
  part: ScenePartRenderItem,
  maxVisibleRounds?: number,
): ProjectedPart2D | null {
  const rings =
    maxVisibleRounds !== undefined
      ? part.geometry.rings.slice(0, Math.max(0, maxVisibleRounds))
      : part.geometry.rings;
  if (rings.length === 0) {
    return null;
  }

  const [tx, ty] = part.transform.position;
  const [, , rz] = part.transform.rotation;
  const [sx, sy] = part.transform.scale;
  const cosZ = Math.cos(rz);
  const sinZ = Math.sin(rz);
  const toWorld2D = (lx: number, ly: number): [number, number] => {
    const scaledX = lx * sx;
    const scaledY = ly * sy;
    const wx = scaledX * cosZ - scaledY * sinZ + tx;
    const wy = scaledX * sinZ + scaledY * cosZ + ty;
    return [wx, wy];
  };
  const isChain = part.geometry.shapeClassification === "chain";
  const isFlat = part.geometry.shapeClassification === "flat-sheet";
  const workingRings = isChain ? rings : rings.filter((ring) => !ring.isChainOnly);
  if (workingRings.length === 0) {
    return null;
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const track = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  let polygonPath = "";
  const bands: ProjectedPart2D["bands"] = [];

  if (isFlat || isChain) {
    const halfH = isChain ? 0.055 : 0.095;
    workingRings.forEach((ring, idx) => {
      const [p0x, p0y] = toWorld2D(-ring.radius, ring.y - halfH);
      const [p1x, p1y] = toWorld2D(ring.radius, ring.y - halfH);
      const [p2x, p2y] = toWorld2D(ring.radius, ring.y + halfH);
      const [p3x, p3y] = toWorld2D(-ring.radius, ring.y + halfH);
      track(p0x, p0y);
      track(p1x, p1y);
      track(p2x, p2y);
      track(p3x, p3y);
      bands.push({
        key: `${part.id}-row-${idx}`,
        points: `${p0x.toFixed(3)},${(-p0y).toFixed(3)} ${p1x.toFixed(3)},${(-p1y).toFixed(3)} ${p2x.toFixed(3)},${(-p2y).toFixed(3)} ${p3x.toFixed(3)},${(-p3y).toFixed(3)}`,
        fill: ring.color ?? part.color,
      });
    });
  } else {
    const sliced = sliceLathePointsByRounds(part.geometry, maxVisibleRounds);
    if (sliced.length >= 2) {
      const rightSide: Array<[number, number]> = [];
      const leftSide: Array<[number, number]> = [];

      for (const [r, y] of sliced) {
        const [cx] = interpolateRingCenterOffset(workingRings, y);
        const [ovalX] = interpolateRingOvalScale(workingRings, y);
        const rx = r * ovalX;
        const [wxRight, wyRight] = toWorld2D(cx + rx, y);
        const [wxLeft, wyLeft] = toWorld2D(cx - rx, y);
        track(wxLeft, wyLeft);
        track(wxRight, wyRight);
        rightSide.push([wxRight, -wyRight]);
        leftSide.push([wxLeft, -wyLeft]);
      }

      const outline = [...rightSide, ...leftSide.reverse()];
      polygonPath =
        outline
          .map(([x, y], idx) => `${idx === 0 ? "M" : "L"}${x.toFixed(3)},${y.toFixed(3)}`)
          .join(" ") + " Z";
    }

    // Gambar pita warna per-round di atas siluet utama agar motif belang tetap terlihat
    for (let i = 0; i < workingRings.length; i += 1) {
      const ring = workingRings[i];
      const prev = workingRings[i - 1];
      const next = workingRings[i + 1];
      const halfStepDown = prev
        ? (ring.y - prev.y) * 0.5
        : (ring.effectiveStitchHeight ?? 0.192) * 0.45;
      const halfStepUp = next
        ? (next.y - ring.y) * 0.5
        : (ring.effectiveStitchHeight ?? 0.192) * 0.45;

      const yLow = ring.y - halfStepDown;
      const yHigh = ring.y + halfStepUp;
      const [cx] = ring.centerOffset ?? [0, 0];
      const [ovalX] = ring.ovalScaleXZ ?? [1, 1];
      const rx = ring.radius * ovalX;

      const [p0x, p0y] = toWorld2D(cx - rx, yLow);
      const [p1x, p1y] = toWorld2D(cx + rx, yLow);
      const [p2x, p2y] = toWorld2D(cx + rx, yHigh);
      const [p3x, p3y] = toWorld2D(cx - rx, yHigh);
      track(p0x, p0y);
      track(p1x, p1y);
      track(p2x, p2y);
      track(p3x, p3y);

      bands.push({
        key: `${part.id}-band-${ring.roundNumber}-${i}`,
        points: `${p0x.toFixed(3)},${(-p0y).toFixed(3)} ${p1x.toFixed(3)},${(-p1y).toFixed(3)} ${p2x.toFixed(3)},${(-p2y).toFixed(3)} ${p3x.toFixed(3)},${(-p3y).toFixed(3)}`,
        fill: ring.color ?? part.color,
      });
    }
  }

  const eyePlacements = computeSafetyEyePlacements(
    part.geometry,
    part.safetyEyes,
    maxVisibleRounds,
  );
  const eyes = eyePlacements.map((eye) => {
    const [ex, ey] = toWorld2D(eye.position[0], eye.position[1]);
    return {
      key: `${part.id}-2d-eye-${eye.side}`,
      cx: ex,
      cy: -ey,
      r: Math.max(0.035, eye.radius * Math.max(sx, sy)),
      color: eye.color,
    };
  });

  if (!Number.isFinite(minX)) {
    return null;
  }

  return {
    id: part.id,
    name: part.name,
    color: part.color,
    polygonPath,
    bands,
    eyes,
    minX,
    maxX,
    minY,
    maxY,
  };
}

export function Fallback2DPreview({
  parts,
  activePartId,
  maxVisibleRounds,
  measurement,
  showRuler = false,
  theme = "light",
  onSelectPart,
}: Fallback2DPreviewProps) {
  const isDarkTheme = theme === "dark";
  const projected = useMemo(() => {
    return parts
      .filter(
        (part) =>
          part.visible && (part.geometry.status === "ready" || part.geometry.status === "partial"),
      )
      .map((part) => projectPartTo2D(part, maxVisibleRounds))
      .filter((item): item is ProjectedPart2D => item !== null);
  }, [parts, maxVisibleRounds]);

  if (projected.length === 0) {
    return null;
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const item of projected) {
    minX = Math.min(minX, item.minX);
    maxX = Math.max(maxX, item.maxX);
    minY = Math.min(minY, item.minY);
    maxY = Math.max(maxY, item.maxY);
  }

  const spanX = Math.max(0.6, maxX - minX);
  const spanY = Math.max(0.6, maxY - minY);
  const padX = spanX * 0.25 + (showRuler && measurement?.hasMeasurement ? 0.55 : 0.2);
  const padY = spanY * 0.2;

  const vbX = minX - padX * 0.7;
  const vbY = -(maxY + padY);
  const vbW = spanX + padX * 1.9;
  const vbH = spanY + padY * 2;

  const ruler = showRuler && measurement?.hasMeasurement ? measurement.rulerOverlay : null;

  const floorStroke = isDarkTheme ? "#404040" : "#d4d4d4";
  const selectedStroke = isDarkTheme ? "#f5f5f5" : "#262626";
  const defaultStroke = isDarkTheme ? "#a3a3a3" : "#737373";
  const bandStroke = isDarkTheme ? "rgba(255, 255, 255, 0.12)" : "rgba(38, 38, 38, 0.14)";
  const rulerGuideStroke = isDarkTheme ? "#a3a3a3" : "#737373";
  const rulerBarStroke = isDarkTheme ? "#d4d4d4" : "#404040";
  const rulerMajorStroke = isDarkTheme ? "#f5f5f5" : "#171717";

  return (
    <div
      aria-label="2D fallback silhouette preview"
      className="flex w-full flex-1 flex-col items-center justify-center overflow-hidden rounded-lg border border-neutral-200 bg-[radial-gradient(circle_at_50%_40%,#fafafa_0%,#e5e5e5_100%)] p-3 dark:border-neutral-800 dark:bg-[radial-gradient(circle_at_50%_40%,#262626_0%,#141415_100%)]"
    >
      <svg
        viewBox={`${vbX.toFixed(3)} ${vbY.toFixed(3)} ${vbW.toFixed(3)} ${vbH.toFixed(3)}`}
        className="h-full max-h-[290px] w-full"
        role="img"
        aria-label="2D amigurumi profile preview"
      >
        {/* Garis lantai studio */}
        <line
          x1={vbX + 0.1}
          x2={vbX + vbW - 0.1}
          y1={(-minY + 0.04).toFixed(3)}
          y2={(-minY + 0.04).toFixed(3)}
          stroke={floorStroke}
          strokeWidth={Math.max(0.012, spanY * 0.008)}
        />

        {projected.map((part) => {
          const isSelected = part.id === activePartId;
          const clipId = `clip-2d-${part.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
          return (
            <g
              key={part.id}
              onClick={() => {
                if (onSelectPart && part.id !== "continuous") {
                  onSelectPart(part.id);
                }
              }}
              className={part.id !== "continuous" ? "cursor-pointer" : undefined}
            >
              {part.polygonPath ? (
                <>
                  <defs>
                    <clipPath id={clipId}>
                      <path d={part.polygonPath} />
                    </clipPath>
                  </defs>
                  <path d={part.polygonPath} fill={part.color} />
                  <g clipPath={`url(#${clipId})`}>
                    {part.bands.map((band) => (
                      <polygon
                        key={band.key}
                        points={band.points}
                        fill={band.fill}
                        stroke={bandStroke}
                        strokeWidth={Math.max(0.008, spanY * 0.004)}
                      />
                    ))}
                  </g>
                  <path
                    d={part.polygonPath}
                    fill="none"
                    stroke={isSelected ? selectedStroke : defaultStroke}
                    strokeWidth={
                      isSelected ? Math.max(0.024, spanY * 0.012) : Math.max(0.014, spanY * 0.007)
                    }
                  />
                </>
              ) : (
                part.bands.map((band) => (
                  <polygon
                    key={band.key}
                    points={band.points}
                    fill={band.fill}
                    stroke={isSelected ? selectedStroke : defaultStroke}
                    strokeWidth={Math.max(0.012, spanY * 0.006)}
                  />
                ))
              )}

              {/* Mata Safety Eyes jika aktif */}
              {part.eyes.map((eye) => (
                <g key={eye.key}>
                  <circle cx={eye.cx} cy={eye.cy} r={eye.r} fill={eye.color} />
                  <circle
                    cx={eye.cx - eye.r * 0.28}
                    cy={eye.cy - eye.r * 0.28}
                    r={eye.r * 0.24}
                    fill="#ffffff"
                  />
                </g>
              ))}
            </g>
          );
        })}

        {/* Penggaris tinggi 2D terkalibrasi (cm / mm / in) */}
        {ruler && measurement && (
          <g aria-label="2D height ruler">
            <line
              x1={ruler.guideStartX}
              x2={ruler.rulerX + 0.06}
              y1={-ruler.minY}
              y2={-ruler.minY}
              stroke={rulerGuideStroke}
              strokeWidth={Math.max(0.01, spanY * 0.005)}
              strokeDasharray="0.04 0.03"
            />
            <line
              x1={ruler.guideStartX}
              x2={ruler.rulerX + 0.06}
              y1={-ruler.maxY}
              y2={-ruler.maxY}
              stroke={rulerGuideStroke}
              strokeWidth={Math.max(0.01, spanY * 0.005)}
              strokeDasharray="0.04 0.03"
            />
            <line
              x1={ruler.rulerX}
              x2={ruler.rulerX}
              y1={-ruler.minY}
              y2={-ruler.maxY}
              stroke={rulerBarStroke}
              strokeWidth={Math.max(0.018, spanY * 0.009)}
            />
            {ruler.ticks.map((tick, idx) => (
              <line
                key={`2d-tick-${idx}`}
                x1={ruler.rulerX}
                x2={ruler.rulerX + (tick.isMajor ? 0.1 : 0.05)}
                y1={-tick.y}
                y2={-tick.y}
                stroke={tick.isMajor ? rulerMajorStroke : rulerGuideStroke}
                strokeWidth={Math.max(0.01, spanY * 0.005)}
              />
            ))}
          </g>
        )}
      </svg>

      {measurement?.hasMeasurement && (
        <p className="mt-1.5 font-mono text-[11px] font-semibold text-neutral-800 dark:text-neutral-200">
          2D Profile · H {measurement.formattedHeight} · W {measurement.formattedWidth}
        </p>
      )}
    </div>
  );
}
