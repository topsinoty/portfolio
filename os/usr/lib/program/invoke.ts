import type { ProgramContext } from "~/usr/lib/program";

export async function invoke(
  context: Pick<ProgramContext, "request">,
  name: string,
  method: string,
  parameters?: unknown,
): Promise<unknown> {
  const handle = await context.request(name);

  try {
    return await handle.call(method, parameters);
  } finally {
    handle.close();
  }
}
