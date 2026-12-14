/**
 * Canvas WebGL Three.js (React Three Fiber + Drei) untuk menampilkan aproksimasi amigurumi 3D.
 * File ini dimuat secara lazy (code-split) oleh `ScenePreviewPanel` agar ukuran bundle awal tetap ringan.
 */
import { OrbitControls } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type ComponentRef } from "react";
import * as THREE from "three";
import type { ScenePartRenderItem } from "../geometry";

interface ThreeAmigurumiCanvasProps {
  parts: ScenePartRenderItem[];
  activePartId: string | null;
  resetCameraSignal: number;
  onSelectPart?: (partId: string) => void;
}

interface AmigurumiPartMeshProps {
  part: ScenePartRenderItem;
  isSelected: boolean;
  onSelect?: (partId: string) => void;
}

/**
 * Merender satu bagian amigurumi memakai `THREE.LatheGeometry` dari profil titik 2D [radius, y].
 * Geometri dibuang (dispose) saat komponen unmount atau berubah untuk mencegah kebocoran memori GPU.
 */
function AmigurumiPartMesh({ part, isSelected, onSelect }: AmigurumiPartMeshProps) {
  const geometry = useMemo(() => {
    const vectors = part.geometry.lathePoints.map(([r, y]) => new THREE.Vector2(r, y));
    const lathe = new THREE.LatheGeometry(vectors, part.geometry.radialSegments);
    lathe.computeVertexNormals();
    return lathe;
  }, [part.geometry.lathePoints, part.geometry.radialSegments]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return (
    <mesh
      geometry={geometry}
      position={part.transform.position}
      rotation={part.transform.rotation}
      scale={part.transform.scale}
      onClick={(event) => {
        event.stopPropagation();
        if (onSelect && part.id !== "continuous") {
          onSelect(part.id);
        }
      }}
    >
      {/* Material matte (roughness tinggi) agar memberi kesan permukaan benang lembut */}
      <meshStandardMaterial
        color={part.color}
        roughness={0.86}
        metalness={0.04}
        side={THREE.DoubleSide}
        emissive={isSelected ? "#92400e" : "#000000"}
        emissiveIntensity={isSelected ? 0.14 : 0}
      />
    </mesh>
  );
}

/** Kontrol kamera Orbit (putar, zoom) + dukungan tombol Reset Camera dari UI luar Canvas. */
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
      minDistance={1.2}
      maxDistance={14}
    />
  );
}

export function ThreeAmigurumiCanvas({
  parts,
  activePartId,
  resetCameraSignal,
  onSelectPart,
}: ThreeAmigurumiCanvasProps) {
  const renderableParts = parts.filter(
    (part) =>
      part.visible &&
      (part.geometry.status === "ready" || part.geometry.status === "partial") &&
      part.geometry.lathePoints.length >= 2,
  );

  return (
    <div className="h-[420px] w-full overflow-hidden rounded-xl border border-stone-200 bg-[#f5f1eb] lg:h-[520px]">
      <Canvas camera={{ position: [0, 1.3, 4.2], fov: 42 }} dpr={[1, 2]}>
        <color attach="background" args={["#f5f1eb"]} />

        {/* Pencahayaan studio hangat agar lengkungan round amigurumi terbaca jelas */}
        <ambientLight intensity={0.75} />
        <directionalLight position={[4, 6, 5]} intensity={0.95} color="#fff7ed" />
        <directionalLight position={[-4, -2, -3]} intensity={0.35} color="#e0f2fe" />

        {/* Grid lantai halus sebagai referensi skala & posisi perakitan part */}
        <gridHelper args={[8, 16, "#d6d3d1", "#e7e5e4"]} position={[0, -1.2, 0]} />

        {renderableParts.map((part) => (
          <AmigurumiPartMesh
            key={part.id}
            part={part}
            isSelected={part.id === activePartId}
            onSelect={onSelectPart}
          />
        ))}

        <CameraRig resetCameraSignal={resetCameraSignal} />
      </Canvas>
    </div>
  );
}
