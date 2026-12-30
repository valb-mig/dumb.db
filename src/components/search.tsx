import { Search as Glass } from "lucide-react"

import { cn } from "@/lib/utils"

export function Search({ value, onChange, hint, className }: { value: string; onChange: (v: string) => void; hint: string; className?: string }) {
  return (
    <label className={cn("flex h-8 min-w-0 items-center gap-2 rounded-md border px-2.5 text-faint hover:border-strong focus-within:border-pencil", className)}>
      <Glass className="size-4 shrink-0" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={hint}
        aria-label={hint}
        spellCheck={false}
        className="w-full min-w-0 bg-transparent text-foreground outline-none placeholder:text-faint"
      />
    </label>
  )
}
