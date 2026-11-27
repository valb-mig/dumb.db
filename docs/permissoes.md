# Permissões

Dois perfis por conexão: **Eu** (a interface) e **Agente** (MCP). Cada um liga ou desliga:

| operação | cobre |
| --- | --- |
| `update` | `UPDATE` |
| `insert` | `INSERT`, `REPLACE` |
| `delete` | `DELETE`, `TRUNCATE` |
| `alter` | DDL e tudo que não for classificado (`CALL`, `GRANT`, `SET GLOBAL`, `PRAGMA x = y`, `SELECT ... INTO`) |

Leitura é sempre livre para você. O agente só enxerga conexões com **expor ao agente** ligado. Com **exigir aprovação**, toda consulta e toda escrita do agente espera na fila; só `listar_tabelas` e `descrever_tabela`, que leem o catálogo, passam direto.

Na fila dá para editar o SQL antes de aprovar, por exemplo para pôr um `LIMIT`. O SQL editado passa pelas mesmas regras do agente (operações ligadas, consulta continua só leitura, coluna sensível fora de filtro); se não passar, o pedido fica na fila. O agente recebe o SQL que rodou no campo `edited`.

Cada banco herda da conexão ou tem regra própria: expor ao agente, exigir aprovação e as operações, para você e para o agente.

## Regra por banco

A regra vale para todo banco que o SQL toca, não só para o argumento `banco`:

- O banco efetivo é o argumento `banco`; sem ele, o padrão da conexão: o database configurado no MySQL, `public` no Postgres e `main` no SQLite. O SQL roda nele.
- Tabela qualificada traz o banco dela: `outro.tabela` no MySQL, `schema.tabela` (ou `banco.schema.tabela`) no Postgres, `anexado.tabela` no SQLite. Vale também para `outro.tabela.coluna`, `outro.funcao()`, `SHOW TABLES FROM outro`, `DROP DATABASE outro` e afins.
- O pedido passa pela regra de cada banco envolvido: se um recusa, recusa, e a mensagem diz qual; se algum exige aprovação, vai para a fila; senão roda.
- O agente não troca de banco pelo SQL: `USE`, `SET search_path`, `set_config('search_path', ...)` e `ATTACH` são recusados com o pedido de usar o argumento `banco`.
- No MySQL sem banco padrão na conexão, SQL com tabela sem qualificar precisa do argumento `banco`, porque não dá para saber onde ela cairia.
- No Postgres o `search_path` do agente fica só no banco efetivo, sem o `public` de reserva, para tabela sem qualificar não cair em outro schema.
- Para você vale a mesma conta, com `USE` permitido: o banco do `USE` entra nela.
- SQL que o parser não entende conta todo `x.y` do texto como banco `x`.

O classificador não segue view, função ou trigger que leia outro banco por dentro. Para isolamento de verdade, use um usuário do banco com privilégio só no que deve ser exposto.

## Modo auto

Em **Configurações**, o **Modo auto** aprova sozinho tudo que cairia na fila, em todas as conexões. O que está bloqueado continua bloqueado: conexão ou banco não exposto, operação desligada para o agente, controle de transação, escrita por `consultar` e coluna sensível em filtro. Ele não liga nenhuma operação.

Fica no SQLite do app (`agent.auto`) e é lido a cada pedido, então vale na hora, inclusive para o servidor rodando sem janela. Com ele ligado, a tela **Agente** mostra o selo "Modo auto" e a atividade marca o que rodou assim com `modo auto ·`.

## Como o SQL é classificado

`domain/perm/sql.rs` usa `sqlparser` no dialeto da conexão. Script com vários comandos soma as operações de todos. CTE que escreve (`WITH d AS (DELETE ...)`) conta como escrita; `EXPLAIN ANALYZE` conta como o comando analisado. SQL que o parser não entende vira `alter`, o mais restrito.

Controle de transação (`BEGIN`, `COMMIT`) é livre para você e proibido para o agente.

## Trava no banco

O classificador não é a única barreira. Consulta só de leitura roda dentro de transação somente-leitura do próprio banco (`START TRANSACTION READ ONLY`, `BEGIN READ ONLY`, `PRAGMA query_only`), então uma função com efeito colateral escondida num `SELECT` falha no servidor.

MySQL antes do 5.6.5 não tem transação somente-leitura: lá a consulta roda numa transação comum desfeita no fim, o que só protege tabela InnoDB. Em MyISAM o classificador é a única barreira.

Para segurança de verdade em produção, a conexão exposta ao agente deve usar um usuário do banco com privilégios mínimos.
