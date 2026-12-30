import { json } from "@codemirror/lang-json"
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from "@codemirror/language"
import { properties } from "@codemirror/legacy-modes/mode/properties"
import { toml } from "@codemirror/legacy-modes/mode/toml"
import { EditorView } from "@codemirror/view"
import { tags as t } from "@lezer/highlight"
import type { ConfigFormat } from "@shared/lib/parsers/configFormats"
import CodeMirror from "@uiw/react-codemirror"
import { useMemo } from "react"

// 配色はすべてロールトークン（CSS カスタムプロパティ）経由
const theme = EditorView.theme(
  {
    "&": {
      backgroundColor: "var(--md-sys-color-surface-container-lowest)",
      color: "var(--md-sys-color-on-surface)",
      fontSize: "13px",
      height: "100%",
    },
    ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.55" },
    ".cm-content": { caretColor: "var(--md-sys-color-primary)", paddingBottom: "40vh" },
    ".cm-gutters": {
      backgroundColor: "var(--md-sys-color-surface-container)",
      color: "var(--md-sys-color-outline)",
      border: "none",
    },
    ".cm-activeLine": {
      backgroundColor: "color-mix(in srgb, var(--md-sys-color-primary) 8%, transparent)",
    },
    ".cm-activeLineGutter": {
      backgroundColor: "color-mix(in srgb, var(--md-sys-color-primary) 14%, transparent)",
      color: "var(--md-sys-color-on-surface)",
    },
    "&.cm-focused": { outline: "none" },
    "&.cm-focused .cm-cursor": {
      borderLeftColor: "var(--md-sys-color-primary)",
      borderLeftWidth: "2px",
    },
    ".cm-selectionBackground, &.cm-focused .cm-selectionBackground, .cm-content ::selection": {
      backgroundColor: "color-mix(in srgb, var(--md-sys-color-primary) 32%, transparent)",
    },
    ".cm-matchingBracket": {
      backgroundColor: "color-mix(in srgb, var(--md-sys-color-tertiary) 30%, transparent)",
      outline: "none",
    },
  },
  { dark: true },
)

const highlight = HighlightStyle.define([
  {
    tag: [t.propertyName, t.definition(t.propertyName), t.attributeName],
    color: "var(--md-sys-color-primary)",
  },
  { tag: [t.string, t.special(t.string)], color: "var(--app-color-success)" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "var(--md-sys-color-tertiary)" },
  {
    tag: [t.comment, t.lineComment, t.blockComment],
    color: "var(--md-sys-color-outline)",
    fontStyle: "italic",
  },
  { tag: [t.keyword, t.heading, t.typeName], color: "var(--app-color-info)", fontWeight: "600" },
  { tag: [t.punctuation, t.bracket, t.separator], color: "var(--md-sys-color-on-surface-variant)" },
  { tag: t.invalid, color: "var(--md-sys-color-error)" },
])

/** CodeMirror 6 エディタ（json / properties / toml）。設定ファイルを開いたときだけ遅延ロードされる */
export default function CodeEditor({
  value,
  onChange,
  format,
  readOnly,
}: {
  value: string
  onChange: (v: string) => void
  format: ConfigFormat | null
  readOnly?: boolean
}) {
  const extensions = useMemo(() => {
    const lang =
      format === "json" || format === "json5"
        ? [json()]
        : format === "toml"
          ? [StreamLanguage.define(toml)]
          : format
            ? [StreamLanguage.define(properties)]
            : []
    return [...lang, syntaxHighlighting(highlight), EditorView.lineWrapping]
  }, [format])
  return (
    <CodeMirror
      value={value}
      onChange={onChange}
      theme={theme}
      extensions={extensions}
      readOnly={readOnly}
      height="100%"
      style={{ height: "100%" }}
      basicSetup={{
        foldGutter: false,
        autocompletion: false,
        highlightSelectionMatches: false,
        searchKeymap: false,
      }}
    />
  )
}
