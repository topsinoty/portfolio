use crate::{
    BuildOptions, Code, Failure, context, filters,
    input::{Input, TEMPLATE_ROOT, site_url},
    model, pages,
};
use liquid::ParserBuilder;
use liquid::partials::{EagerCompiler, InMemorySource};
use liquid_lib::stdlib::{CaseBlock, CommentBlock, Escape, IfBlock, UnlessBlock};
use std::collections::BTreeMap;
use std::io::{self, Write};

const LIMIT: usize = 20_000_000;

struct Bounded {
    bytes: Vec<u8>,
    remaining: usize,
    exceeded: bool,
}

impl Write for Bounded {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        if bytes.len() > self.remaining {
            self.exceeded = true;
            return Err(io::Error::other("Output limit exceeded"));
        }
        self.bytes.extend_from_slice(bytes);
        self.remaining -= bytes.len();
        Ok(bytes.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

fn includes(source: &str, path: &str) -> Result<Vec<String>, Failure> {
    let mut names = Vec::new();
    let mut rest = source;
    while let Some(start) = rest.find("{%") {
        rest = &rest[start + 2..];
        let Some(tag) = rest
            .trim_start_matches('-')
            .trim_start()
            .strip_prefix("include")
        else {
            continue;
        };
        rest = tag;
        let Some(end) = rest.find("%}") else { break };
        let tag = rest[..end].trim().trim_end_matches('-').trim();
        if !(tag.starts_with('\'') && tag.ends_with('\''))
            && !(tag.starts_with('"') && tag.ends_with('"'))
        {
            return Err(Failure::new(
                Code::Template,
                path,
                "Include needs a literal filename",
            ));
        }
        let name = tag.trim_matches(['\'', '"']).to_owned();
        if !name.ends_with(".liquid") || name.contains('/') {
            return Err(Failure::new(
                Code::Template,
                path,
                "Invalid include filename",
            ));
        }
        names.push(name);
        rest = &rest[end + 2..];
    }
    Ok(names)
}

fn height(
    templates: &BTreeMap<String, String>,
    name: &str,
    active: &mut Vec<String>,
    heights: &mut BTreeMap<String, usize>,
) -> Result<usize, Failure> {
    let path = format!("{TEMPLATE_ROOT}{name}");
    let limit = || Failure::new(Code::Limit, &path, "Include depth limit exceeded");
    if let Some(known) = heights.get(name) {
        return Ok(*known);
    }
    if active.iter().any(|item| item == name) {
        return Err(limit());
    }
    let source = templates
        .get(name)
        .ok_or_else(|| Failure::new(Code::Template, &path, "Unknown template"))?;
    active.push(name.to_owned());
    let mut deepest = 0;
    for next in includes(source, &path)? {
        deepest = deepest.max(height(templates, &next, active, heights)?);
    }
    active.pop();
    if deepest >= 10 {
        return Err(limit());
    }
    heights.insert(name.to_owned(), deepest + 1);
    Ok(deepest + 1)
}

fn escaped(source: &str) -> String {
    let mut result = String::new();
    let mut rest = source;
    while let Some(start) = rest.find("{{") {
        result.push_str(&rest[..start]);
        let opened = &rest[start + 2..];
        let Some(end) = opened.find("}}") else {
            result.push_str(&rest[start..]);
            return result;
        };
        let expression = &opened[..end];
        let left = expression.trim_start().starts_with('-');
        let right = expression.trim_end().ends_with('-');
        let inner = expression
            .trim()
            .trim_start_matches('-')
            .trim_end_matches('-')
            .trim();
        let raw = inner.ends_with("| markdown") || inner.ends_with("| canonical_json");
        let body = if raw {
            inner.to_owned()
        } else {
            format!("{inner} | escape")
        };
        result.push_str("{{");
        if left {
            result.push('-');
        }
        result.push_str(&body);
        if right {
            result.push('-');
        }
        result.push_str("}}");
        rest = &opened[end + 2..];
    }
    result.push_str(rest);
    result
}

fn renderer(templates: &BTreeMap<String, String>, base: &str) -> Result<liquid::Parser, Failure> {
    let mut partials = EagerCompiler::<InMemorySource>::empty();
    for (name, source) in templates {
        partials.add(name.clone(), escaped(source));
    }
    ParserBuilder::new()
        .partials(partials)
        .tag(crate::bounded::ChargedInclude)
        .block(crate::bounded::LoopBlock)
        .block(CaseBlock)
        .block(IfBlock)
        .block(UnlessBlock)
        .block(CommentBlock)
        .filter(Escape)
        .filter(filters::UrlFilter {
            base: base.to_owned(),
        })
        .filter(filters::MarkdownFilter {
            base: base.to_owned(),
        })
        .filter(filters::JsonFilter)
        .build()
        .map_err(|error| Failure::new(Code::Template, TEMPLATE_ROOT, error.to_string()))
}

fn sitemap(documents: &[pages::Page], origin: &str, base: &str) -> Result<String, Failure> {
    let mut urls = Vec::new();
    for page in documents.iter().filter(|page| page.indexed) {
        let url = format!("{origin}{}", site_url(&page.route, base)?).replace('&', "&amp;");
        urls.push(format!("<url><loc>{url}</loc></url>"));
    }
    Ok([
        vec![
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?>".to_owned(),
            "<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">".to_owned(),
        ],
        urls,
        vec!["</urlset>".to_owned(), String::new()],
    ]
    .concat()
    .join("\n"))
}

pub(crate) fn compile(
    templates: &BTreeMap<String, String>,
    base: &str,
    name: &str,
) -> Result<liquid::Template, Failure> {
    let mut heights = BTreeMap::new();
    for item in templates.keys() {
        height(templates, item, &mut Vec::new(), &mut heights)?;
    }
    let path = format!("{TEMPLATE_ROOT}{name}");
    let source = templates
        .get(name)
        .ok_or_else(|| Failure::new(Code::Missing, &path, "Required file is missing"))?;
    renderer(templates, base)?
        .parse(&escaped(source))
        .map_err(|error| Failure::new(Code::Template, &path, error.to_string()))
}

pub(crate) fn output(
    template: &liquid::Template,
    values: &liquid::Object,
    remaining: usize,
    route: &str,
) -> Result<String, Failure> {
    let mut writer = Bounded {
        bytes: Vec::new(),
        remaining,
        exceeded: false,
    };
    let rendered = template.render_to(&mut writer, values);
    if writer.exceeded {
        return Err(Failure::new(Code::Limit, route, "Output exceeds 20 MB"));
    }
    rendered.map_err(|error| Failure::new(Code::Template, route, error.to_string()))?;
    String::from_utf8(writer.bytes)
        .map_err(|error| Failure::new(Code::Template, route, error.to_string()))
}

pub fn site(
    files: BTreeMap<String, Vec<u8>>,
    options: BuildOptions,
) -> Result<BTreeMap<String, Vec<u8>>, Failure> {
    let (input, options) = Input::new(files, options)?;
    let model = model::read(&input, &options)?;
    let documents = pages::all(&model)?;
    let template = compile(&input.templates()?, &options.base, "layout.liquid")?;
    let mut files = BTreeMap::new();
    let mut size = 0;
    for page in &documents {
        let data = context::for_page(&input, &options, &model, page)?;
        let values = liquid::to_object(&data)
            .map_err(|error| Failure::new(Code::Template, &page.route, error.to_string()))?;
        let html = output(&template, &values, LIMIT - size, &page.route)?;
        if options.base == "/" && html.contains("TODO") {
            return Err(Failure::new(Code::Todo, &page.route, "Unfinished page"));
        }
        let bytes = html
            .split('\n')
            .map(str::trim_end)
            .collect::<Vec<_>>()
            .join("\n")
            .into_bytes();
        size += bytes.len();
        files.insert(format!("{}index.html", page.route), bytes);
    }
    let xml = sitemap(&documents, &options.origin, &options.base)?.into_bytes();
    size += xml.len();
    files.insert("/sitemap.xml".to_owned(), xml);
    for path in input.under("/srv/site/assets/", "") {
        let bytes = input.bytes(&path)?.to_vec();
        size += bytes.len();
        files.insert(path["/srv/site".len()..].to_owned(), bytes);
    }
    if size > LIMIT {
        return Err(Failure::new(Code::Limit, "/", "Output exceeds 20 MB"));
    }
    Ok(files)
}
