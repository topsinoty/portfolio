use std::collections::BTreeMap;

use crate::model::{Effect, HostAsset};

pub(crate) fn removed_link_attributes() -> Vec<String> {
    vec!["target".into(), "formtarget".into()]
}

pub(crate) fn preview_headers(site: &str) -> BTreeMap<String, String> {
    BTreeMap::from([
        (
            "Content-Security-Policy".into(),
            format!(
                "default-src 'none'; style-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors {site}"
            ),
        ),
        ("Referrer-Policy".into(), "no-referrer".into()),
        ("X-Robots-Tag".into(), "noindex, nofollow".into()),
        ("X-Content-Type-Options".into(), "nosniff".into()),
        ("Cache-Control".into(), "no-store".into()),
    ])
}

pub(crate) fn host(site: &str, pathname: &str) -> Effect {
    let mut headers = BTreeMap::from([
        ("X-Robots-Tag".into(), "noindex, nofollow".into()),
        ("X-Content-Type-Options".into(), "nosniff".into()),
        ("Referrer-Policy".into(), "no-referrer".into()),
        ("Cross-Origin-Resource-Policy".into(), "cross-origin".into()),
    ]);
    let (asset, status, body) = match pathname {
        "/" => (
            HostAsset::Page,
            200,
            format!(
                "<!doctype html><html lang=\"en\" data-site=\"{site}\"><head><meta charset=\"utf-8\"><title>Preview host</title><script type=\"module\" src=\"/host.js\"></script></head><body></body></html>"
            ),
        ),
        "/host.js" => (HostAsset::Host, 200, String::new()),
        "/sw.js" => (HostAsset::Sw, 200, String::new()),
        _ => (
            HostAsset::Missing,
            404,
            "This preview is no longer available. Run build again.".into(),
        ),
    };
    if asset == HostAsset::Missing {
        headers.extend(preview_headers(site));
        headers.insert("Content-Type".into(), "text/plain; charset=utf-8".into());
    } else {
        headers.insert(
            "Content-Type".into(),
            if asset == HostAsset::Page {
                "text/html; charset=utf-8"
            } else {
                "text/javascript; charset=utf-8"
            }
            .into(),
        );
        headers.insert("Cache-Control".into(), "no-cache".into());
        headers.insert(
            "Content-Security-Policy".into(),
            format!(
                "default-src 'none'; script-src 'self'; worker-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors {site}"
            ),
        );
        headers.insert("Service-Worker-Allowed".into(), "/".into());
    }
    Effect::Host {
        asset,
        status,
        headers,
        body,
    }
}
