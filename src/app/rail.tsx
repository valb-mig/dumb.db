import { Bot, Database, History, Pin, Plus, Settings } from "lucide-react"
import type { ReactNode } from "react"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { useAgent } from "@/stores/agent"
import { useTabs } from "@/stores/tabs"
import { type Panel, useUi } from "@/stores/ui"

function Item({ tip, on, onClick, children, badge }: { tip: string; on?: boolean; onClick: () => void; children: ReactNode; badge?: number }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            onClick={onClick}
            className={cn(
              "relative flex size-12 items-center justify-center text-faint transition-colors hover:text-foreground [&_svg]:size-[18px]",
              on && "text-foreground before:absolute before:inset-y-3 before:left-0 before:w-0.5 before:rounded-r before:bg-foreground",
            )}
          />
        }
      >
        {children}
        {!!badge && (
          <span className="absolute top-2.5 right-2.5 flex size-3.5 items-center justify-center rounded-full bg-foreground text-[9px] font-semibold text-background">
            {badge}
          </span>
        )}
      </TooltipTrigger>
      <TooltipContent side="right">{tip}</TooltipContent>
    </Tooltip>
  )
}

export function Rail() {
  const panel = useUi((s) => s.panel)
  const side = useUi((s) => s.side)
  const toggle = useUi((s) => s.toggle)
  const open = useTabs((s) => s.open)
  const setPrefs = useUi((s) => s.setPrefs)
  const queue = useAgent((s) => s.asks.length)
  const go = (p: Panel) => () => toggle(p)
  const on = (p: Panel) => side && panel === p

  return (
    <nav className="flex flex-col items-center border-r bg-rail">
      <div className="flex h-10 items-center">
        <span className="flex size-6 items-center justify-center rounded-md bg-foreground font-mono text-[11px] font-semibold text-background">d.</span>
      </div>
      <Item tip="Banco" on={on("db")} onClick={go("db")}>
        <Database />
      </Item>
      <Item tip="Fixadas" on={on("pins")} onClick={go("pins")}>
        <Pin />
      </Item>
      <Item tip="Histórico" on={on("history")} onClick={go("history")}>
        <History />
      </Item>
      <Item tip="Agente" badge={queue} onClick={() => open({ kind: "agent" })}>
        <Bot />
      </Item>
      <div className="mt-auto" />
      <Item tip="Nova conexão" onClick={() => open({ kind: "conn", conn: "" })}>
        <Plus />
      </Item>
      <Item tip="Configurações" onClick={() => setPrefs(true)}>
        <Settings />
      </Item>
    </nav>
  )
}
