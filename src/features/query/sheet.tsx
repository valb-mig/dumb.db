import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { ed } from "@/features/grid/ed"
import { Grid, type Model } from "@/features/grid/grid"
import { Changes } from "@/features/table/changes"
import * as P from "@/features/table/pending"
import { rules } from "@/lib/conn"
import { ipc } from "@/lib/ipc"
import { copy } from "@/lib/out"
import type { Conn, Fail, Grid as Data, Shape } from "@/lib/types"
import { key, useConns } from "@/stores/conns"

import { batch, keys, patch, source } from "./edit"

interface Props {
  g: Data
  conn: Conn
  db: string | null
  on: boolean
  onSaved: (g: Data) => void
  onDirty: (d: boolean) => void
}

export function Sheet({ g, conn, db, on, onSaved, onDirty }: Props) {
  const src = useMemo(() => source(g, db), [g, db])
  const t = typeof src === "string" ? null : src
  const [shape, setShape] = useState<Shape | null>(null)
  const [p, setP] = useState(P.empty)
  const [sql, setSql] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  const tx = useConns((s) => (t ? (s.tables[key(conn.id, t.db)]?.find((x) => x.name === t.table)?.tx ?? true) : true))

  useEffect(() => {
    setShape(null)
    if (t) ipc.shape(conn.id, t).then(setShape, () => {})
  }, [conn.id, t])

  const pk = shape ? keys(g, shape) : null
  const why = typeof src === "string" ? src : typeof pk === "string" ? pk : t && !rules(conn, t.db).me.update ? "sem permissão de UPDATE" : null
  const ok = !why && Array.isArray(pk) && !!t
  const size = P.size(p)

  useEffect(() => onDirty(size > 0), [size, onDirty])
  useEffect(() => () => onDirty(false), [onDirty])

  const save = async () => {
    if (!ok || !size) return
    setBusy(true)
    try {
      await ipc.apply(conn.id, batch(p, g, t, pk))
      toast.success(`${size} ${size === 1 ? "alteração salva" : "alterações salvas"}`)
      onSaved(patch(g, p))
      setP(P.empty())
      setSql(null)
    } catch (e) {
      const f = e as Fail
      toast.error(f.kind === "conflict" ? (tx ? "Uma linha mudou no banco. Nada foi gravado." : "Uma linha mudou no banco.") : (f.message ?? String(e)), {
        description: f.kind === "conflict" ? f.message : undefined,
      })
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!on || !size) return
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault()
        save()
      }
    }
    window.addEventListener("keydown", k)
    return () => window.removeEventListener("keydown", k)
  })

  const m = useMemo<Model>(() => {
    const at = new Map(g.cols.map((c, i) => [c.name, i]))
    const raw = (i: number, col: string) => g.rows[i]?.[at.get(col) ?? -1] ?? null
    const mask = new Set(conn.mask.map((s) => `${s.db}.${s.table}.${s.col}`))
    const types = new Map(shape?.columns.map((c) => [c.name.toLowerCase(), c]))
    return {
      hidden: (c) => !!c.origin && mask.has(`${c.origin.table}.${c.origin.col}`),
      copy: (x, f, head) => copy(conn.id, { kind: "rows", ...x }, f, head),
      get: (l, col) => (l.kind !== "row" ? null : P.dirty(p, l.i, col) ? p.edits[l.i][col] : raw(l.i, col)),
      was: (l, col) => (l.kind === "row" && P.dirty(p, l.i, col) ? raw(l.i, col) : undefined),
      can: () => ok,
      edit: ok ? (l, col, v) => l.kind === "row" && setP((s) => P.edit(s, g, l.i, col, v)) : undefined,
      ed: (col) => ed(types.get(g.cols[at.get(col) ?? -1]?.origin?.col.toLowerCase() ?? "")),
    }
  }, [g, conn, shape, p, ok])

  return (
    <div className="relative min-h-0 flex-1">
      <Grid grid={g} m={m} />
      {why && g.cols.some((c) => c.origin) && (
        <p className="pointer-events-none absolute right-4 bottom-3 rounded-md border bg-background px-2 py-1 text-[13px] text-faint">Só leitura, {why}</p>
      )}
      <Changes
        n={size}
        rev={p}
        where={conn.name}
        sql={sql}
        busy={busy}
        tx={tx}
        onPreview={async () => ok && setSql(await ipc.preview(conn.id, batch(p, g, t, pk)))}
        onDrop={() => setP(P.empty())}
        onSave={save}
      />
    </div>
  )
}
