import { Search } from "lucide-react"
import { useState } from "react"

import { useUi } from "@/stores/ui"

import { History } from "./history"
import { DbPicker, Switcher } from "./switcher"
import { Pins, Tree } from "./tree"

export function Side() {
  const panel = useUi((s) => s.panel)
  const [filter, setFilter] = useState("")

  return (
    <aside className="flex min-h-0 flex-col border-r bg-card max-md:absolute max-md:top-0 max-md:bottom-7 max-md:left-12 max-md:z-40 max-md:w-66 max-md:max-w-[calc(100%-3rem)] max-md:shadow-[8px_0_24px_rgba(0,0,0,.45)]">
      <Switcher />
      {panel === "db" && <DbPicker />}
      <label className="mx-2 my-2 flex h-8 items-center gap-2 rounded-md border bg-background px-2 focus-within:border-strong">
        <Search className="size-3.5 text-faint" />
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filtrar"
          className="w-full bg-transparent text-[13px] outline-none placeholder:text-faint"
        />
      </label>
      {panel === "db" ? (
        <Tree filter={filter} />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {panel === "pins" && <Pins />}
          {panel === "history" && <History filter={filter} />}
        </div>
      )}
    </aside>
  )
}
