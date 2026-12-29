package boot

import (
	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
)

type output = map[string]any

func keyed(key string) func(string, values.Failure) (any, values.Failure) {
	return func(value string, failure values.Failure) (any, values.Failure) {
		return output{key: value}, failure
	}
}

func (boot *Controller) answer(operation string, given arguments, system System) (any, values.Failure) {
	required := map[string][]string{
		"Require":    {"Role", "Role.Service", "Role.Version", "Role.Pin"},
		"GetRelease": {"Contract", "Contract.Service", "Contract.Version", "Contract.Pin"},
		"Locate":     {"Instance"},
		"Deactivate": {"Instance"},
		"Cancel":     {"Process"},
		"Activate":   {"Module"},
		"Unload":     {"Module"},
		"Inspect":    {"Artifact"},
		"Load":       {"Artifact"},
	}

	if input.Validate.StructPartial(given, required[operation]...) != nil {
		return output{}, values.Rejected(values.Invalid)
	}

	switch operation {
	case "Require":
		return keyed("instance")(boot.loader.Require(*given.Role, system))
	case "ListReleases":
		return output{"contracts": boot.loader.Releases()}, values.Failure{}
	case "GetRelease":
		bundle, failure := boot.loader.Bundle(*given.Contract)

		return output{"bundle": bundle}, failure
	case "Locate":
		return keyed("process")(boot.loader.Locate(given.Instance))
	case "Deactivate":
		return output{}, boot.loader.Deactivate(given.Instance, system)
	case "Cancel":
		module, failure := boot.loader.Cancel(given.Process, system)

		if !failure.Failed {
			boot.faults = append(boot.faults, module+" was stopped before it ended")
		}

		return output{}, failure
	case "Activate":
		return keyed("instance")(boot.loader.Activate(given.Module, system))
	case "Unload":
		return output{}, boot.loader.Unload(given.Module)
	case "Inspect":
		module, manifest, _, failure := boot.loader.Inspect(*given.Artifact)

		return output{"module": module, "manifest": manifest}, failure
	case "Load":
		return keyed("module")(boot.loader.Load(*given.Artifact))
	}

	return output{}, values.Rejected(values.Denied)
}
