import { lazy, memo, type RefObject, Suspense } from "react"

import { text } from "@/lib/format"
import type { Cell, Col, Grid } from "@/lib/types"
import { cn } from "@/lib/utils"

import type { Line, Model } from "./grid"
import { show, tone } from "./look"
import type { Pos } from "./pick"

const Picker = lazy(() => import("./picker"))

export const ROW = 30
export const GUT = 64

export interface Slot {
  c: Col
  i: number
  w: number
}

export interface Draft {
  v: string
  touched: boolean
}

export interface Act {
  press: (p: Pos, extend: boolean, right: boolean) => void
  over: (p: Pos) => void
  line: (r: number, extend: boolean) => void
  sweep: (r: number) => void
  begin: (p: Pos) => void
  type: (v: string) => void
  drop: () => void
  commit: (next?: Pos) => void
  pick: (l: Line, col: string, v: Cell) => void
  shut: () => void
}

export function value(m: Model, g: Grid, l: Line, s: Slot): Cell {
  if (m.get) return m.get(l, s.c.name)
  return l.kind === "row" ? (g.rows[l.i]?.[s.i] ?? null) : null
}

interface Props {
  r: number
  l: Line
  start: number
  width: number
  slots: Slot[]
  first: number
  final: number
  skip: number
  pk: Set<string>
  m: Model
  g: Grid
  at: number
  from: number
  to: number
  open: boolean
  draft: Draft | null
  act: RefObject<Act>
}

export const Row = memo(function Row({ r, l, start, width, slots, first, final, skip, pk, m, g, at, from, to, open, draft, act }: Props) {
  const mk = m.mark?.(l) ?? null
  const lit = at >= 0 || from >= 0

  return (
    <div
      className={cn(
        "group/row absolute top-0 left-0 flex border-b border-line",
        mk === "new" && "bg-added-soft",
        mk === "gone" && "bg-removed-soft line-through",
      )}
      style={{ height: ROW, width, transform: `translateY(${start}px)` }}
    >
      <div
        onMouseDown={(e) => act.current.line(r, e.shiftKey)}
        onMouseEnter={() => act.current.sweep(r)}
        className={cn(
          "sticky left-0 z-10 flex shrink-0 cursor-default items-center justify-end bg-background pr-3 font-mono text-xs text-faint",
          lit && "text-foreground",
          mk === "new" && "bg-added-soft text-added shadow-[inset_3px_0_0_var(--added)]",
          mk === "gone" && "bg-removed-soft text-removed shadow-[inset_3px_0_0_var(--removed)]",
        )}
        style={{ width: GUT }}
      >
        {mk === "new" ? "+" : mk === "gone" ? "−" : l.kind === "row" ? (m.base ?? 0) + l.i + 1 : ""}
      </div>
      <div className="shrink-0" style={{ width: skip }} />
      {slots.slice(first, final + 1).map((s, k) => {
        const c = first + k
        const { name, kind } = s.c
        const val = value(m, g, l, s)
        const was = m.was?.(l, name)
        const on = at === c
        const editing = on && draft
        const picker = on && open ? m.ed?.(name) : undefined
        return (
          <div
            key={s.i}
            onMouseDown={(e) => act.current.press({ r, c }, e.shiftKey, e.button === 2)}
            onMouseEnter={() => act.current.over({ r, c })}
            onDoubleClick={() => act.current.begin({ r, c })}
            title={was !== undefined ? `Antes: ${text(was)}` : undefined}
            className={cn(
              "relative flex shrink-0 items-center px-3 font-mono text-[13px] whitespace-nowrap",
              mk === "gone" ? "text-removed" : val === null ? "text-null" : tone[kind],
              (kind === "num" || kind === "bool") && "text-right",
              was !== undefined && "bg-pending-soft shadow-[inset_2px_0_0_var(--pending)]",
              c >= from && c <= to && "bg-pencil-soft",
              on && !editing && "outline-2 -outline-offset-2 outline-pencil",
            )}
            style={{ width: s.w }}
          >
            <span className="w-full truncate">{l.kind === "new" && val === null ? (pk.has(name) ? "automático" : "") : show(val, kind)}</span>
            {picker && (
              <Suspense>
                <Picker ed={picker} value={val} onPick={(x) => act.current.pick(l, name, x)} onClose={() => act.current.shut()} />
              </Suspense>
            )}
            {editing && (
              <input
                autoFocus
                value={draft.v}
                onChange={(e) => act.current.type(e.target.value)}
                onBlur={() => act.current.commit()}
                onKeyDown={(e) => {
                  e.stopPropagation()
                  if (e.key === "Escape") act.current.drop()
                  if (e.key === "Enter") {
                    e.preventDefault()
                    act.current.commit({ r: r + 1, c })
                  }
                  if (e.key === "Tab") {
                    e.preventDefault()
                    act.current.commit({ r, c: c + (e.shiftKey ? -1 : 1) })
                  }
                }}
                className="absolute inset-0 bg-background px-3 font-mono text-[13px] text-foreground outline-2 -outline-offset-2 outline-pencil select-text"
              />
            )}
          </div>
        )
      })}
    </div>
  )
})
