import { MySQL, PostgreSQL, SQLite, type SQLDialect, sql } from "@codemirror/lang-sql"
import { HighlightStyle } from "@codemirror/language"
import { tagHighlighter, tags as t } from "@lezer/highlight"

import type { Engine } from "@/lib/types"

export const dialects: Record<Engine, SQLDialect> = { mysql: MySQL, postgres: PostgreSQL, sqlite: SQLite }

export const parser = (e: Engine = "mysql") => sql({ dialect: dialects[e] }).language.parser

const marks = [
  { tag: [t.keyword, t.operatorKeyword, t.typeName], color: "var(--kw)", class: "text-kw" },
  { tag: [t.string, t.special(t.string)], color: "var(--str)", class: "text-str" },
  { tag: [t.number, t.bool, t.null], color: "var(--num)", class: "text-num" },
  { tag: [t.lineComment, t.blockComment, t.comment], color: "var(--cmt)", class: "text-cmt italic", fontStyle: "italic" },
  { tag: [t.punctuation, t.operator, t.separator], color: "var(--faint)", class: "text-faint" },
]

export const style = HighlightStyle.define(marks.map(({ tag, color, fontStyle }) => ({ tag, color, fontStyle })))

export const classes = tagHighlighter(marks.map(({ tag, class: c }) => ({ tag, class: c })))
