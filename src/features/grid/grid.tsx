import { useVirtualizer } from "@tanstack/react-virtual"
import { ArrowDown, ArrowUp, Eye, EyeOff, KeyRound } from "lucide-react"
import { type KeyboardEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { text } from "@/lib/format"
import { clip } from "@/lib/ipc"
import { formats } from "@/lib/out"
import type { Cell, Col, Grid as Data, Format } from "@/lib/types"
import { cn } from "@/lib/utils"

import type { Ed } from "./ed"
import { widths } from "./look"
import { box as span, cut, has, many, type Pos } from "./pick"
import { type Act, type Draft, GUT, ROW, Row, type Slot, value } from "./row"

export type Line = { kind: "row"; i: number } | { kind: "new"; id: string }

export interface Model {
  lines?: Line[]
  get?: (l: Line, col: string) => Cell
  was?: (l: Line, col: string) => Cell | undefined
  mark?: (l: Line) => "new" | "gone" | null
  can?: (l: Line, col: string) => boolean
  edit?: (l: Line, col: string, v: Cell) => void
  remove?: (l: Line) => void
  sort?: [string, boolean] | null
  onSort?: (col: string) => void
  hidden?: (c: Col) => boolean
  pk?: string[]
  base?: number
  copy?: (s: { cols: Col[]; rows: Cell[][] }, f: Format, head: boolean) => void
  ed?: (col: string) => Ed | undefined
  save?: string
}

const HEAD = 50

const none: Model = {}

const read = (k?: string): string[] => {
  try {
    return k ? JSON.parse(localStorage.getItem(k) ?? "[]") : []
  } catch {
    return []
  }
}

const keep = (k: string | undefined, v: string[]) => {
  try {
    if (k) localStorage.setItem(k, JSON.stringify(v))
  } catch {}
}

export function Grid({ grid, m = none }: { grid: Data; m?: Model }) {
  const box = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(() => widths(grid))
  const [at, setAt] = useState<Pos | null>(null)
  const [anchor, setAnchor] = useState<Pos | null>(null)
  const [open, setOpen] = useState(false)
  const drag = useRef<"cell" | "row" | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const pen = useRef<Draft | null>(null)
  const write = (d: Draft | null) => {
    pen.current = d
    setDraft(d)
  }
  const [off, setOff] = useState(() => read(m.save))

  const sig = grid.cols.map((c) => c.name).join("|")
  useEffect(() => setW(widths(grid)), [sig])

  const lines = useMemo<Line[]>(() => m.lines ?? grid.rows.map((_, i) => ({ kind: "row", i })), [m.lines, grid.rows])
  const cols = useMemo<Slot[]>(() => {
    const all = grid.cols.map((c, i) => ({ c, i, w: w[i] ?? 120 }))
    const vis = all.filter((x) => !off.includes(x.c.name))
    return vis.length ? vis : all
  }, [grid.cols, off, w])
  const left = useMemo(() => {
    let acc = 0
    return cols.map((x) => ((acc += x.w), acc - x.w))
  }, [cols])
  const total = GUT + cols.reduce((a, x) => a + x.w, 0)
  const pk = useMemo(() => new Set(m.pk ?? []), [m.pk])

  const v = useVirtualizer({ count: lines.length, getScrollElement: () => box.current, estimateSize: () => ROW, overscan: 6, scrollMargin: HEAD })

  const x = useVirtualizer({
    horizontal: true,
    count: cols.length,
    getScrollElement: () => box.current,
    estimateSize: (i) => cols[i].w,
    overscan: 2,
    paddingStart: GUT,
  })
  useLayoutEffect(() => x.measure(), [cols])
  const seen = x.getVirtualItems()
  const first = Math.min(seen[0]?.index ?? 0, draft && at ? at.c : Infinity)
  const final = Math.max(seen.at(-1)?.index ?? -1, draft && at ? at.c : -1)

  const get = (l: Line, x: Slot): Cell => value(m, grid, l, x)
  const can = (l: Line, col: string) => !!m.edit && (m.can?.(l, col) ?? true)
  const sel = at ? span(anchor ?? at, at) : null
  const multi = many(sel)
  const last = cols.length - 1

  const hide = (next: string[]) => {
    setOff(next)
    keep(m.save, next)
    setAt(null)
    setAnchor(null)
  }

  useEffect(() => {
    const up = () => (drag.current = null)
    window.addEventListener("mouseup", up)
    return () => window.removeEventListener("mouseup", up)
  }, [])

  const pick = (p: Pos, extend: boolean) => {
    setAnchor(extend ? (anchor ?? at ?? p) : null)
    setAt(p)
    setOpen(false)
  }

  const shut = () => {
    setOpen(false)
    box.current?.focus()
  }

  const rows = (r: number, extend: boolean) => {
    setAnchor({ r: extend && at ? (anchor ?? at).r : r, c: 0 })
    setAt({ r, c: last })
  }

  const column = (c: number, extend: boolean) => {
    if (!lines.length) return
    setAnchor({ r: 0, c: extend && at ? (anchor ?? at).c : c })
    setAt({ r: lines.length - 1, c })
    box.current?.focus()
  }

  const slice = () =>
    sel &&
    (() => {
      const { cols: cs, rows } = cut(sel, cols, (r, x) => get(lines[r], x))
      return { cols: cs.map((x) => x.c), rows }
    })()

  const reveal = (p: Pos) => {
    v.scrollToIndex(p.r, { align: "auto" })
    const el = box.current
    if (!el) return
    const x0 = GUT + left[p.c]
    const x1 = x0 + cols[p.c].w
    if (x0 - GUT < el.scrollLeft) el.scrollLeft = x0 - GUT
    else if (x1 > el.scrollLeft + el.clientWidth) el.scrollLeft = x1 - el.clientWidth
  }

  const move = (dr: number, dc: number, extend = false) => {
    const cur = at ?? { r: 0, c: 0 }
    const p = { r: Math.max(0, Math.min(lines.length - 1, cur.r + dr)), c: Math.max(0, Math.min(last, cur.c + dc)) }
    pick(p, extend)
    reveal(p)
  }

  const begin = (p: Pos, seed?: string) => {
    const col = cols[p.c].c.name
    if (!can(lines[p.r], col)) return
    const e = m.ed?.(col)
    if (e && (seed === undefined || e.kind === "enum")) return setOpen(true)
    const cur = get(lines[p.r], cols[p.c])
    write({ v: seed ?? (cur === null ? "" : text(cur)), touched: seed !== undefined })
  }

  const commit = (next?: Pos) => {
    const d = pen.current
    if (d?.touched && at) m.edit?.(lines[at.r], cols[at.c].c.name, d.v)
    write(null)
    if (next) {
      const p = { r: Math.min(lines.length - 1, next.r), c: Math.max(0, Math.min(last, next.c)) }
      pick(p, false)
      reveal(p)
    }
    box.current?.focus()
  }

  const copy = () => {
    if (!at) return
    const s = slice()
    if (multi && s && m.copy) return m.copy(s, "tsv", false)
    clip(text(get(lines[at.r], cols[at.c])))
  }

  const key = (e: KeyboardEvent) => {
    if (draft || open || !box.current?.contains(e.target as Node)) return
    const k = e.key
    const mod = e.ctrlKey || e.metaKey
    const moves: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
      Tab: [0, e.shiftKey ? -1 : 1],
    }
    const ext = e.shiftKey && k !== "Tab"
    if (moves[k]) {
      e.preventDefault()
      return move(...moves[k], ext)
    }
    if (k === "PageDown" || k === "PageUp") {
      e.preventDefault()
      return move(k === "PageDown" ? 20 : -20, 0, ext)
    }
    if (k === "Home" || k === "End") {
      e.preventDefault()
      return mod ? move(k === "Home" ? -lines.length : lines.length, 0, ext) : move(0, k === "Home" ? -cols.length : cols.length, ext)
    }
    if (mod && k === "a" && lines.length) {
      e.preventDefault()
      setAnchor({ r: 0, c: 0 })
      return setAt({ r: lines.length - 1, c: last })
    }
    if (!at) return
    if (k === "Escape" && anchor) return setAnchor(null)
    if (k === "Enter" || k === "F2") {
      e.preventDefault()
      return begin(at)
    }
    if (mod && k === "c") return copy()
    if (mod && k === "Delete" && m.remove) {
      e.preventDefault()
      return m.remove(lines[at.r])
    }
    if (!mod && !e.altKey && k.length === 1) {
      e.preventDefault()
      begin(at, k)
    }
  }

  const sorted = (name: string) => (m.sort?.[0] === name ? m.sort[1] : null)
  const target = at ? lines[at.r] : null
  const gone = target ? m.mark?.(target) === "gone" : false

  const act = useRef<Act>(null!)
  act.current = {
    press: (p, extend, right) => {
      if (right && has(sel, p.r, p.c)) return
      if (draft) commit()
      pick(p, extend)
      drag.current = "cell"
    },
    over: (p) => drag.current === "cell" && pick(p, true),
    line: (r, extend) => {
      if (draft) commit()
      rows(r, extend)
      drag.current = "row"
    },
    sweep: (r) => drag.current === "row" && rows(r, true),
    begin,
    type: (v) => write({ v, touched: true }),
    drop: () => {
      write(null)
      box.current?.focus()
    },
    commit,
    pick: (l, col, v) => {
      m.edit?.(l, col, v)
      shut()
    },
    shut,
  }

  const resize = (i: number, x0: number) => {
    const w0 = w[i]
    const mv = (e: MouseEvent) => setW((s) => s.map((x, j) => (j === i ? Math.max(56, w0 + e.clientX - x0) : x)))
    const up = () => {
      window.removeEventListener("mousemove", mv)
      window.removeEventListener("mouseup", up)
    }
    window.addEventListener("mousemove", mv)
    window.addEventListener("mouseup", up)
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={<div ref={box} tabIndex={0} onKeyDown={key} className="relative h-full min-h-0 overflow-auto outline-none select-none [contain:strict]" />}
      >
        <div style={{ width: total, height: HEAD + v.getTotalSize() }} className="relative">
          <div className="sticky top-0 z-20 flex border-y bg-background" style={{ height: HEAD, width: total }}>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    title="Colunas"
                    className="sticky left-0 z-10 flex shrink-0 items-center justify-end gap-1 bg-background pr-3 font-mono text-xs text-faint hover:text-foreground aria-expanded:text-foreground"
                    style={{ width: GUT }}
                  />
                }
              >
                {off.length ? (
                  <>
                    <EyeOff className="size-3" />
                    {off.length}
                  </>
                ) : (
                  "#"
                )}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-80 w-56 overflow-y-auto">
                {off.length > 0 && (
                  <>
                    <DropdownMenuItem onClick={() => hide([])}>Mostrar todas</DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                )}
                {grid.cols.map((c, i) => {
                  const seen = !off.includes(c.name)
                  return (
                    <DropdownMenuCheckboxItem
                      key={c.name + i}
                      checked={seen}
                      disabled={seen && cols.length === 1}
                      onCheckedChange={(v) => hide(v ? off.filter((x) => x !== c.name) : [...off, c.name])}
                    >
                      {c.name}
                    </DropdownMenuCheckboxItem>
                  )
                })}
              </DropdownMenuContent>
            </DropdownMenu>
            <div className="shrink-0" style={{ width: left[first] }} />
            {cols.slice(first, final + 1).map(({ c, i, w }, k) => {
              const ci = first + k
              const s = sorted(c.name)
              return (
                <div
                  key={c.name + i}
                  onClick={(e) => (e.ctrlKey || e.metaKey || !m.onSort ? column(ci, e.shiftKey) : m.onSort(c.name))}
                  className={cn("group relative flex shrink-0 flex-col justify-center px-3", c.kind === "num" && "items-end text-right")}
                  style={{ width: w }}
                >
                  <span className="flex max-w-full items-center gap-1 text-[13px] font-semibold">
                    {pk.has(c.name) && <KeyRound className="size-3 shrink-0 text-faint" />}
                    <span className="truncate">{c.name}</span>
                    {m.hidden?.(c) && <EyeOff className="size-3 shrink-0 text-sensitive" />}
                    {s === true && <ArrowUp className="size-3 shrink-0 text-pencil" />}
                    {s === false && <ArrowDown className="size-3 shrink-0 text-pencil" />}
                  </span>
                  <span className="max-w-full truncate text-xs text-faint">{c.ty}</span>
                  {cols.length > 1 && (
                    <button
                      title="Ocultar coluna"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation()
                        hide([...off, c.name])
                      }}
                      className="absolute top-1/2 right-2 hidden -translate-y-1/2 rounded bg-background p-0.5 text-faint group-hover:block hover:text-foreground"
                    >
                      <Eye className="size-3.5" />
                    </button>
                  )}
                  <span
                    onMouseDown={(e) => {
                      e.stopPropagation()
                      resize(i, e.clientX)
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="absolute inset-y-2 right-0 w-1 cursor-col-resize rounded group-hover:bg-strong"
                  />
                </div>
              )
            })}
          </div>
          {v.getVirtualItems().map((it) => {
            const on = at?.r === it.index
            const inside = multi && has(sel, it.index)
            return (
              <Row
                key={it.key}
                r={it.index}
                l={lines[it.index]}
                start={it.start}
                width={total}
                slots={cols}
                first={first}
                final={final}
                skip={left[first] ?? 0}
                pk={pk}
                m={m}
                g={grid}
                at={on ? at.c : -1}
                from={inside ? sel!.c0 : -1}
                to={inside ? sel!.c1 : -1}
                open={on && open}
                draft={on ? draft : null}
                act={act}
              />
            )
          })}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-52">
        <ContextMenuItem onClick={copy}>{multi ? "Copiar seleção" : "Copiar valor"}</ContextMenuItem>
        {m.copy && (
          <ContextMenuSub>
            <ContextMenuSubTrigger>Copiar seleção como</ContextMenuSubTrigger>
            <ContextMenuSubContent>
              {formats.map((x) => (
                <ContextMenuItem key={x.f} onClick={() => sel && m.copy?.(slice()!, x.f, true)}>
                  {x.label}
                </ContextMenuItem>
              ))}
            </ContextMenuSubContent>
          </ContextMenuSub>
        )}
        <ContextMenuItem onClick={() => at && clip(cols[at.c].c.name)}>Copiar nome da coluna</ContextMenuItem>
        {at && cols.length > 1 && <ContextMenuItem onClick={() => hide([...off, cols[at.c].c.name])}>Ocultar coluna</ContextMenuItem>}
        {target && can(target, cols[at!.c].c.name) && !gone && (
          <ContextMenuItem onClick={() => m.edit?.(target, cols[at!.c].c.name, null)}>Definir NULL</ContextMenuItem>
        )}
        {target && m.remove && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem onClick={() => m.remove?.(target)} className={cn(!gone && "text-removed")}>
              {gone ? "Restaurar linha" : target.kind === "new" ? "Descartar linha nova" : "Excluir linha"}
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  )
}
