/**
 * Mesin validasi dan perhitungan stitch (TypeScript Pattern Engine — Phase 4).
 *
 * Aturan dasar perhitungan stitch sesuai docs/05-DATA-MODEL.md:
 * - Stitch normal (SC, HDC, DC): mengonsumsi 1 stitch sebelumnya, menghasilkan 1 stitch.
 *   (Khusus di dalam round yang diawali MR, konsumsi = 0 karena dikerjakan ke dalam cincin.)
 * - Increase (INC): mengonsumsi 1 stitch sebelumnya, menghasilkan 2 stitch.
 * - Decrease (DEC): mengonsumsi 2 stitch sebelumnya, menghasilkan 1 stitch.
 * - Chain (CH): bersifat struktural secara default (0 konsumsi, 0 produksi) + warning konteks.
 * - Slip Stitch (SL ST): default untuk penyambungan/penutupan (0 konsumsi, 0 produksi) + warning
 *   jika dipakai lebih dari 1x atau di tengah instruksi kerja.
 *
 * Catatan penting: hasil lulus validasi berarti hitungan & struktur yang didukung konsisten,
 * bukan jaminan bentuk fisik rajutan selalu sempurna (tension, ukuran benang, hook berpengaruh).
 */
import type { PatternDiagnostic, PatternDocument, PatternNode } from "../pattern-domain";
import { MAX_REPEAT_NESTING, MAX_REPEAT_TIMES, MAX_STITCH_COUNT } from "../pattern-parser";
import type { PatternValidationResult, RoundValidationMetrics } from "./types";

interface SequenceEvalResult {
  consumed: number;
  produced: number;
  hasMagicRing: boolean;
  hasChain: boolean;
  hasSlipStitch: boolean;
  hasWorkingStitch: boolean;
  hasLoopModifier: boolean;
}

interface EvalContext {
  containerType: "round" | "row";
  line: number;
  startsWithMagicRing: boolean;
  diagnostics: PatternDiagnostic[];
}

function evaluateSequence(
  nodes: PatternNode[],
  ctx: EvalContext,
  depth: number,
  isTopLevelOfContainer: boolean,
): SequenceEvalResult {
  let consumed = 0;
  let produced = 0;
  let hasMagicRing = false;
  let hasChain = false;
  let hasSlipStitch = false;
  let hasWorkingStitch = false;
  let hasLoopModifier = false;

  if (depth > MAX_REPEAT_NESTING) {
    ctx.diagnostics.push({
      code: "MAX_NESTING_EXCEEDED",
      severity: "error",
      message: `Repeat nesting depth exceeds maximum allowed (${MAX_REPEAT_NESTING}).`,
      line: ctx.line,
    });
    return {
      consumed,
      produced,
      hasMagicRing,
      hasChain,
      hasSlipStitch,
      hasWorkingStitch,
      hasLoopModifier,
    };
  }

  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    const isLastInContainer = isTopLevelOfContainer && i === nodes.length - 1;

    switch (node.type) {
      case "magicRing": {
        hasMagicRing = true;
        if (i > 0 || !isTopLevelOfContainer) {
          ctx.diagnostics.push({
            code: "MR_NOT_AT_START",
            severity: "warning",
            message: "Magic ring (MR) normally appears at the beginning of a round.",
            line: ctx.line,
            nodeId: node.id,
          });
        }
        break;
      }

      case "stitch": {
        if (!Number.isInteger(node.count) || node.count <= 0 || node.count > MAX_STITCH_COUNT) {
          ctx.diagnostics.push({
            code: "INVALID_PARAMETER",
            severity: "error",
            message: `Stitch count must be an integer between 1 and ${MAX_STITCH_COUNT}.`,
            line: ctx.line,
            nodeId: node.id,
          });
          break;
        }

        if (node.loop) {
          hasLoopModifier = true;
        }

        if (node.kind === "SL_ST") {
          hasSlipStitch = true;
          // Aturan dasar: SL ST default dipakai untuk penyambungan/penutupan dan tidak menambah total stitch.
          // Jika dipakai >1x atau muncul di tengah round (bukan di akhir), berikan peringatan.
          if (node.count > 1 || !isLastInContainer) {
            ctx.diagnostics.push({
              code: "SL_ST_SPECIAL_CONTEXT",
              severity: "warning",
              message:
                "SL ST is treated as a join/closing stitch by default and is not counted toward the stitch total. Verify manually if used as a working stitch.",
              line: ctx.line,
              nodeId: node.id,
            });
          }
          break;
        }

        hasWorkingStitch = true;
        // Jika bekerja langsung ke dalam Magic Ring, tidak mengonsumsi stitch dari putaran sebelumnya
        consumed += ctx.startsWithMagicRing ? 0 : node.count;
        produced += node.count;
        break;
      }

      case "increase": {
        if (!Number.isInteger(node.count) || node.count <= 0 || node.count > MAX_STITCH_COUNT) {
          ctx.diagnostics.push({
            code: "INVALID_PARAMETER",
            severity: "error",
            message: `Increase count must be an integer between 1 and ${MAX_STITCH_COUNT}.`,
            line: ctx.line,
            nodeId: node.id,
          });
          break;
        }

        if (node.loop) {
          hasLoopModifier = true;
        }

        hasWorkingStitch = true;
        consumed += ctx.startsWithMagicRing ? 0 : node.count;
        produced += node.count * 2;
        break;
      }

      case "decrease": {
        if (!Number.isInteger(node.count) || node.count <= 0 || node.count > MAX_STITCH_COUNT) {
          ctx.diagnostics.push({
            code: "INVALID_PARAMETER",
            severity: "error",
            message: `Decrease count must be an integer between 1 and ${MAX_STITCH_COUNT}.`,
            line: ctx.line,
            nodeId: node.id,
          });
          break;
        }

        if (node.loop) {
          hasLoopModifier = true;
        }

        if (ctx.startsWithMagicRing) {
          ctx.diagnostics.push({
            code: "DEC_IN_MAGIC_RING",
            severity: "error",
            message: "Decrease (DEC) cannot be worked directly into a Magic Ring (MR).",
            line: ctx.line,
            nodeId: node.id,
          });
          break;
        }

        hasWorkingStitch = true;
        consumed += node.count * 2;
        produced += node.count;
        break;
      }

      case "chain": {
        if (!Number.isInteger(node.count) || node.count <= 0 || node.count > MAX_STITCH_COUNT) {
          ctx.diagnostics.push({
            code: "INVALID_PARAMETER",
            severity: "error",
            message: `Chain count must be an integer between 1 and ${MAX_STITCH_COUNT}.`,
            line: ctx.line,
            nodeId: node.id,
          });
          break;
        }

        hasChain = true;
        // Aturan dasar: CH bersifat struktural dan tidak otomatis menambah total stitch round.
        ctx.diagnostics.push({
          code: "CH_NOT_COUNTED",
          severity: "warning",
          message:
            "CH is treated as structural by default and is not automatically counted toward the stitch total.",
          line: ctx.line,
          nodeId: node.id,
        });
        break;
      }

      case "repeat": {
        if (!Number.isInteger(node.times) || node.times <= 0 || node.times > MAX_REPEAT_TIMES) {
          ctx.diagnostics.push({
            code: "INVALID_PARAMETER",
            severity: "error",
            message: `Repeat times must be an integer between 1 and ${MAX_REPEAT_TIMES}.`,
            line: ctx.line,
            nodeId: node.id,
          });
          break;
        }

        if (node.children.length === 0) {
          ctx.diagnostics.push({
            code: "EMPTY_REPEAT",
            severity: "error",
            message: "Repeat group must contain at least one instruction.",
            line: ctx.line,
            nodeId: node.id,
          });
          break;
        }

        if (node.loop) {
          hasLoopModifier = true;
        }

        const inner = evaluateSequence(node.children, ctx, depth + 1, false);
        consumed += inner.consumed * node.times;
        produced += inner.produced * node.times;
        hasMagicRing = hasMagicRing || inner.hasMagicRing;
        hasChain = hasChain || inner.hasChain;
        hasSlipStitch = hasSlipStitch || inner.hasSlipStitch;
        hasWorkingStitch = hasWorkingStitch || inner.hasWorkingStitch;
        hasLoopModifier = hasLoopModifier || inner.hasLoopModifier;
        break;
      }

      case "join":
      case "note":
        // Join & Note tidak mengubah hitungan stitch secara otomatis
        break;

      case "round":
      case "row":
        ctx.diagnostics.push({
          code: "NESTED_CONTAINER",
          severity: "error",
          message: "Round or Row cannot be nested inside another container.",
          line: ctx.line,
          nodeId: node.id,
        });
        break;
    }
  }

  return {
    consumed,
    produced,
    hasMagicRing,
    hasChain,
    hasSlipStitch,
    hasWorkingStitch,
    hasLoopModifier,
  };
}

/**
 * Memvalidasi satu `PatternDocument` kanonis dan menghitung metrik stitch tiap Round/Row.
 */
export function validatePatternDocument(document: PatternDocument): PatternValidationResult {
  const allDiagnostics: PatternDiagnostic[] = [];
  const rounds: RoundValidationMetrics[] = [];

  let previousProduced: number | null = null;
  let previousContainerType: "round" | "row" | null = null;
  let lastNumberByType: Record<"round" | "row", number | null> = { round: null, row: null };
  let sawRound = false;
  let sawRow = false;
  let totalStitchesWorked = 0;

  for (let idx = 0; idx < document.instructions.length; idx += 1) {
    const node = document.instructions[idx];
    const line = idx + 1;

    if (node.type === "note") {
      continue;
    }

    if (node.type !== "round" && node.type !== "row") {
      allDiagnostics.push({
        code: "TOP_LEVEL_INSTRUCTION",
        severity: "error",
        message: "Top-level instructions must be grouped inside a Round or Row.",
        line,
        nodeId: node.id,
      });
      continue;
    }

    const roundDiagnostics: PatternDiagnostic[] = [];

    if (node.type === "round") sawRound = true;
    if (node.type === "row") sawRow = true;

    // Cek validitas nomor round/row
    if (!Number.isInteger(node.number) || node.number <= 0) {
      roundDiagnostics.push({
        code: "INVALID_PARAMETER",
        severity: "error",
        message: `${node.type === "round" ? "Round" : "Row"} number must be a positive integer.`,
        line,
        nodeId: node.id,
      });
    } else {
      const prevNum = lastNumberByType[node.type];
      if (prevNum !== null && node.number !== prevNum + 1) {
        roundDiagnostics.push({
          code: "NON_SEQUENTIAL_NUMBER",
          severity: "warning",
          message: `${node.type === "round" ? "Round" : "Row"} ${node.number} does not follow sequentially after ${prevNum}.`,
          line,
          nodeId: node.id,
        });
      }
      lastNumberByType = { ...lastNumberByType, [node.type]: node.number };
    }

    if (node.declaredCount !== undefined) {
      if (!Number.isInteger(node.declaredCount) || node.declaredCount < 0) {
        roundDiagnostics.push({
          code: "INVALID_PARAMETER",
          severity: "error",
          message: "Declared stitch count must be a non-negative integer.",
          line,
          nodeId: node.id,
        });
      }
    }

    const startsWithMagicRing = node.children[0]?.type === "magicRing";

    if (startsWithMagicRing && node.type === "row") {
      roundDiagnostics.push({
        code: "MR_IN_ROW",
        severity: "warning",
        message: "Magic ring (MR) is typically used in a circular Round rather than a flat Row.",
        line,
        nodeId: node.id,
      });
    }

    if (startsWithMagicRing && rounds.length > 0) {
      roundDiagnostics.push({
        code: "MR_AFTER_FIRST_ROUND",
        severity: "warning",
        message:
          "Magic ring (MR) starts a fresh ring after previous rounds. Stitch count resets from this round.",
        line,
        nodeId: node.id,
      });
    }

    if (node.children.length === 0) {
      roundDiagnostics.push({
        code: "EMPTY_ROUND_OR_ROW",
        severity: "warning",
        message: `${node.type === "round" ? "Round" : "Row"} ${node.number} has no instructions yet.`,
        line,
        nodeId: node.id,
      });
    }

    const evalResult = evaluateSequence(
      node.children,
      {
        containerType: node.type,
        line,
        startsWithMagicRing,
        diagnostics: roundDiagnostics,
      },
      0,
      true,
    );

    if (startsWithMagicRing && (node.loop !== undefined || evalResult.hasLoopModifier)) {
      roundDiagnostics.push({
        code: "LOOP_IN_MAGIC_RING",
        severity: "warning",
        message:
          "FLO/BLO loop modifier is normally worked into loops of a previous round rather than directly into a Magic Ring (MR).",
        line,
        nodeId: node.id,
      });
    }

    const inputCount = startsWithMagicRing ? null : previousProduced;
    const calculatedCount = evalResult.produced;
    const hasUncountedStructural = evalResult.hasChain || evalResult.hasSlipStitch;

    // Validasi 1: kecocokan stitch yang dikonsumsi terhadap stitch yang tersedia dari putaran sebelumnya
    if (
      !startsWithMagicRing &&
      inputCount !== null &&
      inputCount > 0 &&
      evalResult.hasWorkingStitch &&
      evalResult.consumed !== inputCount
    ) {
      const isStrictRoundMismatch =
        node.type === "round" && previousContainerType === "round" && !hasUncountedStructural;

      roundDiagnostics.push({
        code: "CONSUMED_STITCH_MISMATCH",
        severity: isStrictRoundMismatch ? "error" : "warning",
        message: `${node.type === "round" ? "Round" : "Row"} ${node.number} consumes ${evalResult.consumed} stitches, but the previous ${previousContainerType ?? "round"} produced ${inputCount}.`,
        line,
        nodeId: node.id,
      });
    }

    // Validasi 2: kecocokan declaredCount (jika ditulis di pola) terhadap calculatedCount
    if (
      node.declaredCount !== undefined &&
      Number.isInteger(node.declaredCount) &&
      node.declaredCount >= 0 &&
      node.declaredCount !== calculatedCount
    ) {
      roundDiagnostics.push({
        code: "DECLARED_COUNT_MISMATCH",
        severity: hasUncountedStructural ? "warning" : "error",
        message: hasUncountedStructural
          ? `Declared count (${node.declaredCount}) differs from calculated count (${calculatedCount}). Note: CH/SL ST are not counted automatically.`
          : `Declared count (${node.declaredCount}) does not match calculated count (${calculatedCount}).`,
        line,
        nodeId: node.id,
      });
    }

    rounds.push({
      nodeId: node.id,
      containerType: node.type,
      number: node.number,
      line,
      inputCount,
      consumedStitches: evalResult.consumed,
      producedStitches: evalResult.produced,
      declaredCount: node.declaredCount,
      calculatedCount,
      startsWithMagicRing,
      hasChain: evalResult.hasChain,
      hasSlipStitch: evalResult.hasSlipStitch,
      diagnostics: roundDiagnostics,
    });

    allDiagnostics.push(...roundDiagnostics);

    // Perbarui state putaran sebelumnya hanya jika round ini menghasilkan stitch kerja
    if (evalResult.produced > 0 || startsWithMagicRing) {
      previousProduced = calculatedCount;
      previousContainerType = node.type;
    }

    totalStitchesWorked += calculatedCount;
  }

  if (sawRound && sawRow) {
    allDiagnostics.push({
      code: "MIXED_ROUND_AND_ROW",
      severity: "warning",
      message:
        "Pattern mixes circular Rounds and flat Rows. Basic 3D approximation treats them sequentially.",
    });
  }

  const errorCount = allDiagnostics.filter((item) => item.severity === "error").length;
  const warningCount = allDiagnostics.filter((item) => item.severity === "warning").length;
  const finalStitchCount = rounds.length > 0 ? rounds[rounds.length - 1].calculatedCount : 0;

  return {
    valid: errorCount === 0,
    rounds,
    finalStitchCount,
    totalStitchesWorked,
    diagnostics: allDiagnostics,
    errorCount,
    warningCount,
  };
}
