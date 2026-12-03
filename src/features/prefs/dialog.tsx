import { Check, Copy, Eye, EyeOff, RefreshCw } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { clip, ipc } from "@/lib/ipc"
import type { Fail } from "@/lib/types"
import { useAgent } from "@/stores/agent"
import { useUi } from "@/stores/ui"

function Copyable({ text, shown }: { text: string; shown?: string }) {
  const [ok, setOk] = useState(false)
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-8 min-w-0 flex-1 items-center truncate rounded-md border bg-card px-2.5 font-mono text-[12px] select-text">{shown ?? text}</span>
      <button
        onClick={() => {
          clip(text)
          setOk(true)
          setTimeout(() => setOk(false), 1200)
        }}
        className="text-faint hover:text-foreground"
      >
        {ok ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </button>
    </div>
  )
}

function Server() {
  const { mcp, set } = useAgent()
  const [show, setShow] = useState(false)
  if (!mcp) return null
  const snippet = `claude mcp add --transport http dumb-db ${mcp.url} --header "Authorization: Bearer ${mcp.token}"`
  const flip = async (on: boolean) => {
    try {
      set(await ipc.mcpSwitch(on))
    } catch (e) {
      toast.error((e as Fail).message ?? String(e))
    }
  }

  return (
    <section>
      <h3 className="mb-1 flex items-center gap-2 text-[13px] font-medium">
        Servidor MCP
        <span className="ml-auto flex items-center gap-2 text-[12px] font-normal text-muted-foreground">
          {mcp.away ? (
            <>
              em background
              <button onClick={() => flip(true)} className="text-faint hover:text-foreground">
                tentar de novo
              </button>
            </>
          ) : (
            <>
              {mcp.on ? "ligado" : "desligado"}
              <Switch checked={mcp.on} onCheckedChange={flip} />
            </>
          )}
        </span>
      </h3>
      <p className="mb-4 text-[12.5px] text-muted-foreground">Deixa o Claude Code usar as conexões expostas ao agente.</p>
      {mcp.away && (
        <p className="mb-4 text-[12.5px] text-muted-foreground">
          MCP rodando em background (serviço dumb-db). Token e Modo auto valem para ele na hora, mas a fila de aprovação não chega nesta janela. Para servir
          daqui, pare o serviço (<span className="font-mono text-[11.5px]">systemctl --user stop dumb-db</span>) e tente de novo.
        </p>
      )}
      {mcp.error && <p className="mb-3 font-mono text-[11.5px] text-removed">{mcp.error}</p>}
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-[12px] text-muted-foreground">Endereço</span>
          <Copyable text={mcp.url} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="flex items-center text-[12px] text-muted-foreground">
            Token
            <button onClick={() => setShow(!show)} className="ml-2 text-faint hover:text-foreground">
              {show ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
            </button>
            <button onClick={async () => set(await ipc.mcpRenew())} className="ml-auto flex items-center gap-1 text-[11.5px] text-faint hover:text-foreground">
              <RefreshCw className="size-3" />
              gerar outro
            </button>
          </span>
          <Copyable text={mcp.token} shown={show ? mcp.token : "•".repeat(24)} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[12px] text-muted-foreground">Claude Code</span>
          <Copyable text={snippet} shown={snippet.replace(mcp.token, show ? mcp.token : "••••")} />
        </label>
      </div>
    </section>
  )
}

function Auto() {
  const { auto, setAuto } = useAgent()
  const flip = async (on: boolean) => {
    try {
      await setAuto(on)
    } catch (e) {
      toast.error((e as Fail).message ?? String(e))
    }
  }

  return (
    <section>
      <h3 className="mb-1 flex items-center gap-2 text-[13px] font-medium">
        Modo auto
        <span className="ml-auto flex items-center gap-2 text-[12px] font-normal text-muted-foreground">
          {auto ? "ligado" : "desligado"}
          <Switch checked={auto} onCheckedChange={flip} />
        </span>
      </h3>
      <p className="text-[12.5px] text-muted-foreground">
        Aprova sozinho tudo que cairia na fila do agente. O que está bloqueado continua bloqueado: conexão ou banco não exposto, operação desligada, controle de
        transação, escrita por consultar e coluna sensível em filtro.
      </p>
    </section>
  )
}

export function Prefs() {
  const open = useUi((s) => s.prefs)
  const setPrefs = useUi((s) => s.setPrefs)

  return (
    <Dialog open={open} onOpenChange={setPrefs}>
      <DialogContent className="flex max-h-[calc(100vh-48px)] w-[560px] max-w-[calc(100vw-48px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[560px] max-md:max-w-[calc(100vw-24px)]">
        <div className="border-b px-5 py-4">
          <DialogTitle className="text-[15px] font-medium">Configurações</DialogTitle>
        </div>
        <div className="flex min-h-0 flex-col gap-6 overflow-y-auto px-5 py-5 max-md:px-4">
          <Server />
          <div className="border-t border-line" />
          <Auto />
        </div>
      </DialogContent>
    </Dialog>
  )
}
