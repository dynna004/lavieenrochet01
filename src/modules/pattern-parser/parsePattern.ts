/**
 * Parser teks crochet: mengubah teks notasi pengguna -> PatternDocument kanonis.
 * Mendukung format standar ("Round 1: MR 6 SC (6)") sekaligus variasi umum ("R1: mr 6sc"),
 * melaporkan diagnostik dengan posisi baris & kolom, serta menerapkan batas aman repeat/nesting.
 */
import { createId } from "../../shared";
import type {
  PatternDiagnostic,
  PatternDocument,
  PatternNode,
  StitchKind,
  StitchLoop,
} from "../pattern-domain";

/** Batas keamanan agar pola dengan repeat terlalu besar/bersarang dalam tidak membuat browser hang. */
export const MAX_REPEAT_TIMES = 500;
export const MAX_REPEAT_NESTING = 5;
export const MAX_STITCH_COUNT = 2000;

/** Hasil parsing bertipe discriminated union: `ok: true` membawa dokumen valid, `ok: false` membawa error. */
export type ParseResult =
  | {
      ok: true;
      document: PatternDocument;
      diagnostics: PatternDiagnostic[];
    }
  | {
      ok: false;
      diagnostics: PatternDiagnostic[];
    };

type TokenKind =
  "LPAREN" | "RPAREN" | "COMMA" | "NUMBER" | "REPEAT" | "COLOR" | "LOOP_TAG" | "WORD" | "UNKNOWN";

function parseLoopWord(value: string): StitchLoop | undefined {
  const upper = value.toUpperCase();
  if (upper === "FLO" || upper === "BLO") {
    return upper;
  }
  return undefined;
}

interface Token {
  kind: TokenKind;
  value: string;
  column: number;
  endColumn: number;
}

/**
 * Tahap 1 (Lexer / Tokenizer): memecah teks isi satu baris (setelah "Round N:")
 * menjadi daftar token kecil (kurung, koma, angka, xN, kata) beserta nomor kolomnya.
 */
function tokenizeBody(body: string, baseColumn: number): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < body.length) {
    const ch = body[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    const col = baseColumn + i;

    if (ch === "(") {
      tokens.push({ kind: "LPAREN", value: "(", column: col, endColumn: col + 1 });
      i += 1;
      continue;
    }

    if (ch === ")") {
      tokens.push({ kind: "RPAREN", value: ")", column: col, endColumn: col + 1 });
      i += 1;
      continue;
    }

    if (ch === ",") {
      tokens.push({ kind: "COMMA", value: ",", column: col, endColumn: col + 1 });
      i += 1;
      continue;
    }

    // Repeat token like x6 or X12 (also supports x followed by digits)
    const repeatMatch = /^[xX](\d+)\b/.exec(body.slice(i));
    if (repeatMatch) {
      const raw = repeatMatch[0];
      tokens.push({
        kind: "REPEAT",
        value: repeatMatch[1],
        column: col,
        endColumn: col + raw.length,
      });
      i += raw.length;
      continue;
    }

    // Standalone x followed by space and digits like "x 6"
    const spacedRepeatMatch = /^[xX]\s+(\d+)\b/.exec(body.slice(i));
    if (spacedRepeatMatch) {
      const raw = spacedRepeatMatch[0];
      tokens.push({
        kind: "REPEAT",
        value: spacedRepeatMatch[1],
        column: col,
        endColumn: col + raw.length,
      });
      i += raw.length;
      continue;
    }

    // Positive integer (also splits glued forms like "6sc" -> NUMBER(6), WORD(sc))
    const numberMatch = /^\d+/.exec(body.slice(i));
    if (numberMatch) {
      const raw = numberMatch[0];
      tokens.push({
        kind: "NUMBER",
        value: raw,
        column: col,
        endColumn: col + raw.length,
      });
      i += raw.length;
      continue;
    }

    // Tag warna benang per blok puzzle: "[#rrggbb]" atau "[color: #rrggbb]"
    const colorMatch = /^\[\s*(?:color\s*:\s*)?(#[0-9a-f]{6})\s*\]/i.exec(body.slice(i));
    if (colorMatch) {
      const raw = colorMatch[0];
      tokens.push({
        kind: "COLOR",
        value: colorMatch[1].toLowerCase(),
        column: col,
        endColumn: col + raw.length,
      });
      i += raw.length;
      continue;
    }

    // Tag modifier loop dalam kurung siku: "[FLO]", "[BLO]", "[loop: FLO]", "[loop: BLO]"
    const loopTagMatch = /^\[\s*(?:loop\s*:\s*)?(flo|blo)\s*\]/i.exec(body.slice(i));
    if (loopTagMatch) {
      const raw = loopTagMatch[0];
      tokens.push({
        kind: "LOOP_TAG",
        value: loopTagMatch[1].toUpperCase(),
        column: col,
        endColumn: col + raw.length,
      });
      i += raw.length;
      continue;
    }

    // Alphabetic words (including underscore for SL_ST if typed)
    const wordMatch = /^[A-Za-z_]+/.exec(body.slice(i));
    if (wordMatch) {
      const raw = wordMatch[0];
      tokens.push({
        kind: "WORD",
        value: raw,
        column: col,
        endColumn: col + raw.length,
      });
      i += raw.length;
      continue;
    }

    // Unsupported symbol chunk
    const unknownMatch = /^[^\s(),[\]A-Za-z0-9_]+/.exec(body.slice(i));
    const raw = unknownMatch ? unknownMatch[0] : ch;
    tokens.push({
      kind: "UNKNOWN",
      value: raw,
      column: col,
      endColumn: col + raw.length,
    });
    i += raw.length;
  }

  return tokens;
}

/**
 * Tahap 2 (Recursive-Descent Parser): membaca urutan token hasil lexer menjadi pohon PatternNode,
 * termasuk menangani grup pengulangan bersarang "(SC, INC) x6" dan mengumpulkan error tanpa crash.
 */
class LineExpressionParser {
  private readonly tokens: Token[];
  private readonly lineNumber: number;
  private readonly diagnostics: PatternDiagnostic[];
  private cursor = 0;

  constructor(tokens: Token[], lineNumber: number, diagnostics: PatternDiagnostic[]) {
    this.tokens = tokens;
    this.lineNumber = lineNumber;
    this.diagnostics = diagnostics;
  }

  private peek(offset = 0): Token | undefined {
    return this.tokens[this.cursor + offset];
  }

  private consume(): Token {
    const token = this.tokens[this.cursor];
    this.cursor += 1;
    return token;
  }

  private consumeOptionalColor(): string | undefined {
    const next = this.peek();
    if (next && next.kind === "COLOR") {
      this.consume();
      return next.value;
    }
    return undefined;
  }

  private peekLoopToken(offset = 0): { loop: StitchLoop; token: Token } | undefined {
    const tok = this.peek(offset);
    if (!tok) {
      return undefined;
    }
    if (tok.kind === "LOOP_TAG") {
      const loop = parseLoopWord(tok.value);
      return loop ? { loop, token: tok } : undefined;
    }
    if (tok.kind === "WORD") {
      const loop = parseLoopWord(tok.value);
      return loop ? { loop, token: tok } : undefined;
    }
    return undefined;
  }

  private consumeOptionalTrailingModifiers(existingLoop?: StitchLoop): {
    color?: string;
    loop?: StitchLoop;
  } {
    let color: string | undefined;
    let loop: StitchLoop | undefined = existingLoop;

    while (this.cursor < this.tokens.length) {
      const next = this.peek()!;
      if (next.kind === "COLOR" && !color) {
        this.consume();
        color = next.value;
        continue;
      }

      const loopMatch = this.peekLoopToken(0);
      if (loopMatch) {
        this.consume();
        if (loop) {
          this.pushError(
            "DUPLICATE_LOOP_MODIFIER",
            `Duplicate loop modifier '${loopMatch.loop}'; instruction already specifies '${loop}'.`,
            loopMatch.token,
          );
        } else {
          loop = loopMatch.loop;
        }
        continue;
      }

      break;
    }

    return { color, loop };
  }

  private pushError(code: string, message: string, token?: Token) {
    this.diagnostics.push({
      code,
      severity: "error",
      message,
      line: this.lineNumber,
      column: token?.column ?? 1,
      endColumn: token?.endColumn ?? (token ? token.column + 1 : 2),
    });
  }

  parseSequence(stopOnRightParen: boolean, nestingDepth: number): PatternNode[] {
    const nodes: PatternNode[] = [];

    while (this.cursor < this.tokens.length) {
      const next = this.peek()!;

      if (stopOnRightParen && next.kind === "RPAREN") {
        break;
      }

      if (next.kind === "RPAREN") {
        this.pushError("UNEXPECTED_RPAREN", "Unexpected closing parenthesis ')'.", next);
        this.consume();
        continue;
      }

      if (next.kind === "COMMA") {
        this.pushError(
          "UNEXPECTED_COMMA",
          "Unexpected comma without a preceding instruction.",
          next,
        );
        this.consume();
        continue;
      }

      const item = this.parseItem(nestingDepth);
      if (item) {
        nodes.push(item);
      }

      const after = this.peek();
      if (!after) {
        break;
      }

      if (stopOnRightParen && after.kind === "RPAREN") {
        break;
      }

      if (after.kind === "COMMA") {
        this.consume();
        const following = this.peek();
        if (!following || (stopOnRightParen && following.kind === "RPAREN")) {
          this.pushError(
            "TRAILING_COMMA",
            "Trailing comma must be followed by another instruction.",
            after,
          );
        }
      } else if (item && item.type !== "magicRing") {
        // Require comma between non-MR sibling instructions unless clearly separated
        // Allow space-separated instructions only directly after MR.
        this.pushError("MISSING_SEPARATOR", `Expected ',' before '${after.value}'.`, after);
      }
    }

    return nodes;
  }

  private parseItem(nestingDepth: number): PatternNode | null {
    const token = this.peek();
    if (!token) {
      return null;
    }

    if (token.kind === "LPAREN") {
      return this.parseRepeatGroup(nestingDepth);
    }

    const leadingGroupLoop = this.peekLoopToken(0);
    if (leadingGroupLoop && this.peek(1)?.kind === "LPAREN") {
      this.consume();
      return this.parseRepeatGroup(nestingDepth, leadingGroupLoop.loop);
    }

    const atom = this.parseAtomicInstruction();
    if (!atom) {
      return null;
    }

    const maybeRepeat = this.peek();
    if (maybeRepeat && maybeRepeat.kind === "REPEAT") {
      if (nestingDepth + 1 > MAX_REPEAT_NESTING) {
        this.pushError(
          "MAX_NESTING_EXCEEDED",
          `Repeat nesting depth cannot exceed ${MAX_REPEAT_NESTING}.`,
          maybeRepeat,
        );
        this.consume();
        return null;
      }

      const repeatTok = this.consume();
      const times = Number.parseInt(repeatTok.value, 10);
      if (!Number.isInteger(times) || times <= 0 || times > MAX_REPEAT_TIMES) {
        this.pushError(
          "INVALID_REPEAT_COUNT",
          `Repeat count must be between 1 and ${MAX_REPEAT_TIMES}.`,
          repeatTok,
        );
        return null;
      }

      if (atom.type === "magicRing") {
        this.pushError(
          "INVALID_REPEAT_TARGET",
          "Magic ring (MR) cannot be directly repeated with xN.",
          repeatTok,
        );
        return null;
      }

      const repeatMods = this.consumeOptionalTrailingModifiers();
      return {
        id: createId("node"),
        type: "repeat",
        times,
        children: [atom],
        ...(repeatMods.color ? { color: repeatMods.color } : {}),
        ...(repeatMods.loop ? { loop: repeatMods.loop } : {}),
      };
    }

    return atom;
  }

  private parseRepeatGroup(nestingDepth: number, leadingLoop?: StitchLoop): PatternNode | null {
    const openTok = this.consume(); // '('
    if (nestingDepth + 1 > MAX_REPEAT_NESTING) {
      this.pushError(
        "MAX_NESTING_EXCEEDED",
        `Repeat nesting depth cannot exceed ${MAX_REPEAT_NESTING}.`,
        openTok,
      );
    }

    const children = this.parseSequence(true, nestingDepth + 1);
    const closeTok = this.peek();

    if (!closeTok || closeTok.kind !== "RPAREN") {
      this.pushError("UNCLOSED_GROUP", "Unclosed repeat group: missing ')'.", openTok);
      return null;
    }
    this.consume(); // ')'

    if (children.length === 0) {
      this.pushError("EMPTY_REPEAT_GROUP", "Repeat group cannot be empty.", openTok);
      return null;
    }

    const repeatTok = this.peek();
    if (!repeatTok || repeatTok.kind !== "REPEAT") {
      this.pushError(
        "MISSING_REPEAT_MULTIPLIER",
        "Repeat group '(...)' must be followed by a multiplier like 'x6'.",
        closeTok,
      );
      return null;
    }
    this.consume();

    const times = Number.parseInt(repeatTok.value, 10);
    if (!Number.isInteger(times) || times <= 0 || times > MAX_REPEAT_TIMES) {
      this.pushError(
        "INVALID_REPEAT_COUNT",
        `Repeat count must be between 1 and ${MAX_REPEAT_TIMES}.`,
        repeatTok,
      );
      return null;
    }

    const repeatMods = this.consumeOptionalTrailingModifiers(leadingLoop);
    return {
      id: createId("node"),
      type: "repeat",
      times,
      children,
      ...(repeatMods.color ? { color: repeatMods.color } : {}),
      ...(repeatMods.loop ? { loop: repeatMods.loop } : {}),
    };
  }

  private parseAtomicInstruction(): PatternNode | null {
    let count = 1;
    let hasExplicitCount = false;
    let countToken: Token | undefined;
    let leadingLoop: StitchLoop | undefined;
    let leadingLoopToken: Token | undefined;

    const loopBeforeCount = this.peekLoopToken(0);
    if (loopBeforeCount) {
      this.consume();
      leadingLoop = loopBeforeCount.loop;
      leadingLoopToken = loopBeforeCount.token;
    }

    if (this.peek()?.kind === "NUMBER") {
      countToken = this.consume();
      hasExplicitCount = true;
      count = Number.parseInt(countToken.value, 10);
      if (!Number.isInteger(count) || count <= 0 || count > MAX_STITCH_COUNT) {
        this.pushError(
          "INVALID_STITCH_COUNT",
          `Stitch count must be between 1 and ${MAX_STITCH_COUNT}.`,
          countToken,
        );
        return null;
      }
    }

    const loopAfterCount = this.peekLoopToken(0);
    if (loopAfterCount) {
      this.consume();
      if (leadingLoop) {
        this.pushError(
          "DUPLICATE_LOOP_MODIFIER",
          `Duplicate loop modifier '${loopAfterCount.loop}'; instruction already specifies '${leadingLoop}'.`,
          loopAfterCount.token,
        );
      } else {
        leadingLoop = loopAfterCount.loop;
        leadingLoopToken = loopAfterCount.token;
      }
    }

    const wordTok = this.peek();

    // Shorthand: "6 BLO", "BLO 6", "BLO", "6 FLO", "FLO" -> otomatis dianggap SC dengan loop tersebut
    if (
      leadingLoop &&
      (!wordTok ||
        wordTok.kind === "COMMA" ||
        wordTok.kind === "RPAREN" ||
        wordTok.kind === "REPEAT" ||
        wordTok.kind === "COLOR")
    ) {
      const color = this.consumeOptionalColor();
      return {
        id: createId("node"),
        type: "stitch",
        kind: "SC",
        count,
        loop: leadingLoop,
        ...(color ? { color } : {}),
      };
    }

    if (!wordTok) {
      this.pushError(
        "MISSING_STITCH_AFTER_COUNT",
        `Expected a crochet instruction after count '${countToken?.value ?? ""}'.`,
        countToken,
      );
      return null;
    }

    if (wordTok.kind !== "WORD") {
      this.pushError("UNSUPPORTED_TOKEN", `Unsupported crochet token '${wordTok.value}'.`, wordTok);
      this.consume();
      return null;
    }

    const upper = wordTok.value.toUpperCase();

    if (upper === "MR") {
      this.consume();
      if (leadingLoop) {
        this.pushError(
          "INVALID_LOOP_TARGET",
          `Loop modifier '${leadingLoop}' cannot be applied to Magic Ring (MR).`,
          leadingLoopToken ?? wordTok,
        );
        return null;
      }
      if (this.peek()?.kind === "LOOP_TAG") {
        const tagTok = this.consume();
        this.pushError(
          "INVALID_LOOP_TARGET",
          `Loop modifier '${tagTok.value}' cannot be applied to Magic Ring (MR).`,
          tagTok,
        );
        return null;
      }
      if (hasExplicitCount) {
        this.pushError(
          "INVALID_MR_COUNT",
          "Magic ring (MR) does not take a leading count.",
          countToken,
        );
        return null;
      }
      return { id: createId("node"), type: "magicRing" };
    }

    if (upper === "CH") {
      this.consume();
      const trailingLoop = this.peekLoopToken(0);
      if (trailingLoop) {
        this.consume();
      }
      if (leadingLoop || trailingLoop) {
        const errTok = leadingLoopToken ?? trailingLoop?.token ?? wordTok;
        const errLoop = leadingLoop ?? trailingLoop?.loop ?? "FLO/BLO";
        this.pushError(
          "INVALID_LOOP_TARGET",
          `Loop modifier '${errLoop}' cannot be applied to Chain (CH).`,
          errTok,
        );
        return null;
      }
      return { id: createId("node"), type: "chain", count };
    }

    if (upper === "INC") {
      this.consume();
      const mods = this.consumeOptionalTrailingModifiers(leadingLoop);
      return {
        id: createId("node"),
        type: "increase",
        stitch: "SC",
        count,
        ...(mods.color ? { color: mods.color } : {}),
        ...(mods.loop ? { loop: mods.loop } : {}),
      };
    }

    if (upper === "DEC") {
      this.consume();
      const mods = this.consumeOptionalTrailingModifiers(leadingLoop);
      return {
        id: createId("node"),
        type: "decrease",
        stitch: "SC",
        count,
        ...(mods.color ? { color: mods.color } : {}),
        ...(mods.loop ? { loop: mods.loop } : {}),
      };
    }

    if (
      upper === "SL" &&
      this.peek(1)?.kind === "WORD" &&
      this.peek(1)?.value.toUpperCase() === "ST"
    ) {
      this.consume();
      this.consume();
      const mods = this.consumeOptionalTrailingModifiers(leadingLoop);
      return {
        id: createId("node"),
        type: "stitch",
        kind: "SL_ST",
        count,
        ...(mods.color ? { color: mods.color } : {}),
        ...(mods.loop ? { loop: mods.loop } : {}),
      };
    }

    if (upper === "SLST" || upper === "SL_ST") {
      this.consume();
      const mods = this.consumeOptionalTrailingModifiers(leadingLoop);
      return {
        id: createId("node"),
        type: "stitch",
        kind: "SL_ST",
        count,
        ...(mods.color ? { color: mods.color } : {}),
        ...(mods.loop ? { loop: mods.loop } : {}),
      };
    }

    if (upper === "SC" || upper === "HDC" || upper === "DC") {
      const stitchKind: StitchKind = upper;
      this.consume();

      const nextWord = this.peek();
      if (nextWord?.kind === "WORD") {
        const nextUpper = nextWord.value.toUpperCase();
        if (nextUpper === "INC") {
          this.consume();
          const mods = this.consumeOptionalTrailingModifiers(leadingLoop);
          return {
            id: createId("node"),
            type: "increase",
            stitch: stitchKind,
            count,
            ...(mods.color ? { color: mods.color } : {}),
            ...(mods.loop ? { loop: mods.loop } : {}),
          };
        }
        if (nextUpper === "DEC") {
          this.consume();
          const mods = this.consumeOptionalTrailingModifiers(leadingLoop);
          return {
            id: createId("node"),
            type: "decrease",
            stitch: stitchKind,
            count,
            ...(mods.color ? { color: mods.color } : {}),
            ...(mods.loop ? { loop: mods.loop } : {}),
          };
        }
      }

      const mods = this.consumeOptionalTrailingModifiers(leadingLoop);
      return {
        id: createId("node"),
        type: "stitch",
        kind: stitchKind,
        count,
        ...(mods.color ? { color: mods.color } : {}),
        ...(mods.loop ? { loop: mods.loop } : {}),
      };
    }

    if (upper === "JOIN") {
      this.consume();
      if (leadingLoop) {
        this.pushError(
          "INVALID_LOOP_TARGET",
          `Loop modifier '${leadingLoop}' cannot be applied to JOIN.`,
          leadingLoopToken ?? wordTok,
        );
        return null;
      }
      if (hasExplicitCount) {
        this.pushError(
          "INVALID_JOIN_COUNT",
          "JOIN instruction does not take a leading count.",
          countToken,
        );
        return null;
      }
      const methodTok = this.peek();
      if (!methodTok || methodTok.kind !== "WORD") {
        this.pushError(
          "MISSING_JOIN_METHOD",
          "JOIN requires a method name (e.g. JOIN SL_ST).",
          wordTok,
        );
        return null;
      }
      this.consume();
      return { id: createId("node"), type: "join", method: methodTok.value.toUpperCase() };
    }

    this.pushError(
      "UNSUPPORTED_TOKEN",
      `Unsupported crochet instruction '${wordTok.value}'.`,
      wordTok,
    );
    this.consume();
    return null;
  }
}

/**
 * Titik masuk utama parser: memproses teks pola baris demi baris.
 * Jika ditemukan error sintaks di baris mana pun, hasil mengembalikan `{ ok: false, diagnostics }`
 * agar Sync Controller tetap mempertahankan model valid terakhir.
 */
export function parsePatternText(text: string, existingDocId?: string): ParseResult {
  const diagnostics: PatternDiagnostic[] = [];
  const instructions: PatternNode[] = [];
  const lines = text.split(/\r?\n/);

  for (let idx = 0; idx < lines.length; idx += 1) {
    const rawLine = lines[idx];
    const lineNumber = idx + 1;
    const trimmed = rawLine.trim();

    if (trimmed.length === 0) {
      continue;
    }

    const leadingSpaces = rawLine.length - rawLine.trimStart().length;

    // Comment / note line
    if (trimmed.startsWith("#") || trimmed.startsWith("//")) {
      const noteText = trimmed.startsWith("#") ? trimmed.slice(1).trim() : trimmed.slice(2).trim();
      instructions.push({
        id: createId("node"),
        type: "note",
        text: noteText,
      });
      continue;
    }

    // Match Round / Rnd / Row / R header, opsional diikuti tag loop ("[FLO]" / "[BLO]" / "FLO" / "BLO")
    // dan/atau tag warna ("[#rrggbb]" / "[color: #rrggbb]") dalam urutan apa pun sebelum ":"
    const headerMatch =
      /^(round|rnd|row|r(?![a-z]))\s*(\d*)((?:\s*(?:\[[^\]]*\]|(?:flo|blo)(?=\s|:|$)))*)\s*:(.*)$/i.exec(
        trimmed,
      );
    let roundColor: string | undefined;
    let roundLoop: StitchLoop | undefined;
    let headerModifiersValid = false;
    let headerDuplicateLoop = false;

    if (headerMatch) {
      const modStr = headerMatch[3];
      let remaining = modStr;
      headerModifiersValid = true;

      while (remaining.trim().length > 0) {
        const leadingTrim = remaining.trimStart();
        const colorTagMatch = /^\[\s*(?:color\s*:\s*)?(#[0-9a-f]{6})\s*\]/i.exec(leadingTrim);
        if (colorTagMatch) {
          roundColor = colorTagMatch[1].toLowerCase();
          remaining = leadingTrim.slice(colorTagMatch[0].length);
          continue;
        }

        const loopTagMatch = /^\[\s*(?:loop\s*:\s*)?(flo|blo)\s*\]/i.exec(leadingTrim);
        if (loopTagMatch) {
          const parsedLoop = loopTagMatch[1].toUpperCase() as StitchLoop;
          if (roundLoop) {
            headerDuplicateLoop = true;
          } else {
            roundLoop = parsedLoop;
          }
          remaining = leadingTrim.slice(loopTagMatch[0].length);
          continue;
        }

        const bareLoopMatch = /^(flo|blo)(?=\s|$)/i.exec(leadingTrim);
        if (bareLoopMatch) {
          const parsedLoop = bareLoopMatch[1].toUpperCase() as StitchLoop;
          if (roundLoop) {
            headerDuplicateLoop = true;
          } else {
            roundLoop = parsedLoop;
          }
          remaining = leadingTrim.slice(bareLoopMatch[0].length);
          continue;
        }

        headerModifiersValid = false;
        break;
      }
    }

    if (!headerMatch || !headerModifiersValid) {
      diagnostics.push({
        code: "INVALID_LINE_HEADER",
        severity: "error",
        message:
          "Each pattern line must start with 'Round N:', 'Row N:', or 'R1:' (optional '[FLO]'/'[BLO]' loop tag, '[#rrggbb]' color tag, or '#' for notes).",
        line: lineNumber,
        column: leadingSpaces + 1,
        endColumn: leadingSpaces + Math.max(trimmed.length, 1) + 1,
      });
      continue;
    }

    const keyword = headerMatch[1].toLowerCase();
    const numberStr = headerMatch[2];
    const rawBody = headerMatch[4];
    const bodyStartColumn = leadingSpaces + (headerMatch[0].length - rawBody.length) + 1;

    if (headerDuplicateLoop) {
      diagnostics.push({
        code: "DUPLICATE_LOOP_MODIFIER",
        severity: "error",
        message: `${keyword === "row" ? "Row" : "Round"} header cannot specify more than one FLO/BLO loop modifier.`,
        line: lineNumber,
        column: leadingSpaces + 1,
        endColumn: bodyStartColumn,
      });
      continue;
    }

    if (!numberStr) {
      diagnostics.push({
        code: "MISSING_ROUND_NUMBER",
        severity: "error",
        message: `Missing ${keyword === "row" ? "row" : "round"} number before ':'.`,
        line: lineNumber,
        column: leadingSpaces + 1,
        endColumn: bodyStartColumn,
      });
      continue;
    }

    const roundNumber = Number.parseInt(numberStr, 10);
    if (!Number.isInteger(roundNumber) || roundNumber <= 0) {
      diagnostics.push({
        code: "INVALID_ROUND_NUMBER",
        severity: "error",
        message: `${keyword === "row" ? "Row" : "Round"} number must be a positive integer.`,
        line: lineNumber,
        column: leadingSpaces + 1,
        endColumn: bodyStartColumn,
      });
      continue;
    }

    // Extract optional trailing declared count "(12)" if present at end of line
    let workingBody = rawBody;
    let declaredCount: number | undefined;

    const trailingParenMatch = /\(([^()]*)\)\s*$/.exec(workingBody);
    if (trailingParenMatch) {
      const inner = trailingParenMatch[1].trim();
      // Only treat as declaredCount if inner looks numeric (or invalid numeric like -5) and NOT a repeat group without xN
      if (/^-?\d+$/.test(inner)) {
        const parsedCount = Number.parseInt(inner, 10);
        if (parsedCount < 0 || parsedCount > MAX_STITCH_COUNT * 10) {
          const errCol = bodyStartColumn + trailingParenMatch.index;
          diagnostics.push({
            code: "INVALID_DECLARED_COUNT",
            severity: "error",
            message: `Declared stitch count '${inner}' must be a non-negative integer.`,
            line: lineNumber,
            column: errCol,
            endColumn: errCol + trailingParenMatch[0].length,
          });
          continue;
        }
        declaredCount = parsedCount;
        workingBody = workingBody.slice(0, trailingParenMatch.index);
      }
    }

    const tokens = tokenizeBody(workingBody, bodyStartColumn);
    const exprParser = new LineExpressionParser(tokens, lineNumber, diagnostics);
    const children = exprParser.parseSequence(false, 0);

    instructions.push({
      id: createId("node"),
      type: keyword === "row" ? "row" : "round",
      number: roundNumber,
      children,
      ...(declaredCount !== undefined ? { declaredCount } : {}),
      ...(roundColor ? { color: roundColor } : {}),
      ...(roundLoop ? { loop: roundLoop } : {}),
    });
  }

  const hasErrors = diagnostics.some((item) => item.severity === "error");
  if (hasErrors) {
    return {
      ok: false,
      diagnostics,
    };
  }

  return {
    ok: true,
    document: {
      id: existingDocId ?? createId("pattern"),
      instructions,
    },
    diagnostics,
  };
}
