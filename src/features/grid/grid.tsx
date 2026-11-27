import { useVirtualizer } from "@tanstack/react-virtual"
import { ArrowDown, ArrowUp, Eye, EyeOff, KeyRound } from "lucide-react"
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react"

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
import { show, tone, widths } from "./look"
import { type Pos, box as span, cut, has, many } from "./pick"
import { Picker } from "./picker"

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

const ROW = 28
const HEAD = 40
const GUT = 52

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

export function Grid({ grid, m = {} }: { grid: Data; m?: Model }) {
  const box = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(() => widths(grid))
  const [at, setAt] = useState<Pos | null>(null)
  const [anchor, setAnchor] = useState<Pos | null>(null)
  const [open, setOpen] = useState(false)
  const drag = useRef<"cell" | "row" | null>(null)
  const [draft, setDraft] = useState<{ v: string; touched: boolean } | null>(null)
  const [off, setOff] = useState(() => read(m.save))

  const sig = grid.cols.map((c) => c.name).join("|")
  useEffect(() => setW(widths(grid)), [sig])

  const lines = useMemo<Line[]>(() => m.lines ?? grid.rows.map((_, i) => ({ kind: "row", i })), [m.lines, grid.rows])
  const cols = useMemo(() => {
    const all = grid.cols.map((c, i) => ({ c, i }))
    const vis = all.filter((x) => !off.includes(x.c.name))
    return vis.length ? vis : all
  }, [grid.cols, off])
  const wid = (i: number) => w[i] ?? 120
  const left = useMemo(() => {
    let acc = 0
    return cols.map((x) => ((acc += wid(x.i)), acc - wid(x.i)))
  }, [w, cols])
  const total = GUT + cols.reduce((a, x) => a + wid(x.i), 0)

  const v = useVirtualizer({ count: lines.length, getScrollElement: () => box.current, estimateSize: () => ROW, overscan: 12, scrollMargin: HEAD })

  const get = (l: Line, col: string): Cell => {
    if (m.get) return m.get(l, col)
    if (l.kind !== "row") return null
    return grid.rows[l.i]?.[grid.cols.findIndex((c) => c.name === col)] ?? null
  }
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
    cut(
      sel,
      cols.map((x) => x.c),
      (r, c) => get(lines[r], c.name),
    )

  const reveal = (p: Pos) => {
    v.scrollToIndex(p.r, { align: "auto" })
    const el = box.current
    if (!el) return
    const x0 = GUT + left[p.c]
    const x1 = x0 + wid(cols[p.c].i)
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
    const cur = get(lines[p.r], col)
    setDraft({ v: seed ?? (cur === null ? "" : text(cur)), touched: seed !== undefined })
  }

  const commit = (next?: Pos) => {
    if (draft && at && draft.touched) m.edit?.(lines[at.r], cols[at.c].c.name, draft.v)
    setDraft(null)
    if (next) {
      pick(next, false)
      reveal(next)
    }
    box.current?.focus()
  }

  const copy = () => {
    if (!at) return
    const s = slice()
    if (multi && s && m.copy) return m.copy(s, "tsv", false)
    clip(text(get(lines[at.r], cols[at.c].c.name)))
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
  const pk = new Set(m.pk ?? [])
  const target = at ? lines[at.r] : null
  const gone = target ? m.mark?.(target) === "gone" : false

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
      <ContextMenuTrigger render={<div ref={box} tabIndex={0} onKeyDown={key} className="relative h-full min-h-0 overflow-auto outline-none select-none" />}>
        <div style={{ width: total, height: HEAD + v.getTotalSize() }} className="relative">
          <div className="sticky top-0 z-20 flex border-b bg-background" style={{ height: HEAD, width: total }}>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    title="Colunas"
                    className="sticky left-0 z-10 flex shrink-0 items-center justify-end gap-1 bg-background pr-3 font-mono text-[11px] text-faint hover:text-foreground aria-expanded:text-foreground"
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
                      className="font-mono text-xs"
                    >
                      {c.name}
                    </DropdownMenuCheckboxItem>
                  )
                })}
              </DropdownMenuContent>
            </DropdownMenu>
            {cols.map(({ c, i }, ci) => {
              const s = sorted(c.name)
              return (
                <div
                  key={c.name + i}
                  onClick={(e) => (e.ctrlKey || e.metaKey || !m.onSort ? column(ci, e.shiftKey) : m.onSort(c.name))}
                  className={cn("group relative flex shrink-0 flex-col justify-center px-3", c.kind === "num" && "items-end text-right")}
                  style={{ width: wid(i) }}
                >
                  <span className="flex max-w-full items-center gap-1 text-[12px] font-medium">
                    {pk.has(c.name) && <KeyRound className="size-3 shrink-0 text-faint" />}
                    <span className="truncate">{c.name}</span>
                    {m.hidden?.(c) && <EyeOff className="size-3 shrink-0 text-sensitive" />}
                    {s === true && <ArrowUp className="size-3 shrink-0" />}
                    {s === false && <ArrowDown className="size-3 shrink-0" />}
                  </span>
                  <span className="max-w-full truncate font-mono text-[10px] text-faint lowercase">{c.ty}</span>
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
            const l = lines[it.index]
            const mk = m.mark?.(l) ?? null
            return (
              <div
                key={it.key}
                className={cn(
                  "absolute top-0 left-0 flex border-b border-line",
                  mk === "new" && "bg-added-soft",
                  mk === "gone" && "bg-removed-soft text-faint line-through",
                )}
                style={{ height: ROW, width: total, transform: `translateY(${it.start}px)` }}
              >
                <div
                  onMouseDown={(e) => {
                    if (draft) commit()
                    rows(it.index, e.shiftKey)
                    drag.current = "row"
                  }}
                  onMouseEnter={() => drag.current === "row" && rows(it.index, true)}
                  className={cn(
                    "sticky left-0 z-10 flex shrink-0 cursor-default items-center justify-end bg-background pr-3 font-mono text-[11px] text-faint no-underline",
                    (at?.r === it.index || (multi && has(sel, it.index))) && "text-foreground",
                    mk === "new" && "bg-[color-mix(in_srgb,var(--added)_12%,var(--background))] text-added shadow-[inset_2px_0_0_var(--added)]",
                    mk === "gone" && "bg-[color-mix(in_srgb,var(--removed)_11%,var(--background))] text-removed shadow-[inset_2px_0_0_var(--removed)]",
                  )}
                  style={{ width: GUT }}
                >
                  {mk === "new" ? "+" : mk === "gone" ? "−" : l.kind === "row" ? (m.base ?? 0) + l.i + 1 : ""}
                </div>
                {cols.map(({ c, i }, ci) => {
                  const val = get(l, c.name)
                  const was = m.was?.(l, c.name)
                  const on = at?.r === it.index && at?.c === ci
                  const editing = on && draft
                  const picker = on && open ? m.ed?.(c.name) : undefined
                  return (
                    <div
                      key={i}
                      onMouseDown={(e) => {
                        if (e.button === 2 && has(sel, it.index, ci)) return
                        if (draft) commit()
                        pick({ r: it.index, c: ci }, e.shiftKey)
                        drag.current = "cell"
                      }}
                      onMouseEnter={() => drag.current === "cell" && pick({ r: it.index, c: ci }, true)}
                      onDoubleClick={() => begin({ r: it.index, c: ci })}
                      title={was !== undefined ? `antes: ${text(was)}` : undefined}
                      className={cn(
                        "relative flex shrink-0 items-center px-3 font-mono text-[12px] whitespace-nowrap",
                        tone[c.kind],
                        val === null && "text-null italic",
                        was !== undefined && "bg-pending-soft shadow-[inset_2px_0_0_var(--pending)]",
                        multi && has(sel, it.index, ci) && "bg-hover",
                        on && !editing && "outline outline-1 -outline-offset-1 outline-foreground",
                      )}
                      style={{ width: wid(i) }}
                    >
                      <span className="w-full truncate">{l.kind === "new" && val === null ? (c.name && pk.has(c.name) ? "auto" : "") : show(val, c.kind)}</span>
                      {picker && (
                        <Picker
                          ed={picker}
                          value={val}
                          onPick={(x) => {
                            m.edit?.(l, c.name, x)
                            shut()
                          }}
                          onClose={shut}
                        />
                      )}
                      {editing && (
                        <input
                          autoFocus
                          value={draft.v}
                          onChange={(e) => setDraft({ v: e.target.value, touched: true })}
                          onBlur={() => commit()}
                          onKeyDown={(e) => {
                            e.stopPropagation()
                            if (e.key === "Escape") {
                              setDraft(null)
                              box.current?.focus()
                            }
                            if (e.key === "Enter") {
                              e.preventDefault()
                              commit({ r: Math.min(lines.length - 1, it.index + 1), c: ci })
                            }
                            if (e.key === "Tab") {
                              e.preventDefault()
                              commit({ r: it.index, c: Math.max(0, Math.min(last, ci + (e.shiftKey ? -1 : 1))) })
                            }
                          }}
                          className="absolute inset-0 bg-background px-3 font-mono text-[12px] text-foreground not-italic outline outline-1 -outline-offset-1 outline-foreground select-text"
                        />
                      )}
                    </div>
                  )
                })}
              </div>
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
