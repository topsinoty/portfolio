$version: "2"

namespace os.types

structure FileEntry {
    @required
    name: Id

    @required
    directory: Boolean
}

list Entries {
    member: FileEntry
}

/// A window and the name of the application it shows. The process is the one that serves it now. It is never saved.
structure Window {
    @required
    key: Id

    @required
    application: Id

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

    process: ProcessId
}

list Windows {
    member: Window
}

/// A line of text the user can edit, with the label that names it.
structure Field {
    @required
    label: String

    @required
    text: String
}

/// What an application shows in its window. Without a field it takes no input.
structure Surface {
    @required
    title: String

    @required
    text: String

    field: Field
}

/// A window with what it holds, or nothing before its application has drawn.
structure View {
    @required
    window: Window

    surface: Surface
}

list Views {
    member: View
}

structure Snapshot {
    @required
    revision: String

    @required
    windows: Windows

    focused: Id
}

@range(min: 0)
long ByteCount
