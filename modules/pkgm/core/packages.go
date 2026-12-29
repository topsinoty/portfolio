package core

import (
	"errors"

	"topsinoty.com/modules/contracts/values"
)

type Packages[Manifest any] struct {
	storage   Storage
	loader    Loader[Manifest]
	authority Authority
}

func New[Manifest any](
	storage Storage,
	loader Loader[Manifest],
	authority Authority,
) *Packages[Manifest] {
	return &Packages[Manifest]{
		storage:   storage,
		loader:    loader,
		authority: authority,
	}
}

func (packages *Packages[Manifest]) Install(artifact []byte) (string, error) {
	if err := packages.authority.Authorize("Install"); err != nil {
		return "", err
	}

	return packages.VerifyAndRetain(artifact)
}

func (packages *Packages[Manifest]) VerifyAndRetain(artifact []byte) (string, error) {
	verified, err := packages.loader.Inspect(artifact)

	if err != nil {
		return "", err
	}

	return verified.Module, packages.storage.Retain(verified.Module, artifact)
}

func (packages *Packages[Manifest]) ListInstalled() ([]string, error) {
	if err := packages.authority.Authorize("ListInstalled"); err != nil {
		return nil, err
	}

	return packages.storage.Installed()
}

func (packages *Packages[Manifest]) Describe(module string) (Manifest, error) {
	var none Manifest

	if err := packages.authority.Authorize("Describe"); err != nil {
		return none, err
	}

	artifact, err := packages.storage.Artifact(module)

	if err != nil {
		return none, err
	}

	verified, err := packages.loader.Inspect(artifact)

	if err != nil {
		return none, err
	}

	if verified.Module != module {
		return none, values.Invalid
	}

	return verified.Manifest, nil
}

func (packages *Packages[Manifest]) Start(module string) (string, error) {
	if err := packages.authority.Authorize("Start"); err != nil {
		return "", err
	}

	artifact, err := packages.storage.Artifact(module)

	if err != nil {
		return "", err
	}

	staged, err := packages.loader.Stage(artifact)

	if err != nil {
		return "", err
	}

	if staged != module {
		return "", values.Invalid
	}

	return packages.loader.Activate(module)
}

func (packages *Packages[Manifest]) Remove(module string) error {
	if err := packages.authority.Authorize("Remove"); err != nil {
		return err
	}

	if _, err := packages.storage.Artifact(module); err != nil {
		return err
	}

	if err := packages.loader.Unstage(module); err != nil && !errors.Is(err, values.Missing) {
		return err
	}

	return packages.storage.Release(module)
}
