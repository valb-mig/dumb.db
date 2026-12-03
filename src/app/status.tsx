import { Download } from "lucide-react"

import { Dot } from "@/app/dot"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { color } from "@/lib/conn"
import { copy, formats, save } from "@/lib/out"
import type { Src } from "@/lib/types"
import { useConns } from "@/stores/conns"
import { useTabs } from "@/stores/tabs"
import { useUi } from "@/stores/ui"

export function Status() {
  const tab = useTabs((s) => s.tabs.find((t) => t.id === s.active))
  const list = useConns((s) => s.list)
  const active = useConns((s) => s.active)
  const dbs = useConns((s) => s.db)
  const stat = useUi((s) => (tab ? s.stats[tab.id] : undefined))

  const id = tab && "conn" in tab && tab.conn ? tab.conn : active
  const c = list.find((x) => x.id === id)
  const db = tab && "db" in tab && tab.db ? tab.db : id ? dbs[id] : null

  return (
    <footer className="col-span-full flex h-7 min-w-0 items-center gap-3 border-t bg-rail px-4 text-xs whitespace-nowrap text-muted-foreground max-sm:px-3">
      {c && (
        <span className="flex min-w-0 items-center gap-2">
          <Dot color={color(c)} />
          <span className="truncate font-medium text-foreground">{c.name}</span>
          {db && (
            <>
              <span className="text-faint">/</span>
              <span className="truncate">{db}</span>
            </>
          )}
        </span>
      )}
      {stat && (
        <span className="ml-auto shrink-0 font-mono text-[11px]">
          {stat.rows.toLocaleString("pt-BR")} linhas · {(stat.ms / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 3 })} s
        </span>
      )}
      {stat?.src && id && <Out conn={id} src={stat.src} name={stat.name ?? "resultado"} />}
    </footer>
  )
}

function Out({ conn, src, name }: { conn: string; src: Src; name: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            title="Exportar"
            className="-mr-2 flex size-6 shrink-0 items-center justify-center rounded text-faint hover:bg-hover hover:text-foreground aria-expanded:bg-hover"
          />
        }
      >
        <Download className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" className="w-48">
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Copiar como</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {formats.map((x) => (
              <DropdownMenuItem key={x.f} onClick={() => copy(conn, src, x.f)}>
                {x.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Salvar como</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {formats.map((x) => (
              <DropdownMenuItem key={x.f} onClick={() => save(conn, src, x.f, name)}>
                {x.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
