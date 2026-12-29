"""Read which interfaces a WebAssembly component names, make one of a core module, and put a manifest into it."""

import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from topsi.system import Refused

HEADER = {b"\0asm\x0d\0\x01\0": "component", b"\0asm\x01\0\0\0": "module"}
IMPORTS, EXPORTS, TYPE = 10, 11, 3
SHARED = "os:types/types@"


def number(count):
    out = bytearray()
    while count > 0x7F:
        out.append(count & 0x7F | 0x80)
        count >>= 7
    return bytes([*out, count])


def section(name, data):
    content = number(len(name)) + name.encode() + data
    return b"\0" + number(len(content)) + content


class Reader:
    def __init__(self, data, at=0):
        self.data, self.at = data, at

    def number(self):
        value = shift = 0
        while True:
            byte = self.data[self.at]
            self.at += 1
            value |= (byte & 0x7F) << shift
            shift += 7
            if byte < 0x80:
                return value

    def take(self):
        size = self.number()
        self.at += size
        return self.data[self.at - size : self.at]

    def name(self):
        self.number()
        return self.take().decode()

    def sort(self):
        """Step over a kind, which is two numbers for a core one."""
        found = self.number()
        if found == 0:
            self.number()
        return found

    def described(self):
        """Step over what an import or export is."""
        if self.sort() != TYPE or self.number() == 0:
            self.number()


def kind(image):
    if image[:8] not in HEADER:
        raise Refused("That file is not WebAssembly")
    return HEADER[image[:8]]


def interfaces(component):
    """The names a component imports and the names it exports, without the shared types."""
    reader, found = Reader(component, 8), {IMPORTS: set(), EXPORTS: set()}
    while reader.at < len(component):
        part, content = reader.number(), Reader(reader.take())
        for _ in range(content.number() if part in found else 0):
            name = content.name()
            if part == EXPORTS:
                content.sort(), content.number()
            if part == IMPORTS or content.number():
                content.described()
            if not name.startswith(SHARED):
                found[part].add(name)
    return found[IMPORTS], found[EXPORTS]


def componentize(module, wit, world):
    with TemporaryDirectory() as scratch:
        typed, made = Path(scratch, "typed.wasm"), Path(scratch, "made.wasm")
        for command in (["embed", str(wit), "--world", world, str(module), "-o", str(typed)], ["new", str(typed), "-o", str(made)]):
            try:
                done = subprocess.run(["wasm-tools", "component", *command], capture_output=True, text=True, check=False)
            except FileNotFoundError as error:
                raise Refused("A core module needs wasm-tools to become a component: https://github.com/bytecodealliance/wasm-tools") from error
            if done.returncode:
                raise Refused(done.stderr.strip())
        return made.read_bytes()
