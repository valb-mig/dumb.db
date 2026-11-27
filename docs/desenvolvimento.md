# Desenvolvimento

```sh
pnpm install
pnpm tauri dev
```

Só a interface, no navegador e com dados falsos: `pnpm dev:mock`. Sem o mock o front recusa abrir fora do app ([segurança](seguranca.md)).

## Testes

Unitários (Rust e front):

```sh
cd src-tauri && cargo test --lib
pnpm test
```

Integração contra bancos reais (MySQL 5.5, MySQL 5.7 e Postgres 16 em docker; SQLite sempre roda):

```sh
eval "$(scripts/db-up.sh)"
cd src-tauri && cargo test --test flow
```

Sem as variáveis `DUMB_MYSQL`, `DUMB_MYSQL55` e `DUMB_PG`, os testes de integração rodam só no SQLite.

Os testes descrevem uso real: editar célula e salvar, conflito desfaz o lote inteiro, consulta de leitura não escreve, alias não esconde coluna sensível.

Coverage local: `pnpm coverage` (front) e `cargo llvm-cov` (Rust, precisa do [cargo-llvm-cov](https://github.com/taiki-e/cargo-llvm-cov)).

## CI

`.github/workflows/ci.yml` roda em todo push na `main` e em todo PR:

- **Front**: `pnpm build`, vitest com coverage.
- **Rust**: sobe os bancos com o mesmo `scripts/db-up.sh` e roda `cargo llvm-cov --all-targets`, então os testes de integração passam por MySQL 5.5, 5.7, Postgres 16 e SQLite.

Os dois mandam o lcov pro [Codecov](https://codecov.io/gh/valb-mig/dumb.db) (flags `front` e `rust`). O status do Codecov é só informativo, não trava PR.

## Release

1. Suba a versão em `package.json`, `src-tauri/Cargo.toml` e `src-tauri/tauri.conf.json` (ex.: `0.1.1`). Sem `-` na versão: o `.rpm` não aceita.
2. Faça o commit e crie a tag com o mesmo número: `git tag v0.1.1 && git push origin v0.1.1`.

`.github/workflows/release.yml` confere que a tag bate com o `tauri.conf.json`, gera AppImage, `.deb` e `.rpm` no Ubuntu 22.04 (glibc mais antiga, roda em mais distros) e publica em Releases. Enquanto a versão for `0.x` o app é beta, e toda release sai como prerelease.
