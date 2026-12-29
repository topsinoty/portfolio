package loader

import (
	"encoding/json"
	"slices"
	"strings"

	"github.com/topsinoty/topsi-lib/go/input"
	"github.com/topsinoty/topsi-lib/go/values"
)

const (
	systemServices   = "os."
	systemInterfaces = "os:"
)

type Release struct {
	Contract  values.Contract
	Interface string `validate:"required"`
	Bundle    []byte
}

type described struct {
	Interface string          `json:"interface" validate:"required"`
	Service   string          `json:"service"   validate:"required"`
	Version   string          `json:"version"   validate:"required"`
	Names     json.RawMessage `json:"names"     validate:"required"`
	Shapes    json.RawMessage `json:"shapes"    validate:"required"`
}

func (staging *Staging) introducedBy(manifest Manifest, bundles [][]byte) ([]Release, error) {
	var introduced []Release

	for _, contract := range manifest.contracts() {
		if _, err := releaseOf(staging.catalog, contract); err == nil {
			continue
		}

		release, err := introducing(contract, bundles)

		if err != nil {
			return nil, err
		}

		if slices.ContainsFunc(slices.Concat(staging.releases(), introduced), release.redefines) {
			return nil, values.Invalid
		}

		introduced = append(introduced, release)
	}

	return introduced, nil
}

func introducing(contract values.Contract, bundles [][]byte) (Release, error) {
	at := slices.IndexFunc(bundles, func(bundle []byte) bool { return values.Pin(bundle) == contract.Pin })

	if at < 0 {
		return Release{}, values.Invalid
	}

	found, err := input.JSON[described](bundles[at], "required")

	if err != nil {
		return Release{}, err
	}

	system := strings.HasPrefix(found.Service, systemServices) || strings.HasPrefix(found.Interface, systemInterfaces)

	if system || found.Service != contract.Service || found.Version != contract.Version {
		return Release{}, values.Invalid
	}

	return Release{
		Contract:  contract,
		Interface: found.Interface,
		Bundle:    bundles[at],
	}, nil
}

func (release Release) redefines(known Release) bool {
	same := release.Contract.Service == known.Contract.Service && release.Contract.Version == known.Contract.Version

	return (same || release.Interface == known.Interface) && release.Contract != known.Contract
}

func releaseOf(releases []Release, contract values.Contract) (Release, error) {
	at := slices.IndexFunc(releases, func(release Release) bool { return release.Contract == contract })

	if at < 0 {
		return Release{}, values.Missing
	}

	return releases[at], nil
}

func (staging *Staging) releases() []Release {
	known := slices.Clone(staging.catalog)

	for _, stage := range staging.staged {
		for _, release := range stage.introduced {
			if _, err := releaseOf(known, release.Contract); err != nil {
				known = append(known, release)
			}
		}
	}

	return known
}

func bundlesOf(releases []Release) [][]byte {
	var bundles [][]byte

	for _, release := range releases {
		bundles = append(bundles, release.Bundle)
	}

	return bundles
}
