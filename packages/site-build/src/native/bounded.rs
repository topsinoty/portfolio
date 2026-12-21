use liquid_core::model::ValueView;
use liquid_core::parser::{
    BlockElement, BlockReflection, ParseBlock, ParseTag, TagBlock, TagReflection, TagTokenIter,
};
use liquid_core::runtime::StackFrame;
use liquid_core::{Error, Expression, Language, Object, Renderable, Result, Runtime, Template};
use liquid_lib::stdlib::IncludeTag;
use std::io::Write;

const OPERATIONS: usize = 100_000;

#[derive(Clone)]
pub struct LoopBlock;

#[derive(Clone)]
pub struct ChargedInclude;

#[derive(Default)]
struct Spent(usize);

#[derive(Debug)]
struct Charged(Box<dyn Renderable>);

fn charge(runtime: &dyn Runtime, count: usize) -> Result<()> {
    let mut spent = runtime.registers().get_mut::<Spent>();
    spent.0 = spent.0.saturating_add(count);
    if spent.0 > OPERATIONS {
        return Err(Error::with_msg("Template operation limit exceeded"));
    }
    Ok(())
}

#[derive(Debug)]
struct Loop {
    name: String,
    items: Expression,
    body: Template,
    empty: Option<Template>,
}

impl BlockReflection for LoopBlock {
    fn start_tag(&self) -> &str {
        "for"
    }

    fn end_tag(&self) -> &str {
        "endfor"
    }

    fn description(&self) -> &str {
        "Iterate over an array within the operation limit"
    }
}

impl ParseBlock for LoopBlock {
    fn parse(
        &self,
        mut arguments: TagTokenIter<'_>,
        mut tokens: TagBlock<'_, '_>,
        options: &Language,
    ) -> Result<Box<dyn Renderable>> {
        let name = arguments
            .expect_next("Identifier expected.")?
            .expect_identifier()
            .into_result()?;
        arguments
            .expect_next("\"in\" expected.")?
            .expect_str("in")
            .into_result_custom_msg("\"in\" expected.")?;
        let items = arguments
            .expect_next("Array expected.")?
            .expect_value()
            .into_result_custom_msg("Array expected.")?;
        arguments.expect_nothing()?;
        let mut body = Vec::new();
        let mut empty = None;
        while let Some(element) = tokens.next()? {
            match element {
                BlockElement::Tag(mut tag) if tag.name() == "else" => {
                    tag.tokens().expect_nothing()?;
                    empty = Some(Template::new(tokens.parse_all(options)?));
                    break;
                }
                element => body.push(element.parse(&mut tokens, options)?),
            }
        }
        tokens.assert_empty();
        Ok(Box::new(Loop {
            name: name.to_owned(),
            items,
            body: Template::new(body),
            empty,
        }))
    }

    fn reflection(&self) -> &dyn BlockReflection {
        self
    }
}

impl Renderable for Loop {
    fn render_to(&self, writer: &mut dyn Write, runtime: &dyn Runtime) -> Result<()> {
        let value = self.items.evaluate(runtime)?;
        let Some(items) = value.as_array() else {
            return Err(Error::with_msg("Loop needs an array"));
        };
        let count = items.size();
        if count == 0 {
            return self
                .empty
                .as_ref()
                .map_or(Ok(()), |empty| empty.render_to(writer, runtime));
        }
        charge(runtime, usize::try_from(count).unwrap_or(usize::MAX))?;
        for item in items.values() {
            let mut scope = Object::new();
            scope.insert(self.name.clone().into(), item.to_value());
            self.body
                .render_to(writer, &StackFrame::new(runtime, &scope))?;
        }
        Ok(())
    }
}

impl TagReflection for ChargedInclude {
    fn tag(&self) -> &str {
        "include"
    }

    fn description(&self) -> &str {
        "Include a template within the operation limit"
    }
}

impl ParseTag for ChargedInclude {
    fn parse(
        &self,
        arguments: TagTokenIter<'_>,
        options: &Language,
    ) -> Result<Box<dyn Renderable>> {
        Ok(Box::new(Charged(IncludeTag.parse(arguments, options)?)))
    }

    fn reflection(&self) -> &dyn TagReflection {
        self
    }
}

impl Renderable for Charged {
    fn render_to(&self, writer: &mut dyn Write, runtime: &dyn Runtime) -> Result<()> {
        charge(runtime, 1)?;
        self.0.render_to(writer, runtime)
    }
}
