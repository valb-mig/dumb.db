import { Bot, History } from "lucide-react"
import { useState } from "react"

import { Search } from "@/components/search"
import { cn } from "@/lib/utils"
import { useAgent } from "@/stores/agent"
import { key, useConns } from "@/stores/conns"
import { type Tab, useTabs } from "@/stores/tabs"

import { List } from "./list"
import { DbPicker } from "./picker"
import { Tree } from "./tree"

const useKind = (k: Tab["kind"]) => useTabs((s) => s.tabs.find((t) => t.id === s.active)?.kind === k)

function Agent() {
  const open = useTabs((s) => s.open)
  const on = useKind("agent")
  const n = useAgent((s) => s.asks.length)
  const mcp = useAgent((s) => s.mcp)
  const note = n ? `${n} ${n === 1 ? "pedido espera" : "pedidos esperam"} você` : mcp?.error ? "Com erro" : mcp?.on || mcp?.away ? "Ligado" : "Desligado"

  return (
    <button
      onClick={() => open({ kind: "agent" })}
      className={cn("flex min-h-12 items-center gap-3 rounded-md px-2 py-1 text-left hover:bg-hover", on && "bg-raised")}
    >
      <Bot className={cn("size-4 shrink-0", on && "text-pencil")} />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Agente</span>
        <span className={cn("block truncate text-[13px] text-faint", !!n && "text-pencil", !n && mcp?.error && "text-removed")}>{note}</span>
      </span>
      {!!n && <span className="size-2 shrink-0 rounded-full bg-pencil" />}
    </button>
  )
}

function Past({ id }: { id: string }) {
  const open = useTabs((s) => s.open)
  const on = useKind("history")
  return (
    <button
      onClick={() => open({ kind: "history", conn: id })}
      className={cn(
        "flex h-[34px] items-center gap-2 rounded-md px-2 text-[15px] text-muted-foreground hover:bg-hover",
        on && "bg-raised font-semibold text-foreground",
      )}
    >
      <History className={cn("size-4", on ? "text-pencil" : "text-faint")} />
      Histórico
    </button>
  )
}

export function Side() {
  const id = useConns((s) => s.active)
  const n = useConns((s) => (s.active && s.db[s.active] ? s.tables[key(s.active, s.db[s.active])]?.length : undefined))
  const [filter, setFilter] = useState("")

  return (
    <aside className="flex min-h-0 flex-col border-r bg-rail max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:z-40 max-md:w-[272px] max-md:max-w-[calc(100%-3rem)]">
      <List />
      {id && <DbPicker id={id} />}
      {n !== undefined && <Search value={filter} onChange={setFilter} hint={`Procurar em ${n} ${n === 1 ? "tabela" : "tabelas"}`} className="mx-3 shrink-0" />}
      {id ? <Tree filter={filter} /> : <div className="flex-1" />}
      <div className="flex shrink-0 flex-col gap-0.5 border-t px-3 py-2">
        {id && <Past id={id} />}
        <Agent />
      </div>
    </aside>
  )
}
