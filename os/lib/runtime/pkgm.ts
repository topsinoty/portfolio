import { pkgm as native } from "@packages/pkgm";
import { parse as parseToml } from "smol-toml";
import * as z from "zod/mini";
import { checked, readChecked, type Files } from "~/lib/runtime/core";
import { findTagged } from "~/lib/runtime/package";

export type CatalogEntry = native.CatalogEntry;
export type Definition = native.Definition;
export type Descriptor = native.Descriptor;
export type Packages = native.Packages;
export type Lock = native.Lock;
export type Release = native.Release;
export type Source = native.Source["val"];

export type Installation = Readonly<{
  artifacts: Files;
}>;

export interface ArtifactSource {
  download(item: CatalogEntry): Promise<Response>;
}

const instance = native.Instance.create();

export function pkgm<Tag extends native.Effect["tag"]>(
  message: native.Message,
  tag: Tag,
): Extract<native.Effect, { tag: Tag }>["val"];

export function pkgm(message: native.Message, tag: native.Effect["tag"]) {
  const effects = instance.step(message);
  const failed = effects.find((effect) => effect.tag === "failed");

  if (failed) {
    throw new Error(failed.val);
  }

  return findTagged(effects, tag).val;
}

function tagged(source: Source): native.Source {
  return typeof source === "string"
    ? {
        tag: "url",
        val: source,
      }
    : {
        tag: "spec",
        val: source,
      };
}

export function sourceAddress(source: Source, pinned?: string): string | undefined {
  return pkgm(
    {
      tag: "source-address",
      val: {
        source: tagged(source),
        ...(pinned !== undefined && { pinned }),
      },
    },
    "source-address",
  );
}

function metadata<Kind extends native.MetadataKind>(
  item: native.Metadata,
  kind: Kind,
): Extract<native.Metadata, { tag: Kind }>["val"];

function metadata(item: native.Metadata, kind: native.MetadataKind) {
  return findTagged([item], kind).val;
}

export function acceptRelease(id: string, source: Source, record: string): Release {
  const item = pkgm(
    {
      tag: "accept-release",
      val: {
        id,
        record,
        source: tagged(source),
      },
    },
    "parsed",
  );

  return metadata(item, "release");
}

export function parseMetadata<Kind extends native.MetadataKind>(kind: Kind, value: unknown) {
  const item = pkgm(
    {
      tag: "parse",
      val: {
        kind,
        value: JSON.stringify(value),
      },
    },
    "parsed",
  );

  return metadata(item, kind);
}

const metaShape = z.strictObject({ packages: z.array(z.unknown()) });

export function parseMeta(value: unknown): Array<CatalogEntry> {
  return metaShape.parse(value).packages.map((item) => parseMetadata("catalog-entry", item));
}

export function packageKey({ id, version }: Pick<CatalogEntry, "id" | "version">): string {
  return pkgm(
    {
      tag: "package-key",
      val: {
        id,
        version,
      },
    },
    "package-key",
  );
}

export function resolveLock(
  kind: Lock["kind"],
  packages: Packages,
  catalog: ReadonlyArray<CatalogEntry>,
): Lock {
  const sources = (packages.sources ?? []).map(([id, source]): [string, Source] => [
    id,
    source.val,
  ]);

  const request = JSON.stringify({
    kind,
    catalog,
    packages: {
      ...packages,
      sources: Object.fromEntries(sources),
    },
  });

  return parseMetadata(
    "lock",
    JSON.parse(
      pkgm(
        {
          tag: "resolve",
          val: request,
        },
        "resolved",
      ),
    ),
  );
}

export function verifyLock(bytes: Uint8Array, expected: Lock): Lock {
  const item = pkgm(
    {
      tag: "verify-lock",
      val: {
        expected: JSON.stringify(expected),
        bytes,
      },
    },
    "parsed",
  );

  return metadata(item, "lock");
}

export function parseDefinition(contract: string, text: string) {
  return parseMetadata("definition", {
    contract,
    spec: parseToml(text),
  });
}

export async function install(
  input: Lock,
  archive: Files,
  source: ArtifactSource,
): Promise<Installation> {
  const lock = parseMetadata("lock", input);

  const artifacts = await Promise.all(
    lock.packages.map(async (item): Promise<[string, Uint8Array]> => {
      const archived = archive.get(item.sha256);

      const bytes = archived
        ? await checked(archived, item)
        : await readChecked(await source.download(item), item);

      return [item.sha256, bytes];
    }),
  );

  return { artifacts: new Map(artifacts) };
}

export const archiveOnly: ArtifactSource = {
  download() {
    throw new Error("Missing file in the release archive.");
  },
};
