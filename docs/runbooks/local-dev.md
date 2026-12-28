---
type: task
---

# Run it locally

Build the release and serve it on this machine, for example to check a change in a browser.

## Prerequisites

- [mise](https://mise.jdx.dev) is installed.
- The dependencies are installed (see `README.md`):

  ```sh
  mise install
  mise exec node@26.15.1 pnpm@12.28.0 python@3.12 -- pnpm install --frozen-lockfile
  ```

## Build and serve

```sh
mise exec node@26.15.1 pnpm@12.28.0 python@3.12 -- pnpm dev
```

The command builds into `dist/` and serves it as static files at `http://127.0.0.1:4390/`.

## Open the system

Open that address in a window at least 760 px wide and choose **Enter system**.

## Check it works

The CV loads, Enter system opens the desktop, and New terminal opens a window. After a reload the same windows are
in the same places.

## Troubleshooting

- To start clean, stop the server, run `git clean -fdX` and install again. It deletes every ignored file, including
  `.env` files.

## See also

- [Written and generated files](../write-by-hand.md)
- [Testing](../testing.md)
