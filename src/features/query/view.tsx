import type { EditorView } from "@codemirror/view"
import { Check, ChevronDown, Play } from "lucide-react"
import { useCallback, useMemo, useRef, useState } from "react"

import { Dot } from "@/app/dot"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { color } from "@/lib/conn"
import { ipc } from "@/lib/ipc"
import type { Column, Fail, Grid } from "@/lib/types"
import { key, useConns } from "@/stores/conns"
import { type Tab, useTabs } from "@/stores/tabs"
import { useUi } from "@/stores/ui"

import { Editor } from "./editor"
import { Results } from "./results"

type Q = Extract<Tab, { kind: "query" }>

const lang = { mysql: "mysql", postgres: "postgresql", sqlite: "sqlite" } as const

export function QueryView({ tab, on, onDirty }: { tab: Q; on: boolean; onDirty: (d: boolean) => void }) {
  const conn = useConns((s) => s.list.find((c) => c.id === tab.conn))
  const live = useConns((s) => s.live[tab.conn])
  const tables = useConns((s) => (tab.db ? s.tables[key(tab.conn, tab.db)] : undefined))
  const write = useTabs((s) => s.write)
  const stat = useUi((s) => s.stat)
  const show = useUi((s) => s.show)
  const [list, setList] = useState<Grid[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [split, setSplit] = useState(42)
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
    if (dirty && !confirm("Descartar as alterações pendentes?")) return
    setBusy(true)
    setError(null)
    try {
      setList(await ipc.query(tab.conn, tab.db, sql))
    } catch (e) {
      setList([])
      setError((e as Fail).message ?? String(e))
      stat(tab.id, null)
    } finally {
      setBusy(false)
    }
  }

  const mark = useCallback(
    (d: boolean) => {
      setDirty(d)
      onDirty(d)
    },
    [onDirty],
  )

  const pick = (g: Grid) =>
    stat(tab.id, {
      rows: g.cols.length ? g.rows.length : (g.affected ?? 0),
      ms: g.ms,
      src: g.cols.length ? { kind: "rows", cols: g.cols, rows: g.rows } : undefined,
      name:
        g.cols
          .find((c) => c.origin)
          ?.origin?.table.split(".")
          .pop() ?? "resultado",
    })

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

  if (!conn) return null

  return (
    <div ref={box} className="flex min-h-0 flex-1 flex-col">
      <div className="relative flex min-h-0 flex-col" style={{ height: `${split}%` }}>
        <div className="min-h-0 flex-1">
          <Editor
            value={tab.sql}
            engine={conn.engine}
            tables={tables?.map((t) => t.name) ?? []}
            cols={cols}
            onChange={(v) => write(tab.id, v)}
            onRun={run}
            view={(v) => (ed.current = v)}
          />
        </div>
        <div className="flex h-11 shrink-0 items-center gap-2 px-4 @max-md:px-2">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button className="flex h-7 min-w-0 items-center gap-2 rounded-md px-2 text-[12.5px] whitespace-nowrap hover:bg-hover aria-expanded:bg-hover" />
              }
            >
              <Dot color={color(conn)} />
              <span className="truncate font-medium @max-md:hidden">{conn.name}</span>
              <span className="text-faint @max-md:hidden">/</span>
              <span className="truncate text-muted-foreground">{tab.db ?? "—"}</span>
              <ChevronDown className="size-3.5 shrink-0 text-faint" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-52">
              {(live?.dbs ?? []).map((d) => (
                <DropdownMenuItem key={d} onClick={() => setDb(d)} className="font-mono text-xs">
                  {d}
                  {d === tab.db && <Check className="ml-auto size-3.5" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <div className="ml-auto flex shrink-0">
            <Button size="sm" onClick={() => run(null)} disabled={busy} className="rounded-r-none">
              <Play className="size-3" />
              Executar
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button size="sm" className="rounded-l-none border-l border-background/20 px-1.5" />}>
                <ChevronDown className="size-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={selection}>Executar seleção</DropdownMenuItem>
                <DropdownMenuItem onClick={tidy}>Formatar</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => show("history")}>Histórico</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
      <div onMouseDown={drag} className="relative h-px shrink-0 cursor-row-resize bg-border after:absolute after:inset-x-0 after:-inset-y-1.5" />
      <Results
        list={list}
        error={error}
        conn={conn}
        db={tab.db}
        on={on}
        dirty={dirty}
        onPick={pick}
        onSaved={(i, g) => setList((s) => s.map((x, j) => (j === i ? g : x)))}
        onDirty={mark}
      />
    </div>
  )
}
