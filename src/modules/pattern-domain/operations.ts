/**
 * Operasi murni (pure & immutable) untuk memanipulasi PatternDocument.
 * Semua fungsi di sini mengembalikan salinan dokumen baru tanpa mengubah objek lama,
 * sehingga aman dipakai dengan state React dan mudah diuji dengan unit test.
 */
import { createId } from "../../shared";
import type { PatternDocument, PatternNode } from "./types";

/** Daftar preset blok yang tersedia di palet Puzzle Editor. */
export type InlineBlockPreset =
  "magicRing" | "SC" | "HDC" | "DC" | "SL_ST" | "CH" | "INC" | "DEC" | "repeat";

export function createInlineBlock(preset: InlineBlockPreset): PatternNode {
  switch (preset) {
    case "magicRing":
      return { id: createId("node"), type: "magicRing" };
    case "SC":
    case "HDC":
    case "DC":
    case "SL_ST":
      return { id: createId("node"), type: "stitch", kind: preset, count: 1 };
    case "CH":
      return { id: createId("node"), type: "chain", count: 1 };
    case "INC":
      return { id: createId("node"), type: "increase", stitch: "SC", count: 1 };
    case "DEC":
      return { id: createId("node"), type: "decrease", stitch: "SC", count: 1 };
    case "repeat":
      return {
        id: createId("node"),
        type: "repeat",
        times: 6,
        children: [
          { id: createId("node"), type: "stitch", kind: "SC", count: 1 },
          { id: createId("node"), type: "increase", stitch: "SC", count: 1 },
        ],
      };
  }
}

/**
 * Menomori ulang seluruh `Round` secara berurutan (`1, 2, 3, ...`) dan seluruh `Row`
 * secara berurutan (`1, 2, 3, ...`) mengikuti urutan aktualnya di dalam `instructions`.
 */
function renumberTopLevelContainers(instructions: PatternNode[]): PatternNode[] {
  let roundCounter = 0;
  let rowCounter = 0;
  let changed = false;

  const next = instructions.map((node) => {
    if (node.type === "round") {
      roundCounter += 1;
      if (node.number !== roundCounter) {
        changed = true;
        return { ...node, number: roundCounter };
      }
      return node;
    }
    if (node.type === "row") {
      rowCounter += 1;
      if (node.number !== rowCounter) {
        changed = true;
        return { ...node, number: rowCounter };
      }
      return node;
    }
    return node;
  });

  return changed ? next : instructions;
}

/** Menomori ulang urutan seluruh Round dan Row di dalam dokumen secara berurutan dari 1. */
export function renumberDocumentContainers(document: PatternDocument): PatternDocument {
  const renumbered = renumberTopLevelContainers(document.instructions);
  if (renumbered === document.instructions) {
    return document;
  }
  return {
    ...document,
    instructions: renumbered,
  };
}

/**
 * Menambahkan Round atau Row baru di bagian bawah dokumen dengan nomor urut otomatis.
 */
export function addRoundOrRow(
  document: PatternDocument,
  containerType: "round" | "row",
): { document: PatternDocument; createdId: string } {
  const existingCount = document.instructions.filter((node) => node.type === containerType).length;

  const createdNode: PatternNode = {
    id: createId("node"),
    type: containerType,
    number: existingCount + 1,
    children: [],
  };

  return {
    document: {
      ...document,
      instructions: renumberTopLevelContainers([...document.instructions, createdNode]),
    },
    createdId: createdNode.id,
  };
}

/** Menyalin pohon PatternNode dengan ID baru agar hasil duplikasi Round/Row independen. */
function cloneChildrenWithFreshIds(nodes: PatternNode[]): PatternNode[] {
  return nodes.map((node) => {
    const freshId = createId("node");
    if (node.type === "round" || node.type === "row" || node.type === "repeat") {
      return {
        ...node,
        id: freshId,
        children: cloneChildrenWithFreshIds(node.children),
      };
    }
    return {
      ...node,
      id: freshId,
    };
  });
}

/**
 * Menduplikasi 1 Round atau Row (beserta seluruh isi blok, declaredCount, dan warnanya)
 * tepat di bawah aslinya, lalu menomori ulang urutan Round/Row otomatis (hasil duplikat
 * menjadi `x + 1`, dan yang sebelumnya `x + 1` bergeser menjadi `x + 2`, dst.).
 */
export function duplicateRoundOrRow(
  document: PatternDocument,
  nodeId: string,
): { document: PatternDocument; createdId: string } | null {
  const index = document.instructions.findIndex((node) => node.id === nodeId);
  if (index === -1) {
    return null;
  }

  const source = document.instructions[index];
  if (source.type !== "round" && source.type !== "row") {
    return null;
  }

  const createdNode: PatternNode = {
    ...source,
    id: createId("node"),
    number: source.number + 1,
    children: cloneChildrenWithFreshIds(source.children),
  };

  const nextInstructions = [...document.instructions];
  nextInstructions.splice(index + 1, 0, createdNode);

  return {
    document: {
      ...document,
      instructions: renumberTopLevelContainers(nextInstructions),
    },
    createdId: createdNode.id,
  };
}

/**
 * Helper rekursif: menelusuri pohon PatternNode (termasuk children di dalam round/row/repeat)
 * dan menerapkan fungsi `transform` secara immutable.
 */
function mapNodesRecursive(
  nodes: PatternNode[],
  transform: (node: PatternNode) => PatternNode,
): PatternNode[] {
  return nodes.map((node) => {
    const transformed = transform(node);
    if (
      transformed.type === "round" ||
      transformed.type === "row" ||
      transformed.type === "repeat"
    ) {
      return {
        ...transformed,
        children: mapNodesRecursive(transformed.children, transform),
      };
    }
    return transformed;
  });
}

function filterNodesRecursive(nodes: PatternNode[], targetId: string): PatternNode[] {
  return nodes
    .filter((node) => node.id !== targetId)
    .map((node) => {
      if (node.type === "round" || node.type === "row" || node.type === "repeat") {
        return {
          ...node,
          children: filterNodesRecursive(node.children, targetId),
        };
      }
      return node;
    });
}

export function addChildToContainer(
  document: PatternDocument,
  containerId: string,
  child: PatternNode,
): PatternDocument {
  return {
    ...document,
    instructions: mapNodesRecursive(document.instructions, (node) => {
      if (
        node.id === containerId &&
        (node.type === "round" || node.type === "row" || node.type === "repeat")
      ) {
        return {
          ...node,
          children: [...node.children, child],
        };
      }
      return node;
    }),
  };
}

export function updateNodeById(
  document: PatternDocument,
  nodeId: string,
  updater: (node: PatternNode) => PatternNode,
): PatternDocument {
  return {
    ...document,
    instructions: mapNodesRecursive(document.instructions, (node) =>
      node.id === nodeId ? updater(node) : node,
    ),
  };
}

export function removeNodeById(document: PatternDocument, nodeId: string): PatternDocument {
  const removesTopLevelContainer = document.instructions.some(
    (node) => node.id === nodeId && (node.type === "round" || node.type === "row"),
  );
  const filtered = filterNodesRecursive(document.instructions, nodeId);

  return {
    ...document,
    instructions: removesTopLevelContainer ? renumberTopLevelContainers(filtered) : filtered,
  };
}

function reorderListByIds(nodes: PatternNode[], activeId: string, overId: string): PatternNode[] {
  if (activeId === overId) {
    return nodes;
  }

  const fromIndex = nodes.findIndex((item) => item.id === activeId);
  const toIndex = nodes.findIndex((item) => item.id === overId);
  if (fromIndex === -1 || toIndex === -1) {
    return nodes;
  }

  const next = [...nodes];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function reorderTopLevelNodes(
  document: PatternDocument,
  activeId: string,
  overId: string,
): PatternDocument {
  const reordered = reorderListByIds(document.instructions, activeId, overId);
  if (reordered === document.instructions) {
    return document;
  }

  return {
    ...document,
    instructions: renumberTopLevelContainers(reordered),
  };
}

/**
 * Memindahkan 1 Round atau Row ke posisi urutan target (1-based di antara tipe yang sama)
 * ketika pengguna mengganti angka urutan langsung pada kartu Puzzle, lalu menomori ulang
 * seluruh Round/Row secara berurutan (`1, 2, 3, ...`).
 */
export function moveContainerToPosition(
  document: PatternDocument,
  nodeId: string,
  targetPosition: number,
): PatternDocument {
  const currentIndex = document.instructions.findIndex((item) => item.id === nodeId);
  if (currentIndex === -1) {
    return document;
  }

  const targetNode = document.instructions[currentIndex];
  if (targetNode.type !== "round" && targetNode.type !== "row") {
    return document;
  }

  const containerType = targetNode.type;
  const totalSameType = document.instructions.filter((item) => item.type === containerType).length;
  if (totalSameType <= 1) {
    return renumberDocumentContainers(document);
  }

  const clampedSlot = Math.max(1, Math.min(Math.trunc(targetPosition), totalSameType)) - 1;

  const remaining = [...document.instructions];
  const [moved] = remaining.splice(currentIndex, 1);

  const remainingSameTypeIndices: number[] = [];
  for (let i = 0; i < remaining.length; i += 1) {
    if (remaining[i].type === containerType) {
      remainingSameTypeIndices.push(i);
    }
  }

  const insertAt =
    clampedSlot < remainingSameTypeIndices.length
      ? remainingSameTypeIndices[clampedSlot]
      : remainingSameTypeIndices.length > 0
        ? remainingSameTypeIndices[remainingSameTypeIndices.length - 1] + 1
        : remaining.length;

  remaining.splice(insertAt, 0, moved);
  const renumbered = renumberTopLevelContainers(remaining);

  return {
    ...document,
    instructions: renumbered,
  };
}

export function reorderContainerChildren(
  document: PatternDocument,
  containerId: string,
  activeId: string,
  overId: string,
): PatternDocument {
  return {
    ...document,
    instructions: mapNodesRecursive(document.instructions, (node) => {
      if (
        node.id === containerId &&
        (node.type === "round" || node.type === "row" || node.type === "repeat")
      ) {
        return {
          ...node,
          children: reorderListByIds(node.children, activeId, overId),
        };
      }
      return node;
    }),
  };
}

export function moveNodeByDirection(
  document: PatternDocument,
  containerId: string | null,
  nodeId: string,
  direction: "up" | "down",
): PatternDocument {
  const moveInList = (nodes: PatternNode[]): PatternNode[] => {
    const index = nodes.findIndex((item) => item.id === nodeId);
    if (index === -1) return nodes;
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= nodes.length) return nodes;
    const next = [...nodes];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    return next;
  };

  if (containerId === null) {
    const moved = moveInList(document.instructions);
    if (moved === document.instructions) {
      return document;
    }
    return {
      ...document,
      instructions: renumberTopLevelContainers(moved),
    };
  }

  return {
    ...document,
    instructions: mapNodesRecursive(document.instructions, (node) => {
      if (
        node.id === containerId &&
        (node.type === "round" || node.type === "row" || node.type === "repeat")
      ) {
        return {
          ...node,
          children: moveInList(node.children),
        };
      }
      return node;
    }),
  };
}

/**
 * Menghapus field `id` secara rekursif agar dua dokumen bisa dibandingkan makna/strukturnya
 * saja (karena setiap kali teks di-parse ulang, ID node baru akan dibuat).
 */
function stripNodeIds(node: PatternNode): unknown {
  switch (node.type) {
    case "round":
    case "row":
      return {
        type: node.type,
        number: node.number,
        declaredCount: node.declaredCount ?? null,
        color: node.color?.toLowerCase() ?? null,
        loop: node.loop ?? null,
        children: node.children.map(stripNodeIds),
      };
    case "magicRing":
      return { type: "magicRing" };
    case "stitch":
      return {
        type: "stitch",
        kind: node.kind,
        count: node.count,
        color: node.color?.toLowerCase() ?? null,
        loop: node.loop ?? null,
      };
    case "increase":
      return {
        type: "increase",
        stitch: node.stitch,
        count: node.count,
        color: node.color?.toLowerCase() ?? null,
        loop: node.loop ?? null,
      };
    case "decrease":
      return {
        type: "decrease",
        stitch: node.stitch,
        count: node.count,
        color: node.color?.toLowerCase() ?? null,
        loop: node.loop ?? null,
      };
    case "chain":
      return { type: "chain", count: node.count };
    case "repeat":
      return {
        type: "repeat",
        times: node.times,
        color: node.color?.toLowerCase() ?? null,
        loop: node.loop ?? null,
        children: node.children.map(stripNodeIds),
      };
    case "join":
      return { type: "join", method: node.method };
    case "note":
      return { type: "note", text: node.text };
  }
}

/**
 * Membandingkan apakah dua PatternDocument setara secara semantik.
 * Dipakai untuk pengujian round-trip (T-06) dan mencegah update loop di Sync Controller.
 */
export function arePatternDocumentsSemanticallyEqual(
  a: PatternDocument,
  b: PatternDocument,
): boolean {
  return (
    JSON.stringify(a.instructions.map(stripNodeIds)) ===
    JSON.stringify(b.instructions.map(stripNodeIds))
  );
}
