---
type: task
---

# Run it locally

Build the release and serve it on this machine, for example to check a change in a browser.

## Prerequisites

- [mise](https://mise.jdx.dev) is installed.
- The dependencies are installed (see `README.md`):

  ```sh
  mise exec node@26.15.1 pnpm@12.28.0 python@3.12 -- pnpm install --frozen-lockfile
  ```

## Build and serve

```sh
mise exec node@26.15.1 pnpm@12.28.0 python@3.12 -- pnpm dev
```

The command builds into `dist/` and prints the address of the CV.

## Open the system

Open that address in a window at least 760 px wide and choose **Enter system**.

## Check it works

The CV loads, Enter system boots the desktop, and `pkgm list` answers in a terminal.

## Troubleshooting

- To start clean, stop the server and delete `dist/` and `build/`. Both are generated.

## See also

- [Use the system](use-the-system.md)
- [Written and generated files](../write-by-hand.md)
- [Testing](../testing.md)
