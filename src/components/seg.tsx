import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

export function Seg<T extends string | boolean>({ value, items, onChange }: { value: T; items: [T, ReactNode][]; onChange: (v: T) => void }) {
  return (
    <div className="flex w-fit max-w-full shrink-0 gap-0.5 overflow-x-auto rounded-md bg-card p-0.5 [scrollbar-width:none]">
      {items.map(([v, label]) => (
        <button
          key={String(v)}
          onClick={() => onChange(v)}
          aria-pressed={value === v}
          className={cn(
            "flex h-7 shrink-0 items-center gap-2 rounded-[5px] px-3 font-medium text-faint hover:text-foreground [&_svg]:size-3.5",
            value === v && "bg-raised text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
