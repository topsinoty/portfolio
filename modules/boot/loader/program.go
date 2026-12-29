package loader

import (
	"errors"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

const Program = "os.program#Program"

func (loader *Loader) Run(call, name string) error {
	program, err := loader.start(name, Program)

	if err != nil {
		return err
	}

	if err := loader.kernel.Forward(call, program.Process); err != nil {
		return errors.Join(loader.kernel.Kill(program.Process), err)
	}

	loader.Invocations[program.Process] = program.Module

	return nil
}

func (loader *Loader) start(name, role string) (Instance, error) {
	module, err := loader.named(name, role)

	if err != nil {
		return Instance{}, err
	}

	return loader.build(module, map[string]bool{})
}

func (staging *Staging) named(name, role string) (string, error) {
	var matching []string

	for id, stage := range ordered(staging.Staged) {
		if stage.Manifest.Name == name && stage.Manifest.fills(role) {
			matching = append(matching, id)
		}
	}

	return only(matching)
}

func (manifest Manifest) fills(role string) bool {
	return slices.ContainsFunc(manifest.Exports, func(found values.Contract) bool {
		return found.Service == role
	})
}

func (loader *Loader) Faulted() []string {
	var faulted []string

	for process, module := range ordered(loader.Invocations) {
		found, over := loader.ended(process)

		if !over {
			continue
		}

		if found.End == values.Faulted {
			faulted = append(faulted, module)
		}

		delete(loader.Invocations, process)
	}

	return faulted
}
