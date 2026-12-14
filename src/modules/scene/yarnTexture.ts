/**
 * Generator tekstur serat benang prosedural (Canvas 2D -> THREE.CanvasTexture).
 * Terinspirasi dari pendekatan procedural yarn height-field:
 * menghasilkan bump map serat pilinan benang katun/chenille secara lokal tanpa file gambar eksternal.
 */
import * as THREE from "three";

let cachedYarnBumpTexture: THREE.CanvasTexture | null = null;

/**
 * Mengembalikan `THREE.CanvasTexture` yang dapat diulang (RepeatWrapping) untuk efek pilinan benang.
 * Hasilnya di-cache agar tidak membuat ulang canvas berulang kali saat render.
 */
export function getProceduralYarnBumpTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") {
    return null;
  }

  if (cachedYarnBumpTexture) {
    return cachedYarnBumpTexture;
  }

  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return null;
  }

  // Warna dasar abu-abu netral (ketinggian bump rata-rata)
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, size, size);

  // Gambar garis pilinan serat benang diagonal (twisted plies)
  for (let y = -size; y < size * 2; y += 10) {
    const gradient = ctx.createLinearGradient(0, y, 0, y + 10);
    gradient.addColorStop(0, "#4e4e4e");
    gradient.addColorStop(0.45, "#cfcfcf");
    gradient.addColorStop(0.55, "#dedede");
    gradient.addColorStop(1, "#4a4a4a");

    ctx.strokeStyle = gradient;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + size * 0.45);
    ctx.stroke();
  }

  // Tambahkan butiran micro-fuzz halus agar permukaan terasa seperti benang lembut (bukan plastik)
  const imageData = ctx.getImageData(0, 0, size, size);
  const data = imageData.data;
  let seed = 1337;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const noise = ((seed % 37) - 18) * 1.1;
    const val = Math.max(0, Math.min(255, data[i] + noise));
    data[i] = val;
    data[i + 1] = val;
    data[i + 2] = val;
  }
  ctx.putImageData(imageData, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  texture.needsUpdate = true;

  cachedYarnBumpTexture = texture;
  return texture;
}

