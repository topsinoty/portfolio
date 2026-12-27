use std::collections::BTreeSet;

use os_kernel::{Outcome, Reason, reject};
use sha2::{Digest, Sha256};
use wasmparser::{Parser, Payload};

pub const MANIFEST: &str = "os-manifest";
pub const BUNDLE: &str = "os-bundle";
/// The projection's shared types package. Importing it makes no call, so it is not a contract (profile, artifact).
pub const TYPES: &str = "os:types/";

/// An artifact split at its top-level custom sections (profile, artifact).
pub struct Parts {
    pub manifest: Vec<u8>,
    pub bundles: Vec<Vec<u8>>,
    pub image: Vec<u8>,
    pub imports: BTreeSet<String>,
    pub exports: BTreeSet<String>,
}

pub fn pin(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    let hex: String = digest.iter().map(|byte| format!("{byte:02x}")).collect();
    format!("sha256:{hex}")
}

/// Separate manifest and bundles from the image, and read the image's own imports and exports.
pub fn split(artifact: &[u8], max: usize) -> Outcome<Parts> {
    if artifact.len() > max {
        return reject(Reason::Exhausted);
    }
    let mut parts = Parts {
        manifest: Vec::new(),
        bundles: Vec::new(),
        image: Vec::new(),
        imports: BTreeSet::new(),
        exports: BTreeSet::new(),
    };
    let mut manifests = 0;
    let mut depth = 0usize;
    let mut kept = 0usize;
    for payload in Parser::new(0).parse_all(artifact) {
        let Ok(payload) = payload else {
            return reject(Reason::Invalid);
        };
        match &payload {
            Payload::Version {
                encoding: wasmparser::Encoding::Module,
                ..
            } if depth == 0 => return reject(Reason::Unsupported),
            Payload::ModuleSection { .. } | Payload::ComponentSection { .. } => depth += 1,
            Payload::End(_) => depth = depth.saturating_sub(1),
            Payload::ComponentImportSection(reader) if depth == 0 => {
                for import in reader.clone() {
                    let Ok(import) = import else {
                        return reject(Reason::Invalid);
                    };
                    if !import.name.name.starts_with(TYPES) {
                        parts.imports.insert(import.name.name.to_owned());
                    }
                }
            }
            Payload::ComponentExportSection(reader) if depth == 0 => {
                for export in reader.clone() {
                    let Ok(export) = export else {
                        return reject(Reason::Invalid);
                    };
                    parts.exports.insert(export.name.name.to_owned());
                }
            }
            Payload::CustomSection(section)
                if depth == 0 && [MANIFEST, BUNDLE].contains(&section.name()) =>
            {
                let wide = section.range();
                let (Ok(from), Ok(to)) = (usize::try_from(wide.start), usize::try_from(wide.end))
                else {
                    return reject(Reason::Invalid);
                };
                let range = from..to;
                let Some(start) = header_start(artifact, kept, range.clone()) else {
                    return reject(Reason::Invalid);
                };
                parts
                    .image
                    .extend(artifact.get(kept..start).unwrap_or_default());
                kept = range.end;
                if section.name() == MANIFEST {
                    manifests += 1;
                    parts.manifest = section.data().to_vec();
                } else {
                    parts.bundles.push(section.data().to_vec());
                }
            }
            _ => {}
        }
    }
    parts.image.extend(artifact.get(kept..).unwrap_or_default());
    if manifests != 1 {
        return reject(Reason::Invalid);
    }
    Ok(parts)
}

/// The byte where the custom section's id starts: a 0 followed by a size that ends at its contents and covers them exactly.
fn header_start(artifact: &[u8], floor: usize, contents: std::ops::Range<usize>) -> Option<usize> {
    (1..=5)
        .filter_map(|width| contents.start.checked_sub(width + 1))
        .filter(|start| *start >= floor)
        .find(|start| {
            let Some(bytes) = artifact.get(*start..contents.start) else {
                return false;
            };
            let mut reader = wasmparser::BinaryReader::new(bytes, *start as u64);
            reader.read_u8().ok() == Some(0)
                && reader
                    .read_var_u32()
                    .ok()
                    .is_some_and(|size| size as usize == contents.len() && reader.eof())
        })
}

/// An artifact: the image followed by its manifest and one bundle per contract it names.
pub fn pack(image: &[u8], manifest: &[u8], bundles: &[Vec<u8>]) -> Vec<u8> {
    let mut tail = wasm_encoder::Component::new();
    tail.section(&wasm_encoder::CustomSection {
        name: MANIFEST.into(),
        data: manifest.into(),
    });
    for data in bundles {
        tail.section(&wasm_encoder::CustomSection {
            name: BUNDLE.into(),
            data: data.into(),
        });
    }
    let mut bytes = image.to_vec();
    bytes.extend(tail.finish().get(8..).unwrap_or_default());
    bytes
}
