use crate::{
    BuildOptions, Code, Failure,
    input::{Input, TEMPLATE_ROOT, external_link, site_url},
    model::Model,
    pages::Page,
    projects,
};
use chrono::{DateTime, Utc};
use serde_json::{Map, Value, json};
use std::collections::BTreeSet;

fn credits(model: &Model, sources: &[String], route: &str) -> Vec<Value> {
    if route == "/system/" {
        return model.contributors.clone();
    }
    let paths: BTreeSet<_> = sources.iter().map(|path| format!("os{path}")).collect();
    model
        .contributors
        .iter()
        .filter_map(|contributor| {
            let pulls: Vec<_> = contributor["pulls"]
                .as_array()?
                .iter()
                .filter(|pull| {
                    pull["files"].as_array().is_some_and(|files| {
                        files
                            .iter()
                            .filter_map(Value::as_str)
                            .any(|file| paths.contains(file))
                    })
                })
                .cloned()
                .collect();
            if pulls.is_empty() {
                return None;
            }
            let mut item = contributor.clone();
            item.as_object_mut()?
                .insert("pulls".into(), Value::Array(pulls));
            Some(item)
        })
        .collect()
}

pub fn for_page(
    input: &Input,
    options: &BuildOptions,
    model: &Model,
    page: &Page,
) -> Result<Value, Failure> {
    let site = &model.site;
    let base = &options.base;
    let origin = &options.origin;
    let root = format!("{origin}{base}");
    let asset_root = if base == "/" && options.features.get("pinned") == Some(&true) {
        format!("/releases/{}/assets/", options.release_id)
    } else {
        "/assets/".to_owned()
    };
    let sources = [
        vec![
            format!("{TEMPLATE_ROOT}{}", page.template),
            format!("{TEMPLATE_ROOT}layout.liquid"),
        ],
        page.sources.clone(),
    ]
    .concat();
    let links: Vec<Value> = site["links"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|link| {
            let mut next = link.clone();
            let href = projects::text(link, "href", "/")?;
            let href = Value::String(if external_link(href) {
                href.to_owned()
            } else {
                site_url(href, base)?
            });
            if let Some(fields) = next.as_object_mut() {
                fields.insert("href".into(), href);
            }
            Ok(next)
        })
        .collect::<Result<_, Failure>>()?;
    let time = DateTime::<Utc>::from_timestamp(options.source_date_epoch, 0)
        .ok_or_else(|| Failure::new(Code::Schema, "/", "Invalid sourceDateEpoch"))?
        .to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
    let title = format!("{} · {}", page.title, projects::text(site, "name", "/")?);
    let source = page
        .sources
        .first()
        .cloned()
        .unwrap_or_else(|| format!("{TEMPLATE_ROOT}{}", page.template));
    let mut context = json!({
        "site":site, "links":links, "title":title, "releaseId":options.release_id,
        "canonical":format!("{origin}{}",site_url(&page.canonical,base)?),
        "root":root,"base":base,"sources":sources,"template":page.template,
        "contactLabel":projects::text(site,"contact","/")?.strip_prefix("mailto:")
            .unwrap_or(projects::text(site,"contact","/")?),
        "description":page.description,"assets":format!("{base}{}",&asset_root[1..]),
        "route":page.route,
        "previewImage":format!("{origin}{}",site_url(&format!("{asset_root}preview.png"),base)?),
        "time":time,"system":options.features.get("system")==Some(&true),
        "indexed":page.indexed,"isHome":page.canonical=="/","isRoot":page.route=="/",
        "recruiter":model.profiles.contains_key("recruiter"),
        "curious":model.profiles.contains_key("curious"),
        "person":{"@context":"https://schema.org","@type":"Person",
            "name":site["name"],"jobTitle":site["title"],"url":root,
            "description":site["description"]},
        "sourceText":input.text(&source)?,"credits":credits(model,&sources,&page.route),
        "timeline":model.timeline,"tools":model.tools,"facts":model.facts,
        "projects":model.projects,"pinned":model.pinned,
    });
    let fields = context
        .as_object_mut()
        .ok_or_else(|| Failure::new(Code::Parse, "/", "Invalid context"))?;
    if let Some(scope) = page.scope.as_object() {
        for (key, value) in scope {
            fields.insert(key.clone(), value.clone());
        }
    }
    Ok(Value::Object(Map::from_iter(fields.clone())))
}
