# Migração

Copia tabelas de um banco para outro, como o "Exportar SQL" do HeidiSQL. Abre pelo botão direito numa tabela (Migrar…) ou pelo seletor de banco (Migrar banco…).

## Opções

| opção | faz |
| --- | --- |
| Banco: eliminar / criar | `DROP DATABASE` / `CREATE DATABASE IF NOT EXISTS` no destino (schema no Postgres; não existe no SQLite) |
| Tabela: eliminar / criar | `DROP TABLE IF EXISTS` / recria com o DDL da origem. Só "criar" usa `IF NOT EXISTS` e mantém a tabela que já existe |
| Dados | ver abaixo |
| INSERT máximo | tamanho de cada `INSERT` em KB; `0` = um `INSERT` por linha |
| Saída | outra conexão (mesma engine), arquivo `.sql` ou área de transferência |

### Modos de dados

| modo | MySQL | Postgres | SQLite |
| --- | --- | --- | --- |
| Inserir | `INSERT` | `INSERT` | `INSERT` |
| Remover e inserir | `DELETE` + `INSERT` | `DELETE` + `INSERT` | `DELETE` + `INSERT` |
| Inserir ignorando duplicados | `INSERT IGNORE` | `ON CONFLICT DO NOTHING` | `INSERT OR IGNORE` |
| Substituir | `REPLACE` | `ON CONFLICT DO UPDATE` | `INSERT OR REPLACE` |
| Atualizar existentes | `ON DUPLICATE KEY UPDATE` | `ON CONFLICT DO UPDATE` | `ON CONFLICT DO UPDATE` |

## Como roda

- A origem é lida em fluxo, 500 linhas por vez; tabela grande não vai inteira para a memória.
- Tabelas mães vão antes das filhas (ordem pelas chaves estrangeiras dentro da seleção).
- No MySQL, `FOREIGN_KEY_CHECKS` e `sql_mode` são desligados durante a carga e restaurados no fim (o arquivo `.sql` traz o mesmo cabeçalho e rodapé).
- No Postgres, o DDL é reescrito para o schema de destino e as sequências de `serial` são criadas antes.
- As permissões do destino valem: sem `delete`, "remover e inserir" é recusado; sem `alter`, criar ou eliminar tabela também.
- O progresso chega por evento (`bus`), tabela a tabela, e pode ser cancelado.

## Limites

- Só entre bancos da mesma engine.
- Views não são migradas.
- Cada lote de linhas é uma transação; se a cópia falhar no meio, o destino fica com o que já foi gravado.
- MyISAM não guarda FK, então lá as tabelas vão na ordem da seleção, sem mães antes de filhas.
