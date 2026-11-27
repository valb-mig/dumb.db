import { Check, ChevronsUpDown } from "lucide-react"
import type { ReactNode } from "react"

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

export function Choice<T extends string>({
  value,
  items,
  onChange,
  className,
  mono,
}: {
  value: T
  items: [T, ReactNode][]
  onChange: (v: T) => void
  className?: string
  mono?: boolean
}) {
  const cur = items.find(([v]) => v === value)?.[1]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            className={cn(
              "flex h-8 min-w-0 items-center gap-2 rounded-md border bg-card px-2.5 text-left text-[12.5px] hover:border-strong aria-expanded:border-strong",
              mono && "font-mono",
              className,
            )}
          />
        }
      >
        <span className="flex min-w-0 flex-1 items-center gap-2 truncate">{cur ?? <span className="text-faint">—</span>}</span>
        <ChevronsUpDown className="size-3.5 shrink-0 text-faint" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-(--anchor-width)">
        {items.map(([v, label]) => (
          <DropdownMenuItem key={v} onClick={() => onChange(v)} className={cn("gap-2", mono && "font-mono text-xs")}>
            {label}
            {v === value && <Check className="ml-auto size-3.5" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
