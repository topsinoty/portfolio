package loader

import (
	"encoding/json"
	"errors"
	"maps"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

const Program = "os.program#Program"

type Launched struct {
	Process string
	Module  string
	Outcome []byte
	call    string
}

func (manifest Manifest) runs() bool {
	return slices.ContainsFunc(manifest.Exports, func(found values.Contract) bool {
		return found.Service == Program
	})
}

func (loader *Loader) named(name string) (string, error) {
	var matching []string

	for _, id := range slices.Sorted(maps.Keys(loader.Staged)) {
		manifest := loader.Staged[id].Manifest

		if manifest.Name == name && manifest.runs() {
			matching = append(matching, id)
		}
	}

	return only(matching)
}

func (loader *Loader) invocation(payload []byte, kernel Kernel) (Instance, error) {
	var given struct {
		Program string `json:"program"`
	}

	if json.Unmarshal(payload, &given) != nil {
		return Instance{}, values.Invalid
	}

	module, err := loader.named(given.Program)

	if err != nil {
		return Instance{}, err
	}

	return loader.build(module, map[string]bool{}, kernel)
}

func (loader *Loader) Run(asked values.Asked, kernel Kernel) error {
	program, err := loader.invocation(asked.Payload, kernel)

	if err != nil {
		return err
	}

	if err := kernel.Forward(asked.Call, program.Process); err != nil {
		return errors.Join(kernel.Kill(program.Process), err)
	}

	loader.Invocations[program.Process] = program.Module

	return nil
}

func (loader *Loader) Launch(payload []byte, kernel Kernel) (string, error) {
	program, err := loader.invocation(payload, kernel)

	if err != nil {
		return "", err
	}

	call, err := kernel.Invoke(
		program.Process,
		values.Request{
			Service:   Program,
			Operation: "Run",
			Payload:   payload,
		},
	)

	if err != nil {
		return "", errors.Join(kernel.Kill(program.Process), err)
	}

	loader.Invocations[program.Process] = program.Module
	loader.Launches = append(loader.Launches, Launched{
		Process: program.Process,
		Module:  program.Module,
		call:    call,
	})

	return program.Process, nil
}

func (loader *Loader) Cancel(process string, kernel Kernel) (string, error) {
	at := slices.IndexFunc(loader.Launches, func(found Launched) bool { return found.Process == process })

	if at < 0 {
		return "", values.Missing
	}

	if _, over := ended(process, kernel); over {
		return "", values.Missing
	}

	return loader.Launches[at].Module, kernel.Kill(process)
}

func (loader *Loader) Finished(kernel Kernel) ([]Launched, error) {
	var (
		finished, running []Launched
		refused           error
	)

	for _, found := range loader.Launches {
		outcome, taken, err := kernel.Take(found.call)

		refused = errors.Join(refused, err)

		if !taken {
			running = append(running, found)

			continue
		}

		found.Outcome = outcome
		finished = append(finished, found)

		refused = errors.Join(refused, stop(found.Process, kernel))
	}

	loader.Launches = running

	return finished, refused
}

func (loader *Loader) Faulted(kernel Kernel) []string {
	var faulted []string

	for _, process := range slices.Sorted(maps.Keys(loader.Invocations)) {
		found, over := ended(process, kernel)

		if !over {
			continue
		}

		if found.End == values.Faulted {
			faulted = append(faulted, loader.Invocations[process])
		}

		delete(loader.Invocations, process)
	}

	return faulted
}
