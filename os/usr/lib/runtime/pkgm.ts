import {
  create,
  type CatalogEntry,
  type Distro,
  type Effect,
  type Lock,
  type Message,
  type Metadata,
  type Release,
  type Source,
} from "@packages/pkgm";
import { parse as parseToml } from "smol-toml";
import * as z from "zod/mini";
import { checked, readChecked, type Files } from "~/usr/lib/runtime/core";
import { answer, ask, type Tag } from "~/usr/lib/runtime/package";

export type {
  CatalogEntry,
  Definition,
  Descriptor,
  Distro,
  Lock,
  Release,
  Source,
} from "@packages/pkgm";

export type Installation = Readonly<{
  artifacts: Files;
}>;

export interface ArtifactSource {
  download(item: CatalogEntry): Promise<Response>;
}

const instance = create({});

export function pkgm<Key extends Tag<Effect>>(message: Message, tag: Key) {
  return ask(instance, message, tag);
}

export function isValid(kind: string, value: unknown): boolean {
  return pkgm(
    {
      validate: {
        kind,
        value: JSON.stringify(value),
      },
    },
    "validated",
  ).valid;
}

export function sourceAddress(source: Source, pinned?: string): string | undefined {
  return pkgm(
    {
      sourceAddress: {
        source,
        pinned,
      },
    },
    "sourceAddress",
  ).address;
}

export function acceptRelease(id: string, source: Source, record: string): Release {
  return answer(
    [
      pkgm(
        {
          acceptRelease: {
            id,
            source,
            record,
          },
        },
        "parsed",
      ).item,
    ],
    "release",
  );
}

export function parseMetadata<Kind extends Tag<Metadata>>(kind: Kind, value: unknown) {
  const { item } = pkgm(
    {
      parse: {
        kind,
        value: JSON.stringify(value),
      },
    },
    "parsed",
  );

  return answer([item], kind);
}

const catalogShape = z.strictObject({ packages: z.array(z.unknown()) });

export function parseCatalog(value: unknown): Array<CatalogEntry> {
  return catalogShape.parse(value).packages.map((item) => parseMetadata("catalogEntry", item));
}

export const commitHash = z.string().check(z.refine((value) => isValid("commitHash", value)));

export function packageKey({ id, version }: Pick<CatalogEntry, "id" | "version">): string {
  return pkgm(
    {
      packageKey: {
        id,
        version,
      },
    },
    "packageKey",
  ).key;
}

export function resolveLock(
  kind: Lock["kind"],
  selection: Distro,
  catalog: ReadonlyArray<CatalogEntry>,
): Lock {
  const request = JSON.stringify({
    kind,
    selection,
    catalog,
  });

  return parseMetadata("lock", JSON.parse(pkgm({ resolve: { request } }, "resolved").result));
}

export function verifyLock(bytes: Uint8Array, expected: Lock): Lock {
  const { item } = pkgm(
    {
      verifyLock: {
        expected: JSON.stringify(expected),
        bytes: [...bytes],
      },
    },
    "parsed",
  );

  return answer([item], "lock");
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
