import { useState } from "react"

import { Export } from "@/components/export"
import { Seg } from "@/components/seg"
import { count } from "@/lib/format"
import type { Conn, Grid as Data } from "@/lib/types"
import { cn } from "@/lib/utils"
import { discard, sure } from "@/stores/sure"

import { Sheet } from "./sheet"

const table = (g: Data) =>
  g.cols
    .find((c) => c.origin)
    ?.origin?.table.split(".")
    .pop()

const lines = (n: number) => `${count(n)} ${n === 1 ? "linha" : "linhas"}`

const took = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} s`)

interface Props {
  list: Data[]
  error: string | null
  conn: Conn
  db: string | null
  on: boolean
  busy: boolean
  dirty: boolean
  onSaved: (i: number, g: Data) => void
  onDirty: (d: boolean) => void
}

export function Results({ list, error, conn, db, on, busy, dirty, onSaved, onDirty }: Props) {
  const [i, setI] = useState(() =>
    Math.max(
      0,
      list.findIndex((g) => g.cols.length > 0),
    ),
  )

  const pick = async (n: number) => {
    if (n !== i && (!dirty || (await sure(discard)))) setI(n)
  }

  const g = list[i]

  if (error)
    return <p className="min-h-0 flex-1 overflow-auto px-8 py-3 font-mono text-[13px] whitespace-pre-wrap text-removed select-text @max-md:px-4">{error}</p>

  if (!g) return <p className="flex flex-1 items-center justify-center text-faint">Execute para ver o resultado.</p>

  return (
    <div inert={busy} className={cn("flex min-h-0 flex-1 flex-col", busy && "opacity-60")}>
      <div className="flex shrink-0 flex-wrap items-center gap-3 px-8 pb-3 @max-md:px-4">
        {list.length > 1 && (
          <Seg
            value={String(i)}
            onChange={(v) => pick(+v)}
            items={list.map((x, j) => [
              String(j),
              <>
                {table(x) ?? `Resultado ${j + 1}`}
                <span className="text-[13px] font-normal text-faint">{x.cols.length ? lines(x.rows.length) : `${count(x.affected ?? 0)} afetadas`}</span>
              </>,
            ])}
          />
        )}
        <p className="mr-auto text-faint">{list.length > 1 || !g.cols.length ? `Levou ${took(g.ms)}` : `${lines(g.rows.length)}, levou ${took(g.ms)}`}</p>
        {!!g.cols.length && <Export conn={conn.id} src={{ kind: "rows", cols: g.cols, rows: g.rows }} name={table(g) ?? "resultado"} />}
      </div>
      {g.cols.length ? (
        <Sheet key={i} g={g} conn={conn} db={db} on={on && !busy} onSaved={(x) => onSaved(i, x)} onDirty={onDirty} />
      ) : (
        <p className="flex flex-1 items-center justify-center text-muted-foreground">
          {count(g.affected ?? 0)} {g.affected === 1 ? "linha afetada" : "linhas afetadas"}
        </p>
      )}
    </div>
  )
}
