import { useState } from "react"

import { Seg } from "@/components/seg"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import type { Allow, Policy, Rules } from "@/lib/types"

const ops: [keyof Allow, string, string][] = [
  ["update", "Mudar linhas", "UPDATE"],
  ["insert", "Incluir linhas", "INSERT"],
  ["delete", "Apagar linhas", "DELETE"],
  ["alter", "Mudar a estrutura", "ALTER, CREATE, DROP e o que não for reconhecido"],
]

function Row({ name, note, me, agent }: { name: string; note: string; me?: [boolean, (v: boolean) => void]; agent: [boolean, (v: boolean) => void] }) {
  return (
    <div className="grid min-h-12 grid-cols-[minmax(0,1fr)_72px_72px] items-center border-t py-1 @max-sm:grid-cols-[minmax(0,1fr)_56px_56px]">
      <span>
        {name}
        <span className="block text-[13px] text-faint">{note}</span>
      </span>
      <span className="flex justify-center text-faint">
        {me ? <Switch checked={me[0]} onCheckedChange={me[1]} aria-label={`Você: ${name}`} /> : <span aria-label="não se aplica">–</span>}
      </span>
      <span className="flex justify-center">
        <Switch checked={agent[0]} onCheckedChange={agent[1]} aria-label={`Agente: ${name}`} />
      </span>
    </div>
  )
}

export function Matrix({ r, set }: { r: Rules; set: (r: Rules) => void }) {
  return (
    <div>
      <div className="grid h-7 grid-cols-[minmax(0,1fr)_72px_72px] items-center text-center text-[13px] text-faint @max-sm:grid-cols-[minmax(0,1fr)_56px_56px]">
        <span />
        <span>Você</span>
        <span>Agente</span>
      </div>
      <Row name="Ler" note="SELECT" agent={[r.agent.expose, (v) => set({ ...r, agent: { ...r.agent, expose: v } })]} />
      {ops.map(([k, name, note]) => (
        <Row
          key={k}
          name={name}
          note={note}
          me={[r.me[k], (v) => set({ ...r, me: { ...r.me, [k]: v } })]}
          agent={[r.agent.allow[k], (v) => set({ ...r, agent: { ...r.agent, allow: { ...r.agent.allow, [k]: v } } })]}
        />
      ))}
      <Row
        name="Pedir aprovação antes"
        note="Vale para leitura e escrita do agente"
        agent={[r.agent.approve, (v) => set({ ...r, agent: { ...r.agent, approve: v } })]}
      />
    </div>
  )
}

const brief = (r: Rules | undefined) => {
  if (!r) return "Igual à conexão"
  if (!r.agent.expose) return "Própria: o agente não vê este banco"
  const can = ops.filter(([k]) => r.agent.allow[k]).map(([, name]) => name.toLowerCase())
  return can.length ? `Própria: o agente pode ler, ${can.join(", ")}` : "Própria: o agente só lê"
}

export function PerDb({ dbs, policy, set }: { dbs: string[]; policy: Policy; set: (p: Policy) => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const own = (db: string, on: boolean) => {
    const next = { ...policy.dbs }
    if (on) next[db] = structuredClone(policy.base)
    else delete next[db]
    set({ ...policy, dbs: next })
  }

  return (
    <div>
      {dbs.map((db) => {
        const r = policy.dbs[db]
        const on = open === db
        return (
          <div key={db} className="border-t">
            <div className="flex min-h-11 min-w-0 items-center gap-3 py-1">
              <span className="w-34 shrink-0 truncate font-mono text-[13px]" title={db}>
                {db}
              </span>
              <span className="min-w-0 flex-1 text-muted-foreground">{brief(r)}</span>
              <Button variant="ghost" aria-expanded={on} onClick={() => setOpen(on ? null : db)}>
                {on ? "Fechar" : "Mudar"}
              </Button>
            </div>
            {on && (
              <div className="flex flex-col gap-2 pb-4 pl-4">
                <Seg
                  value={!!r}
                  onChange={(v) => own(db, v)}
                  items={[
                    [false, "Igual à conexão"],
                    [true, "Regra própria"],
                  ]}
                />
                {r && <Matrix r={r} set={(x) => set({ ...policy, dbs: { ...policy.dbs, [db]: x } })} />}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
