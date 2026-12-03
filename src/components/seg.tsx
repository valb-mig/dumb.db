import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

export function Seg<T extends string | boolean>({ value, items, onChange }: { value: T; items: [T, ReactNode][]; onChange: (v: T) => void }) {
  return (
    <div className="flex w-fit max-w-full flex-wrap rounded-md bg-card p-0.5 text-[12.5px]">
      {items.map(([v, label]) => (
        <button
          key={String(v)}
          onClick={() => onChange(v)}
          className={cn(
            "flex items-center gap-1.5 rounded px-2.5 py-1 text-faint hover:text-muted-foreground",
            value === v && "bg-raised text-foreground hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
