import { useEffect, useState } from "react"

import type { Col, Conn, Grid as Data } from "@/lib/types"
import { cn } from "@/lib/utils"
import { sideways } from "@/lib/wheel"

import { Sheet } from "./sheet"

const name = (g: Data, i: number) => {
  const t = g.cols.find((c) => c.origin)?.origin?.table
  return t ? t.split(".").pop()! : `Resultado ${i + 1}`
}

interface Props {
  list: Data[]
  error: string | null
  conn: Conn
  db: string | null
  on: boolean
  dirty: boolean
  onPick: (g: Data) => void
  onSaved: (i: number, g: Data) => void
  onDirty: (d: boolean) => void
}

export function Results({ list, error, conn, db, on, dirty, onPick, onSaved, onDirty }: Props) {
  const [i, setI] = useState(0)
  useEffect(
    () =>
      setI(
        Math.max(
          0,
          list.findIndex((g) => g.cols.length > 0),
        ),
      ),
    [list],
  )
  useEffect(() => {
    if (list[i]) onPick(list[i])
  }, [list, i])

  const hidden = (c: Col) => !!c.origin && conn.mask.some((s) => `${s.db}.${s.table}` === c.origin!.table && s.col === c.origin!.col)
  const g = list[i]

  if (error)
    return (
      <div className="flex-1 overflow-auto px-6 py-5">
        <p className="font-mono text-[12px] whitespace-pre-wrap text-removed select-text">{error}</p>
      </div>
    )

  if (!g) return <div className="flex flex-1 items-center justify-center text-[13px] text-faint">Execute para ver o resultado.</div>

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {list.length > 1 && (
        <div
          onWheel={sideways}
          className="flex h-9 shrink-0 items-center gap-4 overflow-x-auto border-b px-4 text-[12.5px] whitespace-nowrap [scrollbar-width:none]"
        >
          {list.map((x, j) => (
            <button
              key={j}
              onClick={() => j !== i && (!dirty || confirm("Descartar as alterações pendentes?")) && setI(j)}
              className={cn("flex shrink-0 items-baseline gap-1.5 text-faint hover:text-foreground", i === j && "text-foreground")}
            >
              {name(x, j)}
              <span className="font-mono text-[10.5px] text-faint">
                {x.cols.length ? `${x.rows.length} × ${x.cols.length}` : `${x.affected ?? 0} afetadas`}
              </span>
            </button>
          ))}
        </div>
      )}
      {g.cols.length ? (
        <Sheet key={i} g={g} conn={conn} db={db} on={on} hidden={hidden} onSaved={(x) => onSaved(i, x)} onDirty={onDirty} />
      ) : (
        <div className="flex flex-1 items-center justify-center text-[13px] text-muted-foreground">
          {(g.affected ?? 0).toLocaleString("pt-BR")} {g.affected === 1 ? "linha afetada" : "linhas afetadas"}
        </div>
      )}
    </div>
  )
}
