package adapters

import (
	"go.bytecodealliance.org/cm"

	"github.com/topsinoty/topsi-lib/go/types"
	"github.com/topsinoty/topsi-lib/go/wire"
	"topsinoty.com/modules/boot/modules/bindings/program"
	"topsinoty.com/modules/boot/src/core"
)

type outcome = cm.Result[program.RunOutputShape, program.RunOutput, types.Error]

func Export(boot core.Bootloader) {
	program.Exports.Run = wire.Serve1(func(arguments program.Arguments) outcome {
		code, text := boot.Run(arguments.Slice())

		return cm.OK[outcome](program.RunOutput{Code: code, Text: text})
	})
}
