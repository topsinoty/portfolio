import { contentType, messageOf, readResponse } from "~/lib/runtime/core";

async function download(address: string) {
  try {
    return {
      status: 200,
      body: await readResponse(await fetch(address)),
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
