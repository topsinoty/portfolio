# boot

The bootloader of [topsinoty.com](https://github.com/topsinoty/portfolio). The host runs it first, with the epoch, the
profile, the seeds and the init as arguments. It reads each seed through `os.network#Network` and hands them all to
the kernel in one `os.kernel#Kernel` Initialize (B03).

It serves `os.program#Program` and calls `os.kernel#Kernel` and `os.network#Network`. It owns no contract.

It is an [oscli](https://github.com/topsinoty/oscli) project:

- `manifest.toml` says where its contracts come from (`host` is the system, served from `os/boot/site` in this repository,
  and `kernel`), which it calls and serves, what it needs, and its limits.
- `src/` is the Go code.
- `modules/` is what is generated, not in Git: what oscli makes, and `modules/bindings/`, the Go that `go generate`
  makes from the contracts.

`pnpm build` builds it after `os/boot/site` is made:

```sh
oscli sync
(cd src && go generate)
go test ./...
tinygo build -target=wasm-unknown -gc=precise -no-debug -opt=z -o modules/module.wasm ./src
oscli pack modules/module.wasm
```

To work against a local copy of the kernel's contracts, give oscli your own address for that remote, for example
`oscli remote add -g kernel ../topsi-kernel/site`.
