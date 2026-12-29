import Editor, { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor/editor/editor.api";
import { useEffect, useRef } from "react";
import type { ThemeMode } from "../../shared";
import type { PatternDiagnostic } from "../pattern-domain";
import { getNextRoundPrefix } from "./autoRoundEnter";
import {
  CROCHET_LANGUAGE_ID,
  getCrochetMonacoThemeId,
  registerCrochetLanguage,
} from "./crochetLanguage";
import type { LineStitchTotal } from "./lineStitchTotals";

// Configure Monaco to load from the local bundled package (no external CDN requests)
loader.config({ monaco });

interface MonacoCrochetEditorProps {
  value: string;
  diagnostics: PatternDiagnostic[];
  lineTotals?: LineStitchTotal[];
  theme?: ThemeMode;
  onChange: (nextValue: string) => void;
}

function buildTotalDecorations(
  lineTotals: LineStitchTotal[],
): monaco.editor.IModelDeltaDecoration[] {
  const decorations: monaco.editor.IModelDeltaDecoration[] = [];
  for (const item of lineTotals) {
    if (item.status === "match") {
      continue;
    }
    const leadingSpace = item.hasTrailingSpace ? "" : " ";
    const content =
      item.status === "missing"
        ? `${leadingSpace}(${item.calculatedCount})`
        : `${leadingSpace}→ (${item.calculatedCount})`;
    decorations.push({
      range: new monaco.Range(item.lineNumber, item.endColumn, item.lineNumber, item.endColumn),
      options: {
        after: {
          content,
          inlineClassName:
            item.status === "mismatch" ? "crochet-inline-total-mismatch" : "crochet-inline-total",
        },
        stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
      },
    });
  }
  return decorations;
}

export function MonacoCrochetEditor({
  value,
  diagnostics,
  lineTotals = [],
  theme = "light",
  onChange,
}: MonacoCrochetEditorProps) {
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const keyDownDisposableRef = useRef<monaco.IDisposable | null>(null);
  const totalDecorationsRef = useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
  const latestLineTotalsRef = useRef<LineStitchTotal[]>(lineTotals);
  latestLineTotalsRef.current = lineTotals;

  useEffect(() => {
    return () => {
      keyDownDisposableRef.current?.dispose();
      keyDownDisposableRef.current = null;
      totalDecorationsRef.current?.clear();
      totalDecorationsRef.current = null;
    };
  }, []);

  useEffect(() => {
    const editorInstance = editorRef.current;
    if (!editorInstance) return;
    const model = editorInstance.getModel();
    if (!model) return;

    const markers: monaco.editor.IMarkerData[] = diagnostics.map((item) => ({
      severity:
        item.severity === "error" ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
      message: item.message,
      startLineNumber: item.line ?? 1,
      startColumn: item.column ?? 1,
      endLineNumber: item.line ?? 1,
      endColumn: item.endColumn ?? (item.column ? item.column + 1 : 2),
    }));

    monaco.editor.setModelMarkers(model, "crochet-parser", markers);
  }, [diagnostics]);

  useEffect(() => {
    const collection = totalDecorationsRef.current;
    if (!collection) return;
    collection.set(buildTotalDecorations(lineTotals));
  }, [lineTotals, value]);

  const handleMount = (editorInstance: monaco.editor.IStandaloneCodeEditor) => {
    editorRef.current = editorInstance;
    totalDecorationsRef.current?.clear();
    totalDecorationsRef.current = editorInstance.createDecorationsCollection(
      buildTotalDecorations(latestLineTotalsRef.current),
    );
    keyDownDisposableRef.current?.dispose();

    // Otomatis sisipkan `Round X+1: ` (atau `Row X+1: ` / `R(X+1): `) saat menekan Enter,
    // tetap dapat dihapus (Backspace), diedit bebas, atau dibatalkan via Ctrl+Z.
    keyDownDisposableRef.current = editorInstance.onKeyDown((event) => {
      if (
        event.keyCode !== monaco.KeyCode.Enter ||
        event.shiftKey ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey
      ) {
        return;
      }

      const selection = editorInstance.getSelection();
      const model = editorInstance.getModel();
      if (!selection || !model) {
        return;
      }

      const lineBeforeCursor = model.getValueInRange({
        startLineNumber: selection.startLineNumber,
        startColumn: 1,
        endLineNumber: selection.startLineNumber,
        endColumn: selection.startColumn,
      });

      const nextPrefix = getNextRoundPrefix(lineBeforeCursor);
      if (!nextPrefix) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      const eol = model.getEOL();
      editorInstance.pushUndoStop();
      editorInstance.executeEdits("auto-round-enter", [
        {
          range: selection,
          text: `${eol}${nextPrefix}`,
          forceMoveMarkers: true,
        },
      ]);
      editorInstance.pushUndoStop();
    });
  };

  return (
    <Editor
      height="320px"
      language={CROCHET_LANGUAGE_ID}
      theme={getCrochetMonacoThemeId(theme)}
      value={value}
      beforeMount={(monacoInstance) => registerCrochetLanguage(monacoInstance)}
      onMount={handleMount}
      onChange={(nextValue) => onChange(nextValue ?? "")}
      options={{
        minimap: { enabled: false },
        fontSize: 13,
        lineNumbers: "on",
        scrollBeyondLastLine: false,
        wordWrap: "on",
        automaticLayout: true,
        tabSize: 2,
        padding: { top: 12, bottom: 12 },
      }}
    />
  );
}
