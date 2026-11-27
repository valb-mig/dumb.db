import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { ed } from "@/features/grid/ed"
import { Grid, type Model } from "@/features/grid/grid"
import { Changes } from "@/features/table/changes"
import * as P from "@/features/table/pending"
import { rules } from "@/lib/conn"
import { ipc } from "@/lib/ipc"
import { copy } from "@/lib/out"
import type { Col, Conn, Fail, Grid as Data, Shape } from "@/lib/types"
import { key, useConns } from "@/stores/conns"

import { batch, keys, patch, source } from "./edit"

interface Props {
  g: Data
  conn: Conn
  db: string | null
  on: boolean
  hidden: (c: Col) => boolean
  onSaved: (g: Data) => void
  onDirty: (d: boolean) => void
}

export function Sheet({ g, conn, db, on, hidden, onSaved, onDirty }: Props) {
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

  const real = (name: string) => g.cols.find((c) => c.name === name)?.origin?.col
  const m: Model = {
    hidden,
    copy: (x, f, head) => copy(conn.id, { kind: "rows", ...x }, f, head),
    get: (l, col) => (l.kind === "row" ? P.value(p, g, l.i, col) : null),
    was: (l, col) => (l.kind === "row" && P.dirty(p, l.i, col) ? g.rows[l.i][g.cols.findIndex((c) => c.name === col)] : undefined),
    can: () => ok,
    edit: ok ? (l, col, v) => l.kind === "row" && setP((s) => P.edit(s, g, l.i, col, v)) : undefined,
    ed: (col) => ed(shape?.columns.find((c) => c.name.toLowerCase() === real(col)?.toLowerCase())),
  }

  return (
    <div className="relative min-h-0 flex-1">
      <Grid grid={g} m={m} />
      {why && g.cols.some((c) => c.origin) && <p className="pointer-events-none absolute right-4 bottom-3 text-[11px] text-faint">só leitura · {why}</p>}
      <Changes
        n={size}
        sql={sql}
        busy={busy}
        tx={tx}
        onPreview={() => ok && ipc.preview(conn.id, batch(p, g, t, pk)).then(setSql)}
        onDrop={() => setP(P.empty())}
        onSave={save}
      />
    </div>
  )
}
