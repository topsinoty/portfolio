use crate::{
    BuildOptions, Code, Failure,
    input::{CONTENT_ROOT, Input},
    projects, schema,
};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};

pub struct Model {
    pub site: Value,
    pub profiles: BTreeMap<String, Value>,
    pub pinned: Vec<Value>,
    pub projects: Vec<Value>,
    pub apps: Vec<Value>,
    pub timeline: Vec<Value>,
    pub contributors: Vec<Value>,
    pub facts: Vec<Value>,
    pub tools: Vec<Value>,
}

fn array(value: Value, path: &str) -> Result<Vec<Value>, Failure> {
    value
        .as_array()
        .cloned()
        .ok_or_else(|| Failure::new(Code::Schema, path, "Expected list"))
}

fn read_list(input: &Input, kind: &str, path: &str) -> Result<Vec<Value>, Failure> {
    array(
        schema::validate(input, kind, path, input.json(path)?)?,
        path,
    )
}

fn profiles(input: &Input, options: &BuildOptions) -> Result<BTreeMap<String, Value>, Failure> {
    let root = format!("{CONTENT_ROOT}profiles/");
    let mut available = BTreeMap::new();
    for path in input.under(&root, ".json") {
        let name = path.trim_start_matches(&root).trim_end_matches(".json");
        if !matches!(name, "recruiter" | "curious") || available.contains_key(name) {
            return Err(Failure::new(
                Code::Profile,
                path,
                "Unknown or duplicate profile",
            ));
        }
        let value = input.json(&path)?;
        if value.as_object().is_some_and(|fields| {
            fields
                .keys()
                .any(|key| !matches!(key.as_str(), "sections" | "primary" | "showNotes"))
        }) {
            return Err(Failure::new(
                Code::Fact,
                &path,
                "A profile can only change section order, primary action and notes",
            ));
        }
        available.insert(
            name.to_owned(),
            schema::validate(input, "profile", &path, value)?,
        );
    }
    let names = if options.profiles == "all" {
        vec!["recruiter".to_owned(), "curious".to_owned()]
    } else {
        options
            .profiles
            .as_array()
            .ok_or_else(|| Failure::new(Code::Profile, &root, "Invalid profiles"))?
            .iter()
            .map(|name| name.as_str().unwrap_or("").to_owned())
            .collect()
    };
    let mut selected = BTreeMap::new();
    for name in names {
        let view = available.get(&name).ok_or_else(|| {
            Failure::new(Code::Profile, &root, format!("Missing profile: {name}"))
        })?;
        if selected.insert(name.clone(), view.clone()).is_some() {
            return Err(Failure::new(
                Code::Profile,
                &root,
                format!("Duplicate profile: {name}"),
            ));
        }
    }
    Ok(selected)
}

fn apps(input: &Input) -> Result<Vec<Value>, Failure> {
    let root = "/usr/share/applications/";
    let mut values = Vec::new();
    for path in input.under(root, ".json") {
        values.push(schema::validate(input, "app", &path, input.json(&path)?)?);
    }
    projects::index(&values, root)?;
    let mut routes = BTreeSet::new();
    for app in &values {
        let route = projects::text(app, "route", root)?;
        if !routes.insert(route) {
            return Err(Failure::new(Code::Ref, route, "Duplicate app route"));
        }
    }
    Ok(values
        .into_iter()
        .filter(|app| {
            app.get("hidden") == Some(&Value::Bool(false))
                && app.get("stub") == Some(&Value::Bool(false))
        })
        .collect())
}

fn contributors(input: &Input) -> Result<Vec<Value>, Failure> {
    let excluded_path = format!("{CONTENT_ROOT}credits-exclude.json");
    let excluded: BTreeSet<_> = read_list(input, "exclusions", &excluded_path)?
        .into_iter()
        .filter_map(|value| value.as_str().map(str::to_owned))
        .collect();
    Ok(
        read_list(input, "contributors", "/var/lib/site/contributors.json")?
            .into_iter()
            .filter(|item| {
                item["login"]
                    .as_str()
                    .is_none_or(|login| !excluded.contains(login))
            })
            .collect(),
    )
}

pub fn read(input: &Input, options: &BuildOptions) -> Result<Model, Failure> {
    let site_path = format!("{CONTENT_ROOT}site.json");
    let site = schema::validate(input, "site", &site_path, input.json(&site_path)?)?;
    let profiles = profiles(input, options)?;
    let tools_path = format!("{CONTENT_ROOT}tools.json");
    let mut tools = read_list(input, "tools", &tools_path)?;
    let tools_by_id = projects::index(&tools, &tools_path)?;
    let (mut project_list, projects_by_id) = projects::read(input)?;
    let pinned = projects::strings(&site, "pinned", &site_path)?
        .iter()
        .map(|id| projects::resolve(&projects_by_id, id, &site_path))
        .collect::<Result<_, _>>()?;
    for project in &mut project_list {
        let source = projects::text(project, "source", &site_path)?.to_owned();
        let tool_list: Vec<_> = projects::strings(project, "tools", &source)?
            .iter()
            .map(|id| projects::resolve(&tools_by_id, id, &source))
            .collect::<Result<_, _>>()?;
        let see_also: Vec<_> = projects::strings(project, "related", &source)?
            .iter()
            .map(|id| projects::resolve(&projects_by_id, id, &source))
            .collect::<Result<_, _>>()?;
        project["toolList"] = Value::Array(tool_list);
        project["seeAlso"] = Value::Array(see_also);
    }
    let timeline_path = format!("{CONTENT_ROOT}timeline.json");
    let mut timeline = read_list(input, "timeline", &timeline_path)?;
    projects::index(&timeline, &timeline_path)?;
    for item in &mut timeline {
        projects::dates(item, &timeline_path)?;
        let work: Vec<_> = projects::strings(item, "projects", &timeline_path)?
            .iter()
            .map(|id| projects::resolve(&projects_by_id, id, &timeline_path))
            .collect::<Result<_, _>>()?;
        if work.iter().any(|project| {
            item["end"].as_i64() < project["start"].as_i64()
                || item["start"].as_i64() > project["end"].as_i64()
        }) {
            return Err(Failure::new(
                Code::Ref,
                &timeline_path,
                "Project dates conflict",
            ));
        }
        item["work"] = Value::Array(work);
    }
    let facts_path = format!("{CONTENT_ROOT}facts.json");
    let mut facts = read_list(input, "facts", &facts_path)?;
    projects::index(&facts, &facts_path)?;
    for item in &mut facts {
        let id = projects::text(item, "project", &facts_path)?;
        item["work"] = projects::resolve(&projects_by_id, id, &facts_path)?;
    }
    for tool in &mut tools {
        let id = projects::text(tool, "id", &tools_path)?;
        tool["work"] = Value::Array(
            project_list
                .iter()
                .filter(|project| {
                    project["tools"]
                        .as_array()
                        .is_some_and(|ids| ids.contains(&Value::String(id.to_owned())))
                })
                .cloned()
                .collect(),
        );
    }
    Ok(Model {
        site,
        profiles,
        pinned,
        projects: project_list,
        apps: apps(input)?,
        timeline,
        contributors: contributors(input)?,
        facts,
        tools,
    })
}
