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

type TokenKind = "LPAREN" | "RPAREN" | "COMMA" | "NUMBER" | "REPEAT" | "COLOR" | "WORD" | "UNKNOWN";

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

      const repeatColor = this.consumeOptionalColor();
      return {
        id: createId("node"),
        type: "repeat",
        times,
        children: [atom],
        ...(repeatColor ? { color: repeatColor } : {}),
      };
    }

    return atom;
  }

  private parseRepeatGroup(nestingDepth: number): PatternNode | null {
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

    const repeatColor = this.consumeOptionalColor();
    return {
      id: createId("node"),
      type: "repeat",
      times,
      children,
      ...(repeatColor ? { color: repeatColor } : {}),
    };
  }

  private parseAtomicInstruction(): PatternNode | null {
    let count = 1;
    let hasExplicitCount = false;
    let countToken: Token | undefined;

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

    const wordTok = this.peek();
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
      return { id: createId("node"), type: "chain", count };
    }

    if (upper === "INC") {
      this.consume();
      const color = this.consumeOptionalColor();
      return {
        id: createId("node"),
        type: "increase",
        stitch: "SC",
        count,
        ...(color ? { color } : {}),
      };
    }

    if (upper === "DEC") {
      this.consume();
      const color = this.consumeOptionalColor();
      return {
        id: createId("node"),
        type: "decrease",
        stitch: "SC",
        count,
        ...(color ? { color } : {}),
      };
    }

    if (
      upper === "SL" &&
      this.peek(1)?.kind === "WORD" &&
      this.peek(1)?.value.toUpperCase() === "ST"
    ) {
      this.consume();
      this.consume();
      const color = this.consumeOptionalColor();
      return {
        id: createId("node"),
        type: "stitch",
        kind: "SL_ST",
        count,
        ...(color ? { color } : {}),
      };
    }

    if (upper === "SLST" || upper === "SL_ST") {
      this.consume();
      const color = this.consumeOptionalColor();
      return {
        id: createId("node"),
        type: "stitch",
        kind: "SL_ST",
        count,
        ...(color ? { color } : {}),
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
          const color = this.consumeOptionalColor();
          return {
            id: createId("node"),
            type: "increase",
            stitch: stitchKind,
            count,
            ...(color ? { color } : {}),
          };
        }
        if (nextUpper === "DEC") {
          this.consume();
          const color = this.consumeOptionalColor();
          return {
            id: createId("node"),
            type: "decrease",
            stitch: stitchKind,
            count,
            ...(color ? { color } : {}),
          };
        }
      }

      const color = this.consumeOptionalColor();
      return {
        id: createId("node"),
        type: "stitch",
        kind: stitchKind,
        count,
        ...(color ? { color } : {}),
      };
    }

    if (upper === "JOIN") {
      this.consume();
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

    // Match Round / Rnd / R / Row header, opsional diikuti tag warna "[#rrggbb]" atau "[color: #rrggbb]"
    const headerMatch =
      /^(round|rnd|r|row)\s*(\d*)(?:\s*\[\s*(?:color\s*:\s*)?(#[0-9a-f]{6})\s*\])?\s*:(.*)$/i.exec(
        trimmed,
      );
    if (!headerMatch) {
      diagnostics.push({
        code: "INVALID_LINE_HEADER",
        severity: "error",
        message:
          "Each pattern line must start with 'Round N:', 'Row N:', or 'R1:' (optional '[#rrggbb]' color tag, or '#' for notes).",
        line: lineNumber,
        column: leadingSpaces + 1,
        endColumn: leadingSpaces + Math.max(trimmed.length, 1) + 1,
      });
      continue;
    }

    const keyword = headerMatch[1].toLowerCase();
    const numberStr = headerMatch[2];
    const roundColor = headerMatch[3]?.toLowerCase();
    const rawBody = headerMatch[4];
    const bodyStartColumn = leadingSpaces + headerMatch[0].indexOf(":") + 2;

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
