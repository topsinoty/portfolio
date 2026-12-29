package loader

import (
	"errors"

	"github.com/topsinoty/topsi-lib/go/values"
)

func (loader *Loader) Close() {
	loader.closed = true
}

func (loader *Loader) StopUnpublished() error {
	refused := loader.stopUnpublished()
	_, unreaped := loader.reap()

	return errors.Join(refused, unreaped)
}

func (loader *Loader) stopUnpublished() error {
	return errors.Join(loader.windows.stopAll(), loader.programs.stopAll(), loader.services.stopRetiring())
}

func (loader *Loader) WithdrawUnused(kept values.Contract) (withdrawn bool, refused error) {
	return loader.services.withdrawUnused(kept)
}

func (loader *Loader) StopAll() error {
	return errors.Join(loader.stopUnpublished(), loader.services.stopAll())
}
