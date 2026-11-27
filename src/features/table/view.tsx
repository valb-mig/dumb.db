import { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { ed } from "@/features/grid/ed"
import { Grid, type Line } from "@/features/grid/grid"
import { rules } from "@/lib/conn"
import { ipc } from "@/lib/ipc"
import { copy } from "@/lib/out"
import type { Cell, Col, Fail, Format, Grid as Data, Shape } from "@/lib/types"
import { key, useConns } from "@/stores/conns"
import type { Tab } from "@/stores/tabs"
import { useUi } from "@/stores/ui"

import { Changes } from "./changes"
import * as P from "./pending"
import { ShapeView } from "./shape"
import { type Mode, Toolbar } from "./toolbar"

type T = Extract<Tab, { kind: "table" }>

const LIMIT = 1000
let seq = 0

export function TableView({ tab, on, onDirty }: { tab: T; on: boolean; onDirty: (d: boolean) => void }) {
  const conn = useConns((s) => s.list.find((c) => c.id === tab.conn))
  const info = useConns((s) => s.tables[key(tab.conn, tab.db)]?.find((t) => t.name === tab.table))
  const stat = useUi((s) => s.stat)
  const [mode, setMode] = useState<Mode>("data")
  const [filter, setFilter] = useState("")
  const [sort, setSort] = useState<[string, boolean] | null>(null)
  const [offset, setOffset] = useState(0)
  const [grid, setGrid] = useState<Data | null>(null)
  const [shape, setShape] = useState<Shape | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [p, setP] = useState(P.empty)
  const [sql, setSql] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)

  const target = useMemo(() => ({ db: tab.db, table: tab.table }), [tab.db, tab.table])
  const pk = useMemo(() => shape?.columns.filter((c) => c.pk).map((c) => c.name) ?? [], [shape])
  const me = conn ? rules(conn, tab.db).me : null
  const size = P.size(p)

  useEffect(() => onDirty(size > 0), [size, onDirty])

  const load = useCallback(async () => {
    setError(null)
    try {
      const g = await ipc.page(tab.conn, target, { filter: filter || null, sort, limit: LIMIT, offset })
      setGrid(g)
      setP(P.empty())
      stat(tab.id, { rows: g.rows.length, ms: g.ms, src: { kind: "table", target, filter: filter || null, sort }, name: tab.table })
    } catch (e) {
      setError((e as Fail).message ?? String(e))
    }
  }, [tab.conn, tab.id, tab.table, target, filter, sort, offset, stat])

  useEffect(() => {
    load()
  }, [load])

  const scan = useCallback(() => {
    ipc
      .shape(tab.conn, target)
      .then(setShape)
      .catch(() => {})
  }, [tab.conn, target])

  useEffect(scan, [scan])

  const stale = !!grid && !!shape && grid.cols.some((c) => !shape.columns.some((s) => s.name === c.name))

  useEffect(() => {
    if (stale) scan()
  }, [stale, scan])

  const fresh = () => {
    load()
    scan()
  }

  const guard = (fn: () => void) => () => {
    if (size && !confirm("Descartar as alterações pendentes?")) return
    fn()
  }

  const save = async () => {
    if (!grid || !size) return
    setBusy(true)
    try {
      await ipc.apply(tab.conn, P.batch(p, grid, target, pk))
      toast.success(`${size} ${size === 1 ? "alteração salva" : "alterações salvas"}`)
      await load()
    } catch (e) {
      const f = e as Fail
      const lost = info?.tx === false ? "Uma linha mudou no banco." : "Uma linha mudou no banco. Nada foi gravado."
      toast.error(f.kind === "conflict" ? lost : (f.message ?? String(e)), {
        description: f.kind === "conflict" ? f.message : undefined,
      })
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!on) return
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault()
        save()
      }
      if (e.key === "F5") {
        e.preventDefault()
        guard(fresh)()
      }
    }
    window.addEventListener("keydown", k)
    return () => window.removeEventListener("keydown", k)
  })

  const lines = useMemo<Line[] | undefined>(
    () => (grid ? [...p.added.map((a): Line => ({ kind: "new", id: a.id })), ...grid.rows.map((_, i): Line => ({ kind: "row", i }))] : undefined),
    [grid, p.added],
  )

  if (!conn) return null
  const editable = pk.length > 0
  const hidden = (c: Col) => conn.mask.some((s) => s.db === tab.db && s.table === tab.table && s.col === c.name)

  const m = grid && {
    lines,
    pk,
    base: offset,
    sort,
    hidden,
    onSort: (col: string) => guard(() => setSort(sort?.[0] === col ? (sort[1] ? [col, false] : null) : [col, true]))(),
    get: (l: Line, col: string): Cell => (l.kind === "row" ? P.value(p, grid, l.i, col) : (p.added.find((a) => a.id === l.id)?.row[col] ?? null)),
    was: (l: Line, col: string) => {
      if (l.kind !== "row" || !P.dirty(p, l.i, col)) return undefined
      return grid.rows[l.i][grid.cols.findIndex((c) => c.name === col)]
    },
    mark: (l: Line) => (l.kind === "new" ? "new" : p.removed.includes(l.i) ? "gone" : null),
    can: (l: Line) => editable && (l.kind === "new" ? !!me?.insert : !!me?.update && !p.removed.includes(l.i)),
    edit: (l: Line, col: string, v: Cell) => setP((s) => (l.kind === "row" ? P.edit(s, grid, l.i, col, v) : P.fill(s, l.id, col, v))),
    remove: editable && me?.delete ? (l: Line) => setP((s) => (l.kind === "row" ? P.remove(s, l.i) : P.drop(s, l.id))) : undefined,
    copy: (x: { cols: Col[]; rows: Cell[][] }, f: Format, head: boolean) => copy(tab.conn, { kind: "rows", ...x }, f, head),
    ed: (col: string) => ed(shape?.columns.find((c) => c.name === col)),
    save: `cols/${tab.conn}/${tab.db}/${tab.table}`,
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <Toolbar
        mode={mode}
        setMode={setMode}
        filter={filter}
        onFilter={(f) => guard(() => (setOffset(0), setFilter(f)))()}
        from={grid?.rows.length ? offset + 1 : 0}
        to={offset + (grid?.rows.length ?? 0)}
        total={filter ? null : (info?.rows ?? null)}
        more={(grid?.rows.length ?? 0) === LIMIT}
        onPage={(d) => guard(() => setOffset(Math.max(0, offset + d * LIMIT)))()}
        onReload={guard(fresh)}
        onAdd={editable && me?.insert ? () => setP((s) => P.add(s, `n${++seq}`)) : undefined}
      />
      {mode === "shape" ? (
        shape ? (
          <ShapeView s={shape} />
        ) : (
          <div className="flex-1" />
        )
      ) : error ? (
        <div className="flex-1 overflow-auto px-6 py-5">
          <p className="font-mono text-[12px] whitespace-pre-wrap text-removed select-text">{error}</p>
        </div>
      ) : grid && m ? (
        <div className="min-h-0 flex-1">
          <Grid grid={grid} m={m} />
        </div>
      ) : (
        <div className="flex-1" />
      )}
      {shape && !editable && mode === "data" && (
        <p className="pointer-events-none absolute right-4 bottom-3 text-[11px] text-faint">sem chave primária · só leitura</p>
      )}
      <Changes
        n={size}
        sql={sql}
        busy={busy}
        tx={info?.tx ?? true}
        onPreview={() => grid && ipc.preview(tab.conn, P.batch(p, grid, target, pk)).then(setSql)}
        onDrop={() => setP(P.empty())}
        onSave={save}
      />
    </div>
  )
}
