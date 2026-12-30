import { Check, Copy, Eye, EyeOff, RefreshCw } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import { Fact, Section } from "@/components/page"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { clip, ipc } from "@/lib/ipc"
import type { Fail } from "@/lib/types"
import { useAgent } from "@/stores/agent"

const attempt = (fn: () => Promise<unknown>) => fn().catch((e: Fail) => toast.error(e.message ?? String(e)))

function useCopy(text: string) {
  const [ok, setOk] = useState(false)
  const run = () => {
    clip(text)
    setOk(true)
    setTimeout(() => setOk(false), 1200)
  }
  return [ok ? <Check /> : <Copy />, run] as const
}

function CopyIcon({ text, label }: { text: string; label: string }) {
  const [icon, run] = useCopy(text)
  return (
    <Button variant="ghost" size="icon-sm" aria-label={label} title={label} onClick={run} className="text-faint">
      {icon}
    </Button>
  )
}

function Toggle({ name, note, on, set }: { name: string; note: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-3">
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{name}</span>
        <span className="block text-[13px] text-faint">{note}</span>
      </span>
      <Switch checked={on} onCheckedChange={set} />
    </label>
  )
}

export function Server() {
  const mcp = useAgent((s) => s.mcp)
  const set = useAgent((s) => s.set)
  const [show, setShow] = useState(false)
  const [icon, run] = useCopy(mcp ? `claude mcp add --transport http dumb-db ${mcp.url} --header "Authorization: Bearer ${mcp.token}"` : "")
  if (!mcp) return null
  const flip = (on: boolean) => attempt(async () => set(await ipc.mcpSwitch(on)))

  return (
    <Section title="Acesso do agente">
      {mcp.away ? (
        <div className="flex flex-col items-start gap-2">
          <p className="font-medium">Servidor MCP em segundo plano</p>
          <p className="text-[13px] text-faint">
            O serviço dumb-db está atendendo o agente, e os pedidos dele não chegam nesta janela: sem o modo auto, voltam recusados. Para atender daqui, pare o
            serviço com <code className="font-mono text-xs select-text">systemctl --user stop dumb-db</code> e tente de novo.
          </p>
          <Button variant="outline" onClick={() => flip(true)}>
            Tentar de novo
          </Button>
        </div>
      ) : (
        <Toggle name="Servidor MCP" note="Deixa o agente usar as conexões que você liberou." on={mcp.on} set={flip} />
      )}
      {mcp.error && <p className="font-mono text-xs break-words text-removed select-text">{mcp.error}</p>}
      <div>
        <Fact mono name={mcp.url.replace(/^https?:\/\//, "")}>
          <CopyIcon text={mcp.url} label="Copiar endereço" />
        </Fact>
        <Fact name="Token">
          {!show && "••••••••"}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={show ? "Esconder token" : "Mostrar token"}
            title={show ? "Esconder token" : "Mostrar token"}
            onClick={() => setShow(!show)}
            className="text-faint"
          >
            {show ? <EyeOff /> : <Eye />}
          </Button>
          <CopyIcon text={mcp.token} label="Copiar token" />
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Gerar outro token"
            title="Gerar outro token"
            onClick={() => attempt(async () => set(await ipc.mcpRenew()))}
            className="text-faint"
          >
            <RefreshCw />
          </Button>
        </Fact>
        {show && <p className="pb-2 font-mono text-[13px] break-all text-muted-foreground select-text">{mcp.token}</p>}
      </div>
      <Button variant="outline" onClick={run} className="w-fit">
        {icon}
        Copiar comando do Claude Code
      </Button>
    </Section>
  )
}

export function Auto() {
  const auto = useAgent((s) => s.auto)
  const setAuto = useAgent((s) => s.setAuto)
  return (
    <Section title="Modo auto">
      <Toggle
        name="Aprovar sozinho"
        note="Executa o que hoje espera você. O que está desligado nas permissões continua recusado."
        on={auto}
        set={(v) => attempt(() => setAuto(v))}
      />
    </Section>
  )
}
