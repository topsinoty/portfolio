import assert from "node:assert/strict";
import { test } from "node:test";
import { decode, encode } from "@packages/core";
import { createFs } from "~/usr/lib/runtime/filesystem";
import {
  createKernel,
  type Handle,
  type ProgramContext,
  type Registration,
  type Provider,
} from "~/usr/lib/runtime/kernel";

function command(
  start: (context: ProgramContext) => void | Promise<void>,
  name = "demo",
): Registration {
  return {
    name,
    package: "demo",
    version: "1.0.0",
    kind: "command",
    create: () => ({
      start,
      stop: () => undefined,
    }),
  };
}

function readyProgram(options: Partial<Registration> = {}) {
  const pending = Promise.withResolvers<ProgramContext>();

  const program = {
    ...command((context) => {
      context.ready();
      pending.resolve(context);
    }),
    ...options,
  };

  return {
    program,
    context: pending.promise,
  };
}

const ignore = () => undefined;

function handle(close: () => void): Handle {
  return {
    close,
    call: () => Promise.resolve("ok"),
    on: () => ignore,
  };
}

function provider(open: Provider["open"]): Provider {
  return {
    open,
    name: "microphone@1",
    access: "ask",
    version: "1.0",
    provider: "os",
    exclusive: true,
    device: "microphone",
  };
}

const allow = {
  focused: () => true,
  activated: () => true,
  confirm: () => Promise.resolve(true),
};

const microphone = "microphone@1";
const publicPath = "/public/file";

void test("the kernel reserves pid 1, captures only public args, emits ordered events and reaps exits", async () => {
  const { program, context } = readyProgram({
    system: true,
    read: ["/"],
    publicArgs: (parameters) => parameters.slice(0, 1),
  });

  const kernel = createKernel({ programs: [program] });
  const events: Array<number> = [];

  const unsubscribe = kernel.subscribe((event) => {
    events.push(event.sequence);
  });

  const session = kernel.spawn("demo", ["public", "private"]);

  assert.equal(session.pid, 2);
  const activeContext = await context;

  assert.deepEqual(activeContext.args, ["public", "private"]);

  assert.deepEqual(
    kernel.ps().map((entry) => entry.state),
    ["running", "running"],
  );

  assert.equal(decode(await activeContext.fs.read("/proc/2/cmdline")), "demo public");
  assert.equal(decode(await activeContext.fs.read("/dev/null")), "");
  assert.equal(kernel.snapshot().sequence, events.at(-1));
  await assert.rejects(kernel.kill(1), { message: "PERMISSION_DENIED" });
  const waiting = kernel.wait(session.pid);

  activeContext.exit(3);
  const outcome = await waiting;

  assert.equal(outcome.code, 3);
  assert.equal(kernel.ps().length, 1);
  await assert.rejects(kernel.wait(session.pid), { message: "NOT_FOUND" });
  await assert.rejects(activeContext.fs.read("/proc/1/status"), { message: "CANCELLED" });

  assert.deepEqual(
    events,
    events.map((_, index) => index + 1),
  );

  unsubscribe();
  await kernel.shutdown();
  assert.equal(kernel.ps().length, 0);
  assert.throws(() => kernel.spawn("demo", []), { message: "UNAVAILABLE" });
});

void test("commands belong to the parent while windows belong to the session", async () => {
  const parent = readyProgram({
    system: true,
    canSpawn: true,
    name: "host",
    kind: "session",
  });

  const child = readyProgram();

  const app = readyProgram({
    name: "app",
    kind: "window",
  });

  const kernel = createKernel({ programs: [parent.program, child.program, app.program] });
  const { pid } = kernel.spawn("host", []);
  const context = await parent.context;
  const process = await context.sys.spawn("demo", []);

  await context.sys.spawn("app", []);
  const commandContext = await child.context;

  assert.equal(commandContext.parentPid, pid);
  const appContext = await app.context;

  assert.equal(appContext.parentPid, 1);
  await assert.rejects(async () => context.sys.spawn("missing", []), { message: "NOT_FOUND" });
  await kernel.kill(pid);
  const result = await kernel.wait(process.pid);

  assert.equal(result.code, 130);

  assert.deepEqual(
    kernel.ps().map((entry) => entry.name),
    ["kernel", "app"],
  );

  await kernel.shutdown();
});

void test("crash, failed start, unresponsive stop and double close each clean up once", async () => {
  let stops = 0;

  const stalled = {
    ...command(() => undefined, "stall"),
    create: () => ({
      start: () => undefined,
      stop() {
        stops += 1;

        return new Promise<never>(() => undefined);
      },
    }),
  };

  const crash = command(() => {
    throw new Error("test");
  }, "crash");

  const kernel = createKernel({
    programs: [stalled, crash],
    readyMs: 5,
    stopMs: 5,
  });

  const idle = kernel.spawn("stall", []);
  const failed = kernel.spawn("crash", []);

  assert.equal(await idle.ready, false);
  const stalledResult = await kernel.wait(idle.pid);

  assert.equal(stalledResult.reason, "timeout");
  const crashResult = await kernel.wait(failed.pid);

  assert.equal(crashResult.reason, "crash");
  const running = kernel.spawn("stall", []);
  const [a, b] = await Promise.all([kernel.kill(running.pid), kernel.kill(running.pid)]);

  assert.deepEqual(a, b);
  assert.equal(stops, 2);
  await kernel.shutdown();
});

void test("only authorized paths can be listed, renamed, read, snapshotted or written", async () => {
  const root = createFs({
    [publicPath]: encode("ok"),
    "/private/file": encode("no"),
  });

  const { program, context } = readyProgram({
    read: ["/public"],
    write: ["/public"],
  });

  const kernel = createKernel({
    fs: root,
    programs: [program],
  });

  kernel.spawn("demo", []);
  const activeContext = await context;

  assert.equal(decode(await activeContext.fs.read(publicPath)), "ok");

  await assert.rejects(activeContext.fs.read("/public/../private/file"), {
    message: "PERMISSION_DENIED",
  });

  await assert.rejects(activeContext.fs.list("/private"));
  await assert.rejects(activeContext.fs.rename(publicPath, "/private/new"));
  const saved = await activeContext.fs.snapshot();

  assert.equal(saved.entries().length, 1);
  await activeContext.fs.write(publicPath, encode("written"));
  assert.equal(decode(await root.read(publicPath)), "written");
  await kernel.shutdown();
});

void test("mounts hide their backing paths and refuse writes and cross-device renames", async () => {
  const root = createFs({
    "/proc/hidden": encode("x"),
    "/var/log/private": encode("bad"),
    "/a": encode("a"),
  });

  const { program, context } = readyProgram({
    system: true,
    read: ["/"],
    write: ["/"],
  });

  const kernel = createKernel({
    fs: root,
    programs: [program],
  });

  kernel.mount("/scratch", createFs({ "/x": encode("file") }));
  kernel.spawn("demo", []);
  const { fs } = await context;

  assert.equal(decode(await fs.read("/scratch/x")), "file");
  const top = await fs.list("/");

  assert.ok(top.some((entry) => entry.name === "home" && entry.type === "directory"));

  assert.deepEqual(await fs.stat("/home"), {
    type: "directory",
    size: 0,
  });

  await assert.rejects(fs.rename("/a", "/scratch/b"), { message: "CONFLICT" });
  await assert.rejects(fs.read("/proc/hidden"));
  await assert.rejects(fs.read("/var/log/private"));
  await assert.rejects(fs.write("/etc/../sys/test", encode("x")), { message: "READ_ONLY" });
  await assert.rejects(fs.remove("/var"));
  kernel.log("booted");
  assert.ok(decode(await fs.read("/var/log/system.log")).includes("booted"));
  await kernel.shutdown();
});

void test("asked devices require declarations, focus, a recent gesture, consent and an idle provider", async () => {
  let isActive = false;
  let prompts = 0;
  let closed = 0;
  const app = readyProgram({ uses: [microphone] });
  const other = readyProgram({ name: "other" });

  const device = provider(() =>
    handle(() => {
      closed += 1;
    }),
  );

  const kernel = createKernel({
    programs: [app.program, other.program],
    providers: [device],
    permission: {
      ...allow,
      activated: () => isActive,
      confirm: () => {
        prompts += 1;

        return Promise.resolve(true);
      },
    },
  });

  const { pid } = kernel.spawn("demo", []);

  kernel.spawn("other", []);
  const context = await app.context;
  const guest = await other.context;

  await assert.rejects(context.request(microphone), { message: "PERMISSION_DENIED" });
  isActive = true;
  await assert.rejects(guest.request(microphone), { message: "PERMISSION_DENIED" });
  await assert.rejects(context.request("microphone@2"), { message: "INCOMPATIBLE" });
  const input = await context.request(microphone, "Test my microphone");

  await assert.rejects(context.request(microphone), { message: "BUSY" });
  assert.equal(prompts, 1);
  assert.deepEqual(kernel.snapshot().devices[0]?.pids, [pid]);
  assert.equal(await input.call("start", {}), "ok");
  const cancel = context.setTimer(() => assert.fail(), 50);

  await kernel.kill(pid);
  cancel();
  input.close();
  await assert.rejects(input.call("start", {}), { message: "CANCELLED" });
  assert.equal(closed, 1);
  assert.deepEqual(kernel.snapshot().devices[0]?.pids, []);
  await kernel.shutdown();
});

void test("unfocused and denied apps cannot cause repeated prompts in one session", async () => {
  let prompts = 0;
  let isFocused = false;
  const { program, context } = readyProgram({ uses: [microphone] });

  const device = provider(() => {
    throw new Error("should not open");
  });

  const kernel = createKernel({
    programs: [program],
    providers: [device],
    permission: {
      ...allow,
      focused: () => isFocused,
      confirm: () => {
        prompts += 1;

        return Promise.resolve(false);
      },
    },
  });

  kernel.spawn("demo", []);
  const activeContext = await context;

  await assert.rejects(activeContext.request(microphone));
  assert.equal(prompts, 0);
  isFocused = true;
  await assert.rejects(activeContext.request(microphone));
  await assert.rejects(activeContext.request(microphone));
  assert.equal(prompts, 1);
  await kernel.shutdown();
});

void test("a grant that resolves after kill is closed immediately", async () => {
  const opening = Promise.withResolvers<Handle>();
  const started = Promise.withResolvers<undefined>();
  let closed = 0;
  const app = readyProgram({ uses: [microphone] });

  const device = provider(() => {
    started.resolve(undefined);

    return opening.promise;
  });

  const kernel = createKernel({
    programs: [app.program],
    providers: [device],
    permission: allow,
  });

  const { pid } = kernel.spawn("demo", []);
  const context = await app.context;
  const pending = context.request(microphone);

  await started.promise;
  await kernel.kill(pid);

  opening.resolve(
    handle(() => {
      closed += 1;
    }),
  );

  await assert.rejects(pending, { message: "CANCELLED" });
  assert.equal(closed, 1);
  await kernel.shutdown();
});
