package core

import (
	"flag"
	"io"

	"github.com/topsinoty/topsi-lib/go/input"
)

const usage = "usage: boot --epoch <id> --profile <address> [--seed <address>]... --init <module> -- [argument]..."

type command struct {
	Epoch     string `validate:"required"`
	Profile   string `validate:"required"`
	Init      string `validate:"required"`
	Seeds     []string
	Arguments []string
}

func parse(arguments []string) (command, error) {
	var given command

	flags := flag.NewFlagSet("boot", flag.ContinueOnError)
	flags.SetOutput(io.Discard)
	flags.StringVar(&given.Epoch, "epoch", "", "")
	flags.StringVar(&given.Profile, "profile", "", "")
	flags.StringVar(&given.Init, "init", "", "")

	flags.Func("seed", "", func(address string) error {
		given.Seeds = append(given.Seeds, address)

		return nil
	})

	if err := flags.Parse(arguments); err != nil {
		return given, err
	}

	given.Arguments = flags.Args()

	return given, input.Validate.Struct(given)
}
