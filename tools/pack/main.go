package main

import (
	"encoding/json"
	"log"
	"os"
	"path"
	"path/filepath"
	"strings"

	"github.com/BurntSushi/toml"

	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/loader"
)

const (
	profilePath = "os/etc/profile.toml"
	catalogPath = "os/share/contracts/catalog.json"
	bundlesDir  = "os/share/contracts/bundles"

	usage = "usage: pack <component> <manifest.toml> <artifact>"
)

type release struct {
	Service   string `json:"service"`
	Version   string `json:"version"`
	Interface string `json:"interface"`
}

type declared struct {
	Imports  []string `toml:"imports"`
	Optional []string `toml:"optional"`
	Exports  []string `toml:"exports"`
}

type contract struct {
	Service string `toml:"service"`
	Version string `toml:"version"`
	Pin     string `toml:"pin"`
}

type dependency struct {
	Alias    string   `toml:"alias"`
	Optional bool     `toml:"optional"`
	Contract contract `toml:"contract"`
}

type pinnedContract struct {
	Contract contract
	Alias    string
	Bundle   []byte
}

func check(err error) {
	if err != nil {
		log.Fatal(err)
	}
}

func must[T any](value T, err error) T {
	check(err)
	return value
}

func read(name string) []byte {
	return must(os.ReadFile(name))
}

func findRelease(catalog []release, service, version string) (release, bool) {
	for _, entry := range catalog {
		if entry.Service == service && entry.Version == version {
			return entry, true
		}
	}

	return release{}, false
}

func pinned(reference string, catalog []release) pinnedContract {
	at := strings.LastIndex(reference, "@")

	if at < 0 {
		log.Fatalf("no version in contract %s", reference)
	}

	service := reference[:at]
	version := reference[at+1:]

	entry, found := findRelease(catalog, service, version)

	if !found {
		log.Fatalf("no contract %s", reference)
	}

	bundle := read(filepath.Join(
		bundlesDir,
		path.Base(entry.Interface)+".json",
	))

	return pinnedContract{
		Contract: contract{
			Service: entry.Service,
			Version: entry.Version,
			Pin:     values.Pin(bundle),
		},
		Alias:  entry.Interface,
		Bundle: bundle,
	}
}

func main() {
	if len(os.Args) != 4 {
		log.Fatal(usage)
	}

	image := read(os.Args[1])
	source := read(os.Args[2])
	output := os.Args[3]

	var manifest map[string]any
	var references declared
	var catalog []release
	var profile struct {
		ID string `toml:"id"`
	}

	check(toml.Unmarshal(source, &manifest))
	check(toml.Unmarshal(source, &references))
	check(toml.Unmarshal(read(profilePath), &profile))
	check(json.Unmarshal(read(catalogPath), &catalog))

	var bundles [][]byte

	imports := []dependency{}
	exports := []contract{}

	groups := []struct {
		optional   bool
		references []string
	}{
		{false, references.Imports},
		{true, references.Optional},
	}

	for _, group := range groups {
		for _, reference := range group.references {
			item := pinned(reference, catalog)

			imports = append(imports, dependency{
				Alias:    item.Alias,
				Optional: group.optional,
				Contract: item.Contract,
			})

			bundles = append(bundles, item.Bundle)
		}
	}

	for _, reference := range references.Exports {
		item := pinned(reference, catalog)

		exports = append(exports, item.Contract)
		bundles = append(bundles, item.Bundle)
	}

	manifest["profile"] = profile.ID
	manifest["image-pin"] = values.Pin(image)
	manifest["imports"] = imports
	manifest["exports"] = exports

	delete(manifest, "optional")
	delete(manifest, "libraries")

	text := must(toml.Marshal(manifest))
	artifact := loader.Pack(image, text, bundles)
	identity := strings.TrimSuffix(output, filepath.Ext(output)) + ".id"

	check(os.WriteFile(output, artifact, 0o644))
	check(os.WriteFile(identity, []byte(values.Pin(text)), 0o644))
}
