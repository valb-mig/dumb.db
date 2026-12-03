import { Check, EyeOff, Loader2, X } from "lucide-react"
import { type ReactNode, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { Dot } from "@/app/dot"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { gray } from "@/lib/conn"
import { ipc } from "@/lib/ipc"
import type { Conn, Engine, Fail, Rules } from "@/lib/types"
import { cn } from "@/lib/utils"
import { useConns } from "@/stores/conns"
import { type Tab, useTabs } from "@/stores/tabs"

import { Matrix, PerDb } from "./perms"

type T = Extract<Tab, { kind: "conn" }>

const swatches = ["#e5484d", "#e2a336", "#46a758", "#3e7bd6", "#8e7cc3", gray]
const ports: Record<Engine, number> = { mysql: 3306, postgres: 5432, sqlite: 0 }

const blank = (): Conn => {
  const all = { update: true, insert: true, delete: true, alter: true }
  const none = { update: false, insert: false, delete: false, alter: false }
  const base: Rules = { me: all, agent: { expose: false, approve: true, allow: none } }
  return {
    id: "",
    name: "Nova conexão",
    engine: "mysql",
    host: "127.0.0.1",
    port: 3306,
    user: "root",
    db: null,
    path: null,
    tls: false,
    color: gray,
    policy: { base, dbs: {} },
    mask: [],
  }
}

function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-[12px] text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}

const input = "h-8 min-w-0 rounded-md border bg-card px-2.5 font-mono text-[12.5px] outline-none focus:border-strong"

function Head({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <h3 className="mb-3 flex items-center text-[11px] tracking-wider text-faint uppercase">
      {children}
      <span className="ml-auto tracking-normal normal-case">{right}</span>
    </h3>
  )
}

export function ConnView({ tab }: { tab: T }) {
  const saved = useConns((s) => s.list.find((c) => c.id === tab.conn))
  const live = useConns((s) => s.live[tab.conn])
  const [c, setC] = useState<Conn>(() => saved ?? blank())
  const [pass, setPass] = useState("")
  const [probe, setProbe] = useState<{ ok: boolean; text: string } | "busy" | null>(null)
  const [spot, setSpot] = useState("")

  useEffect(() => {
    if (saved) setC(saved)
  }, [saved])

  const dirty = useMemo(() => JSON.stringify(c) !== JSON.stringify(saved ?? blank()) || !!pass, [c, saved, pass])
  const up = (x: Partial<Conn>) => setC((s) => ({ ...s, ...x }))
  const lite = c.engine === "sqlite"

  const test = async () => {
    setProbe("busy")
    const t = performance.now()
    try {
      const v = await ipc.probe(c, pass || null)
      setProbe({ ok: true, text: `${v} · ${Math.round(performance.now() - t)} ms` })
    } catch (e) {
      setProbe({ ok: false, text: (e as Fail).message ?? String(e) })
    }
  }

  const save = async () => {
    try {
      const out = await ipc.save(c, pass || null)
      setPass("")
      await useConns.getState().load()
      if (!tab.conn) useTabs.setState((s) => ({ tabs: s.tabs.map((t) => (t.id === tab.id ? { ...t, conn: out.id } : t)) }))
      toast.success("Conexão salva")
    } catch (e) {
      toast.error((e as Fail).message ?? String(e))
    }
  }

  const drop = async () => {
    if (!saved || !confirm(`Excluir a conexão ${saved.name}?`)) return
    await ipc.remove(saved.id)
    await useConns.getState().load()
    useTabs.getState().close(tab.id)
  }

  const mark = () => {
    const [db, table, col] = spot.split(".")
    if (!db || !table || !col) return
    up({ mask: [...c.mask.filter((s) => !(s.db === db && s.table === table && s.col === col)), { db, table, col }] })
    setSpot("")
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="mx-auto max-w-6xl px-8 py-6 @max-md:px-4">
        <div className="mb-8 flex items-center gap-3">
          <Dot color={c.color ?? gray} className="size-2 shrink-0" />
          <input value={c.name} onChange={(e) => up({ name: e.target.value })} className="min-w-0 flex-1 bg-transparent text-[17px] font-medium outline-none" />
          <div className="flex shrink-0 gap-2">
            <Button variant="ghost" onClick={() => (setC(saved ?? blank()), setPass(""))} disabled={!dirty} className="text-muted-foreground">
              Descartar
            </Button>
            <Button onClick={save} disabled={!dirty}>
              Salvar
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-14 @max-3xl:grid-cols-1 @max-3xl:gap-10">
          <section>
            <Head>Geral</Head>
            <div className="flex flex-col gap-4">
              <Field label="Engine">
                <div className="flex w-fit rounded-md bg-card p-0.5 text-[12.5px]">
                  {(["mysql", "postgres", "sqlite"] as const).map((e) => (
                    <button
                      key={e}
                      onClick={() => up({ engine: e, port: ports[e] })}
                      className={cn("rounded px-3 py-1 text-faint", c.engine === e && "bg-raised text-foreground")}
                    >
                      {{ mysql: "MySQL", postgres: "Postgres", sqlite: "SQLite" }[e]}
                    </button>
                  ))}
                </div>
              </Field>
              {lite ? (
                <Field label="Arquivo">
                  <input value={c.path ?? ""} onChange={(e) => up({ path: e.target.value })} className={input} spellCheck={false} />
                </Field>
              ) : (
                <>
                  <div className="grid grid-cols-[minmax(0,1fr)_120px] gap-3 @max-sm:grid-cols-[minmax(0,1fr)_80px]">
                    <Field label="Host">
                      <input value={c.host} onChange={(e) => up({ host: e.target.value })} className={input} spellCheck={false} />
                    </Field>
                    <Field label="Porta">
                      <input value={c.port || ""} onChange={(e) => up({ port: +e.target.value || 0 })} className={input} inputMode="numeric" />
                    </Field>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Usuário">
                      <input value={c.user} onChange={(e) => up({ user: e.target.value })} className={input} spellCheck={false} />
                    </Field>
                    <Field label="Senha">
                      <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} placeholder={saved ? "••••••••••" : ""} className={input} />
                    </Field>
                  </div>
                  <div className="grid grid-cols-[minmax(0,1fr)_120px] gap-3 @max-sm:grid-cols-[minmax(0,1fr)_80px]">
                    <Field label={c.engine === "postgres" ? "Banco" : "Banco padrão"}>
                      <input
                        value={c.db ?? ""}
                        onChange={(e) => up({ db: e.target.value || null })}
                        className={input}
                        list={`dbs-${tab.id}`}
                        spellCheck={false}
                      />
                      <datalist id={`dbs-${tab.id}`}>
                        {live?.dbs.map((d) => (
                          <option key={d} value={d} />
                        ))}
                      </datalist>
                    </Field>
                    <Field label="TLS">
                      <span className="flex h-8 items-center">
                        <Switch checked={c.tls} onCheckedChange={(v) => up({ tls: v })} />
                      </span>
                    </Field>
                  </div>
                </>
              )}
              <Field label="Cor">
                <div className="flex gap-2.5">
                  {swatches.map((s) => (
                    <button
                      key={s}
                      onClick={() => up({ color: s })}
                      className={cn("size-4 rounded-full ring-offset-2 ring-offset-background", c.color === s && "ring-1 ring-foreground")}
                      style={{ background: s }}
                    />
                  ))}
                </div>
              </Field>
              <div className="flex min-w-0 items-center gap-3 pt-1">
                <Button variant="outline" size="sm" className="shrink-0" onClick={test} disabled={probe === "busy"}>
                  Testar conexão
                </Button>
                {probe === "busy" && <Loader2 className="size-3.5 animate-spin text-faint" />}
                {probe && probe !== "busy" && (
                  <span className={cn("flex min-w-0 items-center gap-1.5 font-mono text-[11.5px]", probe.ok ? "text-muted-foreground" : "text-removed")}>
                    {probe.ok ? <Check className="size-3.5 shrink-0" /> : <X className="size-3.5 shrink-0" />}
                    <span className="truncate" title={probe.text}>
                      {probe.text}
                    </span>
                  </span>
                )}
              </div>
            </div>

            <div className="mt-10">
              <Head right={<span className="text-[11.5px] text-faint">o agente recebe ••••</span>}>Colunas sensíveis</Head>
              {c.mask.map((s) => (
                <div key={`${s.db}.${s.table}.${s.col}`} className="flex h-9 min-w-0 items-center gap-2 border-t border-line font-mono text-[12px]">
                  <EyeOff className="size-3.5 shrink-0 text-sensitive" />
                  <span className="truncate text-faint">
                    {s.db}.{s.table}.
                  </span>
                  <span className="-ml-2 shrink-0">{s.col}</span>
                  <button onClick={() => up({ mask: c.mask.filter((x) => x !== s) })} className="ml-auto shrink-0 text-faint hover:text-foreground">
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
              <div className="mt-3 flex gap-2">
                <input
                  value={spot}
                  onChange={(e) => setSpot(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && mark()}
                  placeholder="banco.tabela.coluna"
                  className={cn(input, "flex-1")}
                  spellCheck={false}
                />
                <Button variant="outline" size="sm" className="h-8" onClick={mark}>
                  Marcar
                </Button>
              </div>
            </div>
            {saved && (
              <button onClick={drop} className="mt-10 text-[12px] text-faint hover:text-removed">
                Excluir conexão
              </button>
            )}
          </section>

          <section>
            <Head>Permissões</Head>
            <Matrix r={c.policy.base} set={(base) => up({ policy: { ...c.policy, base } })} />
            {!!live?.dbs.length && (
              <div className="mt-10">
                <Head>Por banco</Head>
                <PerDb
                  dbs={live.dbs.filter((d) => !["information_schema", "performance_schema", "mysql", "sys"].includes(d))}
                  policy={c.policy}
                  set={(policy) => up({ policy })}
                />
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
