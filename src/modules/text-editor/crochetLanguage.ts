/**
 * Pendaftaran bahasa kustom "crochet" dan tema "crochet-light" pada Monaco Editor
 * menggunakan Monarch tokenizer untuk mewarnai Round/Row, MR, INC/DEC, stitch, repeat, dan catatan.
 */
import type * as Monaco from "monaco-editor/editor/editor.api";

export const CROCHET_LANGUAGE_ID = "crochet";
export const CROCHET_THEME_ID = "crochet-light";

const registeredInstances = new WeakSet<object>();

export function registerCrochetLanguage(monaco: typeof Monaco): void {
  if (registeredInstances.has(monaco)) {
    return;
  }

  registeredInstances.add(monaco);

  monaco.languages.register({ id: CROCHET_LANGUAGE_ID });

  monaco.languages.setMonarchTokensProvider(CROCHET_LANGUAGE_ID, {
    ignoreCase: true,
    tokenizer: {
      root: [
        [/^\s*#.*$/, "comment"],
        [/\/\/.*$/, "comment"],
        [
          /^(?:round|rnd|row|r(?![a-z]))\s*\d+(?:\s*(?:\[\s*(?:(?:color\s*:\s*)?#[0-9a-f]{6}|(?:loop\s*:\s*)?(?:flo|blo))\s*\]|\b(?:flo|blo)\b))*\s*:/i,
          "keyword",
        ],
        [/\[\s*(?:color\s*:\s*)?#[0-9a-f]{6}\s*\]/i, "string"],
        [/\[\s*(?:loop\s*:\s*)?(?:FLO|BLO)\s*\]/i, "attribute"],
        [/\b(?:FLO|BLO)\b/i, "attribute"],
        [/\bMR\b/i, "type"],
        [/\b(?:INC|DEC)\b/i, "operator"],
        [/\b(?:SL\s+ST|SLST|SL_ST|SC|HDC|DC|CH|JOIN)\b/i, "identifier"],
        [/\bx\s*\d+\b/i, "number.repeat"],
        [/\(\s*\d+\s*\)/, "number.count"],
        [/\b\d+\b/, "number"],
        [/[(),]/, "delimiter"],
      ],
    },
  });

  monaco.editor.defineTheme(CROCHET_THEME_ID, {
    base: "vs",
    inherit: true,
    rules: [
      { token: "keyword", foreground: "92400e", fontStyle: "bold" },
      { token: "type", foreground: "b45309", fontStyle: "bold" },
      { token: "operator", foreground: "047857", fontStyle: "bold" },
      { token: "string", foreground: "be185d", fontStyle: "bold" },
      { token: "attribute", foreground: "7c3aed", fontStyle: "bold" },
      { token: "identifier", foreground: "1c1917" },
      { token: "number.repeat", foreground: "4338ca", fontStyle: "bold" },
      { token: "number.count", foreground: "57534e", fontStyle: "bold" },
      { token: "number", foreground: "0369a1" },
      { token: "comment", foreground: "78716c", fontStyle: "italic" },
    ],
    colors: {
      "editor.background": "#fafaf9",
      "editorLineNumber.foreground": "#a8a29e",
      "editorLineNumber.activeForeground": "#44403c",
    },
  });
}
