<p align="center"><img src="assets/logo/icon.svg" width="96" alt="Ícone do dumb.db: o símbolo de banco de dados, com os três discos empilhados tortos"></p>

<h1 align="center">dumb.db</h1>

<p align="center">
  Cliente de banco de dados desktop, minimalista, com servidor MCP para agentes de IA.<br>
  MySQL (5.5+), Postgres e SQLite.
</p>

<p align="center">
  <a href="https://github.com/valb-mig/dumb.db/actions/workflows/ci.yml"><img src="https://github.com/valb-mig/dumb.db/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://codecov.io/gh/valb-mig/dumb.db"><img src="https://codecov.io/gh/valb-mig/dumb.db/graph/badge.svg" alt="codecov"></a>
  <a href="https://github.com/valb-mig/dumb.db/releases"><img src="https://img.shields.io/github/v/release/valb-mig/dumb.db?include_prereleases&label=beta" alt="release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/valb-mig/dumb.db" alt="license"></a>
</p>

> **Beta, só Linux.** Funciona no dia a dia, mas pode quebrar entre versões.

- Edição de célula com alterações pendentes: nada grava até salvar, e conflito desfaz o lote inteiro.
- Editor SQL com autocomplete; resultado de uma tabela só fica editável.
- Migração entre conexões e exportação (CSV, TSV, JSON, Markdown, INSERT).
- Servidor MCP local: permissões por operação e por banco, separadas para você e para o agente, fila de aprovação com SQL editável e colunas sensíveis mascaradas.

## Instalar

Baixe em [Releases](https://github.com/valb-mig/dumb.db/releases):

- `.AppImage`: qualquer distro (`chmod +x` e rode)
- `.deb`: Debian, Ubuntu
- `.rpm`: Fedora, openSUSE

Do código: `scripts/install.sh` compila e instala em `~/.local/opt/dumb-db` ([detalhes](docs/mcp.md#rodar-sem-janela)).

Senhas ficam no keyring do sistema (Secret Service).

## Agente

Em **Agente**, no pé da lateral, está o botão que copia o comando pronto, com o token:

```sh
claude mcp add --transport http dumb-db http://127.0.0.1:7433/mcp --header "Authorization: Bearer <token>"
```

Também roda sem janela, como serviço do usuário ([detalhes](docs/mcp.md#rodar-sem-janela)).

## Docs

- [Permissões](docs/permissoes.md)
- [MCP](docs/mcp.md)
- [Segurança](docs/seguranca.md)
- [Migração](docs/migracao.md)
- [Arquitetura](docs/arquitetura.md)
- [Desenvolvimento, testes e release](docs/desenvolvimento.md)

## Licença

[MIT](LICENSE)
