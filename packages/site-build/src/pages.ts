import type { SiteModel } from "./content.ts";
import { contentRoot, templateRoot, type Input } from "./input.ts";
import type { BuildOptions } from "./diagnostics.ts";
import type { Profile } from "./schema.ts";
import { isExternalLink, siteUrl } from "./links.ts";

interface Page {
  route: string;
  template: string;
  title: string;
  description: string;
  sources: Array<string>;
  scope: object;
  indexed: boolean;
  canonical: string;
}

function home(model: SiteModel, profile: string, view: Profile): Page {
  const route = profile === "default" ? "/" : `/${profile}/`;

  const sources = ["site.json", "timeline.json", "tools.json", "facts.json"].map(
    (name) => contentRoot + name,
  );

  if (profile !== "default") {
    sources.push(`${contentRoot}profiles/${profile}.json`);
  }

  sources.push(...model.pinned.map((item) => item.source));

  const apps =
    profile === "recruiter" ? [] : model.apps.filter((item) => item.profiles.includes(profile));

  sources.push(...apps.map((app) => `/usr/share/applications/${app.id}.json`));

  return {
    route,
    sources,
    template: "index.liquid",
    title: model.site.title,
    description: model.site.description,
    scope: {
      profile,
      view,
      apps,
    },
    indexed: profile === "default",
    canonical: "/",
  };
}

function page(
  route: string,
  template: string,
  title: string,
  description: string,
  sources: Array<string>,
  scope: object = {},
): Page {
  return {
    route,
    title,
    description,
    sources,
    scope,
    template: `${template}.liquid`,
    indexed: route !== "/dev/",
    canonical: route,
  };
}

export function pages(model: SiteModel): Array<Page> {
  const output = [home(model, "default", model.site)];

  for (const [name, view] of model.profiles) {
    output.push(home(model, name, view));
  }

  output.push(
    page(
      "/projects/",
      "projects",
      "Project archive",
      "Browse all projects, contributions, outcomes and tools.",
      model.projects.map((item) => item.source),
    ),
  );

  for (const project of model.projects) {
    output.push(
      page(
        project.href,
        "project",
        project.title,
        project.summary,
        [project.source, `${contentRoot}tools.json`],
        { project },
      ),
    );
  }

  for (const app of model.apps) {
    output.push(
      page(
        app.route,
        "app",
        app.name,
        app.description,
        [`/usr/share/applications/${app.id}.json`, "/etc/distribution.toml"],
        { app },
      ),
    );
  }

  output.push(
    page(
      "/system/",
      "system",
      "How the site works",
      "Inspect the release, source, credits and build process.",
      ["/var/lib/site/contributors.json"],
    ),
    page(
      "/dev/",
      "dev",
      "Open the desktop",
      "Explore the terminal, editor and apps in a private workspace.",
      [],
    ),
  );

  return output;
}

function credits(model: SiteModel, paths: Array<string>, route: string) {
  if (route === "/system/") {
    return model.contributors;
  }

  const sources = new Set(paths.map((path) => `os${path}`));

  return model.contributors
    .map((contributor) => ({
      ...contributor,
      pulls: contributor.pulls.filter((pull) => pull.files.some((file) => sources.has(file))),
    }))
    .filter((contributor) => contributor.pulls.length > 0);
}

export function context(input: Input, options: BuildOptions, model: SiteModel, document: Page) {
  const { site } = model;
  const { base, origin, releaseId, features } = options;
  const root = origin + base;

  const assetRoot =
    base === "/" && features["pinned"] ? `/releases/${releaseId}/assets/` : "/assets/";

  const canonical = origin + siteUrl(document.canonical, base);

  const sources = [
    templateRoot + document.template,
    `${templateRoot}layout.liquid`,
    ...document.sources,
  ];

  const links = site.links.map((link) => ({
    ...link,
    href: isExternalLink(link.href) ? link.href : siteUrl(link.href, base),
  }));

  const title = `${document.title} · ${site.name}`;

  return {
    site,
    links,
    title,
    releaseId,
    canonical,
    root,
    base,
    sources,
    template: document.template,
    contactLabel: site.contact.startsWith("mailto:") ? site.contact.slice(7) : site.contact,
    description: document.description,
    assets: base + assetRoot.slice(1),
    route: document.route,
    previewImage: origin + siteUrl(`${assetRoot}preview.png`, base),
    time: new Date(options.sourceDateEpoch * 1000).toISOString(),
    system: features["system"] === true,
    indexed: document.indexed,
    isHome: document.canonical === "/",
    isRoot: document.route === "/",
    recruiter: model.profiles.has("recruiter"),
    curious: model.profiles.has("curious"),
    person: {
      "@context": "https://schema.org",
      "@type": "Person",
      name: site.name,
      jobTitle: site.title,
      url: root,
      description: site.description,
    },
    sourceText: input.text(document.sources[0] ?? templateRoot + document.template),
    credits: credits(model, sources, document.route),
    timeline: model.timeline,
    tools: model.tools,
    facts: model.facts,
    projects: model.projects,
    pinned: model.pinned,
    ...document.scope,
  };
}

export function sitemap(documents: Array<Page>, options: BuildOptions): string {
  const urls = documents
    .filter((item) => item.indexed)
    .map((item) => {
      const url = options.origin + siteUrl(item.route, options.base);

      return `<url><loc>${url.replaceAll("&", "&amp;")}</loc></url>`;
    });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    "</urlset>",
    "",
  ].join("\n");
}
