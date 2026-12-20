import * as patterns from "minimatch";
import assert from "node:assert/strict";
import { test } from "node:test";
import { decode, encode, sha256 } from "../packages/core/src/index.ts";
import { createFs } from "../packages/fs/src/index.ts";
import { createKernel } from "../packages/kernel/src/index.ts";
import { registerCommands } from "../os/usr/lib/commands/index.ts";
import { shellRegistration, type Shell } from "../packages/shell/src/index.ts";

const directory = "/home/visitor";
const content = "One two\nONE\nthree\n";
const original = '# User choices\n[view]\ntitle = "a#b"  # keep\nsize = 2\n';
const jsonFile = `${directory}/data.json`;
const tomlFile = `${directory}/settings.toml`;

function includes(value: string, part: string) {
  assert.ok(value.includes(part), value);
}

async function terminal() {
  const fs = createFs({
    [jsonFile]: encode('{"profile":{"name":"Fixture"},"more":[1]}'),
    [tomlFile]: encode(original),
    [`${directory}/Test`]: encode(content),
    [`${directory}/.hidden`]: encode("private"),
    [`${directory}/sub/child`]: encode("child"),
    "/srv/site/content/profiles/curious.json": encode("{}"),
  });

  const kernel = createKernel({ fs });

  const registry = registerCommands(kernel, {
    execute: ({ name, args }) => ({
      code: 0,
      output: [name, ...args].join(" "),
    }),
  });

  const stream: Array<string> = [];

  const output = {
    write(value: string) {
      stream.push(value);
    },
  };

  const { promise, resolve } = Promise.withResolvers<Shell>();

  kernel.register(
    shellRegistration({
      patterns,
      commands: registry.commands,
      connected(_pid, shell) {
        resolve(shell);
      },
    }),
  );

  const ticket = kernel.spawn("sh", [], {
    stdout: output,
    stderr: output,
  });

  assert.ok(await ticket.ready);
  const shell = await promise;

  async function execute(line: string, code = 0) {
    stream.length = 0;
    const result = await shell.execute(line);

    assert.equal(result, code, stream.join(""));

    return stream.join("");
  }

  return {
    execute,
    fs,
    close: async () => kernel.shutdown(),
  };
}

void test("core commands read shared files, respect dot files, count matches and support paths", async (t) => {
  const { execute, close } = await terminal();

  t.after(close);
  assert.equal(await execute("ls"), "data.json\nsettings.toml\nsub/\nTest\n");
  includes(await execute("tree -a"), ".hidden");
  assert.equal(await execute("pwd"), `${directory}\n`);
  assert.equal(await execute("head -n 2 Test"), "One two\nONE\n");
  assert.equal(await execute("wc -l Test"), "3\n");
  assert.equal(await execute("grep -ic one Test"), "2\n");
  assert.equal(await execute("grep -l three Test"), "Test\n");
  assert.equal(await execute("grep missing Test", 1), "");
  assert.equal(await execute("/bin/cat Test"), content);
  assert.equal(await execute("hash Test"), `${await sha256(encode(content))}\n`);
  assert.equal(await execute("echo 'a  b' --help"), "a  b --help\n");
  includes(await execute("head -n -2 Test", 2), "head");
  includes(await execute("rm sub", 1), "rm");
  await execute("new hello && rm hello");
  includes(await execute("cat hello", 1), "cat");
});

void test("commands inspect the actual kernel and route session requests without retokenizing", async (t) => {
  const { execute, close } = await terminal();

  t.after(close);
  includes(await execute("ps"), "kernel");
  includes(await execute("mount"), "/var/log");
  includes(await execute("top"), "unavailable");
  includes(await execute("man grep"), "-l");
  includes(await execute("which ls"), "/bin/ls.ts");
  includes(await execute("which cd"), "builtin:cd");
  await execute("kill 1", 1);
  await execute("kill xxx", 2);
  assert.equal(await execute("open 'a b'"), `open ${directory}/a b\n`);
  includes(await execute("build --profile 'two words'", 1), "Unknown profile two words.");
  await execute("build --profile", 2);
  await execute("build --all --profile curious", 2);
  await execute("export --zip --patch", 2);
  await execute("pkgm typo", 2);
});

void test("structured edits preserve unrelated bytes, comments and literal values and reject unsafe keys", async (t) => {
  const { execute, fs, close } = await terminal();

  t.after(close);
  assert.equal(await execute("json get data.json profile.name"), "Fixture\n");
  await execute("json set data.json profile.name 'My name'");
  await execute("json set data.json more.0 true");
  assert.equal(await execute("json get data.json more.0"), "true\n");
  assert.equal(await execute("json get data.json profile.name"), "My name\n");
  await execute("json set data.json __proto__.yes 1", 2);
  await execute("toml set settings.toml view.title 'brand new'");
  assert.equal(decode(await fs.read(tomlFile)), original.replace('"a#b"', '"brand new"'));
  await execute("toml set settings.toml view.size 0");
  assert.equal(await execute("toml get settings.toml view.size"), "0\n");
  await execute("toml set settings.toml new.feature true");
  assert.equal(await execute("toml get settings.toml new.feature"), "true\n");
});
