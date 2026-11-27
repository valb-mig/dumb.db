# dumb.db

Client de banco desktop (Tauri 2 + React + shadcn base-nova) com servidor MCP. Ver `docs/arquitetura.md`.

## Code standard

- Não comente o código.
- Variáveis pequenas.
- Funções com nome curto. O caminho do arquivo e o módulo dão o contexto; o nome não repete o que a pasta já diz (`driver/mysql.rs` tem `tables()`, não `list_mysql_tables()`).
- Abstração e organização por pasta. Patterns quando servem: Strategy (`dialect/`, `driver/`), Observer (`bus.rs`), DDD (`domain/` sem IO, `app/` casos de uso).
- Testes que fazem sentido no uso do app (cenário de usuário, não getter). Nome do teste descreve o cenário.
- README curto; contexto extra vai em `docs/*.md`.

## Comandos

- `pnpm tauri dev`
- `cd src-tauri && cargo test --lib`
- `eval "$(scripts/db-up.sh)" && cd src-tauri && cargo test --test flow`
- `pnpm test`, `pnpm build`

## Design

Tokens de design em `src/styles/globals.css`.
