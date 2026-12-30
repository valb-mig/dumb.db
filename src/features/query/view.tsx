import type { EditorView } from "@codemirror/view"
import { Check, ChevronsUpDown, History, Play, TextAlignStart } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"

import { Mark } from "@/components/origin"
import { Strip } from "@/components/strip"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { ipc } from "@/lib/ipc"
import type { Column, Fail, Grid } from "@/lib/types"
import { key, useConns } from "@/stores/conns"
import { discard, sure } from "@/stores/sure"
import { type Tab, useTabs } from "@/stores/tabs"

import { Editor } from "./editor"
import { Results } from "./results"

type Q = Extract<Tab, { kind: "query" }>

interface Out {
  run: number
  db: string | null
  list: Grid[]
  error: string | null
}

const lang = { mysql: "mysql", postgres: "postgresql", sqlite: "sqlite" } as const

export default function QueryView({ tab, on }: { tab: Q; on: boolean }) {
  const conn = useConns((s) => s.list.find((c) => c.id === tab.conn))
  const live = useConns((s) => s.live[tab.conn])
  const tables = useConns((s) => (tab.db ? s.tables[key(tab.conn, tab.db)] : undefined))
  const write = useTabs((s) => s.write)
  const open = useTabs((s) => s.open)
  const hold = useTabs((s) => s.hold)
  const [out, setOut] = useState<Out>({ run: 0, db: null, list: [], error: null })
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [split, setSplit] = useState(42)
  const [part, setPart] = useState(false)
  const ed = useRef<EditorView | null>(null)
  const box = useRef<HTMLDivElement>(null)

  const cols = useMemo(() => {
    const seen = new Map<string, Promise<Column[]>>()
    return (t: string) => {
      const db = tab.db
      if (!db) return Promise.resolve([])
      const name = tables?.find((x) => x.name.toLowerCase() === t.toLowerCase())?.name ?? t
      if (!seen.has(name))
        seen.set(
          name,
          ipc.shape(tab.conn, { db, table: name }).then(
            (s) => s.columns,
            () => [],
          ),
        )
      return seen.get(name)!
    }
  }, [tab.conn, tab.db, tables])

  const setDb = (db: string) => useTabs.setState((s) => ({ tabs: s.tabs.map((t) => (t.id === tab.id ? { ...t, db } : t)) }))

  const run = async (sel: string | null) => {
    const sql = (sel ?? tab.sql).trim()
    if (!sql || busy) return
    if (dirty && !(await sure(discard))) return
    const db = tab.db
    setBusy(true)
    const got = await ipc.query(tab.conn, db, sql).then(
      (list) => ({ list, error: null }),
      (e: Fail) => ({ list: [], error: e.message ?? String(e) }),
    )
    setOut((o) => ({ run: o.run + 1, db, ...got }))
    setDirty(false)
    setBusy(false)
  }

  useEffect(() => hold(tab.id, dirty ? discard : null), [dirty, hold, tab.id])

  const tidy = async () => {
    const v = ed.current
    if (!v || !conn) return
    try {
      const { format } = await import("sql-formatter")
      const out = format(v.state.doc.toString(), { language: lang[conn.engine], keywordCase: "upper" })
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: out } })
    } catch {}
  }

  const selection = () => {
    const v = ed.current
    if (!v) return run(null)
    const s = v.state.selection.main
    run(s.empty ? null : v.state.sliceDoc(s.from, s.to))
  }

  const drag = (e: React.MouseEvent) => {
    const r = box.current!.getBoundingClientRect()
    const mv = (ev: MouseEvent) => setSplit(Math.min(85, Math.max(15, ((ev.clientY - r.top) / r.height) * 100)))
    const up = () => {
      window.removeEventListener("mousemove", mv)
      window.removeEventListener("mouseup", up)
    }
    window.addEventListener("mousemove", mv)
    window.addEventListener("mouseup", up)
    e.preventDefault()
  }

  const names = useMemo(() => tables?.map((t) => t.name) ?? [], [tables])

  if (!conn) return null

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Strip
        title={tab.title}
        note={
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  aria-label="Trocar de banco"
                  className="flex min-w-0 items-center gap-1.5 text-muted-foreground hover:text-foreground aria-expanded:text-foreground"
                />
              }
            >
              <Mark conn={conn} />
              <span className="truncate">{conn.name}</span>
              <span className="truncate text-faint">/ {tab.db ?? "nenhum banco"}</span>
              <ChevronsUpDown className="size-3.5 shrink-0 text-faint" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-52">
              {(live?.dbs ?? []).map((d) => (
                <DropdownMenuItem key={d} onClick={() => setDb(d)}>
                  {d}
                  {d === tab.db && <Check className="ml-auto size-3.5" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        }
        actions={
          <>
            <Button variant="ghost" title="Histórico" onClick={() => open({ kind: "history", conn: tab.conn })}>
              <History />
              <span className="@max-xl:hidden">Histórico</span>
            </Button>
            <Button variant="ghost" title="Formatar" onClick={tidy}>
              <TextAlignStart />
              <span className="@max-xl:hidden">Formatar</span>
            </Button>
            <Button onClick={selection} disabled={busy} title="Ctrl+Enter">
              <Play />
              {part ? "Executar seleção" : "Executar"}
            </Button>
          </>
        }
      />
      <div ref={box} className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 shrink-0 px-8 @max-md:px-4" style={{ height: `${split}%` }}>
          <div className="h-full overflow-hidden rounded-lg">
            <Editor
              value={tab.sql}
              engine={conn.engine}
              tables={names}
              cols={cols}
              onChange={(v) => write(tab.id, v)}
              onRun={run}
              onPick={setPart}
              view={(v) => (ed.current = v)}
            />
          </div>
        </div>
        <div
          role="separator"
          aria-orientation="horizontal"
          onMouseDown={drag}
          className="group flex h-3 shrink-0 cursor-row-resize items-center justify-center"
        >
          <span className="h-1 w-10 rounded-full group-hover:bg-border" />
        </div>
        <Results
          key={out.run}
          list={out.list}
          error={out.error}
          conn={conn}
          db={out.db}
          on={on}
          busy={busy}
          dirty={dirty}
          onSaved={(i, g) => setOut((o) => ({ ...o, list: o.list.map((x, j) => (j === i ? g : x)) }))}
          onDirty={setDirty}
        />
      </div>
    </div>
  )
}
