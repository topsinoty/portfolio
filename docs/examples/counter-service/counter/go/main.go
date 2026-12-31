package main

import (
	"github.com/topsinoty/topsi-lib/go/wire"
	"go.bytecodealliance.org/cm"

	"counter/bindings/example/counter/counter"
)

type result = cm.Result[int32, int32, counter.Error]

var count int32

func init() {
	counter.Exports.Get = wire.Serve0(get)
	counter.Exports.Set = wire.Serve1(set)
	counter.Exports.Add = wire.Serve1(add)
}

func get() result {
	return cm.OK[result](count)
}

func set(value int32) result {
	count = value

	return cm.OK[result](count)
}

func add(amount int32) result {
	count += amount

	return cm.OK[result](count)
}

func main() {}
