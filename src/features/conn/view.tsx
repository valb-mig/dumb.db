import { ArrowRightLeft, Check, Loader2, PlugZap, Server, Trash2, X } from "lucide-react"
import { type ReactNode, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { Fact, Page, Section, Split } from "@/components/page"
import { Seg } from "@/components/seg"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { gray, tones } from "@/lib/conn"
import { ipc } from "@/lib/ipc"
import type { Conn, Engine, Fail, Rules } from "@/lib/types"
import { cn } from "@/lib/utils"
import { useConns } from "@/stores/conns"
import { type Question, sure } from "@/stores/sure"
import { type Tab, useTabs } from "@/stores/tabs"
import { useUi } from "@/stores/ui"

import { Matrix, PerDb } from "./perms"

type T = Extract<Tab, { kind: "conn" }>

const leave: Question = { title: "Descartar o que mudou na conexão?", yes: "Descartar" }

const system = ["information_schema", "performance_schema", "mysql", "sys"]
const engines: [Engine, string][] = [
  ["mysql", "MySQL"],
  ["postgres", "Postgres"],
  ["sqlite", "SQLite"],
]
const ports: Record<Engine, number> = { mysql: 3306, postgres: 5432, sqlite: 0 }

const blank = (engine: Engine = "mysql"): Conn => {
  const all = { update: true, insert: true, delete: true, alter: true }
  const none = { update: false, insert: false, delete: false, alter: false }
  const base: Rules = { me: all, agent: { expose: false, approve: true, allow: none } }
  return {
    id: "",
    name: "Nova conexão",
    engine,
    host: "127.0.0.1",
    port: ports[engine],
    user: "root",
    db: null,
    path: null,
    tls: false,
    color: gray,
    policy: { base, dbs: {} },
    mask: [],
  }
}

const input =
  "h-[34px] w-full min-w-0 rounded-md border bg-background px-3 font-mono text-[13px] outline-none placeholder:text-faint hover:border-strong focus:border-pencil"

function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <span className="text-[13px] font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}

export default function ConnView({ tab }: { tab: T }) {
  const saved = useConns((s) => s.list.find((c) => c.id === tab.conn))
  const live = useConns((s) => s.live[tab.conn])
  const open = useTabs((s) => s.open)
  const hold = useTabs((s) => s.hold)
  const [c, setC] = useState<Conn>(() => saved ?? blank(tab.engine))
  const [pass, setPass] = useState("")
  const [probe, setProbe] = useState<{ ok: boolean; text: string } | "busy" | null>(null)
  const [spot, setSpot] = useState("")

  useEffect(() => {
    if (saved) setC(saved)
  }, [saved])

  const dirty = useMemo(() => JSON.stringify(c) !== JSON.stringify(saved ?? blank(tab.engine)) || !!pass, [c, saved, pass])
  useEffect(() => hold(tab.id, dirty ? leave : null), [dirty, hold, tab.id])

  const up = (x: Partial<Conn>) => setC((s) => ({ ...s, ...x }))
  const lite = c.engine === "sqlite"

  const test = async () => {
    setProbe("busy")
    const t = performance.now()
    try {
      const v = await ipc.probe(c, pass || null)
      setProbe({ ok: true, text: `Respondeu em ${Math.round(performance.now() - t)} ms, versão ${v}` })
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
    if (!saved) return
    const text = "As abas dela fecham junto, com o que não foi salvo, e a senha guardada é apagada. O banco não muda."
    if (!(await sure({ title: `Excluir a conexão ${saved.name}?`, text, yes: "Excluir conexão" }))) return
    try {
      await useConns.getState().remove(saved.id)
      useTabs.getState().purge(saved.id)
      useUi.getState().unpin(saved.id)
    } catch (e) {
      toast.error((e as Fail).message ?? String(e))
    }
  }

  const mark = () => {
    const [db, table, col] = spot.split(".")
    if (!db || !table || !col) return
    up({ mask: [...c.mask.filter((s) => !(s.db === db && s.table === table && s.col === col)), { db, table, col }] })
    setSpot("")
  }

  const kind = engines.find(([e]) => e === c.engine)![1]
  const dbs = live?.dbs.filter((d) => !system.includes(d)) ?? []
  const start = live && (c.db ?? dbs[0])

  return (
    <Page
      title={
        <input
          value={c.name}
          onChange={(e) => up({ name: e.target.value })}
          aria-label="Nome da conexão"
          spellCheck={false}
          className="w-full min-w-0 bg-transparent outline-none"
        />
      }
      note={
        <p className="flex min-w-0 items-center gap-2">
          {probe === "busy" ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : probe ? (
            probe.ok ? (
              <Check className="size-3.5 shrink-0 text-added" />
            ) : (
              <X className="size-3.5 shrink-0 text-removed" />
            )
          ) : (
            <span className={cn("size-2 shrink-0 rounded-full", live ? "bg-added" : "border-[1.5px] border-faint")} />
          )}
          <span className={cn("min-w-0 break-words select-text", probe && probe !== "busy" && !probe.ok && "text-removed")}>
            {probe === "busy" ? "Testando" : probe ? probe.text : live ? `Conectada, ${kind} ${live.version}` : "Fechada"}
          </span>
        </p>
      }
      actions={
        <>
          <Button variant="ghost" size="lg" onClick={test} disabled={probe === "busy"}>
            <PlugZap />
            Testar
          </Button>
          {start && (
            <Button variant="ghost" size="lg" onClick={() => open({ kind: "migrate", conn: c.id, db: start, tables: [] })}>
              <ArrowRightLeft />
              Migrar
            </Button>
          )}
          {dirty && saved && (
            <Button variant="ghost" size="lg" onClick={() => (setC(saved), setPass(""))}>
              Descartar
            </Button>
          )}
          <Button size="lg" onClick={save} disabled={!dirty}>
            Salvar
          </Button>
        </>
      }
    >
      <Split
        side={
          <>
            <Section title="Cor">
              <div role="radiogroup" aria-label="Cor" className="flex gap-2">
                {Object.entries(tones).map(([hex, t]) => (
                  <button
                    key={hex}
                    role="radio"
                    aria-checked={(c.color ?? gray) === hex}
                    aria-label={t.name}
                    title={t.name}
                    onClick={() => up({ color: hex })}
                    className="flex size-8 items-center justify-center rounded-md border hover:border-strong aria-checked:border-pencil aria-checked:bg-hover"
                  >
                    <Server className="size-4" style={{ color: t.tone }} />
                  </button>
                ))}
              </div>
              <p className="text-faint">Marca as abas e os pedidos desta conexão.</p>
            </Section>
            <Section title="Escondidas do agente">
              <p className="text-faint">Ele recebe •••• no lugar do valor. Para você nada muda.</p>
              <div>
                {c.mask.map((s) => (
                  <Fact key={`${s.db}.${s.table}.${s.col}`} mono name={`${s.db}.${s.table}.${s.col}`}>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Deixar de esconder ${s.col}`}
                      onClick={() => up({ mask: c.mask.filter((x) => x !== s) })}
                      className="text-faint"
                    >
                      <X />
                    </Button>
                  </Fact>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  value={spot}
                  onChange={(e) => setSpot(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && mark()}
                  placeholder="banco.tabela.coluna"
                  aria-label="Coluna para esconder"
                  className={input}
                  spellCheck={false}
                />
                <Button variant="outline" className="h-[34px]" onClick={mark}>
                  Esconder
                </Button>
              </div>
            </Section>
            {!lite && (
              <label className="flex items-start gap-3">
                <span className="flex-1">
                  <span className="block font-medium">Exigir TLS</span>
                  <span className="text-[13px] text-faint">Conexão criptografada com o servidor.</span>
                </span>
                <Switch checked={c.tls} onCheckedChange={(v) => up({ tls: v })} />
              </label>
            )}
            {saved && (
              <Button variant="danger" onClick={drop} className="-ml-3 w-fit">
                <Trash2 />
                Excluir conexão
              </Button>
            )}
          </>
        }
      >
        <Section title="Acesso">
          <Seg<Engine> value={c.engine} onChange={(e) => up({ engine: e, port: ports[e] })} items={engines} />
          {lite ? (
            <Field label="Arquivo">
              <input value={c.path ?? ""} onChange={(e) => up({ path: e.target.value })} className={input} spellCheck={false} />
            </Field>
          ) : (
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_112px] gap-4 @max-md:grid-cols-[minmax(0,1fr)_96px]">
              <Field label="Servidor" className="col-span-2 @max-md:col-span-1">
                <input value={c.host} onChange={(e) => up({ host: e.target.value })} className={input} spellCheck={false} />
              </Field>
              <Field label="Porta">
                <input value={c.port || ""} onChange={(e) => up({ port: +e.target.value || 0 })} className={input} inputMode="numeric" />
              </Field>
              <Field label="Usuário" className="col-start-1 @max-md:col-span-2">
                <input value={c.user} onChange={(e) => up({ user: e.target.value })} className={input} spellCheck={false} />
              </Field>
              <Field label="Senha" className="@max-md:col-span-2">
                <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} placeholder={saved ? "••••••••••" : ""} className={input} />
              </Field>
              <Field label={c.engine === "postgres" ? "Banco" : "Banco ao abrir"} className="col-start-1 @max-md:col-span-2">
                <input value={c.db ?? ""} onChange={(e) => up({ db: e.target.value || null })} className={input} list={`dbs-${tab.id}`} spellCheck={false} />
                <datalist id={`dbs-${tab.id}`}>
                  {live?.dbs.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </Field>
            </div>
          )}
        </Section>
        <Section title="Permissões">
          <Matrix r={c.policy.base} set={(base) => up({ policy: { ...c.policy, base } })} />
        </Section>
        {!!dbs.length && (
          <Section title="Regra de cada banco">
            <PerDb dbs={dbs} policy={c.policy} set={(policy) => up({ policy })} />
          </Section>
        )}
      </Split>
    </Page>
  )
}
