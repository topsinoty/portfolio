import { canonicalize } from "json-canonicalize";
import { Liquid, Tag, type Context, type Emitter, type Template } from "liquidjs";
import { encode, isFilePath } from "../../foundation/src/index.ts";
import { isExternalLink, markdown, siteUrl } from "./links.ts";

export const outputLimit = 20_000_000;
const operationLimit = 100_000;
const allowedTags = new Set(["for", "case", "if", "unless", "comment"]);

function expectText(value: unknown): string {
  if (typeof value !== "string") {
    throw new TypeError("Expected text");
  }

  return value;
}

function safeJson(value: unknown): string {
  return canonicalize(value)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026");
}

function configure(base: string): Liquid {
  const engine = new Liquid({
    strictFilters: true,
    strictVariables: true,
    ownPropertyOnly: true,
    outputEscape: "escape",
    cache: false,
    memoryLimit: operationLimit,
  });

  for (const name of Object.keys(engine.tags)) {
    if (!allowedTags.has(name)) {
      Reflect.deleteProperty(engine.tags, name);
    }
  }

  for (const name of Object.keys(engine.filters)) {
    engine.unregisterFilter(name);
  }

  engine.registerFilter("url", (value: unknown) => {
    const href = expectText(value);

    return isExternalLink(href) ? href : siteUrl(href, base);
  });

  engine.registerFilter("markdown", {
    raw: true,
    handler: (value: unknown) => markdown(expectText(value), base),
  });

  engine.registerFilter("canonical_json", {
    raw: true,
    handler: safeJson,
  });

  return engine;
}

function boundRendering(engine: Liquid): void {
  let operations = 0;
  let bytes = 0;
  const render = engine.renderer.renderTemplates.bind(engine.renderer);

  engine.renderer.renderTemplates = (templates, context, emitter) => {
    operations += Math.max(1, templates.length);

    if (operations > operationLimit) {
      throw new Error("Template operation limit exceeded");
    }

    const writer: Emitter = emitter ?? {
      buffer: "",
      write(value: unknown) {
        const text = String(value);

        bytes += encode(text).byteLength;

        if (bytes > outputLimit) {
          throw new Error("Output limit exceeded");
        }

        writer.buffer += text;
      },
    };

    return render(templates, context, writer);
  };
}

export function createRenderer(sources: ReadonlyMap<string, string>, base: string) {
  const engine = configure(base);

  boundRendering(engine);
  const cache = new Map<string, Array<Template>>();

  function load(name: string): Array<Template> {
    const previous = cache.get(name);

    if (previous) {
      return previous;
    }

    const source = sources.get(name);

    if (source === undefined || !isFilePath(`/${name}`) || !name.endsWith(".liquid")) {
      throw new Error(`Unknown template: ${name}`);
    }

    const parsed = engine.parse(source, `/srv/site/templates/${name}`);

    cache.set(name, parsed);

    return parsed;
  }

  let depth = 0;

  class Include extends Tag {
    readonly #file = this.tokenizer.readQuoted()?.content;
    override *render(context: Context, emitter: Emitter): Generator<unknown, void, unknown> {
      if (depth >= 10) {
        throw new Error("Include depth limit exceeded");
      }

      this.tokenizer.skipBlank();

      if (!this.tokenizer.end()) {
        throw new Error("Include expects a literal filename");
      }

      const name = expectText(this.#file);

      depth += 1;

      try {
        yield engine.renderer.renderTemplates(load(name), context, emitter);
      } finally {
        depth -= 1;
      }
    }
  }
  engine.registerTag("include", Include);

  return (name: string, variables: object): string => {
    const value: unknown = engine.renderSync(load(name), variables);

    return expectText(value);
  };
}
