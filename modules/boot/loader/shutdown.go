package loader

import (
	"errors"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

func (loader *Loader) Close() {
	loader.closed = true
}

func (loader *Loader) StopUnpublished() error {
	refused := loader.unpublished.stopAll()
	_, unreaped := loader.unpublished.reap()

	return errors.Join(refused, unreaped)
}

func (loader *Loader) WithdrawUnused(kept values.Contract) (withdrawn bool, refused error) {
	for _, id := range loader.published.unused() {
		if slices.Contains(loader.published.instances[id].exports, kept) {
			continue
		}

		if err := loader.withdraw(id, values.AbsentProvider); err != nil {
			refused = errors.Join(refused, err)
			continue
		}

		withdrawn = true
	}

	return withdrawn, refused
}

func (loader *Loader) StopAll() error {
	refused := loader.unpublished.stopAll()

	for _, waiting := range loader.replacements.waiting {
		refused = errors.Join(refused, stopRunning(loader.kernel, waiting.candidate.process))
	}

	for len(loader.published.instances) > 0 {
		unused := loader.published.unused()

		if len(unused) == 0 {
			return errors.Join(refused, values.Busy)
		}

		for _, id := range unused {
			refused = errors.Join(refused, stopRunning(loader.kernel, loader.published.instances[id].process))

			loader.published.remove(id)
		}
	}

	return refused
}
