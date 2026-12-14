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
import { Canvas } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, type ComponentRef } from "react";
import * as THREE from "three";
import {
  generateStitchInstances,
  sliceLathePointsByRounds,
  type ScenePartRenderItem,
} from "../geometry";
import { getProceduralYarnBumpTexture } from "./yarnTexture";

export type RenderStyleMode = "stitches" | "smooth";

interface ThreeAmigurumiCanvasProps {
  parts: ScenePartRenderItem[];
  activePartId: string | null;
  renderMode: RenderStyleMode;
  maxVisibleRounds?: number;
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
  // Kaki kiri "V"
  const leftLeg = new THREE.CapsuleGeometry(0.044, 0.095, 4, 8);
  leftLeg.rotateZ(-0.34);
  leftLeg.translate(-0.036, -0.008, 0.01);

  // Kaki kanan "V"
  const rightLeg = new THREE.CapsuleGeometry(0.044, 0.095, 4, 8);
  rightLeg.rotateZ(0.34);
  rightLeg.translate(0.036, -0.008, 0.01);

  // Lengkung atas (top crown loop) yang mengikat antar-round
  const topLoop = new THREE.CapsuleGeometry(0.034, 0.088, 4, 8);
  topLoop.rotateZ(Math.PI / 2);
  topLoop.translate(0, 0.068, -0.006);

  const merged = mergeSimpleGeometries([leftLeg, rightLeg, topLoop]);
  leftLeg.dispose();
  rightLeg.dispose();
  topLoop.dispose();
  return merged;
}

interface AmigurumiPartMeshProps {
  part: ScenePartRenderItem;
  isSelected: boolean;
  renderMode: RenderStyleMode;
  maxVisibleRounds?: number;
  sharedStitchGeometry: THREE.BufferGeometry;
  yarnBumpTexture: THREE.CanvasTexture | null;
  onSelect?: (partId: string) => void;
}

/**
 * Merender satu bagian amigurumi dalam mode "stitches" (V-stitch instanced + stuffing core)
 * atau mode "smooth" (LatheGeometry halus bertekstur serat benang).
 */
function AmigurumiPartMesh({
  part,
  isSelected,
  renderMode,
  maxVisibleRounds,
  sharedStitchGeometry,
  yarnBumpTexture,
  onSelect,
}: AmigurumiPartMeshProps) {
  const instancedRef = useRef<THREE.InstancedMesh>(null);

  const slicedPoints = useMemo(
    () => sliceLathePointsByRounds(part.geometry, maxVisibleRounds),
    [part.geometry, maxVisibleRounds],
  );

  // Geometri Smooth / Inner Core (pada mode stitches, radius diperkecil 0.90 agar jadi isian empuk)
  const latheGeometry = useMemo(() => {
    const radiusScale = renderMode === "stitches" ? 0.9 : 1.0;
    const vectors = slicedPoints.map(([r, y]) => new THREE.Vector2(r * radiusScale, y));
    const lathe = new THREE.LatheGeometry(vectors, part.geometry.radialSegments);
    lathe.computeVertexNormals();
    return lathe;
  }, [slicedPoints, part.geometry.radialSegments, renderMode]);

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

  // Isi matriks posisi/rotasi/skala & warna bergantian tipis per round ke InstancedMesh
  useLayoutEffect(() => {
    const mesh = instancedRef.current;
    if (!mesh || stitchInstances.length === 0) {
      return;
    }

    const dummy = new THREE.Object3D();
    const baseColor = new THREE.Color(part.color);
    const altColor = baseColor.clone().offsetHSL(0, 0.02, -0.045);

    for (let i = 0; i < stitchInstances.length; i += 1) {
      const inst = stitchInstances[i];
      dummy.position.set(inst.position[0], inst.position[1], inst.position[2]);
      dummy.rotation.set(0, 0, 0);
      dummy.rotateY(inst.rotationY);
      dummy.rotateX(inst.tiltX);
      dummy.scale.set(inst.scale[0], inst.scale[1], inst.scale[2]);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, inst.roundIndex % 2 === 0 ? baseColor : altColor);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }, [stitchInstances, part.color]);

  // Warna inti isian dibuat sedikit lebih gelap agar celah antar-stitch memiliki kedalaman alami (AO)
  const innerCoreColor = useMemo(() => {
    const c = new THREE.Color(part.color);
    return `#${c.offsetHSL(0, 0.03, -0.14).getHexString()}`;
  }, [part.color]);

  const handleClick = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (onSelect && part.id !== "continuous") {
      onSelect(part.id);
    }
  };

  return (
    <group
      position={part.transform.position}
      rotation={part.transform.rotation}
      scale={part.transform.scale}
      onClick={handleClick}
    >
      {/* Core empuk (pada mode stitches) atau mesh utama (pada mode smooth) */}
      {slicedPoints.length >= 2 && (
        <mesh geometry={latheGeometry} castShadow receiveShadow>
          <meshStandardMaterial
            color={renderMode === "stitches" ? innerCoreColor : part.color}
            bumpMap={yarnBumpTexture ?? undefined}
            bumpScale={renderMode === "stitches" ? 0.015 : 0.035}
            roughness={0.92}
            metalness={0.02}
            side={THREE.DoubleSide}
            emissive={isSelected ? "#92400e" : "#000000"}
            emissiveIntensity={isSelected ? 0.1 : 0}
          />
        </mesh>
      )}

      {/* Lapisan simpul V-stitch 3D instanced untuk tampilan rajutan realistis */}
      {renderMode === "stitches" && stitchInstances.length > 0 && (
        <instancedMesh
          key={`${part.id}-${stitchInstances.length}`}
          ref={instancedRef}
          args={[sharedStitchGeometry, undefined, stitchInstances.length]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color="#ffffff"
            bumpMap={yarnBumpTexture ?? undefined}
            bumpScale={0.032}
            roughness={0.9}
            metalness={0.02}
            emissive={isSelected ? "#92400e" : "#000000"}
            emissiveIntensity={isSelected ? 0.12 : 0}
          />
        </instancedMesh>
      )}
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

export function ThreeAmigurumiCanvas({
  parts,
  activePartId,
  renderMode,
  maxVisibleRounds,
  resetCameraSignal,
  onSelectPart,
}: ThreeAmigurumiCanvasProps) {
  const sharedStitchGeometry = useMemo(() => createCrochetVStitchGeometry(), []);
  const yarnBumpTexture = useMemo(() => getProceduralYarnBumpTexture(), []);

  useEffect(() => {
    return () => {
      sharedStitchGeometry.dispose();
    };
  }, [sharedStitchGeometry]);

  const renderableParts = parts.filter(
    (part) =>
      part.visible &&
      (part.geometry.status === "ready" || part.geometry.status === "partial") &&
      part.geometry.lathePoints.length >= 2,
  );

  return (
    <div className="h-full min-h-[460px] w-full overflow-hidden rounded-xl border border-stone-200/80 bg-[radial-gradient(circle_at_50%_35%,#fbf8f3_0%,#ede5da_100%)]">
      <Canvas shadows camera={{ position: [0, 1.35, 3.8], fov: 40 }} dpr={[1, 2]}>
        {/* Pencahayaan studio 3-titik hangat agar setiap simpul V-stitch menonjol lembut */}
        <hemisphereLight args={["#fffaf0", "#d6ccc2", 0.9]} />
        <directionalLight
          position={[4, 6.5, 5]}
          intensity={1.15}
          color="#fff7ed"
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
        />
        <directionalLight position={[-4.5, 2.5, -4]} intensity={0.45} color="#e0f2fe" />
        <directionalLight position={[0, -3, 3]} intensity={0.25} color="#fde68a" />

        {renderableParts.map((part) => (
          <AmigurumiPartMesh
            key={part.id}
            part={part}
            isSelected={part.id === activePartId}
            renderMode={renderMode}
            maxVisibleRounds={maxVisibleRounds}
            sharedStitchGeometry={sharedStitchGeometry}
            yarnBumpTexture={yarnBumpTexture}
            onSelect={onSelectPart}
          />
        ))}

        {/* Bayangan kontak lembut di lantai studio */}
        <ContactShadows
          position={[0, -1.25, 0]}
          opacity={0.35}
          scale={7}
          blur={2.4}
          far={4}
          color="#574a3e"
        />
        <gridHelper args={[9, 18, "#d6cfc7", "#e6dfd7"]} position={[0, -1.26, 0]} />

        <CameraRig resetCameraSignal={resetCameraSignal} />
      </Canvas>
    </div>
  );
}
