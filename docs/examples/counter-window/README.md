# counter-window

A window that shows a count. Enter a whole number and it is added; anything else shows why it was not. The count is
the same after a reload, because `show` reads it back with `display.recall`.

```sh
oscli new                         # name: counter; leave the contracts empty; no contract of its own
cd counter
oscli serve application           # the OS calls show when the window opens, input as text is typed
oscli call display Draw Recall    # what it calls, and the operations it asks permission for
```

Copy `ts/` or `go/` into the folder, build it as [Write an app](../../runbooks/write-an-app.md#build-it) shows,
and pack it:

```sh
oscli pack app.wasm
```

In the OS: `pkgm install <link to artifact.wasm>`, `pkgm allow counter`, then `counter`.
