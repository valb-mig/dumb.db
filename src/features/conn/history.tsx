import { useEffect, useState } from "react"

import { ipc } from "@/lib/ipc"
import type { Entry } from "@/lib/types"
import { cn } from "@/lib/utils"
import { useConns } from "@/stores/conns"
import { nextQuery, useTabs } from "@/stores/tabs"

export function History({ filter }: { filter: string }) {
  const active = useConns((s) => s.active)
  const [list, setList] = useState<Entry[]>([])
  const open = useTabs((s) => s.open)
  const tabs = useTabs((s) => s.tabs)

  useEffect(() => {
    if (active) ipc.history(active).then(setList)
  }, [active])

  const f = filter.trim().toLowerCase()
  const hit = list.filter((e) => e.sql.toLowerCase().includes(f))
  if (!hit.length) return <p className="px-4 py-6 text-xs text-faint">Nada no histórico.</p>

  return (
    <div className="py-2">
      {hit.map((e) => (
        <button
          key={e.id}
          onClick={() => active && open({ kind: "query", conn: active, db: e.db, title: nextQuery(tabs), sql: e.sql })}
          className="mx-2 flex w-[calc(100%-16px)] flex-col gap-0.5 rounded-md px-2 py-1.5 text-left hover:bg-hover"
        >
          <span className={cn("line-clamp-2 font-mono text-[11.5px] text-muted-foreground", !e.ok && "text-removed/80")}>{e.sql}</span>
          <span className="text-[10.5px] text-faint">
            {e.at.slice(11, 16)}
            {e.db ? ` · ${e.db}` : ""}
          </span>
        </button>
      ))}
    </div>
  )
}
