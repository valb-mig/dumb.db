import { Check, X } from "lucide-react"

import { count } from "@/lib/format"
import { cn } from "@/lib/utils"

export interface Item {
  done: number
  total: number | null
  state: string
}

function State({ it }: { it: Item | undefined }) {
  if (!it) return <span role="img" aria-label="Na fila" className="mx-auto size-2 rounded-full border-[1.5px] border-faint" />
  if (it.state === "done") return <Check aria-label="Pronta" className="size-4 text-added" />
  if (it.state === "running") return <span role="img" aria-label="Copiando" className="mx-auto size-2 rounded-full bg-pending" />
  return <X aria-label="Parou" className="size-4 text-removed" />
}

export function Progress({ order, items }: { order: string[]; items: Record<string, Item> }) {
  return (
    <div>
      {order.map((t) => {
        const it = items[t]
        const pct = it?.state === "done" ? 100 : it?.total ? Math.min(100, (it.done / it.total) * 100) : 0
        return (
          <div
            key={t}
            className={cn(
              "grid min-h-12 grid-cols-[16px_minmax(0,200px)_minmax(0,1fr)_190px] items-center gap-3 border-t text-muted-foreground @max-xl:grid-cols-[16px_minmax(0,1fr)_auto]",
              it?.state === "running" && "font-semibold text-foreground",
            )}
          >
            <State it={it} />
            <span className="truncate" title={t}>
              {t}
            </span>
            <span className={cn("h-1 overflow-hidden rounded-full @max-xl:hidden", it ? "bg-pencil-soft" : "bg-hover")}>
              <span className="block h-full origin-left rounded-full bg-pencil" style={{ transform: `scaleX(${pct / 100})` }} />
            </span>
            <span className="text-right text-[13px] font-normal text-faint">
              {it ? `${count(it.done)}${it.total != null && it.state !== "done" ? ` de ${count(Math.max(it.total, it.done))}` : " linhas"}` : "na fila"}
            </span>
          </div>
        )
      })}
    </div>
  )
}
