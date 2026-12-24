import * as z from "zod/mini";
import { implemented } from "~/lib/runtime/distro";

const download = z.object({ url: z.string() });

export async function fetchBytes(url: string) {
  const response = await fetch(url, { cache: "no-cache" });

  if (!response.ok) {
    throw new Error(`${url} returned ${String(response.status)}`);
  }

  return new Uint8Array(await response.arrayBuffer());
}

export const network = {
  async "packages@1.download"(parameters: unknown) {
    const { url } = download.parse(parameters);
    const response = await fetch(`/_relay?url=${encodeURIComponent(url)}`);

    return {
      status: response.status,
      body: new Uint8Array(await response.arrayBuffer()),
    };
  },
};

export const networkServices = implemented(network, "network");
