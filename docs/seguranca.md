# Segurança

Os dados do banco só saem do processo do app por dois caminhos: a janela do próprio app (IPC do Tauri) e o servidor MCP local. Nenhum dos dois atende navegador nem rede. O serviço sem janela (`dumb-db --headless`) é o mesmo servidor MCP, com as mesmas barreiras.

## Janela

- O front só abre dentro do Tauri. Aberto num navegador (`pnpm dev`, `vite preview`), mostra "Abre só pelo app desktop" e não chama nada.
- CSP em `src-tauri/tauri.conf.json`: script só do próprio app e `connect-src` só para o IPC. Mesmo que um valor do banco virasse script, ele não teria para onde mandar dado.
- A janela não navega para fora do app (`home()` em `src-tauri/src/lib.rs`).
- O vite escuta só em `localhost`.

## Servidor MCP

Escuta só em `127.0.0.1`. Antes do token, `src-tauri/src/mcp/gate.rs` recusa com 403:

- `Host` que não seja `127.0.0.1`, `localhost` ou `[::1]`: nome da tailnet (`*.ts.net`), IP de rede e DNS rebinding.
- Qualquer `Origin`: página de navegador, inclusive em `localhost`.
- Cabeçalho de proxy (`Forwarded`, `X-Forwarded-*`, `X-Real-IP`, `Via`, `Tailscale-*`): `tailscale serve`, funnel ou proxy reverso apontado para a porta.

Passando por isso, o token é comparado em tempo constante; errado recebe 401.

O que fica fora do alcance do app: um processo local com acesso ao token (ele mora no SQLite do app) e um túnel feito de propósito que reescreva `Host` e não marque o encaminhamento (`ssh -L`, por exemplo).

## Desenvolvimento

`pnpm dev:mock` abre a interface no navegador com dados falsos de `src/lib/mock.ts`. O mock não entra no build.
