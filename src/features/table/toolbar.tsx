import { ChevronLeft, ChevronRight, Filter, Plus, RefreshCw } from "lucide-react"
import { type ReactNode, useState } from "react"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { count } from "@/lib/format"
import { cn } from "@/lib/utils"

function Icon({ tip, onClick, children, off }: { tip: string; onClick: () => void; children: ReactNode; off?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            onClick={onClick}
            disabled={off}
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-hover hover:text-foreground disabled:opacity-30 [&_svg]:size-3.5"
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  )
}

export type Mode = "data" | "shape"

interface Props {
  mode: Mode
  setMode: (m: Mode) => void
  filter: string
  onFilter: (f: string) => void
  from: number
  to: number
  total: number | null
  more: boolean
  onPage: (dir: 1 | -1) => void
  onReload: () => void
  onAdd?: () => void
}

export function Toolbar(p: Props) {
  const [f, setF] = useState(p.filter)

  return (
    <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2 @max-md:px-3">
      <div className="flex gap-3 text-[13px]">
        {(["data", "shape"] as const).map((m) => (
          <button key={m} onClick={() => p.setMode(m)} className={cn("text-faint hover:text-foreground", p.mode === m && "text-foreground")}>
            {m === "data" ? "Dados" : "Estrutura"}
          </button>
        ))}
      </div>
      {p.mode === "data" && (
        <>
          <label className="flex h-7 max-w-sm min-w-0 flex-1 items-center gap-2 rounded-md border bg-card px-2 focus-within:border-strong @max-xl:order-last @max-xl:max-w-none @max-xl:basis-full">
            <Filter className="size-3.5 shrink-0 text-faint" />
            <input
              value={f}
              onChange={(e) => setF(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && p.onFilter(f)}
              onBlur={() => f !== p.filter && p.onFilter(f)}
              placeholder="WHERE"
              spellCheck={false}
              className="w-full min-w-0 bg-transparent font-mono text-[12px] outline-none placeholder:text-faint"
            />
          </label>
          <div className="ml-auto flex items-center gap-1">
            <Icon tip="Recarregar · F5" onClick={p.onReload}>
              <RefreshCw />
            </Icon>
            {p.onAdd && (
              <Icon tip="Nova linha · Ctrl+Insert" onClick={p.onAdd}>
                <Plus />
              </Icon>
            )}
            <span className="mx-1 h-4 w-px bg-border" />
            <Icon tip="Página anterior" onClick={() => p.onPage(-1)} off={p.from <= 1}>
              <ChevronLeft />
            </Icon>
            <span className="font-mono text-[12px] whitespace-nowrap text-muted-foreground tabular-nums">
              {p.to ? `${count(p.from)}–${count(p.to)}` : "0"}
              {p.total != null && <span className="text-faint @max-md:hidden"> de {count(Math.max(p.total, p.to))}</span>}
            </span>
            <Icon tip="Próxima página" onClick={() => p.onPage(1)} off={!p.more}>
              <ChevronRight />
            </Icon>
          </div>
        </>
      )}
    </div>
  )
}
