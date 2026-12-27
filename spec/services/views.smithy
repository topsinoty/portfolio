$version: "2"
namespace os.types

structure FileEntry {
    @required
    name: Id
    @required
    directory: Boolean
}
list Entries { member: FileEntry }

structure Window {
    @required
    key: Id
    @required
    role: Contract
    @required
    x: Integer
    @required
    y: Integer
    @required
    width: Amount
    @required
    height: Amount
    @required
    minimized: Boolean
}
list Windows { member: Window }
structure Terminal {
    @required
    windowKey: Id
    @required
    cwd: Id
    @required
    transcript: String
    @required
    input: String
}
list Terminals { member: Terminal }
structure Snapshot {
    @required
    revision: Id
    @required
    filesRevision: Id
    @required
    windows: Windows
    @required
    terminals: Terminals
    focused: Id
}

list Arguments { member: String }
@range(min: 0)
long ByteCount
