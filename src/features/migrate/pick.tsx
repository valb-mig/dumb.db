import { ChevronRight, Search, Table2 } from "lucide-react"
import { useEffect, useState } from "react"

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
  const [open, setOpen] = useState<Record<string, boolean>>({ [sel.db]: true })
  const [lists, setLists] = useState<Record<string, Table[]>>({})
  const [f, setF] = useState("")

  const load = (db: string) => !lists[db] && ipc.tables(conn, db).then((t) => setLists((s) => ({ ...s, [db]: t.filter((x) => !x.view) })))

  useEffect(() => {
    load(sel.db)
  }, [conn])

  const toggle = (db: string, t: string) => {
    const base = sel.db === db ? sel.tables : []
    setSel({ db, tables: base.includes(t) ? base.filter((x) => x !== t) : [...base, t] })
  }

  const all = (db: string, on: boolean, shown: Table[]) => setSel({ db, tables: on ? shown.map((t) => t.name) : [] })
  const q = f.trim().toLowerCase()

  return (
    <div className="flex min-h-0 flex-col">
      <label className="mx-3 mt-3 mb-2 flex h-8 items-center gap-2 rounded-md border bg-background px-2 focus-within:border-strong">
        <Search className="size-3.5 text-faint" />
        <input
          value={f}
          onChange={(e) => setF(e.target.value)}
          placeholder="Filtrar tabelas"
          className="w-full bg-transparent text-[13px] outline-none placeholder:text-faint"
        />
      </label>
      <div className="min-h-0 flex-1 overflow-y-auto pb-3">
        {dbs
          .filter((d) => !system.includes(d))
          .map((db) => {
            const shown = (lists[db] ?? []).filter((t) => t.name.toLowerCase().includes(q))
            const picked = sel.db === db ? sel.tables.length : 0
            const isOpen = open[db] || (!!q && !!lists[db])
            return (
              <div key={db}>
                <div className="mx-2 flex h-7 items-center gap-2 rounded-md px-1.5 hover:bg-hover">
                  <button
                    onClick={() => {
                      load(db)
                      setOpen((s) => ({ ...s, [db]: !s[db] }))
                    }}
                    className="text-faint"
                  >
                    <ChevronRight className={cn("size-3.5 transition-transform", isOpen && "rotate-90")} />
                  </button>
                  <Checkbox
                    checked={picked > 0 && picked === shown.length}
                    indeterminate={picked > 0 && picked < shown.length}
                    onCheckedChange={(v) => all(db, !!v, shown)}
                    disabled={!lists[db]}
                  />
                  <span className="font-mono text-[12.5px]">{db}</span>
                  {picked > 0 && <span className="ml-auto font-mono text-[11px] text-faint">{picked}</span>}
                </div>
                {isOpen &&
                  shown.map((t) => (
                    <label
                      key={t.name}
                      className="mx-2 flex h-7 cursor-default items-center gap-2 rounded-md pr-2 pl-8 text-[13px] text-muted-foreground hover:bg-hover hover:text-foreground"
                    >
                      <Checkbox checked={sel.db === db && sel.tables.includes(t.name)} onCheckedChange={() => toggle(db, t.name)} />
                      <Table2 className="size-3.5 shrink-0 text-faint" />
                      <span className="truncate">{t.name}</span>
                      <span className="ml-auto shrink-0 font-mono text-[10.5px] text-faint">{size(t.size)}</span>
                    </label>
                  ))}
              </div>
            )
          })}
      </div>
    </div>
  )
}
