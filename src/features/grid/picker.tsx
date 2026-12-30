import { Check } from "lucide-react"
import type { SyntheticEvent } from "react"
import { ptBR } from "react-day-picker/locale"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import type { Cell } from "@/lib/types"

import { type Ed, day, stamp } from "./ed"

interface Props {
  ed: Ed
  value: Cell
  onPick: (v: Cell) => void
  onClose: () => void
}

const stop = (e: SyntheticEvent) => e.stopPropagation()

export default function Picker({ ed, value, onPick, onClose }: Props) {
  return (
    <Popover open onOpenChange={(o) => !o && onClose()}>
      <PopoverTrigger render={<span className="absolute inset-0" />} />
      <PopoverContent align="start" className="w-auto gap-0 p-0" onMouseDown={stop} onDoubleClick={stop} onContextMenu={stop} onKeyDown={stop}>
        {ed.kind === "enum" ? <Options ed={ed} value={value} onPick={onPick} /> : <Day ed={ed} value={value} onPick={onPick} />}
      </PopoverContent>
    </Popover>
  )
}

function Options({ ed, value, onPick }: { ed: Extract<Ed, { kind: "enum" }>; value: Cell; onPick: (v: Cell) => void }) {
  const items: (string | null)[] = ed.null ? [...ed.opts, null] : ed.opts
  return (
    <Command className="w-56">
      <CommandInput placeholder="Filtrar…" autoFocus />
      <CommandList>
        <CommandEmpty>Nenhuma opção</CommandEmpty>
        {items.map((o) => (
          <CommandItem key={o ?? "\0"} value={o ?? "NULL"} onSelect={() => onPick(o)} className="font-mono text-xs">
            <span className={o === null || o === "" ? "text-null italic" : undefined}>{o === null ? "NULL" : o === "" ? "''" : o}</span>
            {value === o && <Check className="ml-auto size-3.5" />}
          </CommandItem>
        ))}
      </CommandList>
    </Command>
  )
}

function Day({ ed, value, onPick }: { ed: Extract<Ed, { kind: "date" }>; value: Cell; onPick: (v: Cell) => void }) {
  const d = day(value)
  return (
    <div className="flex flex-col">
      <Calendar
        mode="single"
        locale={ptBR}
        captionLayout="dropdown"
        startMonth={new Date(1900, 0)}
        endMonth={new Date(2100, 11)}
        selected={d}
        defaultMonth={d}
        onSelect={(x) => x && onPick(stamp(value, x, ed.time))}
        autoFocus
      />
      <div className="flex items-center gap-1 border-t p-1.5">
        <Button size="xs" variant="ghost" onClick={() => onPick(stamp(value, new Date(), ed.time))}>
          Hoje
        </Button>
        {ed.null && (
          <Button size="xs" variant="ghost" className="ml-auto text-null" onClick={() => onPick(null)}>
            NULL
          </Button>
        )}
      </div>
    </div>
  )
}
