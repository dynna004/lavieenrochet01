/**
 * Canvas WebGL Three.js (React Three Fiber + Drei) untuk visualisasi amigurumi 3D.
 *
 * Fitur grafis Revisi 2:
 * - Mode "stitches": merender ribuan simpul rajutan V-stitch 3D dalam 1 draw call
 *   menggunakan `THREE.InstancedMesh` + inti isian empuk (*stuffing core*) di dalamnya.
 * - Mode "smooth": merender permukaan `LatheGeometry` halus bertekstur serat benang.
 * - Tekstur bump serat benang prosedural (`getProceduralYarnBumpTexture`).
 * - Pencahayaan studio 3-titik + bayangan lantai lembut (`ContactShadows`).
 * - Mendukung `maxVisibleRounds` (Round Growth Slider) untuk melihat model tumbuh per round.
 */
import { ContactShadows, OrbitControls } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import * as THREE from "three";
import type { ThemeMode } from "../../shared";
import {
  computeSafetyEyePlacements,
  computeStitchMarkerPlacements,
  generateExposedLoopInstances,
  generateStitchInstances,
  interpolateRingCenterOffset,
  interpolateRingOvalScale,
  sliceLathePointsByRounds,
  type CrossSectionRing,
  type HeightRulerOverlayData,
  type SafetyEyePlacement,
  type ScenePartRenderItem,
  type StitchMarkerOverlayData,
  type StitchMarkerPin,
} from "../geometry";
import { getProceduralYarnBumpTexture } from "./yarnTexture";

export type RenderStyleMode = "stitches" | "smooth";

interface ThreeAmigurumiCanvasProps {
  parts: ScenePartRenderItem[];
  activePartId: string | null;
  renderMode: RenderStyleMode;
  theme?: ThemeMode;
  maxVisibleRounds?: number;
  rulerOverlay?: HeightRulerOverlayData | null;
  resetCameraSignal: number;
  onSelectPart?: (partId: string) => void;
}

/**
 * Menggabungkan beberapa `BufferGeometry` non-indexed menjadi satu geometri tunggal
 * tanpa menambah dependency eksternal (dipakai membentuk 1 simpul crochet "V-stitch").
 */
function mergeSimpleGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((g) => (g.index ? g.toNonIndexed() : g.clone()));
  let totalVertices = 0;
  for (const g of nonIndexed) {
    totalVertices += g.attributes.position.count;
  }

  const positions = new Float32Array(totalVertices * 3);
  const normals = new Float32Array(totalVertices * 3);
  const uvs = new Float32Array(totalVertices * 2);

  let offset = 0;
  for (const g of nonIndexed) {
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;

    positions.set(pos.array as Float32Array, offset * 3);
    if (norm) {
      normals.set(norm.array as Float32Array, offset * 3);
    }
    if (uv) {
      uvs.set(uv.array as Float32Array, offset * 2);
    }

    offset += pos.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  merged.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  return merged;
}

/**
 * Membuat geometri 1 tusukan crochet "V" empuk (kaki kiri miring + kaki kanan miring + loop atas)
 * yang dipakai ulang untuk seluruh `InstancedMesh`.
 */
function createCrochetVStitchGeometry(): THREE.BufferGeometry {
  // Simpul V-stitch membulat lembut dengan segmen efisien (3, 8) agar ~70% lebih ringan di GPU
  // sambil tetap tampak empuk berkat smooth shading + bump map serat benang
  const leftLeg = new THREE.CapsuleGeometry(0.052, 0.072, 3, 8);
  leftLeg.rotateZ(-0.26);
  leftLeg.translate(-0.032, -0.005, 0.004);

  const rightLeg = new THREE.CapsuleGeometry(0.052, 0.072, 3, 8);
  rightLeg.rotateZ(0.26);
  rightLeg.translate(0.032, -0.005, 0.004);

  const topLoop = new THREE.CapsuleGeometry(0.042, 0.076, 3, 8);
  topLoop.rotateZ(Math.PI / 2);
  topLoop.translate(0, 0.056, -0.005);

  const merged = mergeSimpleGeometries([leftLeg, rightLeg, topLoop]);
  leftLeg.dispose();
  rightLeg.dispose();
  topLoop.dispose();
  return merged;
}

/**
 * Membuat geometri 1 garis loop tersisa (horizontal yarn ridge) untuk efek visual `BLO`
 * (front loop menonjol di luar) dan `FLO` (back loop tersisa di dalam).
 */
function createExposedLoopRidgeGeometry(): THREE.BufferGeometry {
  const ridge = new THREE.CapsuleGeometry(0.032, 0.115, 3, 8);
  ridge.rotateZ(Math.PI / 2);
  return ridge;
}

/**
 * Menguraikan daftar warna hex per stitch keluaran dalam satu ring/row (1 entri per stitch,
 * 2 entri untuk operasi INC) agar mode Smooth & inti dalam juga menampilkan motif colorwork per blok.
 */
function expandRingStitchColors(ring: CrossSectionRing, baseColor: string): string[] {
  const ringFallback = ring.color ?? baseColor;
  if (!ring.stitchOperations || ring.stitchOperations.length === 0) {
    return [ringFallback];
  }
  const result: string[] = [];
  for (const op of ring.stitchOperations) {
    const hex = op.color ?? ringFallback;
    if (op.opKind === "increase") {
      result.push(hex, hex);
    } else {
      result.push(hex);
    }
  }
  return result.length > 0 ? result : [ringFallback];
}

/**
 * Membangun mesh 3D lembaran rajutan datar dua-sisi (solid & empuk) untuk pola `Row` bolak-balik,
 * lengkap dengan vertex colors per-stitch & per-row (belang/colorwork) dan UV tekstur serat benang.
 */
function createFlatSheetGeometry(
  rows: CrossSectionRing[],
  baseColor: string,
  renderMode: RenderStyleMode,
): THREE.BufferGeometry {
  const workingRows = rows.filter((ring) => !ring.isChainOnly);
  if (workingRows.length === 0) {
    return new THREE.BufferGeometry();
  }

  const first = workingRows[0];
  const last = workingRows[workingRows.length - 1];
  const firstHalfH = (first.effectiveStitchHeight ?? 0.215) * 0.46;
  const lastHalfH = (last.effectiveStitchHeight ?? 0.215) * 0.46;

  const levels: Array<{
    y: number;
    halfW: number;
    stitchColors: string[];
    isRightToLeft: boolean;
  }> = [
    {
      y: first.y - firstHalfH,
      halfW: first.radius * 0.96,
      stitchColors: expandRingStitchColors(first, baseColor),
      isRightToLeft: false,
    },
    ...workingRows.map((row, rowIdx) => ({
      y: row.y,
      halfW: row.radius,
      stitchColors: expandRingStitchColors(row, baseColor),
      isRightToLeft: rowIdx % 2 === 1,
    })),
    {
      y: last.y + lastHalfH,
      halfW: last.radius * 0.96,
      stitchColors: expandRingStitchColors(last, baseColor),
      isRightToLeft: (workingRows.length - 1) % 2 === 1,
    },
  ];

  const cols = 24;
  const widthScale = renderMode === "stitches" ? 0.95 : 1.0;
  const halfT = renderMode === "stitches" ? 0.036 : 0.058;

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const tempColor = new THREE.Color();

  const sampleRgbAt = (levelIdx: number, u: number): readonly [number, number, number] => {
    const lvl = levels[levelIdx];
    const directedU = lvl.isRightToLeft ? 1 - u : u;
    const idx = Math.min(
      lvl.stitchColors.length - 1,
      Math.max(0, Math.floor(directedU * lvl.stitchColors.length)),
    );
    tempColor.set(lvl.stitchColors[idx] ?? baseColor);
    if (renderMode === "stitches") {
      tempColor.offsetHSL(0, 0.02, -0.11);
    }
    return [tempColor.r, tempColor.g, tempColor.b] as const;
  };

  const samplePoint = (levelIdx: number, colIdx: number, side: 1 | -1) => {
    const lvl = levels[levelIdx];
    const u = colIdx / cols;
    const v = levelIdx / Math.max(levels.length - 1, 1);
    const x = (-1 + 2 * u) * lvl.halfW * widthScale;
    const edgeRound = Math.sqrt(Math.max(0.3, 1 - 0.22 * (2 * u - 1) ** 2));
    const z = side * halfT * edgeRound;
    return { x, y: lvl.y, z, u, v, rgb: sampleRgbAt(levelIdx, u) };
  };

  type VertexPt = ReturnType<typeof samplePoint>;
  const pushTri = (a: VertexPt, b: VertexPt, c: VertexPt) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    uvs.push(a.u, a.v, b.u, b.v, c.u, c.v);
    colors.push(
      a.rgb[0],
      a.rgb[1],
      a.rgb[2],
      b.rgb[0],
      b.rgb[1],
      b.rgb[2],
      c.rgb[0],
      c.rgb[1],
      c.rgb[2],
    );
  };

  const pushQuad = (a: VertexPt, b: VertexPt, c: VertexPt, d: VertexPt) => {
    pushTri(a, b, c);
    pushTri(a, c, d);
  };

  // Permukaan depan (+Z) & belakang (-Z)
  for (let j = 0; j < levels.length - 1; j += 1) {
    for (let i = 0; i < cols; i += 1) {
      const f00 = samplePoint(j, i, 1);
      const f10 = samplePoint(j, i + 1, 1);
      const f11 = samplePoint(j + 1, i + 1, 1);
      const f01 = samplePoint(j + 1, i, 1);
      pushQuad(f00, f10, f11, f01);

      const b00 = samplePoint(j, i, -1);
      const b10 = samplePoint(j, i + 1, -1);
      const b11 = samplePoint(j + 1, i + 1, -1);
      const b01 = samplePoint(j + 1, i, -1);
      pushQuad(b10, b00, b01, b11);
    }

    // Dinding samping kiri & kanan
    pushQuad(
      samplePoint(j, 0, -1),
      samplePoint(j, 0, 1),
      samplePoint(j + 1, 0, 1),
      samplePoint(j + 1, 0, -1),
    );
    pushQuad(
      samplePoint(j, cols, 1),
      samplePoint(j, cols, -1),
      samplePoint(j + 1, cols, -1),
      samplePoint(j + 1, cols, 1),
    );
  }

  // Penutup tepi bawah & atas
  const lastLevel = levels.length - 1;
  for (let i = 0; i < cols; i += 1) {
    pushQuad(
      samplePoint(0, i, -1),
      samplePoint(0, i + 1, -1),
      samplePoint(0, i + 1, 1),
      samplePoint(0, i, 1),
    );
    pushQuad(
      samplePoint(lastLevel, i, 1),
      samplePoint(lastLevel, i + 1, 1),
      samplePoint(lastLevel, i + 1, -1),
      samplePoint(lastLevel, i, -1),
    );
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

interface AmigurumiPartMeshProps {
  part: ScenePartRenderItem;
  isSelected: boolean;
  renderMode: RenderStyleMode;
  isDarkTheme: boolean;
  maxVisibleRounds?: number;
  sharedStitchGeometry: THREE.BufferGeometry;
  sharedExposedLoopGeometry: THREE.BufferGeometry;
  yarnBumpTexture: THREE.CanvasTexture | null;
  onSelect?: (partId: string) => void;
}

/**
 * Merender 1 buah Mata Amigurumi (Safety Eye) mengilap lengkap dengan 2 titik pantulan cahaya
 * putih khas mata boneka kawaii agar ekspresi wajah tampak hidup dari segala sudut kamera.
 */
function SafetyEyeMesh({ eye }: { eye: SafetyEyePlacement }) {
  const orientation = useMemo(() => {
    const forward = new THREE.Vector3(0, 0, 1);
    const targetNormal = new THREE.Vector3(eye.normal[0], eye.normal[1], eye.normal[2]).normalize();
    return new THREE.Quaternion().setFromUnitVectors(forward, targetNormal);
  }, [eye.normal]);

  return (
    <group position={eye.position} quaternion={orientation}>
      {/* Kubah utama mata safety eye berbahan plastik mengilap */}
      <mesh castShadow receiveShadow>
        <sphereGeometry args={[eye.radius, 24, 18]} />
        <meshPhysicalMaterial
          color={eye.color}
          roughness={0.07}
          metalness={0.06}
          clearcoat={1}
          clearcoatRoughness={0.05}
        />
      </mesh>
      {/* Titik kilau putih utama (kiri atas) */}
      <mesh position={[-eye.radius * 0.28, eye.radius * 0.28, eye.radius * 0.85]}>
        <sphereGeometry args={[eye.radius * 0.22, 12, 10]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
      {/* Titik kilau putih sekunder kecil (kanan bawah) */}
      <mesh position={[eye.radius * 0.24, -eye.radius * 0.2, eye.radius * 0.9]}>
        <sphereGeometry args={[eye.radius * 0.1, 10, 8]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
    </group>
  );
}

/**
 * Merender pin peniti penanda rajutan (Locking Stitch Marker) 3D di stitch ke-1 round teratas
 * serta garis & titik penanda awal (Beginning of Round / BOR) sepanjang round yang terlihat.
 */
function StitchMarkerClasp({ pin }: { pin: StitchMarkerPin }) {
  const orientation = useMemo(() => {
    const forward = new THREE.Vector3(0, 0, 1);
    const targetNormal = new THREE.Vector3(pin.normal[0], pin.normal[1], pin.normal[2]).normalize();
    return new THREE.Quaternion().setFromUnitVectors(forward, targetNormal);
  }, [pin.normal]);

  return (
    <group position={pin.position} quaternion={orientation}>
      {/* Titik jangkar tepat di stitch ke-1 */}
      <mesh>
        <sphereGeometry args={[0.032, 12, 10]} />
        <meshStandardMaterial color={pin.color} roughness={0.3} metalness={0.1} />
      </mesh>
      {/* Cincin plastik peniti stitch marker yang menjuntai keluar */}
      <mesh position={[0, 0, 0.075]} rotation={[0, Math.PI / 2, 0]} castShadow>
        <torusGeometry args={[0.068, 0.016, 10, 24]} />
        <meshPhysicalMaterial color={pin.color} roughness={0.22} metalness={0.05} clearcoat={0.8} />
      </mesh>
      {/* Kepala klip pengunci khas peniti rajut plastik */}
      <mesh position={[0, 0, 0.145]} castShadow>
        <capsuleGeometry args={[0.022, 0.036, 6, 12]} />
        <meshPhysicalMaterial color={pin.color} roughness={0.2} metalness={0.05} clearcoat={0.9} />
      </mesh>
    </group>
  );
}

function StitchMarkerOverlay({ overlay }: { overlay: StitchMarkerOverlayData }) {
  const seamTubeGeometry = useMemo(() => {
    if (overlay.seamPoints.length < 2) {
      return null;
    }
    const curvePoints = overlay.seamPoints.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const curve = new THREE.CatmullRomCurve3(curvePoints, false, "centripetal");
    const tubularSegments = Math.max(12, overlay.seamPoints.length * 6);
    return new THREE.TubeGeometry(curve, tubularSegments, 0.014, 8, false);
  }, [overlay.seamPoints]);

  useEffect(() => {
    return () => {
      seamTubeGeometry?.dispose();
    };
  }, [seamTubeGeometry]);

  const activeTopPin = overlay.pins.find((pin) => pin.isActiveTop);

  return (
    <group>
      {/* Garis tipis penanda jalur titik awal round (lurus atau spiral) */}
      {seamTubeGeometry && (
        <mesh geometry={seamTubeGeometry}>
          <meshStandardMaterial
            color={overlay.color}
            roughness={0.35}
            metalness={0.05}
            emissive={overlay.color}
            emissiveIntensity={0.22}
          />
        </mesh>
      )}

      {/* Titik kecil di stitch ke-1 setiap round agar mudah menghitung baris di sepanjang garis BOR */}
      {overlay.pins.map((pin) =>
        pin.isActiveTop ? null : (
          <mesh key={`bor-dot-${pin.roundNumber}`} position={pin.position}>
            <sphereGeometry args={[0.026, 10, 8]} />
            <meshStandardMaterial
              color={overlay.color}
              roughness={0.3}
              emissive={overlay.color}
              emissiveIntensity={0.18}
            />
          </mesh>
        ),
      )}

      {/* Pin peniti penanda rajutan 3D pada round teratas yang tampil */}
      {activeTopPin && <StitchMarkerClasp pin={activeTopPin} />}
    </group>
  );
}

/**
 * Merender satu bagian amigurumi dalam mode "stitches" (V-stitch instanced + stuffing core)
 * atau mode "smooth" (LatheGeometry halus bertekstur serat benang).
 */
function AmigurumiPartMesh({
  part,
  isSelected,
  renderMode,
  isDarkTheme,
  maxVisibleRounds,
  sharedStitchGeometry,
  sharedExposedLoopGeometry,
  yarnBumpTexture,
  onSelect,
}: AmigurumiPartMeshProps) {
  const instancedRef = useRef<THREE.InstancedMesh>(null);
  const exposedLoopRef = useRef<THREE.InstancedMesh>(null);

  const slicedPoints = useMemo(
    () => sliceLathePointsByRounds(part.geometry, maxVisibleRounds),
    [part.geometry, maxVisibleRounds],
  );

  // Geometri Smooth / Inner Core dengan vertex colors per-round agar motif belang (stripes)
  // terlihat jelas baik pada mode Smooth maupun pada lapisan isian dakron di balik V-stitch,
  // sekaligus mendukung untaian rantai (CH cord), alas oval (foundation chain), dan asymmetric shaping.
  const latheGeometry = useMemo(() => {
    const rings =
      maxVisibleRounds !== undefined
        ? part.geometry.rings.slice(0, Math.max(0, maxVisibleRounds))
        : part.geometry.rings;

    if (part.geometry.shapeClassification === "flat-sheet") {
      return createFlatSheetGeometry(rings, part.color, renderMode);
    }

    if (part.geometry.shapeClassification === "chain") {
      const chainRings = rings.length > 0 ? rings : part.geometry.rings;
      const cordSegments: THREE.BufferGeometry[] = chainRings.map((ring) => {
        const length = Math.max(0.06, ring.radius * 2);
        const radius = renderMode === "stitches" ? 0.032 : 0.048;
        const capsule = new THREE.CapsuleGeometry(radius, length, 6, 12);
        capsule.rotateZ(Math.PI / 2);
        capsule.translate(0, ring.y, 0);
        return capsule;
      });
      const merged =
        cordSegments.length > 1
          ? mergeSimpleGeometries(cordSegments)
          : (cordSegments[0] ?? new THREE.BufferGeometry());
      if (cordSegments.length > 1) {
        cordSegments.forEach((g) => g.dispose());
      }
      const posAttr = merged.attributes.position;
      const colors = new Float32Array(posAttr.count * 3);
      const tempColor = new THREE.Color();
      for (let i = 0; i < posAttr.count; i += 1) {
        const vy = posAttr.getY(i);
        let chosenHex = part.color;
        if (chainRings.length > 0) {
          let nearest = chainRings[0];
          let bestDist = Math.abs(vy - chainRings[0].y);
          for (let r = 1; r < chainRings.length; r += 1) {
            const dist = Math.abs(vy - chainRings[r].y);
            if (dist < bestDist) {
              bestDist = dist;
              nearest = chainRings[r];
            }
          }
          chosenHex = nearest.color ?? part.color;
        }
        tempColor.set(chosenHex);
        if (renderMode === "stitches") {
          tempColor.offsetHSL(0, 0.02, -0.08);
        }
        colors[i * 3] = tempColor.r;
        colors[i * 3 + 1] = tempColor.g;
        colors[i * 3 + 2] = tempColor.b;
      }
      merged.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      return merged;
    }

    if (slicedPoints.length < 2) {
      return new THREE.BufferGeometry();
    }

    const radiusScale = renderMode === "stitches" ? 0.95 : 1.0;
    const vectors = slicedPoints.map(([r, y]) => new THREE.Vector2(r * radiusScale, y));
    const lathe = new THREE.LatheGeometry(vectors, part.geometry.radialSegments);

    const posAttr = lathe.attributes.position;
    const shellRings = rings.filter((ring) => !ring.isChainOnly);
    const hasAsymmetry = shellRings.some(
      (ring) =>
        ring.centerOffset !== undefined &&
        (Math.abs(ring.centerOffset[0]) > 0.0001 || Math.abs(ring.centerOffset[1]) > 0.0001),
    );
    const hasOvalScale = shellRings.some(
      (ring) =>
        ring.ovalScaleXZ !== undefined &&
        (Math.abs(ring.ovalScaleXZ[0] - 1) > 0.001 || Math.abs(ring.ovalScaleXZ[1] - 1) > 0.001),
    );

    if (hasAsymmetry || hasOvalScale) {
      for (let i = 0; i < posAttr.count; i += 1) {
        const vy = posAttr.getY(i);
        const [sx, sz] = hasOvalScale ? interpolateRingOvalScale(shellRings, vy) : [1, 1];
        const [cx, cz] = hasAsymmetry ? interpolateRingCenterOffset(shellRings, vy) : [0, 0];
        posAttr.setX(i, posAttr.getX(i) * sx + cx);
        posAttr.setZ(i, posAttr.getZ(i) * sz + cz);
      }
      posAttr.needsUpdate = true;
    }

    lathe.computeVertexNormals();

    const colors = new Float32Array(posAttr.count * 3);
    const baseHex = part.color;
    const tempColor = new THREE.Color();
    const ringColorsByIndex = shellRings.map((ring) => expandRingStitchColors(ring, baseHex));

    for (let i = 0; i < posAttr.count; i += 1) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      let chosenHex = baseHex;

      if (shellRings.length > 0) {
        let nearestIdx = 0;
        let bestDist = Math.abs(vy - shellRings[0].y);
        for (let r = 1; r < shellRings.length; r += 1) {
          const dist = Math.abs(vy - shellRings[r].y);
          if (dist < bestDist) {
            bestDist = dist;
            nearestIdx = r;
          }
        }
        const nearestRing = shellRings[nearestIdx];
        const stitchColors = ringColorsByIndex[nearestIdx];
        if (stitchColors.length > 1) {
          const [cx, cz] = nearestRing.centerOffset ?? [0, 0];
          const ringStartAngle = nearestRing.startAngleRad ?? 0;
          let angle = (Math.atan2(vz - cz, vx - cx) - ringStartAngle) % (Math.PI * 2);
          if (angle < 0) {
            angle += Math.PI * 2;
          }
          const stitchIdx =
            Math.floor((angle / (Math.PI * 2)) * stitchColors.length) % stitchColors.length;
          chosenHex = stitchColors[stitchIdx] ?? nearestRing.color ?? baseHex;
        } else {
          chosenHex = stitchColors[0] ?? nearestRing.color ?? baseHex;
        }
      }

      tempColor.set(chosenHex);
      if (renderMode === "stitches") {
        // Inti dakron sedikit lebih gelap agar celah antar-stitch berdimensi alami
        tempColor.offsetHSL(0, 0.02, -0.11);
      }

      colors[i * 3] = tempColor.r;
      colors[i * 3 + 1] = tempColor.g;
      colors[i * 3 + 2] = tempColor.b;
    }

    lathe.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return lathe;
  }, [
    slicedPoints,
    part.geometry.radialSegments,
    part.geometry.rings,
    part.geometry.shapeClassification,
    maxVisibleRounds,
    part.color,
    renderMode,
  ]);

  useEffect(() => {
    return () => {
      latheGeometry.dispose();
    };
  }, [latheGeometry]);

  const stitchInstances = useMemo(() => {
    if (renderMode !== "stitches") {
      return [];
    }
    return generateStitchInstances(part.geometry, maxVisibleRounds);
  }, [part.geometry, maxVisibleRounds, renderMode]);

  const exposedLoopInstances = useMemo(() => {
    if (renderMode !== "stitches" || stitchInstances.length === 0) {
      return [];
    }
    return generateExposedLoopInstances(part.geometry, maxVisibleRounds, stitchInstances);
  }, [part.geometry, maxVisibleRounds, renderMode, stitchInstances]);

  const safetyEyePlacements = useMemo(
    () => computeSafetyEyePlacements(part.geometry, part.safetyEyes, maxVisibleRounds),
    [part.geometry, part.safetyEyes, maxVisibleRounds],
  );

  const stitchMarkerOverlay = useMemo(
    () => computeStitchMarkerPlacements(part.geometry, part.stitchMarker, maxVisibleRounds),
    [part.geometry, part.stitchMarker, maxVisibleRounds],
  );

  // Isi matriks posisi/rotasi/skala & warna per-round (mendukung belang / stripes) ke InstancedMesh
  useLayoutEffect(() => {
    const mesh = instancedRef.current;
    if (!mesh || stitchInstances.length === 0) {
      return;
    }

    const dummy = new THREE.Object3D();
    const stitchColor = new THREE.Color();

    for (let i = 0; i < stitchInstances.length; i += 1) {
      const inst = stitchInstances[i];
      dummy.position.set(inst.position[0], inst.position[1], inst.position[2]);
      dummy.rotation.set(0, 0, 0);
      dummy.rotateY(inst.rotationY);
      dummy.rotateX(inst.tiltX);
      // Sudut mekar menyamping (fanZ): 2 stitch dari 1 INC tampak membelah melebar ke kiri & kanan
      if (inst.fanZ !== 0) {
        dummy.rotateZ(inst.fanZ);
      }
      dummy.scale.set(inst.scale[0], inst.scale[1], inst.scale[2]);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      stitchColor.set(inst.color ?? part.color);
      if (inst.roundIndex % 2 === 1) {
        stitchColor.offsetHSL(0, 0.015, -0.035);
      }
      mesh.setColorAt(i, stitchColor);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }, [stitchInstances, part.color]);

  // Isi matriks posisi & warna garis loop tersisa (exposed ridge) untuk stitch BLO / FLO
  useLayoutEffect(() => {
    const mesh = exposedLoopRef.current;
    if (!mesh || exposedLoopInstances.length === 0) {
      return;
    }

    const dummy = new THREE.Object3D();
    const ridgeColor = new THREE.Color();

    for (let i = 0; i < exposedLoopInstances.length; i += 1) {
      const ridge = exposedLoopInstances[i];
      dummy.position.set(ridge.position[0], ridge.position[1], ridge.position[2]);
      dummy.rotation.set(0, 0, 0);
      dummy.rotateY(ridge.rotationY);
      if (ridge.tiltX !== 0) {
        dummy.rotateX(ridge.tiltX);
      }
      dummy.scale.set(ridge.scale[0], ridge.scale[1], ridge.scale[2]);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      ridgeColor.set(ridge.color ?? part.color);
      // Sedikit lebih terang pada front-loop ridge BLO agar garis lipatan tampak jelas
      ridgeColor.offsetHSL(0, 0.01, ridge.exposedSide === "front" ? 0.04 : -0.04);
      mesh.setColorAt(i, ridgeColor);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }, [exposedLoopInstances, part.color]);

  const handleClick = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (onSelect && part.id !== "continuous") {
      onSelect(part.id);
    }
  };

  const selectionEmissive = isDarkTheme ? "#a3a3a3" : "#525252";

  return (
    <group
      position={part.transform.position}
      rotation={part.transform.rotation}
      scale={part.transform.scale}
      onClick={handleClick}
    >
      {/* Core empuk (pada mode stitches) atau mesh utama (pada mode smooth) dengan vertexColors per-round */}
      {latheGeometry.attributes.position && latheGeometry.attributes.position.count > 0 && (
        <mesh geometry={latheGeometry} castShadow receiveShadow>
          <meshStandardMaterial
            color="#ffffff"
            vertexColors
            bumpMap={yarnBumpTexture ?? undefined}
            bumpScale={renderMode === "stitches" ? 0.015 : 0.035}
            roughness={0.92}
            metalness={0.02}
            side={THREE.DoubleSide}
            emissive={isSelected ? selectionEmissive : "#000000"}
            emissiveIntensity={isSelected ? 0.08 : 0}
          />
        </mesh>
      )}

      {/* Lapisan simpul V-stitch 3D instanced (bayangan diproyeksikan oleh core mesh agar hemat GPU) */}
      {renderMode === "stitches" && stitchInstances.length > 0 && (
        <instancedMesh
          key={`${part.id}-${stitchInstances.length}`}
          ref={instancedRef}
          args={[sharedStitchGeometry, undefined, stitchInstances.length]}
          receiveShadow
        >
          <meshStandardMaterial
            color="#ffffff"
            bumpMap={yarnBumpTexture ?? undefined}
            bumpScale={0.032}
            roughness={0.9}
            metalness={0.02}
            emissive={isSelected ? selectionEmissive : "#000000"}
            emissiveIntensity={isSelected ? 0.12 : 0}
          />
        </instancedMesh>
      )}

      {/* Lapisan garis loop tersisa (exposed ridge) untuk stitch BLO (front loop) & FLO (back loop) */}
      {renderMode === "stitches" && exposedLoopInstances.length > 0 && (
        <instancedMesh
          key={`${part.id}-loops-${exposedLoopInstances.length}`}
          ref={exposedLoopRef}
          args={[sharedExposedLoopGeometry, undefined, exposedLoopInstances.length]}
          receiveShadow
        >
          <meshStandardMaterial
            color="#ffffff"
            bumpMap={yarnBumpTexture ?? undefined}
            bumpScale={0.028}
            roughness={0.88}
            metalness={0.02}
            emissive={isSelected ? selectionEmissive : "#000000"}
            emissiveIntensity={isSelected ? 0.1 : 0}
          />
        </instancedMesh>
      )}

      {/* Sepasang Mata Amigurumi (Safety Eyes) yang menempel otomatis mengikuti permukaan part */}
      {safetyEyePlacements.map((eye) => (
        <SafetyEyeMesh key={`${part.id}-eye-${eye.side}`} eye={eye} />
      ))}

      {/* Pin Penanda Rajutan (Stitch Marker) & garis titik awal round (BOR) */}
      {stitchMarkerOverlay && <StitchMarkerOverlay overlay={stitchMarkerOverlay} />}
    </group>
  );
}

/**
 * Penggaris tinggi 3D vertikal (architectural caliper) di sisi kanan model amigurumi:
 * - Batang vertikal utama membentang tepat dari `minY` hingga `maxY` model/rentang round.
 * - Garis bantu horizontal tipis di puncak & dasar mengarah ke sumbu tengah model.
 * - Garis skala (ticks) mayor & minor terkalibrasi terhadap satuan fisik asli (cm / mm / in).
 */
function HeightRuler3D({
  overlay,
  isDarkTheme,
}: {
  overlay: HeightRulerOverlayData;
  isDarkTheme: boolean;
}) {
  const spanY = Math.max(0.01, overlay.maxY - overlay.minY);
  const midY = (overlay.minY + overlay.maxY) / 2;
  const guideEndX = overlay.rulerX + 0.06;
  const guideLen = Math.max(0.05, guideEndX - overlay.guideStartX);
  const guideMidX = (overlay.guideStartX + guideEndX) / 2;
  const arrowHeight = Math.min(0.075, spanY * 0.22);

  const primaryColor = isDarkTheme ? "#d4d4d4" : "#404040";
  const accentColor = isDarkTheme ? "#f5f5f5" : "#262626";
  const guideColor = isDarkTheme ? "#a3a3a3" : "#737373";

  return (
    <group name="amigurumi-height-ruler">
      {/* Batang penggaris vertikal utama */}
      <mesh position={[overlay.rulerX, midY, overlay.rulerZ]}>
        <cylinderGeometry args={[0.011, 0.011, spanY, 10]} />
        <meshStandardMaterial color={primaryColor} roughness={0.35} metalness={0.15} />
      </mesh>

      {/* Ujung panah batas atas & batas bawah */}
      {arrowHeight >= 0.02 && (
        <>
          <mesh position={[overlay.rulerX, overlay.maxY - arrowHeight / 2, overlay.rulerZ]}>
            <coneGeometry args={[0.026, arrowHeight, 12]} />
            <meshStandardMaterial color={accentColor} roughness={0.3} metalness={0.15} />
          </mesh>
          <mesh
            position={[overlay.rulerX, overlay.minY + arrowHeight / 2, overlay.rulerZ]}
            rotation={[Math.PI, 0, 0]}
          >
            <coneGeometry args={[0.026, arrowHeight, 12]} />
            <meshStandardMaterial color={accentColor} roughness={0.3} metalness={0.15} />
          </mesh>
        </>
      )}

      {/* Garis bantu horizontal batas bawah & atas dari sumbu model menuju penggaris */}
      <mesh position={[guideMidX, overlay.minY, overlay.rulerZ]}>
        <boxGeometry args={[guideLen, 0.008, 0.008]} />
        <meshStandardMaterial color={guideColor} transparent opacity={0.78} roughness={0.4} />
      </mesh>
      <mesh position={[guideMidX, overlay.maxY, overlay.rulerZ]}>
        <boxGeometry args={[guideLen, 0.008, 0.008]} />
        <meshStandardMaterial color={guideColor} transparent opacity={0.78} roughness={0.4} />
      </mesh>

      {/* Garis skala (tick marks) terkalibrasi cm / in sepanjang batang penggaris */}
      {overlay.ticks.map((tick, idx) => {
        const tickWidth = tick.isMajor ? 0.09 : 0.048;
        const tickThickness = tick.isMajor ? 0.012 : 0.008;
        return (
          <mesh
            key={`ruler-tick-${idx}`}
            position={[overlay.rulerX + tickWidth / 2, tick.y, overlay.rulerZ]}
          >
            <boxGeometry args={[tickWidth, tickThickness, tickThickness]} />
            <meshStandardMaterial
              color={tick.isMajor ? accentColor : guideColor}
              roughness={0.35}
              metalness={0.1}
            />
          </mesh>
        );
      })}
    </group>
  );
}

/** Kontrol kamera Orbit (putar, pan, zoom) + reset kamera dari floating HUD. */
function CameraRig({ resetCameraSignal }: { resetCameraSignal: number }) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);

  useEffect(() => {
    if (resetCameraSignal > 0 && controlsRef.current) {
      controlsRef.current.reset();
    }
  }, [resetCameraSignal]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={1.1}
      maxDistance={15}
    />
  );
}

/**
 * Factory WebGLRenderer yang lebih tahan terhadap driver laptop/GPU terbatas:
 * mencoba konfigurasi standar (`powerPreference: "default"`, MSAA aktif), lalu fallback
 * ke non-MSAA dan `low-power` dengan `failIfMajorPerformanceCaveat: false`.
 */
function createResilientWebGLRenderer(defaultProps: { canvas: unknown }): THREE.WebGLRenderer {
  const canvas = defaultProps.canvas as HTMLCanvasElement;
  const attempts: THREE.WebGLRendererParameters[] = [
    {
      canvas,
      powerPreference: "default",
      antialias: true,
      alpha: true,
      failIfMajorPerformanceCaveat: false,
    },
    {
      canvas,
      powerPreference: "default",
      antialias: false,
      alpha: true,
      failIfMajorPerformanceCaveat: false,
    },
    {
      canvas,
      powerPreference: "low-power",
      antialias: false,
      alpha: false,
      failIfMajorPerformanceCaveat: false,
    },
  ];

  let lastError: unknown;
  for (const params of attempts) {
    try {
      return new THREE.WebGLRenderer(params);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("THREE.WebGLRenderer: Error creating WebGL context.");
}

/** Memantau event `webglcontextlost` & `webglcontextrestored` agar kanvas dapat pulih otomatis. */
function WebGLContextGuard({
  onContextLostChange,
}: {
  onContextLostChange: (lost: boolean) => void;
}) {
  const gl = useThree((state) => state.gl);

  useEffect(() => {
    const domElement = gl.domElement;
    if (!domElement) return;

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      onContextLostChange(true);
    };
    const handleContextRestored = () => {
      onContextLostChange(false);
    };

    domElement.addEventListener("webglcontextlost", handleContextLost, false);
    domElement.addEventListener("webglcontextrestored", handleContextRestored, false);
    return () => {
      domElement.removeEventListener("webglcontextlost", handleContextLost, false);
      domElement.removeEventListener("webglcontextrestored", handleContextRestored, false);
    };
  }, [gl, onContextLostChange]);

  return null;
}

export function ThreeAmigurumiCanvas({
  parts,
  activePartId,
  renderMode,
  theme = "light",
  maxVisibleRounds,
  rulerOverlay,
  resetCameraSignal,
  onSelectPart,
}: ThreeAmigurumiCanvasProps) {
  const isDarkTheme = theme === "dark";
  const [isContextLost, setIsContextLost] = useState(false);
  const sharedStitchGeometry = useMemo(() => createCrochetVStitchGeometry(), []);
  const sharedExposedLoopGeometry = useMemo(() => createExposedLoopRidgeGeometry(), []);
  const yarnBumpTexture = useMemo(() => getProceduralYarnBumpTexture(), []);

  useEffect(() => {
    return () => {
      sharedStitchGeometry.dispose();
      sharedExposedLoopGeometry.dispose();
    };
  }, [sharedStitchGeometry, sharedExposedLoopGeometry]);

  const renderableParts = parts.filter(
    (part) =>
      part.visible &&
      (part.geometry.status === "ready" || part.geometry.status === "partial") &&
      (part.geometry.lathePoints.length >= 2 ||
        part.geometry.shapeClassification === "chain" ||
        part.geometry.shapeClassification === "flat-sheet"),
  );

  // Kunci bake ulang ContactShadows hanya saat bentuk/posisi/round berubah (bukan 60 FPS terus-terusan)
  const shadowBakeKey = renderableParts
    .map(
      (part) =>
        `${part.id}:${part.geometry.rings.length}:${part.geometry.height}:${part.transform.position.join(",")}:${part.transform.rotation.join(",")}:${part.transform.scale.join(",")}`,
    )
    .concat(String(maxVisibleRounds ?? "all"))
    .join("|");

  return (
    <div className="relative h-full min-h-[460px] w-full overflow-hidden rounded-xl border border-neutral-200/80 bg-[radial-gradient(circle_at_50%_35%,#fafafa_0%,#e5e5e5_100%)] dark:border-neutral-800 dark:bg-[radial-gradient(circle_at_50%_35%,#262626_0%,#141415_100%)]">
      {isContextLost && (
        <div
          role="status"
          className="pointer-events-none absolute inset-x-3 bottom-14 z-20 flex justify-center"
        >
          <span className="rounded-lg border border-amber-300 bg-amber-50/95 px-3 py-1 text-[11px] font-medium text-amber-950 shadow-xs dark:border-amber-800/70 dark:bg-amber-950/80 dark:text-amber-200">
            WebGL GPU context temporarily paused — attempting automatic recovery...
          </span>
        </div>
      )}
      <Canvas
        shadows
        camera={{ position: [0, 1.35, 3.8], fov: 40 }}
        dpr={[1, 1.5]}
        gl={createResilientWebGLRenderer}
      >
        <WebGLContextGuard onContextLostChange={setIsContextLost} />
        {/* Pencahayaan studio 3-titik netral agar warna benang tampil akurat di mode terang maupun gelap */}
        <hemisphereLight
          args={[
            isDarkTheme ? "#f5f5f5" : "#ffffff",
            isDarkTheme ? "#404040" : "#d4d4d4",
            isDarkTheme ? 1.0 : 0.92,
          ]}
        />
        <directionalLight
          position={[4, 6.5, 5]}
          intensity={1.15}
          color="#ffffff"
          castShadow
          shadow-mapSize-width={512}
          shadow-mapSize-height={512}
        />
        <directionalLight position={[-4.5, 2.5, -4]} intensity={0.45} color="#f5f5f5" />
        <directionalLight position={[0, -3, 3]} intensity={0.25} color="#e5e5e5" />

        {renderableParts.map((part) => (
          <AmigurumiPartMesh
            key={part.id}
            part={part}
            isSelected={part.id === activePartId}
            renderMode={renderMode}
            isDarkTheme={isDarkTheme}
            maxVisibleRounds={maxVisibleRounds}
            sharedStitchGeometry={sharedStitchGeometry}
            sharedExposedLoopGeometry={sharedExposedLoopGeometry}
            yarnBumpTexture={yarnBumpTexture}
            onSelect={onSelectPart}
          />
        ))}

        {/* Penggaris tinggi 3D terkalibrasi (cm / mm / in) saat mode Ruler aktif */}
        {rulerOverlay && <HeightRuler3D overlay={rulerOverlay} isDarkTheme={isDarkTheme} />}

        {/* Bayangan kontak lembut di lantai studio — dibake 1x per perubahan bentuk agar hemat GPU */}
        <ContactShadows
          key={`${shadowBakeKey}:${theme}`}
          position={[0, -1.25, 0]}
          opacity={isDarkTheme ? 0.5 : 0.28}
          scale={7}
          blur={2.4}
          far={4}
          frames={1}
          resolution={256}
          color={isDarkTheme ? "#000000" : "#262626"}
        />
        <gridHelper
          key={`grid-${theme}`}
          args={[9, 18, isDarkTheme ? "#3f3f46" : "#c7c7cc", isDarkTheme ? "#27272a" : "#dedee2"]}
          position={[0, -1.26, 0]}
        />

        <CameraRig resetCameraSignal={resetCameraSignal} />
      </Canvas>
    </div>
  );
}
