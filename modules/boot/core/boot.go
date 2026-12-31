package core

import (
	"fmt"

	"github.com/topsinoty/topsi-lib/go/artifact"
)

const (
	succeeded int32 = iota
	failed
	misused
)

type Network interface {
	Read(address string) ([]byte, error)
}

type Kernel interface {
	Initialize(handover Handover) error
}

type Handover struct {
	Epoch     string
	Capacity  Capacity
	Seeds     []Seed
	Init      string
	Arguments []string
}

type Seed struct {
	Module  string
	Profile string
	Image   []byte
	Bundles [][]byte
	Limits  artifact.Limits
	Needs   []artifact.Need
	Serves  []string
}

type Bootloader struct {
	Network Network
	Kernel  Kernel
}

func (boot Bootloader) Run(arguments []string) (int32, string) {
	given, err := parse(arguments)

	if err != nil {
		return misused, usage
	}

	handover, err := boot.read(given)

	if err != nil {
		return failed, err.Error()
	}

	if err := boot.Kernel.Initialize(handover); err != nil {
		return failed, fmt.Sprintf("Kernel.Initialize: %v", err)
	}

	return succeeded, ""
}

func (boot Bootloader) read(given command) (Handover, error) {
	declared, err := boot.readProfile(given.Profile)

	if err != nil {
		return Handover{}, err
	}

	var seeds []Seed

	for _, address := range given.Seeds {
		seed, err := boot.readSeed(address)

		if err != nil {
			return Handover{}, err
		}

		seeds = append(seeds, seed)
	}

	return Handover{
		Epoch:     given.Epoch,
		Capacity:  declared.capacity(),
		Seeds:     seeds,
		Init:      given.Init,
		Arguments: given.Arguments,
	}, nil
}

func (boot Bootloader) readSeed(address string) (Seed, error) {
	contents, err := boot.Network.Read(address)

	if err != nil {
		return Seed{}, fmt.Errorf("%s: %w", address, err)
	}

	read, err := artifact.Read(contents)

	if err != nil {
		return Seed{}, fmt.Errorf("%s: %w", address, err)
	}

	manifest := read.Manifest

	return Seed{
		Module:  manifest.Name,
		Profile: manifest.Profile,
		Image:   read.Image,
		Bundles: read.Bundles,
		Limits:  manifest.Limits,
		Needs:   manifest.Needs,
		Serves:  services(manifest),
	}, nil
}

func services(manifest artifact.Manifest) []string {
	var served []string

	for _, export := range manifest.Exports {
		served = append(served, export.Service)
	}

	return served
}
