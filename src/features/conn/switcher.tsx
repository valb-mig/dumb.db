import { Check, ChevronDown, ChevronsUpDown, Database, Plus, Settings } from "lucide-react"

import { Dot } from "@/app/dot"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { color } from "@/lib/conn"
import { useConns } from "@/stores/conns"
import { useMigrate } from "@/stores/migrate"
import { useTabs } from "@/stores/tabs"

export function Switcher() {
  const { list, live, active, connect } = useConns()
  const open = useTabs((s) => s.open)
  const c = list.find((x) => x.id === active)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<button className="flex h-10 w-full items-center gap-2 border-b px-4 text-left hover:bg-hover aria-expanded:bg-hover" />}>
        {c ? (
          <>
            <Dot color={color(c)} />
            <span className="truncate font-medium">{c.name}</span>
          </>
        ) : (
          <span className="text-muted-foreground">Escolher conexão</span>
        )}
        <ChevronDown className="ml-auto size-3.5 text-faint" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        {list.map((x) => (
          <DropdownMenuItem key={x.id} onClick={() => connect(x.id)} className="gap-2">
            <Dot color={color(x)} />
            <span className="truncate">{x.name}</span>
            <span className="ml-auto text-[11px] text-faint">{live[x.id] ? "conectado" : ""}</span>
            {x.id === active && <Check className="size-3.5" />}
          </DropdownMenuItem>
        ))}
        {list.length > 0 && <DropdownMenuSeparator />}
        {c && (
          <DropdownMenuItem onClick={() => open({ kind: "conn", conn: c.id })} className="gap-2 text-muted-foreground">
            <Settings className="size-3.5" />
            Configurar conexão
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => open({ kind: "conn", conn: "" })} className="gap-2 text-muted-foreground">
          <Plus className="size-3.5" />
          Nova conexão
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function DbPicker() {
  const { live, active, db, pick } = useConns()
  const migrate = useMigrate((s) => s.show)
  const dbs = active ? (live[active]?.dbs ?? []) : []
  const cur = active ? db[active] : undefined
  if (!active || !dbs.length) return null

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<button className="mx-2 mt-2 flex h-8 items-center gap-2 rounded-md px-2 text-left hover:bg-hover aria-expanded:bg-hover" />}
      >
        <Database className="size-3.5 text-faint" />
        <span className="truncate font-mono text-xs">{cur}</span>
        <ChevronsUpDown className="ml-auto size-3.5 text-faint" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {dbs.map((d) => (
          <DropdownMenuItem key={d} onClick={() => pick(active, d)} className="font-mono text-xs">
            {d}
            {d === cur && <Check className="ml-auto size-3.5" />}
          </DropdownMenuItem>
        ))}
        {cur && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => migrate(active, cur)} className="text-muted-foreground">
              Migrar {cur}…
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
