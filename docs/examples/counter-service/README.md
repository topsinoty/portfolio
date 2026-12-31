# counter-service

Two apps and the contract they share. `counter` is a service that holds a count. `count` is a command that calls it:
`count` shows the count, `count add 5` adds to it and `count set 0` sets it, each answering `count: <n>`. `counter.smithy` is the contract, which
the system does not know (C04).

## The service

```sh
oscli new                         # name: counter; leave the contracts empty; no contract of its own
cd counter
cp ../counter.smithy contracts/   # a contract of its own, which it serves
oscli sync
```

Copy `counter/ts/` or `counter/go/` into the folder, build and pack it, then publish its contract where the command
can read it:

```sh
oscli pack app.wasm
oscli publish ../counter-remote
```

## The command

```sh
cd ..
oscli remote add counter counter-remote      # or the URL it is served from
oscli new                                    # name: count; no contract of its own
cd count
oscli serve program
oscli call counter Get Set Add
```

Copy `count/ts/` or `count/go/` into the folder, build and pack it.

## Use them

In the OS, install and allow both, then type `count add 5` in a terminal. Install `counter` first, because `count`
calls it.

The languages make no difference (F03): a command in Go calls a service in TypeScript, or the other way round.
