import Editor, { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor/editor/editor.api";
import { useEffect, useRef } from "react";
import type { PatternDiagnostic } from "../pattern-domain";
import { CROCHET_LANGUAGE_ID, CROCHET_THEME_ID, registerCrochetLanguage } from "./crochetLanguage";

// Configure Monaco to load from the local bundled package (no external CDN requests)
loader.config({ monaco });

interface MonacoCrochetEditorProps {
  value: string;
  diagnostics: PatternDiagnostic[];
  onChange: (nextValue: string) => void;
}

export function MonacoCrochetEditor({ value, diagnostics, onChange }: MonacoCrochetEditorProps) {
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);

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

  return (
    <Editor
      height="320px"
      language={CROCHET_LANGUAGE_ID}
      theme={CROCHET_THEME_ID}
      value={value}
      beforeMount={(monacoInstance) => registerCrochetLanguage(monacoInstance)}
      onMount={(editorInstance) => {
        editorRef.current = editorInstance;
      }}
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
