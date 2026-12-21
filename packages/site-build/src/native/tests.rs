use crate::filters::markdown;
use crate::input::site_url;
use crate::render::{compile, output};
use crate::{BuildOptions, BuildRequest, Message, SiteBuild};
use std::collections::BTreeMap;

fn render(source: &str) -> Result<String, String> {
    let templates = BTreeMap::from([
        ("index.liquid".to_owned(), source.to_owned()),
        (
            "item.liquid".to_owned(),
            "<strong>{{ title }}</strong>".to_owned(),
        ),
    ]);
    let values = liquid::object!({ "title": "<b>\" & test", "body": "[Next](/page/)" });
    compile(&templates, "/private/", "index.liquid")
        .and_then(|template| output(&template, &values, 20_000_000, "/"))
        .map_err(|failure| failure.message)
}

#[test]
fn templates_escape_output_and_resolve_site_links() {
    let html = render(
        "{% include \"item.liquid\" %} <a href=\"{{ \"/project/\" | url }}\">Open</a> {{ body | markdown }}",
    )
    .unwrap_or_default();
    assert!(
        html.contains("<strong>&lt;b&gt;&quot; &amp; test</strong>"),
        "{html}"
    );
    assert!(html.contains("href=\"/private/project/\""), "{html}");
    assert!(html.contains("href=\"/private/page/\""), "{html}");
    let json = render("{{ title | canonical_json }}").unwrap_or_default();
    assert_eq!(
        serde_json::from_str::<String>(&json).ok().as_deref(),
        Some("<b>\" & test")
    );
    assert!(!json.contains('<'), "{json}");
}

#[test]
fn templates_refuse_unknown_variables_clocks_raw_output_and_outside_files() {
    for source in [
        "{{ unknown }}",
        "{{ \"now\" | date }}",
        "{{ title | raw }}",
        "{% layout \"other\" %}",
        "{% include title %}",
        "{%- include title -%}",
        "{% include \"../../../README.md\" %}",
        "{% include \"/etc/passwd\" %}",
        "{% render \"item.liquid\" %}",
        "{% for n in (1..3) %}{% endfor %}",
    ] {
        assert!(render(source).is_err(), "{source}");
    }
}

#[test]
fn templates_stop_include_recursion_long_loops_and_explosive_output() {
    let long = format!("{{% for n in big %}}{}{{% endfor %}}", "a".repeat(3000));
    let templates = BTreeMap::from([("index.liquid".to_owned(), long)]);
    let template = compile(&templates, "/", "index.liquid");
    let items = liquid::object!({ "big": vec![0; 10_000] });
    let explosive = template.and_then(|template| output(&template, &items, 20_000_000, "/"));
    assert!(explosive.is_err_and(|failure| failure.message.contains("20 MB")));
    let empty = BTreeMap::from([(
        "index.liquid".to_owned(),
        "{% for n in big %}{% endfor %}".to_owned(),
    )]);
    let items = liquid::object!({ "big": vec![0; 100_001] });
    let looped = compile(&empty, "/", "index.liquid")
        .and_then(|template| output(&template, &items, 20_000_000, "/"));
    assert!(looped.is_err_and(|failure| failure.message.contains("limit")));
    for source in [
        "{% include \"index.liquid\" %}",
        "{%include \"index.liquid\"%}",
    ] {
        assert!(
            render(source).is_err_and(|message| message.contains("limit")),
            "{source}"
        );
    }
}

#[test]
fn markdown_refuses_html_and_non_site_protocols() {
    for source in [
        "<IMG src=x>",
        "<!-- test -->",
        "[x](javascript:alert(1))",
        "[link][ref]\n\n[ref]: data:text/html,x",
        "[x](//example.com)",
        "![img](file:///a)",
    ] {
        assert!(markdown(source, "/").is_err(), "{source}");
    }
    assert_eq!(
        markdown("Use `<b>` here.", "/").ok().as_deref(),
        Some("<p>Use <code>&lt;b&gt;</code> here.</p>\n")
    );
    assert_eq!(
        site_url("/project/#info", "/session/").ok().as_deref(),
        Some("/session/project/#info")
    );
    for url in [
        "//example.com",
        "/../outside",
        "/a/%2e%2e/escape",
        "/\\example.com",
        "javascript:alert(1)",
    ] {
        assert!(site_url(url, "/session/").is_err(), "{url}");
    }
}

#[test]
fn templates_charge_includes_against_the_operation_limit() {
    let fan = |name: &str| format!("{{% include \"{name}\" %}}").repeat(50);
    let templates = BTreeMap::from([
        ("index.liquid".to_owned(), fan("b.liquid")),
        ("b.liquid".to_owned(), fan("c.liquid")),
        ("c.liquid".to_owned(), fan("d.liquid")),
        ("d.liquid".to_owned(), String::new()),
    ]);
    let rendered = compile(&templates, "/", "index.liquid")
        .and_then(|template| output(&template, &liquid::object!({}), 20_000_000, "/"));
    assert!(rendered.is_err_and(|failure| failure.message.contains("limit")));
}

#[test]
fn build_contract_matches_its_fixture() {
    let request = BuildRequest {
        files: BTreeMap::from([(
            "/srv/site/site.json".to_owned(),
            serde_bytes::ByteBuf::from(b"{}".to_vec()),
        )]),
        options: BuildOptions {
            profiles: serde_json::json!("all"),
            source_date_epoch: 0,
            release_id: "fixture".to_owned(),
            origin: "https://example.test".to_owned(),
            base: "relative/".to_owned(),
            features: BTreeMap::new(),
        },
    };
    topsi_core::fixture::<SiteBuild>(
        "fixtures/build.json",
        SiteBuild {},
        vec![Message::Build(request)],
    );
}
