import { instantiate } from "@bytecodealliance/jco-transpile/vendor/js-component-bindgen-component-instantiation.js";
import { WASIShim } from "@bytecodealliance/preview2-shim/instantiation";
import { decode } from "~/lib/runtime/core";
import { fileOf } from "~/lib/runtime/packages";

export const transpilerFiles = [
  "js-component-bindgen-component.core.wasm",
  "js-component-bindgen-component.core2.wasm",
  "js-component-bindgen-component.core3.wasm",
  "js-component-bindgen-component.core4.wasm",
];

export const transpilerFolder = "/share/jco";

export type Transpiler = ReturnType<typeof transpiler>;

const name = "component";

export function transpiler(files: ReadonlyMap<string, Uint8Array<ArrayBuffer>>) {
  const imports = new WASIShim().getImportObject();

  function core(path: string) {
    const bytes = files.get(path);

    if (!bytes) {
      throw new Error(`MISSING_FILE: ${path}`);
    }

    return new WebAssembly.Module(bytes);
  }

  return instantiate(core, imports);
}

export function componentModule(tools: Transpiler, component: Uint8Array): string {
  const { files, inputFiles, imports, exports } = tools.generate(component, {
    name,
    instantiation: { tag: "sync" },
    noTypescript: true,
    noNodejsCompat: true,
  });

  if (imports.length > 0) {
    throw new Error(`UNSUPPORTED_IMPORTS: ${imports.join(", ")}`);
  }

  const copied = inputFiles.map(([path, { offset, length }]): [string, Uint8Array] => [
    path,
    component.slice(offset, offset + length),
  ]);

  const all = new Map([...files, ...copied]);

  const cores = Object.fromEntries(
    all
      .entries()
      .filter(([path]) => path.endsWith(".wasm"))
      .map(([path, bytes]) => [path, bytes.toBase64()]),
  );

  const names = exports.map(([item]) => item).filter((item) => !item.includes(":"));

  return [
    decode(fileOf(all, `${name}.js`)),
    `const cores = ${JSON.stringify(cores)};`,
    "const root = instantiate((path) => new WebAssembly.Module(Uint8Array.fromBase64(cores[path])), {});",
    `export const { ${names.join(", ")} } = root;`,
    "",
  ].join("\n");
}
