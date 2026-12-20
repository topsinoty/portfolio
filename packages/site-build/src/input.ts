import type { z } from "zod";
import { comparePaths, decode, isFilePath, type Files } from "../../core/src/index.ts";
import { attempt, BuildFailure } from "./diagnostics.ts";
import type { BuildOptions } from "./types.ts";
import { validateContent, type contentSchemas } from "./schema.ts";
import { siteUrl } from "./links.ts";

export const contentRoot = "/srv/site/content/";
export const templateRoot = "/srv/site/templates/";
const schemaRoot = "/srv/site/schema/";

function validateLocations({ base, origin }: BuildOptions): void {
  if (!base.endsWith("/") || !base.startsWith("/") || base.includes("#") || base.includes("?")) {
    throw new BuildFailure("E_PATH", base || "/", "Invalid output base");
  }

  attempt("E_PATH", base, () => siteUrl(base, "/"));

  if (
    !URL.canParse(origin) ||
    new URL(origin).origin !== origin ||
    !["https:", "http:"].includes(new URL(origin).protocol)
  ) {
    throw new BuildFailure("E_PATH", "/", "Expected an HTTP origin");
  }
}

function validateOptions(options: BuildOptions): void {
  validateLocations(options);
  const { sourceDateEpoch, releaseId } = options;

  if (
    !Number.isSafeInteger(sourceDateEpoch) ||
    sourceDateEpoch < 0 ||
    sourceDateEpoch > 8_640_000_000_000
  ) {
    throw new BuildFailure("E_SCHEMA", "/", "Invalid sourceDateEpoch");
  }

  if (!isFilePath(`/${releaseId}`) || releaseId.includes("/")) {
    throw new BuildFailure("E_PATH", "/", "Invalid release ID");
  }
}

export class Input {
  readonly files: Files;
  readonly paths: Array<string>;
  constructor(files: Files, options: BuildOptions) {
    validateOptions(options);

    if (files.size > 2000) {
      throw new BuildFailure("E_LIMIT", "/", "Too many input files");
    }

    this.files = files;
    this.paths = files.keys().toArray().toSorted(comparePaths);
    let size = 0;

    for (const path of this.paths) {
      if (!isFilePath(path)) {
        throw new BuildFailure("E_PATH", path, "Invalid file path");
      }

      const length = this.bytes(path).byteLength;

      size += length;

      if (length > 2_000_000 || size > 32_000_000) {
        throw new BuildFailure("E_LIMIT", path, "Input size limit exceeded");
      }
    }
  }
  bytes(path: string): Uint8Array {
    const bytes = this.files.get(path);

    if (!bytes) {
      throw new BuildFailure("E_MISSING", path, "Required file is missing");
    }

    return bytes;
  }
  text(path: string): string {
    return attempt("E_PARSE", path, () =>
      decode(this.bytes(path)).replaceAll("\r\n", "\n").replaceAll("\r", "\n"),
    );
  }
  json(path: string): unknown {
    return attempt("E_PARSE", path, (): unknown => JSON.parse(this.text(path)));
  }
  validate<T>(
    type: keyof typeof contentSchemas,
    contract: z.ZodType<T>,
    path: string,
    value: unknown = this.json(path),
  ): T {
    const schema = this.json(`${schemaRoot + type}.json`);

    return attempt("E_SCHEMA", path, () => validateContent(contract, schema, value));
  }
  under(root: string, suffix: string): Array<string> {
    return this.paths.filter((path) => path.startsWith(root) && path.endsWith(suffix));
  }
  templates(): ReadonlyMap<string, string> {
    const paths = this.under(templateRoot, ".liquid");

    return new Map(paths.map((path) => [path.slice(templateRoot.length), this.text(path)]));
  }
}
