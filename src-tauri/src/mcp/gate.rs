use axum::http::HeaderMap;

const LOOP: [&str; 3] = ["127.0.0.1", "localhost", "[::1]"];
const PROXY: [&str; 6] = ["forwarded", "via", "x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "x-real-ip"];

pub fn local(h: &HeaderMap) -> bool {
    let host = h.get("host").and_then(|v| v.to_str().ok()).map(name);
    host.is_some_and(|n| LOOP.contains(&n)) && !h.contains_key("origin") && !h.keys().any(|k| relayed(k.as_str()))
}

pub fn bearer(h: &HeaderMap, token: &str) -> bool {
    h.get("authorization").and_then(|v| v.to_str().ok()).and_then(|v| v.strip_prefix("Bearer ")).is_some_and(|t| same(t.as_bytes(), token.as_bytes()))
}

fn name(host: &str) -> &str {
    if host.ends_with(']') { host } else { host.rsplit_once(':').map_or(host, |(n, _)| n) }
}

fn relayed(k: &str) -> bool {
    PROXY.contains(&k) || k.starts_with("tailscale-")
}

fn same(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0, |acc, (x, y)| acc | (x ^ y)) == 0
}

#[cfg(test)]
mod tests {
    use super::*;

    fn req(pairs: &[(&'static str, &str)]) -> HeaderMap {
        let mut h = HeaderMap::new();
        for (k, v) in pairs {
            h.insert(*k, v.parse().unwrap());
        }
        h
    }

    #[test]
    fn agent_on_the_same_machine_gets_through() {
        assert!(local(&req(&[("host", "127.0.0.1:7433")])));
        assert!(local(&req(&[("host", "localhost:7433")])));
        assert!(local(&req(&[("host", "[::1]:7433")])));
    }

    #[test]
    fn browser_page_is_refused_even_on_localhost() {
        assert!(!local(&req(&[("host", "127.0.0.1:7433"), ("origin", "http://localhost:1420")])));
        assert!(!local(&req(&[("host", "127.0.0.1:7433"), ("origin", "null")])));
    }

    #[test]
    fn tailnet_name_or_rebound_domain_is_refused() {
        assert!(!local(&req(&[("host", "pc.tail0000.ts.net")])));
        assert!(!local(&req(&[("host", "evil.example:7433")])));
        assert!(!local(&req(&[])));
    }

    #[test]
    fn request_relayed_by_a_proxy_is_refused() {
        assert!(!local(&req(&[("host", "127.0.0.1:7433"), ("x-forwarded-for", "100.64.0.7")])));
        assert!(!local(&req(&[("host", "127.0.0.1:7433"), ("tailscale-user-login", "alguem@exemplo.com")])));
        assert!(!local(&req(&[("host", "127.0.0.1:7433"), ("forwarded", "for=100.64.0.7")])));
    }

    #[test]
    fn only_the_exact_token_opens_the_door() {
        assert!(bearer(&req(&[("authorization", "Bearer abc123")]), "abc123"));
        assert!(!bearer(&req(&[("authorization", "Bearer abc12")]), "abc123"));
        assert!(!bearer(&req(&[("authorization", "abc123")]), "abc123"));
        assert!(!bearer(&req(&[]), "abc123"));
    }
}
