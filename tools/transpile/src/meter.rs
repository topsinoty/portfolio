use std::borrow::Cow;
use std::convert::Infallible;
use wasm_encoder::reencode::{Error, Reencode, utils};
use wasm_encoder::{
    BlockType, Catch, CodeSection, ConstExpr, CoreTypeEncoder, EntityType, Function, GlobalSection,
    GlobalType, ImportSection, Instruction, Module, SectionId, TypeSection, ValType,
};
use wasmparser::{Operator, TypeRef};

/// The import a metered core module calls when its counter runs out (profile, interruption).
pub const MODULE: &str = "[os]";
pub const NAME: &str = "yield";
/// Checks between two calls of the yield import, so the call stays rare.
const PERIOD: i32 = 10_000;
const ORDER: [SectionId; 13] = [
    SectionId::Type,
    SectionId::Import,
    SectionId::Function,
    SectionId::Table,
    SectionId::Memory,
    SectionId::Tag,
    SectionId::Global,
    SectionId::Export,
    SectionId::Start,
    SectionId::Element,
    SectionId::DataCount,
    SectionId::Code,
    SectionId::Data,
];

/// Counts what precedes the added type, import and global, so every later index can make room.
#[derive(Default)]
struct Meter {
    types: u32,
    functions: u32,
    globals: u32,
    added: Vec<SectionId>,
}

fn rank(section: SectionId) -> usize {
    ORDER
        .iter()
        .position(|found| *found == section)
        .unwrap_or(ORDER.len())
}

fn count(length: usize) -> u32 {
    u32::try_from(length).unwrap_or(u32::MAX)
}

/// Add a yield import and a counter to one core module, and a check at every function entry and loop header.
pub fn meter(core: &[u8]) -> Result<Vec<u8>, String> {
    let mut module = Module::new();
    Meter::default()
        .parse_core_module(&mut module, wasmparser::Parser::new(0), core)
        .map_err(|error| error.to_string())?;
    Ok(module.finish())
}

impl Meter {
    fn add(&mut self, module: &mut Module, section: SectionId) {
        match section {
            SectionId::Type => {
                let mut types = TypeSection::new();
                self.add_type(&mut types);
                module.section(&types);
            }
            SectionId::Import => {
                let mut imports = ImportSection::new();
                self.add_import(&mut imports);
                module.section(&imports);
            }
            _ => {
                let mut globals = GlobalSection::new();
                self.add_global(&mut globals);
                module.section(&globals);
            }
        }
    }

    fn add_type(&mut self, types: &mut TypeSection) {
        types.ty().function([], []);
        self.added.push(SectionId::Type);
    }

    fn add_import(&mut self, imports: &mut ImportSection) {
        imports.import(MODULE, NAME, EntityType::Function(self.types));
        self.added.push(SectionId::Import);
    }

    fn add_global(&mut self, globals: &mut GlobalSection) {
        let ty = GlobalType {
            val_type: ValType::I32,
            mutable: true,
            shared: false,
        };
        globals.global(ty, &ConstExpr::i32_const(PERIOD));
        self.added.push(SectionId::Global);
    }

    /// Count down. At zero, reset and call the yield import. A frame that cannot suspend catches the refusal and runs on.
    fn check(&self, body: &mut Function) {
        let counter = self.globals;
        let all = [Catch::All { label: 0 }];
        for instruction in [
            Instruction::GlobalGet(counter),
            Instruction::I32Eqz,
            Instruction::If(BlockType::Empty),
            Instruction::I32Const(PERIOD),
            Instruction::GlobalSet(counter),
            Instruction::Block(BlockType::Empty),
            Instruction::TryTable(BlockType::Empty, Cow::Borrowed(&all)),
            Instruction::Call(self.functions),
            Instruction::End,
            Instruction::End,
            Instruction::End,
            Instruction::GlobalGet(counter),
            Instruction::I32Const(1),
            Instruction::I32Sub,
            Instruction::GlobalSet(counter),
        ] {
            body.instruction(&instruction);
        }
    }
}

impl Reencode for Meter {
    type Error = Infallible;

    fn function_index(&mut self, func: u32) -> Result<u32, Error<Infallible>> {
        Ok(if func >= self.functions {
            func + 1
        } else {
            func
        })
    }

    fn intersperse_section_hook(
        &mut self,
        module: &mut Module,
        _after: Option<SectionId>,
        before: Option<SectionId>,
    ) -> Result<(), Error<Infallible>> {
        let next = before.map_or(ORDER.len(), rank);
        for section in [SectionId::Type, SectionId::Import, SectionId::Global] {
            if !self.added.contains(&section) && next > rank(section) {
                self.add(module, section);
            }
        }
        Ok(())
    }

    fn parse_recursive_type_group(
        &mut self,
        encoder: CoreTypeEncoder,
        group: wasmparser::RecGroup,
    ) -> Result<(), Error<Infallible>> {
        self.types += count(group.types().len());
        utils::parse_recursive_type_group(self, encoder, group)
    }

    fn parse_type_section(
        &mut self,
        types: &mut TypeSection,
        section: wasmparser::TypeSectionReader<'_>,
    ) -> Result<(), Error<Infallible>> {
        utils::parse_type_section(self, types, section)?;
        self.add_type(types);
        Ok(())
    }

    fn parse_import_section(
        &mut self,
        imports: &mut ImportSection,
        section: wasmparser::ImportSectionReader<'_>,
    ) -> Result<(), Error<Infallible>> {
        for import in section.clone().into_imports() {
            match import?.ty {
                TypeRef::Func(_) | TypeRef::FuncExact(_) => self.functions += 1,
                TypeRef::Global(_) => self.globals += 1,
                TypeRef::Table(_) | TypeRef::Memory(_) | TypeRef::Tag(_) => {}
            }
        }
        utils::parse_import_section(self, imports, section)?;
        self.add_import(imports);
        Ok(())
    }

    fn parse_global_section(
        &mut self,
        globals: &mut GlobalSection,
        section: wasmparser::GlobalSectionReader<'_>,
    ) -> Result<(), Error<Infallible>> {
        utils::parse_global_section(self, globals, section.clone())?;
        self.globals += section.count();
        self.add_global(globals);
        Ok(())
    }

    fn parse_function_body(
        &mut self,
        code: &mut CodeSection,
        func: wasmparser::FunctionBody<'_>,
    ) -> Result<(), Error<Infallible>> {
        let mut body = self.new_function_with_parsed_locals(&func)?;
        let mut reader = func.get_operators_reader()?;
        self.check(&mut body);
        while !reader.eof() {
            let operator = reader.read()?;
            let header = matches!(operator, Operator::Loop { .. });
            body.instruction(&self.instruction(operator)?);
            if header {
                self.check(&mut body);
            }
        }
        code.function(&body);
        Ok(())
    }
}
