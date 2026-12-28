package loader

import "topsinoty.com/modules/boot/kernel"

const Program = "os.program#Program"

func (loader *Loader) Invoke(epoch *kernel.Epoch, platform kernel.Platform) ([]string, kernel.Failure) {
	var faulted []string
	for _, call := range ordered(loader.Invocations) {
		if _, live := epoch.Calls[call]; live {
			continue
		}
		process := loader.Invocations[call]
		delete(loader.Invocations, call)
		found, known := epoch.Processes[process]
		switch {
		case !known:
		case found.End == nil:
			if failure := epoch.Kill(kernel.Loader, process, platform); failure.Failed {
				return faulted, failure
			}
		case found.End.End == kernel.Faulted:
			faulted = append(faulted, found.Module)
		}
	}
	for _, pending := range epoch.Unbound() {
		process, failure := loader.invocation(pending.Template, epoch, platform)
		if failure.Failed {
			if refused := epoch.Refuse(pending.Call, failure, platform); refused.Failed {
				return faulted, refused
			}
			continue
		}
		if failure := epoch.Bind(kernel.Loader, pending.Call, process, platform); failure.Failed {
			if killed := epoch.Kill(kernel.Loader, process, platform); killed.Failed {
				return faulted, killed
			}
			if refused := epoch.Refuse(pending.Call, failure, platform); refused.Failed {
				return faulted, refused
			}
			continue
		}
		loader.Invocations[pending.Call] = process
	}
	return faulted, kernel.Failure{}
}

func (loader *Loader) invocation(template string, epoch *kernel.Epoch, platform kernel.Platform) (string, kernel.Failure) {
	for _, id := range ordered(loader.Instances) {
		if instance := loader.Instances[id]; instance.Process == template {
			built, failure := loader.build(instance.Module, map[string]bool{}, epoch, platform)
			return built.Process, failure
		}
	}
	return "", kernel.Rejected(kernel.Closed)
}
