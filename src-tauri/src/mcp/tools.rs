use std::sync::Arc;

use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::{ServerCapabilities, ServerConfig};
use rmcp::service::RequestContext;
use rmcp::{RoleServer, ServerHandler, schemars, tool, tool_handler, tool_router};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::app::App;
use crate::domain::schema::Target;

const ABOUT: &str = "dumb.db: acesso a bancos de dados configurados pelo usuário. \
Leia com consultar; escreva com executar. Os dois podem precisar da aprovação do usuário: informe o motivo. \
Na aprovação o usuário pode editar o SQL (por exemplo, pôr um LIMIT); quando isso acontece, a resposta traz em edited o SQL que rodou. \
Colunas sensíveis chegam como •••• e não podem ser usadas em filtro, junção, ordenação ou expressão. \
Cada banco tem regra própria e ela vale para todo banco que o SQL toca, inclusive banco.tabela; para trocar de banco use o argumento banco, porque USE, SET search_path e ATTACH são recusados. \
Nunca tente contornar permissões recusadas.";

const DB: &str = "banco onde o SQL roda; sem ele vale o padrão da conexão (database configurado no MySQL, public no Postgres, main no SQLite). Tabela de outro banco (banco.tabela) segue a regra daquele banco";

#[derive(Deserialize, schemars::JsonSchema)]
pub struct Banco {
    #[schemars(description = "id ou nome da conexão, como em listar_conexoes")]
    pub conexao: String,
    #[schemars(description = "banco: database no MySQL, schema no Postgres, main no SQLite")]
    pub banco: String,
}

#[derive(Deserialize, schemars::JsonSchema)]
pub struct Tabela {
    pub conexao: String,
    pub banco: String,
    pub tabela: String,
}

#[derive(Deserialize, schemars::JsonSchema)]
pub struct Consulta {
    pub conexao: String,
    #[schemars(description = DB)]
    pub banco: Option<String>,
    #[schemars(description = "SQL de leitura (SELECT, SHOW, EXPLAIN)")]
    pub sql: String,
    #[schemars(description = "máximo de linhas devolvidas, padrão 200, teto 1000")]
    pub limite: Option<u64>,
    #[schemars(description = "por que essa consulta é necessária; aparece para o usuário na fila de aprovação")]
    pub motivo: Option<String>,
}

#[derive(Deserialize, schemars::JsonSchema)]
pub struct Escrita {
    pub conexao: String,
    #[schemars(description = DB)]
    pub banco: Option<String>,
    #[schemars(description = "SQL de escrita; vários comandos rodam numa transação")]
    pub sql: String,
    #[schemars(description = "por que essa alteração é necessária; aparece para o usuário na fila de aprovação")]
    pub motivo: String,
}

#[derive(Deserialize, schemars::JsonSchema)]
pub struct Pedido {
    pub id: String,
}

#[derive(Clone)]
pub struct Tools {
    app: Arc<App>,
}

fn who(ctx: &RequestContext<RoleServer>) -> String {
    ctx.client_info().map(|i| i.name).unwrap_or_else(|| "agente".into())
}

fn out<T: Serialize>(r: crate::err::Result<T>) -> Result<String, String> {
    r.map(|v| serde_json::to_string(&v).unwrap_or_default()).map_err(|e| e.to_string())
}

#[tool_router]
impl Tools {
    pub fn new(app: Arc<App>) -> Self {
        Tools { app }
    }

    #[tool(description = "Lista as conexões que o usuário expôs ao agente.")]
    async fn listar_conexoes(&self) -> Result<String, String> {
        out(self.app.seen().await)
    }

    #[tool(description = "Lista as tabelas de um banco, com estimativa de linhas e tamanho em bytes.")]
    async fn listar_tabelas(&self, ctx: RequestContext<RoleServer>, Parameters(p): Parameters<Banco>) -> Result<String, String> {
        out(self.app.agent_tables(&who(&ctx), &p.conexao, &p.banco).await)
    }

    #[tool(description = "Colunas, índices, chaves estrangeiras e DDL de uma tabela. Indica quais colunas são sensíveis.")]
    async fn descrever_tabela(&self, ctx: RequestContext<RoleServer>, Parameters(p): Parameters<Tabela>) -> Result<String, String> {
        let t = Target { db: p.banco, table: p.tabela };
        out(self.app.agent_shape(&who(&ctx), &p.conexao, &t).await.map(|(s, hid)| json!({ "estrutura": s, "sensiveis": hid })))
    }

    #[tool(
        description = "Roda SQL de leitura numa transação somente leitura e devolve state=done com results. SELECT sem LIMIT recebe um. Colunas sensíveis voltam como ••••. Se a conexão exigir aprovação, espera até ~2 minutos e devolve state=waiting com um id para aguardar_aprovacao; se o usuário editar o SQL, edited traz o que rodou."
    )]
    async fn consultar(&self, ctx: RequestContext<RoleServer>, Parameters(p): Parameters<Consulta>) -> Result<String, String> {
        let limit = p.limite.unwrap_or(200).clamp(1, 1000);
        out(self.app.agent_query(&who(&ctx), &p.conexao, p.banco.as_deref(), &p.sql, p.motivo, limit).await)
    }

    #[tool(
        description = "Roda SQL de escrita. Respeita as permissões do usuário; se a conexão exigir aprovação, espera até ~2 minutos e devolve state=waiting com um id para aguardar_aprovacao; se o usuário editar o SQL, edited traz o que rodou."
    )]
    async fn executar(&self, ctx: RequestContext<RoleServer>, Parameters(p): Parameters<Escrita>) -> Result<String, String> {
        out(self.app.agent_exec(&who(&ctx), &p.conexao, p.banco.as_deref(), &p.sql, Some(p.motivo)).await)
    }

    #[tool(description = "Espera a decisão do usuário sobre um pedido de consultar ou executar que ficou em state=waiting. Pedido sem decisão em 15 minutos expira e volta state=expired com o motivo.")]
    async fn aguardar_aprovacao(&self, Parameters(p): Parameters<Pedido>) -> Result<String, String> {
        out(self.app.agent_wait(&p.id).await)
    }
}

#[tool_handler]
impl ServerHandler for Tools {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build()).with_instructions(ABOUT)
    }
}
