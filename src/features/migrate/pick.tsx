import { useDeferredValue, useEffect, useMemo, useState } from "react"

import { Choice } from "@/components/choice"
import { Section } from "@/components/page"
import { Search } from "@/components/search"
import { Checkbox } from "@/components/ui/checkbox"
import { size } from "@/lib/format"
import { ipc } from "@/lib/ipc"
import type { Table } from "@/lib/types"
import { cn } from "@/lib/utils"

const system = ["information_schema", "performance_schema", "mysql", "sys", "percona"]

export interface Sel {
  db: string
  tables: string[]
}

export function Pick({ conn, dbs, sel, setSel }: { conn: string; dbs: string[]; sel: Sel; setSel: (s: Sel) => void }) {
  const [list, setList] = useState<Table[] | null>(null)
  const [f, setF] = useState("")
  const q = useDeferredValue(f.trim().toLowerCase())

  useEffect(() => {
    let on = true
    setList(null)
    ipc.tables(conn, sel.db).then((t) => on && setList(t.filter((x) => !x.view)))
    return () => {
      on = false
    }
  }, [conn, sel.db])

  const picked = useMemo(() => new Set(sel.tables), [sel.tables])
  const shown = useMemo(() => (q ? (list ?? []).filter((t) => t.name.toLowerCase().includes(q)) : (list ?? [])), [list, q])
  const some = shown.filter((t) => picked.has(t.name)).length

  const flip = (t: string) => setSel({ ...sel, tables: picked.has(t) ? sel.tables.filter((x) => x !== t) : [...sel.tables, t] })
  const all = (on: boolean) => {
    const names = new Set(shown.map((t) => t.name))
    const rest = sel.tables.filter((t) => !names.has(t))
    setSel({ ...sel, tables: on ? [...rest, ...names] : rest })
  }

  return (
    <Section
      title="Tabelas"
      right={
        <span className="text-faint">
          {sel.tables.length} de {list?.length ?? "…"}
        </span>
      }
    >
      <div className="flex gap-3">
        <Search value={f} onChange={setF} hint="Procurar tabela" className="h-[34px] flex-1" />
        <Choice
          value={sel.db}
          items={dbs.filter((d) => !system.includes(d)).map((d) => [d, d])}
          onChange={(db) => setSel({ db, tables: [] })}
          className="max-w-40"
        />
      </div>
      <div>
        {!!shown.length && (
          <label className="flex h-9 items-center gap-3 border-t text-faint hover:text-foreground">
            <Checkbox checked={some === shown.length} indeterminate={some > 0 && some < shown.length} onCheckedChange={(v) => all(!!v)} />
            {q ? "Todas as encontradas" : "Todas"}
          </label>
        )}
        {shown.map((t) => {
          const on = picked.has(t.name)
          return (
            <label
              key={t.name}
              className={cn(
                "flex h-9 items-center gap-3 border-t text-muted-foreground [contain-intrinsic-height:36px] [content-visibility:auto] hover:text-foreground",
                on && "font-medium text-foreground",
              )}
            >
              <Checkbox checked={on} onCheckedChange={() => flip(t.name)} />
              <span className="min-w-0 flex-1 truncate">{t.name}</span>
              <span className="shrink-0 text-[13px] font-normal text-faint">{size(t.size)}</span>
            </label>
          )
        })}
      </div>
    </Section>
  )
}
