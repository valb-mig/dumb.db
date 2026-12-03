import type { Batch, Cell, Col, Conn, Done, Grid, Job, Overview, Page, Policy, Shape, Src, Table, Target } from "./types"

const allow = { update: true, insert: true, delete: true, alter: true }
const policy = (alter: boolean): Policy => ({
  base: { me: { ...allow, alter }, agent: { expose: true, approve: true, allow: { ...allow, delete: false, alter: false } } },
  dbs: {},
})

const conns: Conn[] = [
  {
    id: "prod",
    name: "acme · prod",
    engine: "mysql",
    host: "192.0.2.10",
    port: 3306,
    user: "app",
    db: "acme",
    path: null,
    tls: true,
    color: "#e5484d",
    policy: policy(false),
    mask: [
      { db: "acme", table: "clientes", col: "cpfcnpj" },
      { db: "acme", table: "clientes", col: "telefone" },
    ],
  },
  {
    id: "local",
    name: "acme · local",
    engine: "mysql",
    host: "127.0.0.1",
    port: 3306,
    user: "root",
    db: "acme",
    path: null,
    tls: false,
    color: "#6e6e6e",
    policy: policy(true),
    mask: [],
  },
  {
    id: "supa",
    name: "blog · supabase",
    engine: "postgres",
    host: "db.supabase.co",
    port: 5432,
    user: "postgres",
    db: "postgres",
    path: null,
    tls: true,
    color: "#46a758",
    policy: policy(true),
    mask: [],
  },
  {
    id: "lite",
    name: "notas.sqlite",
    engine: "sqlite",
    host: "",
    port: 0,
    user: "",
    db: null,
    path: "/home/user/notas.sqlite",
    tls: false,
    color: "#3e7bd6",
    policy: policy(true),
    mask: [],
  },
]

const names = [
  "avaliacoes",
  "carrinhos",
  "categorias",
  "clientes",
  "cupons",
  "devolucoes",
  "enderecos",
  "entregas",
  "estoque",
  "faturas",
  "fornecedores",
  "itens_pedido",
  "lojas",
  "notas_fiscais",
  "pagamentos",
  "pedidos",
  "pedidos_old",
  "precos",
  "produtos",
  "promocoes",
  "reembolsos",
  "sessoes",
  "tickets",
  "transportadoras",
  "usuarios",
]
const sizes = [
  2.2e6, 6.5e6, 475_000, 28.9e6, 49_152, 2.4e6, 20_552_704, 114_688, 16_384, 74.6e6, 1.39e9, 54.1e6, 322e6, 167e6, 19e6, 3.25e6, 927e6, 2.25e9, 432e6, 101e6,
  32_768, 1.93e9, 114_688, 49_152, 196_608,
]
const tables: Table[] = [
  ...names.map((name, i) => ({
    name,
    view: false,
    rows: name === "pedidos" ? 40512 : Math.round(sizes[i] / 180),
    size: sizes[i],
    tx: name !== "pedidos",
  })),
  { name: "vw_pedidos_abertos", view: true, rows: null, size: null, tx: true },
  { name: "vw_vendas_mes", view: true, rows: null, size: null, tx: true },
]

const col = (name: string, ty: string, kind: Col["kind"]): Col => ({ name, ty, kind, origin: null })
const pedidos = [
  col("id_pedido", "INT UNSIGNED", "num"),
  col("id_cliente", "INT UNSIGNED", "num"),
  col("vendedor_id", "INT", "num"),
  col("criado_em", "DATETIME", "date"),
  col("atualizado_em", "DATETIME", "date"),
  col("loja_id", "SMALLINT", "num"),
  col("status", "CHAR", "text"),
  col("tipo", "TINYINT", "num"),
  col("pago", "TINYINT", "num"),
  col("obs", "VARCHAR", "text"),
]

const pad = (n: number) => String(n).padStart(2, "0")
const stamp = (base: number, i: number) => {
  const d = new Date(base + i * 7_919_000)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}
const notes = ["Cliente cancelou", "Entregar após 18h", "Embrulhar para presente", "Troca de tamanho", "Retirar na loja"]

function rows(offset: number, limit: number): Cell[][] {
  return Array.from({ length: limit }, (_, k) => {
    const i = offset + k + 1
    return [
      String(i),
      String(200_000 + ((i * 7919) % 250_000)),
      String([1943, 2920, 1873, 3034, 2216, 2981, 2605, 2360][i % 8]),
      stamp(Date.UTC(2012, 7, 17, 12), i),
      i % 9 === 0 ? null : stamp(Date.UTC(2013, 3, 18, 12), i * 3),
      String((i * 13) % 27 || 13),
      "AAPCAP"[i % 6],
      String((i % 2) + 1),
      i % 11 === 0 ? null : String(i % 5 === 0 ? 1 : 0),
      i % 4 === 2 ? notes[i % notes.length] : null,
    ]
  })
}

const clientes: Grid = {
  sql: "SELECT * FROM clientes WHERE loja_id = 14 LIMIT 10",
  cols: [
    { ...col("id", "INT UNSIGNED", "num"), origin: { table: "acme.clientes", col: "id" } },
    col("loja_id", "SMALLINT", "num"),
    col("conta_id", "INT", "num"),
    col("ref", "VARCHAR", "text"),
    col("codigo", "INT", "num"),
    { ...col("telefone", "VARCHAR", "text"), origin: { table: "acme.clientes", col: "telefone" } },
    col("tipo_pessoa", "CHAR", "text"),
    { ...col("cpfcnpj", "VARCHAR", "text"), origin: { table: "acme.clientes", col: "cpfcnpj" } },
    col("criado_em", "DATETIME", "date"),
  ],
  rows: Array.from({ length: 10 }, (_, i) => [
    String(988_946 + i * 1311),
    "2",
    "14",
    "",
    null,
    String(i).padStart(11, "0"),
    i === 7 ? "J" : "F",
    String(i).padStart(11, "0"),
    stamp(Date.UTC(2019, 2, 11, 13), i * 40),
  ]),
  affected: null,
  ms: 1,
}

const shape: Shape = {
  columns: pedidos.map((c, i) => ({
    name: c.name,
    ty: c.ty.toLowerCase(),
    null: i > 2,
    default: i === 0 ? null : i > 2 ? "NULL" : "0",
    pk: i === 0,
    auto: i === 0,
    comment: c.name === "status" ? "A = Aberto; P = Pago; C = Cancelado" : null,
    opts: [],
  })),
  indexes: [
    { name: "PRIMARY", cols: ["id_pedido"], unique: true, primary: true },
    { name: "idx_cliente", cols: ["id_cliente"], unique: false, primary: false },
    { name: "idx_vendedor_loja", cols: ["vendedor_id", "loja_id"], unique: false, primary: false },
  ],
  fks: [],
  ddl: "CREATE TABLE `pedidos` (\n  `id_pedido` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,\n  `id_cliente` BIGINT(21) NULL DEFAULT '0',\n  `vendedor_id` INT(11) NULL DEFAULT '0',\n  `criado_em` DATETIME NULL DEFAULT NULL,\n  PRIMARY KEY (`id_pedido`),\n  INDEX `idx_cliente` (`id_cliente`)\n) COLLATE='latin1_swedish_ci' ENGINE=InnoDB;",
}

const ago = (min: number) => Date.now() - min * 60_000

const asks = [
  {
    id: "a1",
    client: "claude-code",
    conn: "prod",
    name: "acme · prod",
    db: "acme",
    sql: "UPDATE pedidos\n   SET status = 'C', atualizado_em = NOW()\n WHERE id_pedido IN (1204, 1207, 1211);",
    why: "cancelar os 3 pedidos duplicados da loja 14",
    ops: ["update"],
    rows: 3,
    limit: null,
    at: ago(2),
  },
  {
    id: "a2",
    client: "claude-code",
    conn: "prod",
    name: "acme · prod",
    db: "acme",
    sql: "DELETE FROM sessoes\n WHERE criado_em < '2019-01-01';",
    why: "limpar sessões anteriores a 2019",
    ops: ["delete"],
    rows: 214,
    limit: null,
    at: ago(6),
  },
  {
    id: "a3",
    client: "claude-code",
    conn: "prod",
    name: "acme · prod",
    db: "acme",
    sql: "SELECT id_pedido, id_cliente, status\n  FROM pedidos\n WHERE loja_id = 14\n ORDER BY criado_em DESC;",
    why: "ver os pedidos da loja 14 antes de cancelar",
    ops: ["read"],
    rows: 1840,
    limit: 200,
    at: ago(1),
  },
]

const log = [
  {
    at: ago(2),
    client: "claude-code",
    tool: "executar",
    conn: "acme · prod",
    db: "acme",
    text: "UPDATE pedidos SET status = 'C' …",
    tag: "na fila",
    bad: false,
  },
  {
    at: ago(8),
    client: "claude-code",
    tool: "consultar",
    conn: "acme · prod",
    db: "acme",
    text: "SELECT * FROM clientes WHERE loja_id = 14",
    tag: "cpfcnpj, telefone mascarado",
    bad: false,
  },
  { at: ago(9), client: "claude-code", tool: "descrever_tabela", conn: "acme · prod", db: "acme", text: "clientes", tag: null, bad: false },
  {
    at: ago(11),
    client: "claude-code",
    tool: "executar",
    conn: "acme · prod",
    db: "analytics",
    text: "DELETE FROM eventos WHERE dt < '2020-01-01'",
    tag: "recusado: delete desligado para o agente em analytics",
    bad: true,
  },
]

let auto = false

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const q = (s: string) => `\`${s}\``
const lit = (c: Cell) => (c === null ? "NULL" : typeof c === "string" ? `'${c.replace(/'/g, "''")}'` : `X'${c.hex}'`)

function preview(b: Batch) {
  const t = `${q(b.target.db)}.${q(b.target.table)}`
  const where = (k: [string, Cell][]) => k.map(([c, v]) => `${q(c)} = ${lit(v)}`).join(" AND ")
  return b.changes.map((c) => {
    if (c.op === "update") return `UPDATE ${t} SET ${c.set.map(([k, v]) => `${q(k)} = ${lit(v)}`).join(", ")} WHERE ${where(c.key)}`
    if (c.op === "delete") return `DELETE FROM ${t} WHERE ${where(c.key)}`
    return `INSERT INTO ${t} (${c.row.map(([k]) => q(k)).join(", ")}) VALUES (${c.row.map(([, v]) => lit(v)).join(", ")})`
  })
}

export async function handle(cmd: string, a: Record<string, any> = {}): Promise<unknown> {
  await wait(cmd === "page" || cmd === "query" ? 120 : 40)
  switch (cmd) {
    case "conns":
      return conns
    case "connect":
      return {
        version: a.id === "supa" ? "16.4" : a.id === "lite" ? "3.46.0" : "5.7.44-log",
        dbs: a.id === "lite" ? ["main"] : ["information_schema", "acme", "analytics", "sys"],
      } satisfies Overview
    case "tables":
      return a.db === "acme" || a.db === "main" ? tables : tables.slice(0, 4)
    case "shape":
      return shape
    case "page": {
      const p = a.page as Page
      const t = a.target as Target
      const total = tables.find((x) => x.name === t.table)?.rows ?? 0
      return { sql: "", cols: pedidos, rows: rows(p.offset, Math.max(0, Math.min(p.limit, total - p.offset))), affected: null, ms: 12 } satisfies Grid
    }
    case "export": {
      const src = a.src as Src
      const n = src.kind === "rows" ? src.rows.length : (tables.find((x) => x.name === src.target.table)?.rows ?? 0)
      return { rows: n, text: a.path ? null : `mock ${a.format}` } satisfies Done
    }
    case "preview":
      return preview(a.batch)
    case "apply":
      return (a.batch as Batch).changes.map(() => 1)
    case "query":
      return [
        clientes,
        {
          sql: "",
          cols: [col("status", "CHAR", "text"), col("total", "BIGINT", "num")],
          rows: [
            ["P", "28114"],
            ["C", "9120"],
            ["A", "3278"],
          ],
          affected: null,
          ms: 4,
        },
      ]
    case "history":
      return [
        { id: 3, conn: a.id, db: "acme", sql: "SELECT * FROM clientes WHERE loja_id = 14 LIMIT 10", at: "2026-11-11 10:02:11", ms: 1, ok: true },
        { id: 2, conn: a.id, db: "acme", sql: "SHOW TABLE STATUS LIKE 'pedidos'", at: "2026-11-11 09:58:40", ms: 3, ok: true },
        { id: 1, conn: a.id, db: "acme", sql: "DELETE FROM pedidos_old WHERE criado_em < '2013-01-01'", at: "2026-11-11 09:40:02", ms: null, ok: false },
      ]
    case "conn_save":
      return { ...a.conn, id: a.conn.id || crypto.randomUUID() }
    case "migrate": {
      const j = a.job as Job
      const out: [string, number][] = []
      for (const t of j.tables) {
        const total = Math.round((tables.find((x) => x.name === t)?.size ?? 50_000) / 160)
        for (let done = 0; done <= total; done += Math.max(1, Math.round(total / 6))) {
          window.dispatchEvent(new CustomEvent("bus", { detail: { type: "migrate", id: j.id, table: t, done, total, state: "running" } }))
          await wait(90)
        }
        window.dispatchEvent(new CustomEvent("bus", { detail: { type: "migrate", id: j.id, table: t, done: total, total, state: "done" } }))
        out.push([t, total])
      }
      return { tables: out, text: j.dest.kind === "text" ? "INSERT INTO ..." : null, ms: 1400 }
    }
    case "mcp_status":
    case "mcp_switch":
    case "mcp_renew":
      return {
        on: a.on ?? true,
        url: "http://127.0.0.1:7433/mcp",
        token: "9f2c4e7a1b3d5f60718293a4b5c6d7e8f90a1b2c3d4e5f6a7b8c9d0e1f2a3b4c",
        error: null,
        away: false,
      }
    case "auto":
      return auto
    case "auto_switch":
      auto = !!a.on
      return auto
    case "asks":
      return [...asks]
    case "decide": {
      const i = asks.findIndex((x) => x.id === a.id)
      if (i >= 0) asks.splice(i, 1)
      window.dispatchEvent(new CustomEvent("bus", { detail: { type: "queue", size: asks.length } }))
      if (!a.ok) return { state: "refused" }
      return a.id === "a3" ? { state: "done", results: [] } : { state: "done", affected: [3] }
    }
    case "notes":
      return log
    case "conn_probe":
      return "5.7.44-log"
    default:
      return null
  }
}
