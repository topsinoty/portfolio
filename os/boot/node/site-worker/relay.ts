import { contentType, messageOf, readLimited } from "~/usr/lib/runtime/core";
import { isValid } from "~/usr/lib/runtime/pkgm";

const limit = 32_000_000;

async function download(address: string) {
  if (!isValid("secureAddress", address)) {
    return {
      status: 400,
      body: "Expected an https address without credentials",
    };
  }

  try {
    const response = await fetch(address, { credentials: "omit" });

    if (!isValid("secureAddress", response.url)) {
      return {
        status: 502,
        body: "Redirected away from https",
      };
    }

    return {
      status: 200,
      body: await readLimited(response, limit),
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
