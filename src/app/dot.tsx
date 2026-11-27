import { cn } from "@/lib/utils"

export function Dot({ color, className }: { color: string; className?: string }) {
  return <span className={cn("inline-block size-1.5 shrink-0 rounded-full", className)} style={{ background: color }} />
}
