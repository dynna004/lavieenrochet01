/**
 * Membuat ID unik dengan awalan (prefix) agar mudah dikenali,
 * misalnya "proj_...", "part_...", atau "node_...".
 */
export function createId(prefix = "id"): string {
  // Gunakan API bawaan browser/Node modern jika tersedia (lebih aman dari tabrakan ID)
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }

  // Fallback jika lingkungan runtime tidak menyediakan crypto.randomUUID
  const randomPart = Math.random().toString(36).slice(2, 10);
  const timePart = Date.now().toString(36);
  return `${prefix}_${timePart}_${randomPart}`;
}
