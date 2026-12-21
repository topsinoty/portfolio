use crate::{Failure, input::CONTENT_ROOT, model::Model, projects};
use serde_json::{Value, json};

pub struct Page {
    pub route: String,
    pub template: String,
    pub title: String,
    pub description: String,
    pub sources: Vec<String>,
    pub scope: Value,
    pub indexed: bool,
    pub canonical: String,
}

fn page(
    route: &str,
    template: &str,
    title: &str,
    description: &str,
    sources: Vec<String>,
    scope: Value,
) -> Page {
    Page {
        route: route.to_owned(),
        template: format!("{template}.liquid"),
        title: title.to_owned(),
        description: description.to_owned(),
        sources,
        scope,
        indexed: route != "/dev/",
        canonical: route.to_owned(),
    }
}

fn home(model: &Model, profile: &str, view: Value) -> Result<Page, Failure> {
    let route = if profile == "default" {
        "/".to_owned()
    } else {
        format!("/{profile}/")
    };
    let mut sources: Vec<_> = ["site.json", "timeline.json", "tools.json", "facts.json"]
        .iter()
        .map(|name| format!("{CONTENT_ROOT}{name}"))
        .collect();
    if profile != "default" {
        sources.push(format!("{CONTENT_ROOT}profiles/{profile}.json"));
    }
    for item in &model.pinned {
        sources.push(projects::text(item, "source", &route)?.to_owned());
    }
    let apps: Vec<_> = if profile == "recruiter" {
        Vec::new()
    } else {
        model
            .apps
            .iter()
            .filter(|app| {
                app["profiles"]
                    .as_array()
                    .is_some_and(|profiles| profiles.contains(&Value::String(profile.to_owned())))
            })
            .cloned()
            .collect()
    };
    for app in &apps {
        sources.push(format!(
            "/usr/share/applications/{}.json",
            projects::text(app, "id", &route)?
        ));
    }
    Ok(Page {
        route,
        template: "index.liquid".to_owned(),
        title: projects::text(&model.site, "title", "/")?.to_owned(),
        description: projects::text(&model.site, "description", "/")?.to_owned(),
        sources,
        scope: json!({"profile":profile,"view":view,"apps":apps}),
        indexed: profile == "default",
        canonical: "/".to_owned(),
    })
}

pub fn all(model: &Model) -> Result<Vec<Page>, Failure> {
    let mut pages = vec![home(model, "default", model.site.clone())?];
    for name in ["recruiter", "curious"] {
        if let Some(view) = model.profiles.get(name) {
            pages.push(home(model, name, view.clone())?);
        }
    }
    pages.push(page(
        "/projects/",
        "projects",
        "Project archive",
        "Browse all projects, contributions, outcomes and tools.",
        model
            .projects
            .iter()
            .map(|item| projects::text(item, "source", "/projects/"))
            .collect::<Result<Vec<_>, _>>()?
            .into_iter()
            .map(str::to_owned)
            .collect(),
        json!({}),
    ));
    for project in &model.projects {
        let route = projects::text(project, "href", "/projects/")?;
        pages.push(page(
            route,
            "project",
            projects::text(project, "title", route)?,
            projects::text(project, "summary", route)?,
            vec![
                projects::text(project, "source", route)?.to_owned(),
                format!("{CONTENT_ROOT}tools.json"),
            ],
            json!({"project":project}),
        ));
    }
    for app in &model.apps {
        let route = projects::text(app, "route", "/apps/")?;
        pages.push(page(
            route,
            "app",
            projects::text(app, "name", route)?,
            projects::text(app, "description", route)?,
            vec![
                format!(
                    "/usr/share/applications/{}.json",
                    projects::text(app, "id", route)?
                ),
                "/etc/distro.toml".to_owned(),
            ],
            json!({"app":app}),
        ));
    }
    pages.push(page(
        "/system/",
        "system",
        "How the site works",
        "Inspect the release, source, credits and build process.",
        vec!["/var/lib/site/contributors.json".to_owned()],
        json!({}),
    ));
    pages.push(page(
        "/dev/",
        "dev",
        "Open the desktop",
        "Explore the terminal, editor and apps in a private workspace.",
        Vec::new(),
        json!({}),
    ));
    Ok(pages)
}
