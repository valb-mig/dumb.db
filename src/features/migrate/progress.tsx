import { Check, Circle, Loader2, X } from "lucide-react"

import { count } from "@/lib/format"
import { cn } from "@/lib/utils"

export interface Item {
  done: number
  total: number | null
  state: string
}

export function Progress({ order, items }: { order: string[]; items: Record<string, Item> }) {
  return (
    <div className="max-h-44 overflow-y-auto border-t px-5 py-3">
      {order.map((t) => {
        const it = items[t]
        const pct = it?.total ? Math.min(100, (it.done / it.total) * 100) : it?.state === "done" ? 100 : 0
        return (
          <div key={t} className="grid h-7 grid-cols-[16px_minmax(0,220px)_minmax(0,1fr)_auto] items-center gap-3 text-[12.5px]">
            {!it ? (
              <Circle className="size-3 text-faint" />
            ) : it.state === "done" ? (
              <Check className="size-3.5 text-muted-foreground" />
            ) : it.state === "running" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <X className="size-3.5 text-removed" />
            )}
            <span className={cn("truncate", !it && "text-faint")}>{t}</span>
            <span className="h-1 overflow-hidden rounded-full bg-raised">
              <span className={cn("block h-full rounded-full", it?.state === "done" ? "bg-strong" : "bg-foreground")} style={{ width: `${pct}%` }} />
            </span>
            <span className="font-mono text-[11px] text-faint tabular-nums">
              {it ? `${count(it.done)}${it.total != null ? ` / ${count(Math.max(it.total, it.done))}` : ""}` : "na fila"}
            </span>
          </div>
        )
      })}
    </div>
  )
}
