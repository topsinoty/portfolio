package adapters

import "topsinoty.com/modules/kernel/core"

func duringEpoch(kernel *core.Kernel, act func(*core.Epoch) error) error {
	epoch, err := kernel.LiveEpoch()

	if err != nil {
		return err
	}

	return act(epoch)
}

func inEpoch[Found any](kernel *core.Kernel, ask func(*core.Epoch) (Found, error)) (Found, error) {
	var found Found

	err := duringEpoch(kernel, func(epoch *core.Epoch) (err error) {
		found, err = ask(epoch)
		return err
	})

	return found, err
}
