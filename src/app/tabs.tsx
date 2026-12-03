import { Bot, Plug, Plus, SquareTerminal, Table2, X } from "lucide-react"
import { useEffect, useRef } from "react"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { color, loud } from "@/lib/conn"
import { cn } from "@/lib/utils"
import { sideways } from "@/lib/wheel"
import { useConns } from "@/stores/conns"
import { type Tab, nextQuery, useTabs } from "@/stores/tabs"

const icons = { table: Table2, query: SquareTerminal, conn: Plug, agent: Bot }

function title(t: Tab, name: (id: string) => string | undefined) {
  if (t.kind === "table") return t.table
  if (t.kind === "query") return t.title
  if (t.kind === "conn") return name(t.conn) ?? "Nova conexão"
  return "Agente"
}

export function Tabs({ dirty }: { dirty: Record<string, boolean> }) {
  const { tabs, active, focus, close, open } = useTabs()
  const list = useConns((s) => s.list)
  const cur = useConns((s) => s.active)
  const db = useConns((s) => s.db)
  const name = (id: string) => list.find((c) => c.id === id)?.name
  const strip = useRef<HTMLDivElement>(null)

  useEffect(() => {
    strip.current?.querySelector("[data-on]")?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [active, tabs.length])

  const shut = (id: string) => (!dirty[id] || confirm("Fechar e descartar as alterações pendentes?")) && close(id)

  const add = () => cur && open({ kind: "query", conn: cur, db: db[cur] ?? null, title: nextQuery(tabs), sql: "" })

  return (
    <div className="flex h-10 shrink-0 items-stretch border-b bg-card">
      <div ref={strip} onWheel={sideways} className="flex min-w-0 overflow-x-auto [scrollbar-width:none]">
        {tabs.map((t) => {
          const Icon = icons[t.kind]
          const c = "conn" in t ? list.find((x) => x.id === t.conn) : undefined
          const on = t.id === active
          return (
            <div
              key={t.id}
              data-on={on || undefined}
              onClick={() => focus(t.id)}
              onAuxClick={(e) => e.button === 1 && shut(t.id)}
              className={cn(
                "group relative flex w-44 min-w-28 cursor-default items-center gap-2 border-r px-3 text-[13px] text-muted-foreground @max-md:px-2.5",
                on ? "bg-background text-foreground" : "hover:text-foreground",
              )}
            >
              {loud(c) && <span className="absolute inset-x-0 top-0 h-px" style={{ background: color(c) }} />}
              <Icon className="size-3.5 shrink-0 text-faint" />
              <span className="truncate">{title(t, name)}</span>
              {c && c.id !== cur && t.kind !== "conn" && (
                <span className="max-w-[40%] shrink-0 truncate text-[11px] text-faint">{c.name.split("·").pop()?.trim()}</span>
              )}
              <span className="ml-auto flex size-4 shrink-0 items-center justify-center">
                {dirty[t.id] && <span className="size-1.5 rounded-full bg-pending group-hover:hidden" />}
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    shut(t.id)
                  }}
                  className={cn(
                    "rounded text-faint hover:text-foreground",
                    dirty[t.id] ? "hidden group-hover:block" : on ? "block" : "hidden group-hover:block",
                  )}
                >
                  <X className="size-3.5" />
                </button>
              </span>
            </div>
          )
        })}
      </div>
      <div className="flex items-center px-2">
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                onClick={add}
                disabled={!cur}
                className="flex size-6 items-center justify-center rounded-full bg-raised text-muted-foreground hover:text-foreground disabled:opacity-40"
              />
            }
          >
            <Plus className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent>Nova consulta · Ctrl+T</TooltipContent>
        </Tooltip>
      </div>
    </div>
  )
}
