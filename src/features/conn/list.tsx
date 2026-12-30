import { Plus, Settings2 } from "lucide-react"

import { Mark } from "@/components/origin"
import { Button } from "@/components/ui/button"
import type { Conn } from "@/lib/types"
import { cn } from "@/lib/utils"
import { useConns } from "@/stores/conns"
import { useTabs } from "@/stores/tabs"

function Row({ c }: { c: Conn }) {
  const on = useConns((s) => s.active === c.id)
  const live = useConns((s) => !!s.live[c.id])
  const fail = useConns((s) => !!s.fail[c.id])
  const connect = useConns((s) => s.connect)
  const open = useTabs((s) => s.open)
  const edit = useTabs((s) => {
    const t = s.tabs.find((x) => x.id === s.active)
    return t?.kind === "conn" && t.conn === c.id
  })

  return (
    <div className={cn("group flex h-[34px] shrink-0 items-center rounded-md text-[15px] hover:bg-hover", edit && "bg-raised")}>
      <button
        onClick={() => connect(c.id)}
        aria-current={on || undefined}
        className={cn("flex h-full min-w-0 flex-1 items-center gap-2 pl-2 text-left", on ? "font-medium" : "text-muted-foreground")}
      >
        <Mark conn={c} className="size-4" />
        <span className="truncate">{c.name}</span>
      </button>
      {(live || fail) && (
        <span
          role="img"
          aria-label={fail ? "Falhou" : "Conectada"}
          className={cn(
            "mx-2 size-2 shrink-0 group-has-focus-visible:hidden group-hover:hidden",
            fail ? "rotate-45 rounded-[1px] bg-removed" : "rounded-full bg-added",
          )}
        />
      )}
      <button
        onClick={() => open({ kind: "conn", conn: c.id })}
        aria-label={`Configurar ${c.name}`}
        title="Configurar"
        className="flex h-full w-0 shrink-0 items-center justify-center overflow-hidden text-faint group-has-focus-visible:w-8 group-hover:w-8 hover:text-foreground"
      >
        <Settings2 className="size-4 shrink-0" />
      </button>
    </div>
  )
}

export function List() {
  const list = useConns((s) => s.list)
  const open = useTabs((s) => s.open)

  return (
    <div className="flex max-h-[40%] shrink-0 flex-col gap-0.5 overflow-y-auto px-3 pt-3">
      <p className="px-2 pt-1 pb-2 text-[13px] font-medium text-faint">Conexões</p>
      {list.map((c) => (
        <Row key={c.id} c={c} />
      ))}
      <Button variant="ghost" onClick={() => open({ kind: "conn", conn: "" })} className="w-fit shrink-0 px-2">
        <Plus />
        Nova conexão
      </Button>
    </div>
  )
}
