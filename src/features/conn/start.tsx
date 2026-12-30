import { Database } from "lucide-react"

import { Page } from "@/components/page"
import type { Engine } from "@/lib/types"
import { useTabs } from "@/stores/tabs"

const kinds: { engine: Engine; name: string; text: string; note: string }[] = [
  { engine: "mysql", name: "MySQL", text: "Servidor neste computador ou na rede.", note: "5.5 ou mais novo" },
  { engine: "postgres", name: "Postgres", text: "Servidor próprio ou na nuvem, como o Supabase.", note: "Endereço, usuário e senha" },
  { engine: "sqlite", name: "SQLite", text: "Um arquivo deste computador.", note: "Sem senha" },
]

export function Start() {
  const open = useTabs((s) => s.open)
  return (
    <Page title="Qual banco você quer abrir?" note="Dá para ter vários ao mesmo tempo, cada um com a sua cor.">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(208px,1fr))] gap-4">
        {kinds.map((k) => (
          <button
            key={k.engine}
            onClick={() => open({ kind: "conn", conn: "", engine: k.engine })}
            className="flex min-h-[132px] flex-col gap-2 rounded-lg border p-4 text-left hover:border-strong"
          >
            <span className="flex items-center gap-2 text-base font-semibold">
              <Database className="size-4 text-faint" />
              {k.name}
            </span>
            <span className="text-muted-foreground">{k.text}</span>
            <span className="mt-auto text-[13px] text-faint">{k.note}</span>
          </button>
        ))}
      </div>
      <p className="text-faint">As senhas ficam no cofre de senhas do sistema.</p>
    </Page>
  )
}
