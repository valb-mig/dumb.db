import { FileCode } from "lucide-react"

import { Mark } from "@/components/origin"
import type { Conn } from "@/lib/types"
import { cn } from "@/lib/utils"

interface End {
  conn?: Conn
  name: string
  db?: string
  note: string
  risk?: boolean
}

function Stop({ conn, name, db, note, risk }: End) {
  return (
    <div className={cn("min-w-0 flex-1 rounded-md border bg-background px-4 py-3", risk && "border-removed")}>
      <p className="flex min-w-0 items-center gap-2 text-[15px] font-semibold">
        {conn ? <Mark conn={conn} className="size-4" /> : <FileCode className="size-4 shrink-0 text-faint" />}
        <span className="truncate">{name}</span>
        {db && <span className="truncate font-normal text-faint">/ {db}</span>}
      </p>
      <p className={cn("text-[13px] text-faint", risk && "text-removed")}>{note}</p>
    </div>
  )
}

export function Route({ from, to, load }: { from: End; to: End; load: string }) {
  return (
    <div className="flex items-center rounded-lg bg-card p-4 @max-2xl:flex-col @max-2xl:items-stretch">
      <Stop {...from} />
      <div className="relative w-32 shrink-0 text-center text-[13px] leading-none text-muted-foreground @max-2xl:w-auto @max-2xl:py-3">
        <span className="absolute inset-x-0 bottom-1.5 @max-2xl:static">{load}</span>
        <span className="block h-px bg-strong after:absolute after:right-px after:-mt-[3px] after:size-1.5 after:rotate-45 after:border-t after:border-r after:border-strong @max-2xl:hidden" />
      </div>
      <Stop {...to} />
    </div>
  )
}
