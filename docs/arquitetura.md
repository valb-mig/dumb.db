# Arquitetura

Tauri 2. Backend em Rust faz tudo que toca banco; o frontend (React + shadcn base-nova) só desenha.

## Backend (`src-tauri/src`)

| pasta | papel |
| --- | --- |
| `domain/` | regras sem IO: `Conn`, `Cell`, `Grid`, `Shape`, `Batch`, permissões (`perm/`) e classificador de SQL (`perm/sql.rs`) |
| `dialect/` | **Strategy** por engine: escape de identificador e literal, paginação, SQL de edição, divisão de script (`lex.rs`) |
| `driver/` | **Strategy** por engine sobre `sqlx`: catálogo (`dbs`, `tables`, `shape`), `run` e `apply`. `exec.rs` é o núcleo genérico (trait `Kit`) |
| `store/` | SQLite do app, em modo WAL porque janela e serviço gravam ao mesmo tempo (conexões, histórico, chave-valor) e senhas no keyring do sistema (`secret.rs`) |
| `app/` | casos de uso: conexões, navegação, dados, consulta, migração, exportação. `hub.rs` guarda os pools abertos; `migrate/out.rs` é a **Strategy** de saída (conexão, arquivo, texto); `export/fmt.rs` é a **Strategy** de formato (CSV, TSV, JSON, Markdown, INSERT) |
| `bus.rs` | **Observer**: eventos do backend; a janela recebe pelo evento Tauri `bus` |
| `cmd.rs` | comandos Tauri, só repassam para `app/` |
| `tray.rs` | ícone na bandeja: ouve a fila no `bus` (ponto laranja e contagem no menu), abre a janela e sai; fechar a janela esconde nela |
| `mcp/` | servidor MCP: ferramentas (`tools.rs`), barreira de rede (`gate.rs`) e a sonda que reconhece outro dumb.db na porta (`knock.rs`) |
| `headless.rs` | `dumb-db --headless`: abre o mesmo `App` e o servidor MCP sem Tauri nem GTK ([MCP](mcp.md#rodar-sem-janela)) |

### Valores

Toda célula chega como texto exato do banco (`Cell::Text`), `NULL` (`Cell::Null`) ou binário em hex (`Cell::Bytes`). MySQL e Postgres rodam pelo protocolo de texto (`raw_sql`), então DECIMAL, BIGINT UNSIGNED e DATETIME não passam por conversão.

### "Banco"

Segundo nível da árvore: database no MySQL, schema no Postgres (dentro do banco da conexão), `main`/anexados no SQLite.

### Escrita

Edição vira `Batch` → `Driver::save`. Antes de escrever, um `SELECT` com um `COUNT(*)` por chave confere que cada `UPDATE` e `DELETE` acha exatamente 1 linha; se não, nada roda (`Error::Conflict`). Depois `Dialect::steps` → SQL com literais escapados → `Driver::apply` numa transação, que de novo exige 1 linha afetada e volta tudo se não. O SQL mostrado em "Ver SQL" é o mesmo que roda.

Tabela sem transação (MyISAM) chega com `tx: false`. Nela o `ROLLBACK` não desfaz nada, então a conferência prévia é o que evita gravação parcial, e a barra de alterações avisa que uma falha no meio deixa gravado o que veio antes.

## Frontend (`src`)

| pasta | papel |
| --- | --- |
| `app/` | shell: lateral, abas e área da aba aberta |
| `features/` | uma pasta por tela: `conn`, `table`, `query`, `migrate`, `agent` |
| `components/` | peças comuns às telas (`page`, `strip`, `origin`, `seg`...); `components/ui` é shadcn |
| `lib/ipc.ts` | chamadas tipadas ao backend |
| `stores/` | estado (zustand) |

### Desempenho

- **Só carrega o que abre.** `app/pane.tsx` importa cada tela sob demanda, menos a de tabela. Editor SQL, realce de sintaxe, calendário e revisão de pedido também são pedaços à parte. Tela nova entra ali com `lazy`.
- **Grade.** Linhas e colunas virtualizadas. `Row` é `memo` e recebe só números e referências estáveis: mudar a seleção redesenha apenas as linhas tocadas. O `Model` das telas precisa de `useMemo`, senão toda linha redesenha.
- **Abas fechadas aos olhos** usam `content-visibility: hidden`: guardam estado e rolagem sem custo de layout.
- **Dados.** Uma conexão só abre quando clicada, e só as tabelas do banco escolhido são listadas. A atividade do agente e o histórico são lidos quando a tela abre, e desenhados de 50 em 50.
- **Meça no WebKitGTK**, que é o motor do app no Linux. Ele difere do Chrome em tempo e em largura de letra.

### Confirmação

Pergunta ao usuário passa por `sure()` (`stores/sure.ts`), que espera a resposta. `window.confirm` não serve: o `tauri-plugin-dialog` o troca por uma função assíncrona, que num `if` sempre conta como sim.

Edição pendente guarda de qual resultado ela é (`Pending.of`). `batch` recusa gravar se a grade na tela for outra.

### Tema

Os tokens ficam em `src/styles/globals.css`, com valores claros e escuros; o sistema escolhe qual vale. A cor da conexão é gravada em hex e `lib/conn.ts` a traduz para o token do tema.

### Janela estreita

A janela vai até 360 × 400. Abaixo de `md` (768px) a lateral vira gaveta sobre o conteúdo: abrir uma aba ou clicar fora recolhe, e a escolha de deixá-la aberta ou fechada na janela larga não muda (`stores/ui.ts`). Dentro de `<main>` cada tela responde à própria largura por container query (`@max-md:`, `@max-xl:`...), não ao viewport, porque a largura útil depende da lateral. Diálogos são `fixed` e usam o viewport (`max-md:`).
