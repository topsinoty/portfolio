package boot

import "topsinoty.com/modules/contracts/values"

type output = map[string]any

func (boot *Controller) answer(asked values.Asked, given arguments, system System) (any, values.Failure) {
	switch asked.Operation {
	case "Require":
		instance, failure := boot.loader.Require(given.Role, system)
		return output{"instance": instance}, failure

	case "ListReleases":
		return output{"contracts": boot.loader.Releases()}, values.Failure{}

	case "GetRelease":
		bundle, failure := boot.loader.Bundle(given.Contract)
		return output{"bundle": bundle}, failure

	case "Locate":
		process, failure := boot.loader.Locate(given.Instance)
		return output{"process": process}, failure

	case "Deactivate":
		return output{}, boot.loader.Deactivate(given.Instance, system)

	case "Cancel":
		module, failure := boot.loader.Cancel(given.Process, system)

		if !failure.Failed {
			boot.faults = append(boot.faults, module+" was stopped before it ended")
		}

		return output{}, failure

	case "Activate":
		instance, failure := boot.loader.Activate(given.Module, system)
		return output{"instance": instance}, failure

	case "Unload":
		return output{}, boot.loader.Unload(given.Module)

	case "Inspect":
		module, manifest, _, failure := boot.loader.Inspect(given.Artifact)
		return output{"module": module, "manifest": manifest}, failure

	case "Launch":
		process, failure := boot.loader.Launch(asked.Payload, system)
		return output{"process": process}, failure

	case "Load":
		module, failure := boot.loader.Load(given.Artifact)
		return output{"module": module}, failure
	}

	return output{}, values.Rejected(values.Denied)
}
