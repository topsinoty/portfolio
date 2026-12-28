use os_transpile::meter::{MODULE, NAME, meter};
use wasmparser::{Operator, Parser, Payload, TypeRef, Validator};

const CORE: &str = r#"(module
  (import "host" "f" (func $f))
  (import "host" "g" (global i32))
  (global $own (mut i32) (i32.const 0))
  (table 1 funcref)
  (elem (i32.const 0) func $spin)
  (func $spin (export "spin") (loop $again (br $again)))
  (func (export "call") (call $spin) (call $f) (global.set $own (i32.const 1)))
)"#;

/// The calls of each defined function, in order.
fn calls(bytes: &[u8]) -> Vec<Vec<u32>> {
    Parser::new(0)
        .parse_all(bytes)
        .filter_map(|payload| match payload {
            Ok(Payload::CodeSectionEntry(body)) => Some(body),
            _ => None,
        })
        .map(|body| {
            body.get_operators_reader()
                .into_iter()
                .flat_map(|reader| reader.into_iter())
                .filter_map(|operator| match operator {
                    Ok(Operator::Call { function_index }) => Some(function_index),
                    _ => None,
                })
                .collect()
        })
        .collect()
}

fn imports(bytes: &[u8]) -> Vec<(String, String, bool)> {
    Parser::new(0)
        .parse_all(bytes)
        .filter_map(|payload| match payload {
            Ok(Payload::ImportSection(section)) => Some(section),
            _ => None,
        })
        .flat_map(|section| section.into_imports())
        .filter_map(Result::ok)
        .map(|import| {
            let function = matches!(import.ty, TypeRef::Func(_));
            (import.module.into(), import.name.into(), function)
        })
        .collect()
}

#[test]
fn p05_every_function_entry_and_loop_header_checks_the_yield_import() {
    let core = wat::parse_str(CORE).unwrap();
    let metered = meter(&core).unwrap();
    Validator::new().validate_all(&metered).unwrap();
    assert_eq!(
        imports(&metered),
        [
            ("host".into(), "f".into(), true),
            ("host".into(), "g".into(), false),
            (MODULE.into(), NAME.into(), true),
        ]
    );
    assert_eq!(calls(&metered), [vec![1, 1], vec![1, 2, 0]]);
}

#[test]
fn p05_a_module_without_imports_or_globals_gains_them() {
    let core =
        wat::parse_str("(module (func (export \"spin\") (loop $again (br $again))))").unwrap();
    let metered = meter(&core).unwrap();
    Validator::new().validate_all(&metered).unwrap();
    assert_eq!(imports(&metered), [(MODULE.into(), NAME.into(), true)]);
    assert_eq!(calls(&metered), [vec![0, 0]]);
}
