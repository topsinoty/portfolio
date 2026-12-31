import * as z from "zod/mini";

const requested = z.object({ address: z.string() });
const reading = z.object({ download: z.string() });
const waitMilliseconds = 40;
const unreadMilliseconds = 30_000;

interface Download {
  chunks: Array<Uint8Array>;
  size: number;
  done: boolean;
  refusal?: string;
  arrived: PromiseWithResolvers<undefined>;
  abandon: AbortController;
  timer?: ReturnType<typeof setTimeout>;
}

function refused(reason: string) {
  return { err: { rejected: { reason } } };
}

function joined(chunks: ReadonlyArray<Uint8Array>) {
  const whole = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
  let at = 0;

  for (const chunk of chunks) {
    whole.set(chunk, at);
    at += chunk.length;
  }

  return whole;
}

export function network(largest: number, base: URL) {
  const downloads = new Map<string, Download>();
  let issued = 0;

  function end(id: string) {
    const found = downloads.get(id);

    clearTimeout(found?.timer);
    found?.abandon.abort();
    downloads.delete(id);
  }

  function keep(id: string, download: Download) {
    clearTimeout(download.timer);
    download.timer = setTimeout(() => {
      end(id);
    }, unreadMilliseconds);
  }

  async function receive(address: URL, download: Download) {
    const response = await fetch(address, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: download.abandon.signal,
    });

    if (!response.ok || !response.body) {
      throw new Error(String(response.status));
    }

    for await (const chunk of response.body) {
      download.size += chunk.length;

      if (download.size > largest) {
        download.refusal = "EXHAUSTED";

        return;
      }

      download.chunks.push(chunk);
      download.arrived.resolve(undefined);
    }
  }

  async function fill(address: URL, download: Download) {
    try {
      await receive(address, download);
    } catch {
      download.refusal = "MISSING";
    }

    download.done = true;
    download.arrived.resolve(undefined);
  }

  function open(address: string) {
    const parsed = URL.parse(address, base);

    if (!parsed) {
      return refused("INVALID");
    }

    issued += 1;
    const id = `download-${String(issued)}`;
    const download: Download = {
      chunks: [],
      size: 0,
      done: false,
      arrived: Promise.withResolvers<undefined>(),
      abandon: new AbortController(),
    };

    downloads.set(id, download);
    keep(id, download);
    void fill(parsed, download);

    return { ok: { download: id } };
  }

  async function read(id: string) {
    const download = downloads.get(id);

    if (!download) {
      return refused("MISSING");
    }

    const waited = Promise.withResolvers<undefined>();
    const timer = setTimeout(waited.resolve, waitMilliseconds);

    await Promise.race([download.arrived.promise, waited.promise]);
    clearTimeout(timer);

    if (download.refusal) {
      end(id);

      return refused(download.refusal);
    }

    const { chunks, done } = download;

    if (done) {
      end(id);
    } else {
      download.chunks = [];
      download.arrived = Promise.withResolvers<undefined>();
      keep(id, download);
    }

    return { ok: { data: joined(chunks).toBase64(), done } };
  }

  async function serve(operation: string, input: unknown) {
    switch (operation) {
      case "Open": {
        return open(requested.parse(input).address);
      }
      case "Read": {
        return read(reading.parse(input).download);
      }
      default: {
        throw new Error(`Network does not offer ${operation}`);
      }
    }
  }

  return async (operation: string, payload: Uint8Array) => {
    const answer = await serve(operation, JSON.parse(new TextDecoder().decode(payload)));

    return new TextEncoder().encode(JSON.stringify(answer));
  };
}
