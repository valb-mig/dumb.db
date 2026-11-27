export type Cell = null | string | { hex: string }
export type Kind = "num" | "text" | "date" | "bool" | "bytes" | "json"
export type Engine = "mysql" | "postgres" | "sqlite"
export type Op = "read" | "tx" | "update" | "insert" | "delete" | "alter"

export interface Origin {
  table: string
  col: string
}

export interface Col {
  name: string
  ty: string
  kind: Kind
  origin: Origin | null
}

export interface Grid {
  sql: string
  cols: Col[]
  rows: Cell[][]
  affected: number | null
  ms: number
}

export interface Allow {
  update: boolean
  insert: boolean
  delete: boolean
  alter: boolean
}

export interface Agent {
  expose: boolean
  approve: boolean
  allow: Allow
}

export interface Rules {
  me: Allow
  agent: Agent
}

export interface Policy {
  base: Rules
  dbs: Record<string, Rules>
}

export interface Spot {
  db: string
  table: string
  col: string
}

export interface Conn {
  id: string
  name: string
  engine: Engine
  host: string
  port: number
  user: string
  db: string | null
  path: string | null
  tls: boolean
  color: string | null
  policy: Policy
  mask: Spot[]
}

export interface Table {
  name: string
  view: boolean
  rows: number | null
  size: number | null
  tx: boolean
}

export interface Column {
  name: string
  ty: string
  null: boolean
  default: string | null
  pk: boolean
  auto: boolean
  comment: string | null
  opts: string[]
}

export interface Index {
  name: string
  cols: string[]
  unique: boolean
  primary: boolean
}

export interface Fk {
  name: string
  cols: string[]
  table: string
  refs: string[]
}

export interface Shape {
  columns: Column[]
  indexes: Index[]
  fks: Fk[]
  ddl: string
}

export interface Target {
  db: string
  table: string
}

export type Format = "csv" | "tsv" | "json" | "md" | "sql"

export type Src = { kind: "rows"; cols: Col[]; rows: Cell[][] } | { kind: "table"; target: Target; filter: string | null; sort: [string, boolean] | null }

export interface Done {
  rows: number
  text: string | null
}

export interface Page {
  filter: string | null
  sort: [string, boolean] | null
  limit: number
  offset: number
}

export type Pair = [string, Cell]

export type Change = { op: "update"; key: Pair[]; set: Pair[] } | { op: "insert"; row: Pair[] } | { op: "delete"; key: Pair[] }

export interface Batch {
  target: Target
  changes: Change[]
}

export interface Overview {
  version: string
  dbs: string[]
}

export interface Entry {
  id: number
  conn: string
  db: string | null
  sql: string
  at: string
  ms: number | null
  ok: boolean
}

export interface Fail {
  kind: "db" | "denied" | "conflict" | "secret" | "noconn" | "msg"
  message: string
}

export type Event =
  | { type: "conns" }
  | { type: "queue"; size: number }
  | { type: "agent"; tool: string; conn: string; note: string }
  | { type: "migrate"; id: string; table: string; done: number; total: number | null; state: string }

export type How = "none" | "insert" | "wipe" | "ignore" | "replace" | "upsert"

export type Dest = { kind: "conn"; id: string; db: string } | { kind: "file"; path: string } | { kind: "text" }

export interface Job {
  id: string
  conn: string
  db: string
  tables: string[]
  drop_db: boolean
  create_db: boolean
  drop_table: boolean
  create_table: boolean
  how: How
  kb: number
  dest: Dest
}

export interface Report {
  tables: [string, number][]
  text: string | null
  ms: number
}

export interface Ask {
  id: string
  client: string
  conn: string
  name: string
  db: string | null
  sql: string
  why: string | null
  ops: Op[]
  rows: number | null
  limit: number | null
  at: number
}

export interface Answer {
  cols: string[]
  rows: Cell[][]
  affected: number | null
  cut: boolean
  masked: string[]
}

export type Outcome = { state: "done"; affected: number[] } | { state: "done"; results: Answer[] } | { state: "refused" } | { state: "failed"; error: string }

export interface Note {
  at: number
  client: string
  tool: string
  conn: string
  db: string | null
  text: string
  tag: string | null
  bad: boolean
}

export interface Mcp {
  on: boolean
  url: string
  token: string
  error: string | null
  away: boolean
}
