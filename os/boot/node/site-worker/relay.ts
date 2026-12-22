import { contentType, messageOf, readLimited } from "~/usr/lib/runtime/core";

const limit = 32_000_000;

async function download(address: string) {
  try {
    return {
      status: 200,
      body: await readLimited(await fetch(address, { credentials: "omit" }), limit),
    };
  } catch (error) {
    return {
      status: 502,
      body: messageOf(error),
    };
  }
}

export async function relay(request: URL) {
  const { status, body } = await download(request.searchParams.get("url") ?? "");

  return {
    status,
    body,
    type: typeof body === "string" ? contentType("txt") : "application/octet-stream",
  };
}
