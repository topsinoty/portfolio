use wasm_encoder::{
    Component, ComponentExportKind, ComponentExportSection, ComponentImportSection,
    ComponentInstanceSection, ComponentTypeRef, ComponentTypeSection, CustomSection, InstanceType,
};

/// A component importing and exporting empty instances under the given names.
pub fn image(imports: &[String], exports: &[String], padding: usize) -> Vec<u8> {
    let mut component = Component::new();
    let mut types = ComponentTypeSection::new();
    types.instance(&InstanceType::new());
    component.section(&types);
    let mut section = ComponentImportSection::new();
    for name in imports {
        section.import(name, ComponentTypeRef::Instance(0));
    }
    component.section(&section);
    let mut instances = ComponentInstanceSection::new();
    for _ in exports {
        instances.export_items(Vec::<(&str, ComponentExportKind, u32)>::new());
    }
    component.section(&instances);
    let mut section = ComponentExportSection::new();
    for (index, name) in exports.iter().enumerate() {
        section.export(
            name,
            ComponentExportKind::Instance,
            (imports.len() + index) as u32,
            None,
        );
    }
    component.section(&section);
    component.section(&CustomSection {
        name: "padding".into(),
        data: vec![0; padding].into(),
    });
    component.finish()
}
