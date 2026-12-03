import { ChevronRight } from "lucide-react"

import { Dot } from "@/app/dot"
import { color } from "@/lib/conn"
import type { Ask } from "@/lib/types"
import { useAgent } from "@/stores/agent"
import { useConns } from "@/stores/conns"

import { label, when } from "./fmt"
import { Ops } from "./ops"

export function Card({ a }: { a: Ask }) {
  const c = useConns((s) => s.list.find((x) => x.id === a.conn))
  const review = useAgent((s) => s.review)

  return (
    <button
      onClick={() => review(a.id)}
      className="group flex w-(--width) max-w-[calc(100vw-32px)] flex-col gap-1.5 rounded-lg border border-strong bg-popover px-3.5 py-3 text-left text-[12.5px] text-popover-foreground shadow-[0_8px_24px_rgba(0,0,0,.45)] hover:border-ring"
    >
      <span className="flex w-full items-center gap-2">
        <span className="size-1.5 shrink-0 rounded-full bg-pending" />
        <span className="truncate font-medium">{label(a.client)} pede aprovação</span>
        <span className="shrink-0 text-faint">{when(a.at)}</span>
        <span className="ml-auto">
          <Ops a={a} />
        </span>
      </span>
      <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
        <Dot color={color(c)} />
        <span className="truncate">{a.name}</span>
        {a.db && (
          <>
            <span className="text-faint">/</span>
            <span className="truncate">{a.db}</span>
          </>
        )}
      </span>
      {a.why && <span className="line-clamp-2 text-muted-foreground">{a.why}</span>}
      <span className="flex w-full items-center gap-2 pt-0.5">
        <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-faint">{a.sql}</span>
        <span className="flex shrink-0 items-center text-[12px] text-muted-foreground group-hover:text-foreground">
          Revisar
          <ChevronRight className="size-3.5" />
        </span>
      </span>
    </button>
  )
}
