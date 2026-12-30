import { Check, ChevronsUpDown, Database } from "lucide-react"
import { useMemo } from "react"

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { size } from "@/lib/format"
import { key, useConns } from "@/stores/conns"
import { useTabs } from "@/stores/tabs"

export function DbPicker({ id }: { id: string }) {
  const dbs = useConns((s) => s.live[id]?.dbs)
  const cur = useConns((s) => s.db[id])
  const tables = useConns((s) => (cur ? s.tables[key(id, cur)] : undefined))
  const pick = useConns((s) => s.pick)
  const open = useTabs((s) => s.open)
  const total = useMemo(() => tables?.reduce((a, t) => a + (t.size ?? 0), 0), [tables])
  if (!dbs?.length) return null

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            aria-label="Trocar de banco"
            className="mx-3 mt-4 mb-1 flex h-[34px] shrink-0 items-center gap-2 rounded-md px-2 hover:bg-hover aria-expanded:bg-hover"
          />
        }
      >
        <Database className="size-4 shrink-0 text-faint" />
        <span className="truncate text-[15px] font-semibold">{cur}</span>
        <ChevronsUpDown className="size-3.5 shrink-0 text-faint" />
        {!!total && <span className="ml-auto shrink-0 text-xs text-faint">{size(total)}</span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {dbs.map((d) => (
          <DropdownMenuItem key={d} onClick={() => pick(id, d)}>
            {d}
            {d === cur && <Check className="ml-auto size-3.5" />}
          </DropdownMenuItem>
        ))}
        {cur && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => open({ kind: "migrate", conn: id, db: cur, tables: [] })}>Migrar {cur}…</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
