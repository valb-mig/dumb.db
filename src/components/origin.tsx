import { Server } from "lucide-react"

import { color } from "@/lib/conn"
import type { Conn } from "@/lib/types"
import { cn } from "@/lib/utils"

export function Mark({ conn, className }: { conn: Conn | undefined; className?: string }) {
  return <Server className={cn("size-3.5 shrink-0", className)} style={{ color: color(conn) }} />
}

export function Origin({ conn, name = conn?.name, db, className }: { conn: Conn | undefined; name?: string; db?: string | null; className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5 text-muted-foreground", className)}>
      <Mark conn={conn} />
      <span className="truncate">{name}</span>
      {db && <span className="truncate text-faint">/ {db}</span>}
    </span>
  )
}
