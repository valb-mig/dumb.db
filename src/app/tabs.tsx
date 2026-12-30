import { ArrowRightLeft, Bot, History, PanelLeft, Plus, Server, SquareTerminal, Table2, X } from "lucide-react"
import { useEffect, useRef } from "react"

import { Button } from "@/components/ui/button"
import { color } from "@/lib/conn"
import { cn } from "@/lib/utils"
import { sideways } from "@/lib/wheel"
import { useConns } from "@/stores/conns"
import { type Tab, useTabs } from "@/stores/tabs"
import { useUi } from "@/stores/ui"

const icons = { table: Table2, query: SquareTerminal, conn: Server, agent: Bot, history: History, migrate: ArrowRightLeft }

function title(t: Tab, name?: string) {
  if (t.kind === "table") return t.table
  if (t.kind === "query") return t.title
  if (t.kind === "conn") return name ?? "Nova conexão"
  if (t.kind === "history") return "Histórico"
  if (t.kind === "migrate") return `Migrar ${t.db}`
  return "Agente"
}

function Item({ t }: { t: Tab }) {
  const on = useTabs((s) => s.active === t.id)
  const held = useTabs((s) => !!s.held[t.id])
  const { focus, shut } = useTabs.getState()
  const c = useConns((s) => ("conn" in t ? s.list.find((x) => x.id === t.conn) : undefined))
  const Icon = icons[t.kind]

  return (
    <div
      data-on={on || undefined}
      onClick={() => focus(t.id)}
      onAuxClick={(e) => e.button === 1 && shut(t.id)}
      title={c ? `${title(t, c.name)} em ${c.name}` : undefined}
      className={cn(
        "group flex h-[30px] max-w-52 shrink-0 cursor-pointer items-center gap-2 rounded-md px-3 font-medium text-faint hover:text-foreground",
        on ? "bg-hover text-foreground" : "hover:bg-card",
      )}
    >
      <Icon className="size-3.5 shrink-0" style={c && { color: color(c) }} />
      <span className="truncate">{title(t, c?.name)}</span>
      {held && <span role="img" aria-label="Não salvo" className="size-2 shrink-0 rounded-full bg-pending group-hover:hidden" />}
      <button
        aria-label="Fechar aba"
        onClick={(e) => {
          e.stopPropagation()
          shut(t.id)
        }}
        className={cn("-mr-1 shrink-0 text-faint group-hover:block hover:text-foreground", (held || !on) && "hidden")}
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}

export function Tabs() {
  const tabs = useTabs((s) => s.tabs)
  const active = useTabs((s) => s.active)
  const ask = useTabs((s) => s.ask)
  const cur = useConns((s) => s.active)
  const db = useConns((s) => (s.active ? s.db[s.active] : undefined))
  const side = useUi((s) => s.side)
  const toggle = useUi((s) => s.toggle)
  const strip = useRef<HTMLDivElement>(null)

  useEffect(() => {
    strip.current?.querySelector("[data-on]")?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [active, tabs.length])

  return (
    <header className="flex h-11 shrink-0 items-center gap-2 px-4 @max-md:px-2">
      <Button variant="ghost" size="icon" aria-label={side ? "Recolher a lateral" : "Abrir a lateral"} title="Ctrl+B" onClick={toggle} className="text-faint">
        <PanelLeft />
      </Button>
      <div ref={strip} onWheel={sideways} className="flex min-w-0 gap-0.5 overflow-x-auto [scrollbar-width:none]">
        {tabs.map((t) => (
          <Item key={t.id} t={t} />
        ))}
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Nova consulta"
        title="Nova consulta, Ctrl+T"
        disabled={!cur}
        onClick={() => cur && ask(cur, db ?? null)}
        className="text-faint"
      >
        <Plus />
      </Button>
    </header>
  )
}
