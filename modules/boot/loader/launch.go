package loader

import (
	"encoding/json"
	"errors"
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

func (loader *Loader) Run(asked values.Asked) error {
	program, err := loader.invocation(asked.Payload)

	if err != nil {
		return err
	}

	if err := loader.kernel.Forward(asked.Call, program.Process); err != nil {
		return errors.Join(loader.kernel.Kill(program.Process), err)
	}

	loader.Invocations[program.Process] = program.Module

	return nil
}

func (loader *Loader) invocation(payload []byte) (Instance, error) {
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

	return loader.build(module, map[string]bool{})
}

func (staging *Staging) named(name string) (string, error) {
	var matching []string

	for id, stage := range ordered(staging.Staged) {
		if stage.Manifest.Name == name && stage.Manifest.runs() {
			matching = append(matching, id)
		}
	}

	return only(matching)
}

func (manifest Manifest) runs() bool {
	return slices.ContainsFunc(manifest.Exports, func(found values.Contract) bool {
		return found.Service == Program
	})
}

func (loader *Loader) Launch(payload []byte) (string, error) {
	program, err := loader.invocation(payload)

	if err != nil {
		return "", err
	}

	call, err := loader.kernel.Invoke(
		program.Process,
		values.Request{
			Service:   Program,
			Operation: "Run",
			Payload:   payload,
		},
	)

	if err != nil {
		return "", errors.Join(loader.kernel.Kill(program.Process), err)
	}

	loader.Invocations[program.Process] = program.Module
	loader.Launches = append(loader.Launches, Launched{
		Process: program.Process,
		Module:  program.Module,
		call:    call,
	})

	return program.Process, nil
}

func (loader *Loader) Cancel(process string) (string, error) {
	at := slices.IndexFunc(loader.Launches, func(found Launched) bool { return found.Process == process })

	if at < 0 {
		return "", values.Missing
	}

	if _, over := loader.ended(process); over {
		return "", values.Missing
	}

	return loader.Launches[at].Module, loader.kernel.Kill(process)
}

func (loader *Loader) Finished() ([]Launched, error) {
	var (
		finished, running []Launched
		refused           error
	)

	for _, found := range loader.Launches {
		outcome, taken, err := loader.kernel.Take(found.call)

		refused = errors.Join(refused, err)

		if !taken {
			running = append(running, found)

			continue
		}

		found.Outcome = outcome
		finished = append(finished, found)

		refused = errors.Join(refused, loader.stop(found.Process))
	}

	loader.Launches = running

	return finished, refused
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
