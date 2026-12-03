import type { Ask, Op } from "@/lib/types"
import { cn } from "@/lib/utils"

const tint: Partial<Record<Op, string>> = {
  read: "text-muted-foreground",
  update: "text-pending",
  insert: "text-added",
  delete: "text-removed",
  alter: "text-sensitive",
}

export function Ops({ a }: { a: Ask }) {
  const read = a.limit != null
  return (
    <span className="flex shrink-0 gap-1">
      {a.ops
        .filter((o) => read || o !== "read")
        .map((o) => (
          <span key={o} className={cn("rounded border px-1.5 font-mono text-[10.5px] uppercase", tint[o])}>
            {o}
          </span>
        ))}
    </span>
  )
}
