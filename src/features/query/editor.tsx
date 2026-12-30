import { autocompletion, closeBrackets } from "@codemirror/autocomplete"
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands"
import { sql } from "@codemirror/lang-sql"
import { bracketMatching, syntaxHighlighting } from "@codemirror/language"
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search"
import { Compartment, EditorState, Prec } from "@codemirror/state"
import { EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, placeholder } from "@codemirror/view"
import { useEffect, useRef } from "react"

import type { Engine } from "@/lib/types"

import { type Load, source } from "./cols"
import { dialects, style } from "./lang"

const theme = EditorView.theme(
  {
    "&": { height: "100%", fontSize: "13px", backgroundColor: "var(--card)" },
    ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "22px" },
    ".cm-content": { padding: "12px 0", caretColor: "var(--foreground)" },
    ".cm-gutters": { backgroundColor: "var(--card)", border: "none", color: "var(--strong)", paddingLeft: "8px" },
    ".cm-lineNumbers .cm-gutterElement": { padding: "0 16px 0 8px", minWidth: "36px" },
    ".cm-activeLine": { backgroundColor: "color-mix(in srgb, var(--background) 60%, transparent)" },
    ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--foreground)" },
    "&.cm-focused": { outline: "none" },
    ".cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection": { backgroundColor: "var(--pencil-soft) !important" },
    ".cm-cursor": { borderLeftColor: "var(--foreground)" },
    ".cm-placeholder": { color: "var(--faint)" },
    ".cm-tooltip": { backgroundColor: "var(--popover)", border: "1px solid var(--border)", borderRadius: "6px" },
    ".cm-tooltip-autocomplete ul li[aria-selected]": { backgroundColor: "var(--hover)", color: "var(--foreground)" },
    ".cm-matchingBracket": { backgroundColor: "var(--hover)", outline: "none" },
    ".cm-selectionMatch": { backgroundColor: "var(--hover)" },
  },
  { dark: matchMedia("(prefers-color-scheme: dark)").matches },
)

const setup = (e: Engine, tables: string[], load: () => Load) => [
  sql({ dialect: dialects[e], schema: tables, upperCaseKeywords: true }),
  dialects[e].language.data.of({ autocomplete: source(load) }),
]

interface Props {
  value: string
  engine: Engine
  tables: string[]
  cols: Load
  onChange: (v: string) => void
  onRun: (sel: string | null) => void
  view?: (v: EditorView) => void
  onPick?: (some: boolean) => void
}

export function Editor({ value, engine, tables, cols, onChange, onRun, view, onPick }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const ed = useRef<EditorView | null>(null)
  const lang = useRef(new Compartment())
  const cb = useRef({ onChange, onRun, cols, onPick })
  cb.current = { onChange, onRun, cols, onPick }
  const load = () => cb.current.cols

  useEffect(() => {
    const run = (v: EditorView) => {
      const s = v.state.selection.main
      cb.current.onRun(s.empty ? null : v.state.sliceDoc(s.from, s.to))
      return true
    }
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          highlightActiveLine(),
          history(),
          drawSelection(),
          bracketMatching(),
          closeBrackets(),
          autocompletion(),
          highlightSelectionMatches(),
          syntaxHighlighting(style),
          lang.current.of(setup(engine, tables, load)),
          placeholder("SELECT …"),
          Prec.highest(
            keymap.of([
              { key: "Mod-Enter", run },
              { key: "F9", run },
            ]),
          ),
          keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) cb.current.onChange(u.state.doc.toString())
            if (u.selectionSet) cb.current.onPick?.(!u.state.selection.main.empty)
          }),
          theme,
        ],
      }),
    })
    ed.current = v
    view?.(v)
    return () => v.destroy()
  }, [])

  useEffect(() => {
    ed.current?.dispatch({ effects: lang.current.reconfigure(setup(engine, tables, load)) })
  }, [engine, tables])

  return <div ref={host} className="h-full min-h-0 overflow-hidden" />
}
