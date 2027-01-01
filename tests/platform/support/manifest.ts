import { parse } from "smol-toml";

const header = 8;
const custom = 0;

function leb(artifact: Buffer, from: number) {
  let value = 0;
  let at = from;

  do {
    value += (artifact.readUInt8(at) % 0x80) * 2 ** (7 * (at - from));
    at += 1;
  } while (artifact.readUInt8(at - 1) >= 0x80);

  return { value, at };
}

export function manifest(artifact: Buffer) {
  for (let at = header; at < artifact.length;) {
    const size = leb(artifact, at + 1);
    const name = leb(artifact, size.at);
    const end = size.at + size.value;

    if (
      artifact.readUInt8(at) === custom &&
      artifact.toString("utf8", name.at, name.at + name.value) === "os-manifest"
    ) {
      return parse(artifact.toString("utf8", name.at + name.value, end));
    }

    at = end;
  }

  throw new Error("The artifact holds no os-manifest section");
}
