import { Download } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { copy, formats, save } from "@/lib/out"
import type { Format, Src } from "@/lib/types"

export function Export({ conn, src, name }: { conn: string; src: Src; name: string }) {
  const kinds: [string, (f: Format) => unknown][] = [
    ["Copiar como", (f) => copy(conn, src, f)],
    ["Salvar como", (f) => save(conn, src, f, name)],
  ]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        <Download />
        <span className="@max-xl:hidden">Exportar</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {kinds.map(([label, run]) => (
          <DropdownMenuSub key={label}>
            <DropdownMenuSubTrigger>{label}</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {formats.map((x) => (
                <DropdownMenuItem key={x.f} onClick={() => run(x.f)}>
                  {x.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
