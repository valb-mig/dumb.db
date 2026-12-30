import { Plus } from "lucide-react"
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { Export } from "@/components/export"
import { Origin } from "@/components/origin"
import { Seg } from "@/components/seg"
import { Strip } from "@/components/strip"
import { Button } from "@/components/ui/button"
import { ed } from "@/features/grid/ed"
import { Grid, type Line, type Model } from "@/features/grid/grid"
import { rules } from "@/lib/conn"
import { count, size as weight } from "@/lib/format"
import { ipc } from "@/lib/ipc"
import { copy } from "@/lib/out"
import type { Fail, Grid as Data, Shape } from "@/lib/types"
import { key, useConns } from "@/stores/conns"
import { type Tab, useTabs } from "@/stores/tabs"

import { Changes } from "./changes"
import { Filter } from "./filter"
import * as P from "./pending"

const ShapeView = lazy(() => import("./shape"))

type T = Extract<Tab, { kind: "table" }>

type Mode = "data" | "shape"

const LIMIT = 1000
let seq = 0

export function TableView({ tab, on }: { tab: T; on: boolean }) {
  const conn = useConns((s) => s.list.find((c) => c.id === tab.conn))
  const info = useConns((s) => s.tables[key(tab.conn, tab.db)]?.find((t) => t.name === tab.table))
  const hold = useTabs((s) => s.hold)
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

  useEffect(() => hold(tab.id, size ? "Fechar e descartar as alterações não salvas?" : null), [size, hold, tab.id])

  const load = useCallback(async () => {
    setError(null)
    try {
      const g = await ipc.page(tab.conn, target, { filter: filter || null, sort, limit: LIMIT, offset })
      setGrid(g)
      setP(P.empty())
    } catch (e) {
      setError((e as Fail).message ?? String(e))
    }
  }, [tab.conn, target, filter, sort, offset])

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
    if (size && !confirm("Descartar as alterações não salvas?")) return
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

  const editable = pk.length > 0

  const m = useMemo<Model | null>(() => {
    if (!grid || !conn) return null
    const me = rules(conn, tab.db).me
    const mask = new Set(conn.mask.filter((s) => s.db === tab.db && s.table === tab.table).map((s) => s.col))
    const at = new Map(grid.cols.map((c, i) => [c.name, i]))
    const raw = (i: number, col: string) => grid.rows[i]?.[at.get(col) ?? -1] ?? null
    const gone = new Set(p.removed)
    return {
      lines,
      pk,
      base: offset,
      sort,
      hidden: (c) => mask.has(c.name),
      onSort: (col) => {
        if (size && !confirm("Descartar as alterações não salvas?")) return
        setSort(sort?.[0] === col ? (sort[1] ? [col, false] : null) : [col, true])
      },
      get: (l, col) => {
        if (l.kind === "new") return p.added.find((a) => a.id === l.id)?.row[col] ?? null
        return P.dirty(p, l.i, col) ? p.edits[l.i][col] : raw(l.i, col)
      },
      was: (l, col) => (l.kind === "row" && P.dirty(p, l.i, col) ? raw(l.i, col) : undefined),
      mark: (l) => (l.kind === "new" ? "new" : gone.has(l.i) ? "gone" : null),
      can: (l) => pk.length > 0 && (l.kind === "new" ? me.insert : me.update && !gone.has(l.i)),
      edit: (l, col, v) => setP((s) => (l.kind === "row" ? P.edit(s, grid, l.i, col, v) : P.fill(s, l.id, col, v))),
      remove: pk.length && me.delete ? (l) => setP((s) => (l.kind === "row" ? P.remove(s, l.i) : P.drop(s, l.id))) : undefined,
      copy: (x, f, head) => copy(tab.conn, { kind: "rows", ...x }, f, head),
      ed: (col) => ed(shape?.columns.find((c) => c.name === col)),
      save: `cols/${tab.conn}/${tab.db}/${tab.table}`,
    }
  }, [grid, conn, tab, lines, pk, offset, sort, size, p, shape])

  if (!conn) return null
  const note = [info?.rows != null && `${count(info.rows)} ${info.rows === 1 ? "linha" : "linhas"}`, weight(info?.size)].filter(Boolean).join(", ")

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <Strip
        title={tab.table}
        note={
          <>
            <Origin conn={conn} db={tab.db} />
            {note && <span>{note}</span>}
          </>
        }
        actions={
          <>
            <Seg<Mode>
              value={mode}
              onChange={setMode}
              items={[
                ["data", "Dados"],
                ["shape", "Estrutura"],
              ]}
            />
            <Export conn={tab.conn} src={{ kind: "table", target, filter: filter || null, sort }} name={tab.table} />
            {mode === "data" && editable && me?.insert && (
              <Button variant="outline" title="Nova linha" onClick={() => setP((s) => P.add(s, `n${++seq}`))}>
                <Plus />
                <span className="@max-xl:hidden">Nova linha</span>
              </Button>
            )}
          </>
        }
      >
        {mode === "data" && (
          <Filter
            filter={filter}
            onFilter={(f) => guard(() => (setOffset(0), setFilter(f)))()}
            from={grid?.rows.length ? offset + 1 : 0}
            to={offset + (grid?.rows.length ?? 0)}
            total={filter ? null : (info?.rows ?? null)}
            more={(grid?.rows.length ?? 0) === LIMIT}
            onPage={(d) => guard(() => setOffset(Math.max(0, offset + d * LIMIT)))()}
            onReload={guard(fresh)}
          />
        )}
      </Strip>
      {mode === "shape" ? (
        <Suspense>{shape && <ShapeView s={shape} engine={conn.engine} />}</Suspense>
      ) : error ? (
        <p className="min-h-0 flex-1 overflow-auto px-8 py-4 font-mono text-[13px] whitespace-pre-wrap text-removed select-text @max-md:px-4">{error}</p>
      ) : (
        <div className="min-h-0 flex-1">{grid && m && <Grid grid={grid} m={m} />}</div>
      )}
      {shape && !editable && mode === "data" && (
        <p className="pointer-events-none absolute right-4 bottom-3 rounded-md border bg-background px-2 py-1 text-[13px] text-faint">
          Só leitura, a tabela não tem chave primária
        </p>
      )}
      <Changes
        n={size}
        rev={p}
        where={conn.name}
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
