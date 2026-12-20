import { encode, isFilePath, messageOf, type Files } from "../../core/src/index.ts";
import { readSite } from "./content.ts";
import { attempt, BuildFailure } from "./diagnostics.ts";
import type { BuildOptions, BuildResult } from "./types.ts";
import { Input, templateRoot } from "./input.ts";
import { context, pages, sitemap } from "./pages.ts";
import { createRenderer, outputLimit } from "./templates.ts";

class Output {
  #size = 0;
  readonly files = new Map<string, Uint8Array>();
  add(path: string, bytes: Uint8Array): void {
    if (!isFilePath(path) || this.files.has(path)) {
      throw new BuildFailure("E_PATH", path, "Conflicting output path");
    }

    this.#size += bytes.byteLength;

    if (this.#size > outputLimit) {
      throw new BuildFailure("E_LIMIT", path, "Output exceeds 20 MB");
    }

    this.files.set(path, new Uint8Array(bytes));
  }
}

function generate(input: Input, options: BuildOptions): Map<string, Uint8Array> {
  const output = new Output();
  const model = readSite(input, options);
  const render = createRenderer(input.templates(), options.base);
  const documents = pages(model);

  for (const document of documents) {
    const path = templateRoot + document.template;
    const data = context(input, options, model, document);
    const html = attempt("E_TEMPLATE", path, () => render("layout.liquid", data));

    if (options.base === "/" && html.includes("TODO")) {
      throw new BuildFailure("E_TODO", path, `Unfinished page: ${document.route}`);
    }

    output.add(
      `${document.route}index.html`,
      encode(
        html
          .split("\n")
          .map((line) => line.trimEnd())
          .join("\n"),
      ),
    );
  }

  output.add("/sitemap.xml", encode(sitemap(documents, options)));
  const assets = input.under("/srv/site/assets/", "");

  for (const path of assets) {
    output.add(path.slice("/srv/site".length), input.bytes(path));
  }

  return output.files;
}

export function build(snapshot: Files, options: BuildOptions): Promise<BuildResult> {
  try {
    const input = new Input(snapshot, options);
    const files = generate(input, options);

    return Promise.resolve({
      files,
      ok: true,
      diagnostics: [],
    });
  } catch (error) {
    const failure =
      error instanceof BuildFailure ? error : new BuildFailure("E_PARSE", "/", messageOf(error));

    return Promise.resolve({
      ok: false,
      diagnostics: [failure.diagnostic],
    });
  }
}
