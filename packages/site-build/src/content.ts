import { parse } from "smol-toml";
import { z } from "zod";
import { nameOf } from "../../foundation/src/index.ts";
import { contentRoot, type Input } from "./input.ts";
import { attempt, BuildFailure, type BuildOptions } from "./diagnostics.ts";
import { contentSchemas as schemas, type Project, type App, type Profile } from "./schema.ts";
import { markdown } from "./links.ts";

function unique<T extends { id: string }>(values: Array<T>, path: string): Map<string, T> {
  const entries = new Map<string, T>();

  for (const item of values) {
    if (entries.has(item.id)) {
      throw new BuildFailure("E_REF", path, `Duplicate ID: ${item.id}`);
    }

    entries.set(item.id, item);
  }

  return entries;
}

function resolve<T>(index: Map<string, T>, id: string, path: string): T {
  const item = index.get(id);

  if (!item) {
    throw new BuildFailure("E_REF", path, `Missing ID: ${id}`);
  }

  return item;
}

function dates(value: { start: number; end: number }, path: string): void {
  if (value.start > value.end) {
    throw new BuildFailure("E_REF", path, "The end year precedes the start");
  }
}

function readProject(input: Input, path: string, base: string): Project {
  const text = input.text(path);
  const end = text.indexOf("\n+++\n", 4);

  if (end === -1 || !text.startsWith("+++\n")) {
    throw new BuildFailure("E_PARSE", path, "Expected TOML front matter between +++ lines");
  }

  const metadata = attempt("E_PARSE", path, () => parse(text.slice(4, end)));
  const project = input.validate("project", schemas.project, path, metadata);

  if (nameOf(path) !== `${project.id}.md`) {
    throw new BuildFailure("E_REF", path, "Project ID must match its filename");
  }

  dates(project, path);
  const body = text.slice(end + 5).trim();

  attempt("E_PARSE", path, () => markdown(body, base));

  return {
    ...project,
    body,
    source: path,
    href: `/projects/${project.id}/`,
  };
}

function readProfiles(input: Input, options: BuildOptions): Map<string, Profile> {
  const profiles = new Map<string, Profile>();
  const paths = input.under(`${contentRoot}profiles/`, ".json");

  for (const path of paths) {
    const name = nameOf(path).slice(0, -5);

    if (!["recruiter", "curious"].includes(name) || profiles.has(name)) {
      throw new BuildFailure("E_PROFILE", path, "Unknown or duplicate profile");
    }

    const data = input.json(path);
    const changes = z.record(z.string(), z.unknown()).safeParse(data);

    if (
      changes.success &&
      Object.keys(changes.data).some((key) => !Object.hasOwn(schemas.profile.shape, key))
    ) {
      throw new BuildFailure(
        "E_FACT",
        path,
        "A profile can only change section order, primary action and notes",
      );
    }

    profiles.set(name, input.validate("profile", schemas.profile, path, data));
  }

  const chosen = options.profiles === "all" ? ["recruiter", "curious"] : options.profiles;
  const result = new Map<string, Profile>();

  for (const name of chosen) {
    const view = profiles.get(name);

    if (!view || result.has(name)) {
      throw new BuildFailure(
        "E_PROFILE",
        `${contentRoot}profiles/`,
        `Missing or duplicate profile: ${name}`,
      );
    }

    result.set(name, view);
  }

  return result;
}

function readApps(input: Input): Array<App> {
  const paths = input.under("/usr/share/applications/", ".json");
  const apps = paths.map((path) => input.validate("app", schemas.app, path));

  unique(apps, "/usr/share/applications/");
  const routes = new Set<string>();

  for (const app of apps) {
    if (
      routes.has(app.route) ||
      app.profiles.some((id) => !["curious", "recruiter", "default"].includes(id))
    ) {
      throw new BuildFailure("E_REF", app.route, "Duplicate route or unknown audience");
    }

    routes.add(app.route);
  }

  return apps.filter((app) => !app.hidden && !app.stub);
}

function contributors(input: Input) {
  const excluded = input.validate(
    "exclusions",
    schemas.exclusions,
    `${contentRoot}credits-exclude.json`,
  );

  const records = input.validate(
    "contributors",
    schemas.contributors,
    "/var/lib/site/contributors.json",
  );

  return records.filter((item) => !excluded.includes(item.login));
}

export function readSite(input: Input, options: BuildOptions) {
  const sitePath = `${contentRoot}site.json`;
  const site = input.validate("site", schemas.site, sitePath);
  const profiles = readProfiles(input, options);
  const toolsPath = `${contentRoot}tools.json`;
  const tools = input.validate("tools", schemas.tools, toolsPath);
  const toolsById = unique(tools, toolsPath);
  const paths = input.under(`${contentRoot}projects/`, ".md");
  const projects = paths.map((path) => readProject(input, path, options.base));
  const projectsById = unique(projects, `${contentRoot}projects/`);
  const pinned = site.pinned.map((id) => resolve(projectsById, id, sitePath));

  const details = projects.map((project) => ({
    ...project,
    toolList: project.tools.map((id) => resolve(toolsById, id, project.source)),
    seeAlso: project.related.map((id) => resolve(projectsById, id, project.source)),
  }));

  const timelinePath = `${contentRoot}timeline.json`;
  const timeline = input.validate("timeline", schemas.timeline, timelinePath);

  unique(timeline, timelinePath);

  const history = timeline.map((item) => {
    dates(item, timelinePath);
    const work = item.projects.map((id) => resolve(projectsById, id, timelinePath));

    if (work.some((project) => item.end < project.start || item.start > project.end)) {
      throw new BuildFailure("E_REF", timelinePath, `Project dates conflict with ${item.id}`);
    }

    return {
      ...item,
      work,
    };
  });

  const factsPath = `${contentRoot}facts.json`;
  const facts = input.validate("facts", schemas.facts, factsPath);

  unique(facts, factsPath);

  return {
    site,
    profiles,
    pinned,
    projects: details,
    apps: readApps(input),
    timeline: history,
    contributors: contributors(input),
    facts: facts.map((fact) => ({
      ...fact,
      work: resolve(projectsById, fact.project, factsPath),
    })),
    tools: tools.map((tool) => ({
      ...tool,
      work: projects.filter((project) => project.tools.includes(tool.id)),
    })),
  };
}

export type SiteModel = ReturnType<typeof readSite>;
