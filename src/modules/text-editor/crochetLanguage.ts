/**
 * Pendaftaran bahasa kustom "crochet" serta tema netral "crochet-light" dan "crochet-dark"
 * pada Monaco Editor menggunakan Monarch tokenizer untuk mewarnai Round/Row, MR, INC/DEC,
 * stitch, repeat, dan catatan.
 */
import type * as Monaco from "monaco-editor/editor/editor.api";
import type { ThemeMode } from "../../shared";

export const CROCHET_LANGUAGE_ID = "crochet";
export const CROCHET_LIGHT_THEME_ID = "crochet-light";
export const CROCHET_DARK_THEME_ID = "crochet-dark";
export const CROCHET_THEME_ID = CROCHET_LIGHT_THEME_ID;

export function getCrochetMonacoThemeId(theme: ThemeMode): string {
  return theme === "dark" ? CROCHET_DARK_THEME_ID : CROCHET_LIGHT_THEME_ID;
}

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

  monaco.editor.defineTheme(CROCHET_LIGHT_THEME_ID, {
    base: "vs",
    inherit: true,
    rules: [
      { token: "keyword", foreground: "262626", fontStyle: "bold" },
      { token: "type", foreground: "b45309", fontStyle: "bold" },
      { token: "operator", foreground: "047857", fontStyle: "bold" },
      { token: "string", foreground: "be185d", fontStyle: "bold" },
      { token: "attribute", foreground: "6d28d9", fontStyle: "bold" },
      { token: "identifier", foreground: "171717" },
      { token: "number.repeat", foreground: "4338ca", fontStyle: "bold" },
      { token: "number.count", foreground: "525252", fontStyle: "bold" },
      { token: "number", foreground: "0369a1" },
      { token: "comment", foreground: "737373", fontStyle: "italic" },
    ],
    colors: {
      "editor.background": "#fafafa",
      "editor.foreground": "#171717",
      "editor.lineHighlightBackground": "#f0f0f0",
      "editorLineNumber.foreground": "#a3a3a3",
      "editorLineNumber.activeForeground": "#404040",
    },
  });

  monaco.editor.defineTheme(CROCHET_DARK_THEME_ID, {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "keyword", foreground: "f5f5f5", fontStyle: "bold" },
      { token: "type", foreground: "fbbf24", fontStyle: "bold" },
      { token: "operator", foreground: "34d399", fontStyle: "bold" },
      { token: "string", foreground: "f472b6", fontStyle: "bold" },
      { token: "attribute", foreground: "c4b5fd", fontStyle: "bold" },
      { token: "identifier", foreground: "e5e5e5" },
      { token: "number.repeat", foreground: "818cf8", fontStyle: "bold" },
      { token: "number.count", foreground: "a3a3a3", fontStyle: "bold" },
      { token: "number", foreground: "38bdf8" },
      { token: "comment", foreground: "737373", fontStyle: "italic" },
    ],
    colors: {
      "editor.background": "#171717",
      "editor.foreground": "#e5e5e5",
      "editor.lineHighlightBackground": "#262626",
      "editorLineNumber.foreground": "#737373",
      "editorLineNumber.activeForeground": "#d4d4d4",
    },
  });
}
