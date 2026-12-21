use crate::input::{external_link, site_url};
use liquid_core::parser::FilterArguments;
use liquid_core::{Filter, FilterReflection, ParseFilter, Runtime, Value, ValueView};
use pulldown_cmark::{Event, Options, Parser, Tag, html};
use std::fmt;

#[derive(Clone, FilterReflection)]
#[filter(name = "url", description = "Resolve an internal site URL")]
pub struct UrlFilter {
    pub base: String,
}

#[derive(Clone, FilterReflection)]
#[filter(name = "markdown", description = "Render safe Markdown")]
pub struct MarkdownFilter {
    pub base: String,
}

#[derive(Clone, FilterReflection)]
#[filter(name = "canonical_json", description = "Render safe canonical JSON")]
pub struct JsonFilter;

#[derive(Debug)]
struct Apply {
    name: &'static str,
    base: String,
}

impl fmt::Display for Apply {
    fn fmt(&self, output: &mut fmt::Formatter<'_>) -> fmt::Result {
        output.write_str(self.name)
    }
}

fn no_arguments(mut arguments: FilterArguments<'_>) -> liquid_core::Result<()> {
    if arguments.positional.next().is_some() || arguments.keyword.next().is_some() {
        return Err(liquid_core::Error::with_msg("Unexpected filter argument"));
    }
    Ok(())
}

impl ParseFilter for UrlFilter {
    fn parse(&self, arguments: FilterArguments<'_>) -> liquid_core::Result<Box<dyn Filter>> {
        no_arguments(arguments)?;
        Ok(Box::new(Apply {
            name: "url",
            base: self.base.clone(),
        }))
    }
    fn reflection(&self) -> &dyn FilterReflection {
        self
    }
}

impl ParseFilter for MarkdownFilter {
    fn parse(&self, arguments: FilterArguments<'_>) -> liquid_core::Result<Box<dyn Filter>> {
        no_arguments(arguments)?;
        Ok(Box::new(Apply {
            name: "markdown",
            base: self.base.clone(),
        }))
    }
    fn reflection(&self) -> &dyn FilterReflection {
        self
    }
}

impl ParseFilter for JsonFilter {
    fn parse(&self, arguments: FilterArguments<'_>) -> liquid_core::Result<Box<dyn Filter>> {
        no_arguments(arguments)?;
        Ok(Box::new(Apply {
            name: "canonical_json",
            base: String::new(),
        }))
    }
    fn reflection(&self) -> &dyn FilterReflection {
        self
    }
}

pub fn markdown(source: &str, base: &str) -> Result<String, String> {
    let mut events = Vec::new();
    for event in Parser::new_ext(source, Options::empty()) {
        let next = match event {
            Event::Html(_) | Event::InlineHtml(_) => {
                return Err("Raw HTML is forbidden in Markdown".to_owned());
            }
            Event::Start(Tag::Link {
                link_type,
                dest_url,
                title,
                id,
            }) => {
                let href = if external_link(&dest_url) {
                    dest_url.to_string()
                } else {
                    site_url(&dest_url, base).map_err(|error| error.message)?
                };
                Event::Start(Tag::Link {
                    link_type,
                    dest_url: href.into(),
                    title,
                    id,
                })
            }
            Event::Start(Tag::Image {
                link_type,
                dest_url,
                title,
                id,
            }) => {
                let href = if external_link(&dest_url) {
                    dest_url.to_string()
                } else {
                    site_url(&dest_url, base).map_err(|error| error.message)?
                };
                Event::Start(Tag::Image {
                    link_type,
                    dest_url: href.into(),
                    title,
                    id,
                })
            }
            other => other,
        };
        events.push(next);
    }
    let mut result = String::new();
    html::push_html(&mut result, events.into_iter());
    Ok(result)
}

impl Filter for Apply {
    fn evaluate(
        &self,
        input: &dyn ValueView,
        _runtime: &dyn Runtime,
    ) -> liquid_core::Result<Value> {
        let text = input.to_kstr().to_string();
        let rendered = match self.name {
            "url" => {
                if external_link(&text) {
                    text
                } else {
                    site_url(&text, &self.base)
                        .map_err(|error| liquid_core::Error::with_msg(error.message))?
                }
            }
            "markdown" => markdown(&text, &self.base).map_err(liquid_core::Error::with_msg)?,
            "canonical_json" => {
                let value = serde_json::to_value(input.to_value())
                    .map_err(|error| liquid_core::Error::with_msg(error.to_string()))?;
                serde_json::to_string(&value)
                    .map_err(|error| liquid_core::Error::with_msg(error.to_string()))?
                    .replace('<', "\\u003c")
                    .replace('>', "\\u003e")
                    .replace('&', "\\u0026")
            }
            _ => return Err(liquid_core::Error::with_msg("Unknown filter")),
        };
        Ok(Value::scalar(rendered))
    }
}
