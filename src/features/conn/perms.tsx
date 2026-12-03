import { Checkbox } from "@/components/ui/checkbox"
import { Switch } from "@/components/ui/switch"
import type { Allow, Policy, Rules } from "@/lib/types"
import { cn } from "@/lib/utils"

const ops = ["update", "insert", "delete", "alter"] as const

const flags = [
  ["expose", "Expor ao agente"],
  ["approve", "Exigir aprovação"],
] as const

export function Matrix({ r, set }: { r: Rules; set: (r: Rules) => void }) {
  const me = (k: keyof Allow, v: boolean) => set({ ...r, me: { ...r.me, [k]: v } })
  const ag = (k: keyof Allow, v: boolean) => set({ ...r, agent: { ...r.agent, allow: { ...r.agent.allow, [k]: v } } })

  return (
    <div className="text-[13px]">
      <div className="grid h-8 grid-cols-[minmax(0,1fr)_72px_72px] items-center text-[11px] text-faint @max-sm:grid-cols-[minmax(0,1fr)_56px_56px]">
        <span />
        <span className="text-center">Eu</span>
        <span className="text-center">Agente</span>
      </div>
      {ops.map((k) => (
        <div
          key={k}
          className="grid min-h-10 grid-cols-[minmax(0,1fr)_72px_72px] items-center border-t border-line py-1.5 @max-sm:grid-cols-[minmax(0,1fr)_56px_56px]"
        >
          <span>
            <span className="capitalize">{k}</span>
            {k === "alter" && <span className="ml-2 text-[11.5px] text-faint">DDL e não classificados</span>}
          </span>
          <span className="flex justify-center">
            <Switch checked={r.me[k]} onCheckedChange={(v) => me(k, v)} />
          </span>
          <span className="flex justify-center">
            <Switch checked={r.agent.allow[k]} onCheckedChange={(v) => ag(k, v)} />
          </span>
        </div>
      ))}
      <div className="h-3" />
      {flags.map(([k, label]) => (
        <div
          key={k}
          className="grid min-h-10 grid-cols-[minmax(0,1fr)_72px_72px] items-center border-t border-line py-1.5 @max-sm:grid-cols-[minmax(0,1fr)_56px_56px]"
        >
          <span>
            {label}
            {k === "approve" && <span className="ml-2 text-[11.5px] text-faint">consultas e escritas</span>}
          </span>
          <span className="text-center text-faint">—</span>
          <span className="flex justify-center">
            <Switch checked={r.agent[k]} onCheckedChange={(v) => set({ ...r, agent: { ...r.agent, [k]: v } })} />
          </span>
        </div>
      ))}
    </div>
  )
}

function Mini({ r, set }: { r: Rules; set: (r: Rules) => void }) {
  return (
    <div className="py-2 pl-7 text-[12px]">
      <div className="grid grid-cols-[72px_repeat(4,1fr)] items-center gap-y-2">
        <span />
        {ops.map((k) => (
          <span key={k} className="text-center font-mono text-[11px] text-faint">
            {k}
          </span>
        ))}
        <span className="text-muted-foreground">Eu</span>
        {ops.map((k) => (
          <span key={k} className="flex justify-center">
            <Checkbox checked={r.me[k]} onCheckedChange={(v) => set({ ...r, me: { ...r.me, [k]: !!v } })} />
          </span>
        ))}
        <span className="text-muted-foreground">Agente</span>
        {ops.map((k) => (
          <span key={k} className="flex justify-center">
            <Checkbox checked={r.agent.allow[k]} onCheckedChange={(v) => set({ ...r, agent: { ...r.agent, allow: { ...r.agent.allow, [k]: !!v } } })} />
          </span>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-x-6 @max-md:grid-cols-1">
        {flags.map(([k, label]) => (
          <span key={k} className="flex h-8 items-center text-muted-foreground">
            {label}
            <Switch size="sm" className="ml-auto" checked={r.agent[k]} onCheckedChange={(v) => set({ ...r, agent: { ...r.agent, [k]: v } })} />
          </span>
        ))}
      </div>
    </div>
  )
}

export function PerDb({ dbs, policy, set }: { dbs: string[]; policy: Policy; set: (p: Policy) => void }) {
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
        return (
          <div key={db} className="border-t border-line">
            <div className="flex h-10 min-w-0 items-center gap-2 text-[13px]">
              <span className="truncate font-mono text-[12.5px]">{db}</span>
              <div className="ml-auto flex shrink-0 rounded-md bg-card p-0.5 text-[12px]">
                {[false, true].map((v) => (
                  <button key={String(v)} onClick={() => own(db, v)} className={cn("rounded px-2 py-0.5 text-faint", !!r === v && "bg-raised text-foreground")}>
                    {v ? "Personalizar" : "Herdar"}
                  </button>
                ))}
              </div>
            </div>
            {r && <Mini r={r} set={(x) => set({ ...policy, dbs: { ...policy.dbs, [db]: x } })} />}
          </div>
        )
      })}
    </div>
  )
}
