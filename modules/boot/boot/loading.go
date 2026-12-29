package boot

import (
	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/values"
)

type wireContract struct {
	Service string `json:"service"`
	Version string `json:"version"`
	Pin     string `json:"pin"`
}

type wireImport struct {
	Alias    string       `json:"alias"`
	Contract wireContract `json:"contract"`
	Optional bool         `json:"optional"`
}

type wireNeed struct {
	Target string `json:"target"`
	Action string `json:"action"`
}

type wireLimits struct {
	MemoryBytes      uint64 `json:"memoryBytes"`
	Threads          int    `json:"threads"`
	OutstandingCalls int    `json:"outstandingCalls"`
}

type wireManifest struct {
	Name     string         `json:"name"`
	Version  string         `json:"version"`
	Profile  string         `json:"profile"`
	ImagePin string         `json:"imagePin"`
	Imports  []wireImport   `json:"imports"`
	Exports  []wireContract `json:"exports"`
	Needs    []wireNeed     `json:"needs"`
	Limits   wireLimits     `json:"limits"`
}

func wired(contract values.Contract) wireContract {
	return wireContract{
		Service: contract.Service,
		Version: contract.Version,
		Pin:     contract.Pin,
	}
}

func described(manifest loader.Manifest) wireManifest {
	limits := manifest.Limits

	found := wireManifest{
		Name:     manifest.Name,
		Version:  manifest.Version,
		Profile:  manifest.Profile,
		ImagePin: manifest.ImagePin,
		Imports:  []wireImport{},
		Exports:  []wireContract{},
		Needs:    []wireNeed{},
		Limits: wireLimits{
			MemoryBytes:      limits.MemoryBytes,
			Threads:          limits.Threads,
			OutstandingCalls: limits.OutstandingCalls,
		},
	}

	for _, imported := range manifest.Imports {
		found.Imports = append(found.Imports, wireImport{
			Alias:    imported.Alias,
			Contract: wired(imported.Contract),
			Optional: imported.Optional,
		})
	}

	for _, exported := range manifest.Exports {
		found.Exports = append(found.Exports, wired(exported))
	}

	for _, need := range manifest.Needs {
		found.Needs = append(found.Needs, wireNeed{Target: need.Target, Action: need.Action})
	}

	return found
}

type output = map[string]any

func keyed(key string) func(string, values.Failure) (any, values.Failure) {
	return func(value string, failure values.Failure) (any, values.Failure) {
		return output{key: value}, failure
	}
}

func named(text string, act func(string) (any, values.Failure)) (any, values.Failure) {
	checked, failure := field(text)

	if failure.Failed {
		return output{}, failure
	}

	return act(checked)
}

func done(failure values.Failure) (any, values.Failure) {
	return output{}, failure
}

func (boot *Controller) answer(operation string, given arguments, system System) (any, values.Failure) {
	switch operation {
	case "Require":
		role, failure := reference(given.Role)

		if failure.Failed {
			return output{}, failure
		}

		return keyed("instance")(boot.loader.Require(role, system))
	case "ListReleases":
		trusted := []wireContract{}

		for _, contract := range boot.loader.Releases() {
			trusted = append(trusted, wired(contract))
		}

		return output{"contracts": trusted}, values.Failure{}
	case "GetRelease":
		contract, failure := reference(given.Contract)

		if failure.Failed {
			return output{}, failure
		}

		bundle, failure := boot.loader.Bundle(contract)

		return output{"bundle": bundle}, failure
	case "Locate":
		return named(given.Instance, func(instance string) (any, values.Failure) {
			return keyed("process")(boot.loader.Locate(instance))
		})
	case "Deactivate":
		return named(given.Instance, func(instance string) (any, values.Failure) {
			return done(boot.loader.Deactivate(instance, system))
		})
	case "Cancel":
		return named(given.Process, func(process string) (any, values.Failure) {
			module, failure := boot.loader.Cancel(process, system)

			if !failure.Failed {
				boot.faults = append(boot.faults, module+" was stopped before it ended")
			}

			return done(failure)
		})
	case "Activate":
		return named(given.Module, func(module string) (any, values.Failure) {
			return keyed("instance")(boot.loader.Activate(module, system))
		})
	case "Unload":
		return named(given.Module, func(module string) (any, values.Failure) {
			return done(boot.loader.Unload(module))
		})
	case "Inspect":
		artifact, failure := blob(given.Artifact)

		if failure.Failed {
			return output{}, failure
		}

		module, manifest, _, failure := boot.loader.Inspect(artifact)

		return output{"module": module, "manifest": described(manifest)}, failure
	case "Load":
		artifact, failure := blob(given.Artifact)

		if failure.Failed {
			return output{}, failure
		}

		return keyed("module")(boot.loader.Load(artifact))
	}

	return output{}, values.Rejected(values.Denied)
}
