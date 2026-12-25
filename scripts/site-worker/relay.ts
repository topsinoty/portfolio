import { contentType, messageOf, readResponse } from "~/lib/runtime/core";

export type Download = (address: string) => Promise<Response>;

async function download(address: string, get: Download) {
  try {
    return { status: 200, body: await readResponse(await get(address)) };
  } catch (error) {
    return { status: 502, body: messageOf(error) };
  }
}

export async function relay(request: URL, get: Download) {
  const { status, body } = await download(request.searchParams.get("url") ?? "", get);

  return {
    status,
    body,
    type: typeof body === "string" ? contentType("txt") : "application/octet-stream",
  };
}
