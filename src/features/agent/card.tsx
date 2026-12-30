import { Origin } from "@/components/origin"
import { Button } from "@/components/ui/button"
import type { Ask } from "@/lib/types"
import { useAgent } from "@/stores/agent"
import { useConns } from "@/stores/conns"

import { label, when, wish } from "./fmt"

export function Card({ a, onLater }: { a: Ask; onLater: () => void }) {
  const c = useConns((s) => s.list.find((x) => x.id === a.conn))
  const review = useAgent((s) => s.review)

  return (
    <section
      role="alert"
      className="flex w-(--width) font-sans max-w-[calc(100vw-32px)] flex-col gap-3 rounded-lg border border-pencil bg-popover p-4 text-sm text-popover-foreground shadow-lg"
    >
      <div>
        <p className="text-base leading-snug font-semibold">
          {label(a.client)} quer {wish(a)}
        </p>
        <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-[13px] text-faint">
          <Origin conn={c} name={a.name} db={a.db} />
          <span>{when(a.at)}</span>
        </p>
      </div>
      {a.why && <p className="line-clamp-3 [overflow-wrap:anywhere] text-muted-foreground">{a.why}</p>}
      <div className="flex gap-2">
        <Button onClick={() => review(a.id)}>Ver SQL e decidir</Button>
        <Button variant="ghost" onClick={onLater}>
          Depois
        </Button>
      </div>
    </section>
  )
}
