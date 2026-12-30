# MCP

O dumb.db serve MCP (Streamable HTTP) em `127.0.0.1:7433`, de dois jeitos:

- **Com a janela**: o app sobe o servidor quando abre. Liga, desliga e troca o token na tela **Agente**, no pé da lateral. Pedido de aprovação aparece como notificação no canto inferior direito, em qualquer aba: **Ver SQL e decidir** abre o comando completo, editável, com **Aprovar** e **Recusar**, e **Depois** guarda o pedido na tela **Agente**, que lista os que esperam e a atividade, separada por dia. Fechar a janela esconde o app na bandeja do sistema: o servidor segue atendendo, o ícone ganha um ponto laranja quando há pedido esperando e o menu dele tem **Abrir dumb.db**, a contagem de pedidos e **Sair**. Sem bandeja no desktop, fechar encerra como antes.
- **Sem janela**: `dumb-db --headless` sobe o mesmo servidor sem abrir o app, para o agente funcionar com a janela fechada. Ver [rodar sem janela](#rodar-sem-janela).

```sh
claude mcp add --transport http dumb-db http://127.0.0.1:7433/mcp --header "Authorization: Bearer <token>"
```

O comando pronto, com o token, está em **Agente**.

## Rodar sem janela

`dumb-db --headless` lê os mesmos dados da janela (`~/.local/share/com.valbmig.dumbdb/app.db`, ou o equivalente em `$XDG_DATA_HOME`), sobe o MCP na porta de `mcp.port` (padrão 7433) mesmo com o servidor desligado na tela Agente, escreve o endereço numa linha no stderr e para limpo com SIGTERM ou Ctrl+C.

Como serviço do systemd do usuário:

```sh
scripts/install.sh
```

O script compila o binário de release (`pnpm tauri build --no-bundle` com `CARGO_BUILD_JOBS=4`), guarda o binário anterior como `~/.local/opt/dumb-db/dumb-db.prev`, põe o novo em `~/.local/opt/dumb-db/dumb-db` (o mesmo que o atalho do menu abre, sem `--headless`) com o ícone ao lado em `icon.png`, instala `deploy/dumb-db.service` em `~/.config/systemd/user/` e liga o serviço com `enable --now`, reiniciando se ele já rodava.

```sh
systemctl --user status dumb-db
journalctl --user -u dumb-db -f
systemctl --user stop dumb-db
systemctl --user disable --now dumb-db
```

A unit roda com `UMask=0077` e `NoNewPrivileges=yes` e reinicia sozinha se cair (`Restart=on-failure`, 5 s).

### Aprovação

Com a janela aberta, mesmo escondida na bandeja, o pedido que chega ao serviço aparece nela como qualquer outro: cartão, tela Agente e ponto no ícone. O serviço grava o pedido no `app.db`, a janela o lê a cada 2 s e grava só a decisão, e quem executa é o serviço, que retira pedido e decisão num passo só. O resultado da consulta não passa pelo `app.db`.

Cada lado sabe do outro por uma trava num arquivo ao lado do `app.db`: `window.lock` da janela e `service.lock` do serviço. O sistema solta a trava quando o processo fecha ou cai. Vale mesmo com o servidor desligado na janela.

Sem janela aberta ninguém vê a fila. O que precisaria de aprovação volta na hora recusado, com a orientação para o agente: pedir ao usuário para abrir o dumb.db, ligar o **Modo auto** ou desligar **Pedir aprovação antes** na conexão. Com o [Modo auto](permissoes.md#modo-auto) ligado, roda. Ele fica no `app.db` e é lido a cada pedido, então ligar na janela vale para o serviço na hora.

Se o serviço cair, os pedidos dele saem da janela. Se ele travar, aprovar avisa em 5 s que ele não respondeu, a decisão é desfeita e o pedido volta para a fila.

### Senhas

As senhas das conexões vêm do keyring do sistema (Secret Service, o gnome-keyring), pelo D-Bus da sessão do usuário, que o systemd do usuário já entrega. O keyring precisa estar destravado, ou seja, você logado. Antes disso, MySQL e Postgres falham por falta de senha; SQLite funciona.

### Janela e serviço juntos

- Quem sobe primeiro fica com a porta. Abrindo a janela com o serviço rodando, a tela Agente mostra "Servidor MCP em segundo plano" em vez de erro; a janela não tenta derrubar o serviço.
- Com a janela aberta primeiro, o serviço espera e tenta a porta de novo a cada 10 s.
- Token e Modo auto ficam no `app.db` e valem para os dois na hora: "gerar outro" na janela derruba o token antigo também no serviço.
- A atividade fica no `app.db` (as últimas 200 chamadas), então a tela **Agente** da janela mostra o que o serviço atendeu; sem evento entre processos, ela relê a cada 2 s enquanto o serviço atende.

## Ferramentas

| ferramenta | faz |
| --- | --- |
| `listar_conexoes` | conexões expostas ao agente |
| `listar_tabelas` | tabelas de um banco, com linhas estimadas e tamanho |
| `descrever_tabela` | colunas, índices, chaves, DDL e quais colunas são sensíveis |
| `consultar` | leitura em transação somente leitura; `SELECT` sem `LIMIT` ganha um (padrão 200, teto 1000); 30 s de limite; passa pela fila quando a conexão exige aprovação |
| `executar` | escrita numa transação; respeita as permissões e passa pela fila quando a conexão exige aprovação |
| `aguardar_aprovacao` | espera a decisão de um pedido que ficou na fila |

`executar` pede um `motivo` e `consultar` aceita um; ele aparece no cartão da fila. Se ninguém decidir em ~2 minutos, a resposta é `state: waiting` com um `id`, e o agente chama `aguardar_aprovacao`. Com o [Modo auto](permissoes.md#modo-auto) ligado, o que iria para a fila roda na hora.

Pedido sem decisão por 15 minutos expira: sai da fila e o agente recebe `state: expired` com o motivo, no `consultar` ou `executar` que ainda esperava ou no próximo `aguardar_aprovacao`. Id que não existe mais (expirou há tempo ou o app reiniciou) volta erro com a mesma orientação.

Respostas: `consultar` devolve `{ state: "done", results: [...] }` e `executar` devolve `{ state: "done", affected: [...] }`; os dois podem vir como `waiting`, `refused`, `expired` ou `failed`. Se você editou o SQL no cartão, a resposta traz `edited` com o SQL que rodou, para o agente não achar que a tabela tem só as linhas do seu `LIMIT`.

## O que o agente não consegue

- Ver conexão que não foi exposta, nem banco não exposto, mesmo omitindo `banco` ou escrevendo `outro.tabela` ([regra por banco](permissoes.md#regra-por-banco)).
- Trocar de banco pelo SQL (`USE`, `SET search_path`, `ATTACH`): o banco vai no argumento `banco`.
- Escrever por `consultar`, ou controlar transação (`BEGIN`, `COMMIT`).
- Rodar operação desligada para ele (`update`, `insert`, `delete`, `alter`, por conexão ou por banco).
- Ler coluna sensível: o valor volta como `••••`. A máscara segue a coluna de origem que o banco informa, então alias (`SELECT cpfcnpj AS x`) não escapa.
- Usar coluna sensível em `WHERE`, `JOIN`, `ORDER BY`, `GROUP BY` ou dentro de expressão, para não adivinhar o valor por filtro.

## Segurança do servidor

- Escuta só em `127.0.0.1` e exige `Authorization: Bearer <token>`; token errado recebe 401.
- Navegador, tailnet e proxy recebem 403 antes do token. Detalhes em [segurança](seguranca.md).
- O token fica no SQLite do app e é conferido a cada requisição; "gerar outro" invalida o anterior na hora, inclusive no serviço sem janela.
- Em produção, prefira expor ao agente uma conexão com usuário de banco de privilégios mínimos.

## Testes

`src-tauri/tests/mcp.rs` sobe o servidor de verdade e conversa com ele por um cliente MCP: token errado, navegador, tailnet e proxy recusados, máscara com alias, filtro por coluna sensível, LIMIT, delete desligado, aprovação e recusa, `SELECT` na fila com `LIMIT` posto pelo usuário, edição que quebra as regras do agente, Modo auto, banco bloqueado alcançado por `outro.tabela` ou `USE`, pedido que expira e o serviço sem janela dividindo dados, token, Modo auto e atividade com a janela.
