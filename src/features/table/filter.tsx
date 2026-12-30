import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react"
import { type ReactNode, useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { count } from "@/lib/format"

function Tool({ tip, onClick, children, off }: { tip: string; onClick: () => void; children: ReactNode; off?: boolean }) {
  return (
    <Button variant="ghost" size="icon" aria-label={tip} title={tip} onClick={onClick} disabled={off} className="text-faint hover:text-foreground">
      {children}
    </Button>
  )
}

interface Props {
  filter: string
  onFilter: (f: string) => Promise<boolean>
  from: number
  to: number
  total: number | null
  more: boolean
  onPage: (dir: 1 | -1) => void
  onReload: () => void
}

export function Filter(p: Props) {
  const [f, setF] = useState(p.filter)
  useEffect(() => setF(p.filter), [p.filter])

  const apply = async () => {
    if (!(await p.onFilter(f))) setF(p.filter)
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex h-8 max-w-[560px] min-w-40 flex-1 items-center gap-2 rounded-md border px-2.5 font-mono text-[13px] hover:border-strong focus-within:border-pencil">
        <span className="text-kw">WHERE</span>
        <input
          value={f}
          onChange={(e) => setF(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && apply()}
          onBlur={() => f !== p.filter && apply()}
          placeholder="por exemplo, id = 13"
          aria-label="Filtro"
          spellCheck={false}
          className="w-full min-w-0 bg-transparent outline-none placeholder:text-faint"
        />
      </label>
      <Tool tip="Recarregar, F5" onClick={p.onReload}>
        <RefreshCw />
      </Tool>
      <div className="ml-auto flex items-center whitespace-nowrap text-faint">
        <Tool tip="Página anterior" onClick={() => p.onPage(-1)} off={p.from <= 1}>
          <ChevronLeft />
        </Tool>
        <span>
          {p.to ? `${count(p.from)} a ${count(p.to)}` : "0"}
          {p.total != null && ` de ${count(Math.max(p.total, p.to))}`}
        </span>
        <Tool tip="Próxima página" onClick={() => p.onPage(1)} off={!p.more}>
          <ChevronRight />
        </Tool>
      </div>
    </div>
  )
}
