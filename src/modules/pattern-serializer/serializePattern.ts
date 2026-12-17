/**
 * Serializer kanonis: mengubah PatternDocument (struktur data) -> teks notasi crochet standar.
 * Output bersifat deterministik sesuai aturan di docs/05-DATA-MODEL.md:
 * - "Round 1:", "Row 1:", "MR 6 SC", "INC x6", "(SC, INC) x6", "(12)".
 */
import type { PatternDocument, PatternNode, StitchKind, StitchLoop } from "../pattern-domain";

function formatStitchKind(kind: StitchKind): string {
  return kind === "SL_ST" ? "SL ST" : kind;
}

/** Membentuk awalan modifier loop kanonis ("BLO " / "FLO ") untuk blok tusukan/INC/DEC. */
function formatLoopPrefix(loop?: StitchLoop): string {
  return loop ? `${loop} ` : "";
}

/** Membentuk akhiran tag warna kanonis " [#rrggbb]" untuk blok yang punya warna khusus. */
function formatColorSuffix(color?: string): string {
  return color ? ` [${color.toLowerCase()}]` : "";
}

/**
 * Mengecek apakah isi blok repeat berupa 1 instruksi sederhana (misal INC tunggal tanpa warna khusus)
 * sehingga bisa ditulis ringkas "INC x6" alih-alih "(INC) x6".
 */
function isSimpleSingleRepeatTarget(node: PatternNode): boolean {
  if (node.type === "increase" || node.type === "decrease") {
    return node.count === 1 && node.stitch === "SC" && !node.color;
  }

  if (node.type === "stitch") {
    return node.count === 1 && !node.color;
  }

  if (node.type === "chain") {
    return node.count === 1;
  }

  return false;
}

function serializeInlineNode(node: PatternNode): string {
  switch (node.type) {
    case "magicRing":
      return "MR";
    case "stitch": {
      const label = formatStitchKind(node.kind);
      const loopPrefix = formatLoopPrefix(node.loop);
      const base =
        node.count === 1 ? `${loopPrefix}${label}` : `${node.count} ${loopPrefix}${label}`;
      return `${base}${formatColorSuffix(node.color)}`;
    }
    case "increase": {
      const suffix = node.stitch === "SC" ? "INC" : `${formatStitchKind(node.stitch)} INC`;
      const loopPrefix = formatLoopPrefix(node.loop);
      const base =
        node.count === 1 ? `${loopPrefix}${suffix}` : `${node.count} ${loopPrefix}${suffix}`;
      return `${base}${formatColorSuffix(node.color)}`;
    }
    case "decrease": {
      const suffix = node.stitch === "SC" ? "DEC" : `${formatStitchKind(node.stitch)} DEC`;
      const loopPrefix = formatLoopPrefix(node.loop);
      const base =
        node.count === 1 ? `${loopPrefix}${suffix}` : `${node.count} ${loopPrefix}${suffix}`;
      return `${base}${formatColorSuffix(node.color)}`;
    }
    case "chain":
      return node.count === 1 ? "CH" : `${node.count} CH`;
    case "repeat": {
      const repeatColor = formatColorSuffix(node.color);
      if (node.loop) {
        return `${node.loop} (${serializeSequence(node.children)}) x${node.times}${repeatColor}`;
      }
      if (node.children.length === 1 && isSimpleSingleRepeatTarget(node.children[0])) {
        return `${serializeInlineNode(node.children[0])} x${node.times}${repeatColor}`;
      }
      return `(${serializeSequence(node.children)}) x${node.times}${repeatColor}`;
    }
    case "join":
      return `JOIN ${node.method}`;
    case "note":
      return `# ${node.text}`;
    case "round":
    case "row":
      return serializeTopLevelNode(node);
  }
}

/**
 * Menggabungkan urutan instruksi di dalam satu baris/grup.
 * Setelah Magic Ring ("MR") pemisahnya spasi ("MR 6 SC"), selain itu koma (", ").
 */
function serializeSequence(nodes: PatternNode[]): string {
  if (nodes.length === 0) {
    return "";
  }

  let output = "";
  for (let i = 0; i < nodes.length; i += 1) {
    const current = nodes[i];
    const rendered = serializeInlineNode(current);
    if (i === 0) {
      output = rendered;
      continue;
    }

    const previous = nodes[i - 1];
    const separator = previous.type === "magicRing" ? " " : ", ";
    output += `${separator}${rendered}`;
  }

  return output;
}

function serializeTopLevelNode(node: PatternNode): string {
  if (node.type === "round" || node.type === "row") {
    const loopTag = node.loop ? ` [${node.loop}]` : "";
    const colorTag = node.color ? ` [${node.color.toLowerCase()}]` : "";
    const prefix =
      node.type === "round"
        ? `Round ${node.number}${loopTag}${colorTag}:`
        : `Row ${node.number}${loopTag}${colorTag}:`;
    const body = serializeSequence(node.children);
    const countSuffix = node.declaredCount !== undefined ? ` (${node.declaredCount})` : "";

    if (!body) {
      return `${prefix}${countSuffix}`;
    }

    return `${prefix} ${body}${countSuffix}`;
  }

  if (node.type === "note") {
    return `# ${node.text}`;
  }

  return serializeInlineNode(node);
}

/** Titik masuk utama: mengubah seluruh PatternDocument menjadi teks multi-baris. */
export function serializePattern(document: PatternDocument): string {
  return document.instructions.map(serializeTopLevelNode).join("\n");
}
