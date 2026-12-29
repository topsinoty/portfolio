package main

import (
	"encoding/json"
	"log"
	"os"
	"path"
	"path/filepath"
	"strings"

	"github.com/BurntSushi/toml"
	"topsinoty.com/modules/boot/loader"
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

type pinnedContract struct {
	Contract map[string]any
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

func pinned(reference string, catalog []release) pinnedContract {
	at := strings.LastIndex(reference, "@")

	if at < 0 {
		log.Fatalf("no version in contract %s", reference)
	}

	for _, entry := range catalog {
		if entry.Service != reference[:at] || entry.Version != reference[at+1:] {
			continue
		}

		bundle := read(filepath.Join(
			"os/share/contracts/bundles",
			path.Base(entry.Interface)+".json",
		))

		return pinnedContract{
			Contract: map[string]any{
				"service": entry.Service,
				"version": entry.Version,
				"pin":     loader.Pin(bundle),
			},
			Alias:  entry.Interface,
			Bundle: bundle,
		}
	}

	log.Fatalf("no contract %s", reference)
	return pinnedContract{}
}

func main() {
	if len(os.Args) != 4 {
		log.Fatal("usage: pack <component> <manifest.toml> <artifact>")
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
	check(toml.Unmarshal(read("os/etc/profile.toml"), &profile))
	check(json.Unmarshal(read("os/share/contracts/catalog.json"), &catalog))

	var bundles [][]byte
	imports, exports := []any{}, []any{}

	groups := []struct {
		optional   bool
		references []string
	}{
		{false, references.Imports},
		{true, references.Optional},
	}

	for _, group := range groups {
		for _, reference := range group.references {
			contract := pinned(reference, catalog)

			imports = append(imports, map[string]any{
				"alias":    contract.Alias,
				"optional": group.optional,
				"contract": contract.Contract,
			})

			bundles = append(bundles, contract.Bundle)
		}
	}

	for _, reference := range references.Exports {
		contract := pinned(reference, catalog)

		exports = append(exports, contract.Contract)
		bundles = append(bundles, contract.Bundle)
	}

	manifest["profile"] = profile.ID
	manifest["image-pin"] = loader.Pin(image)
	manifest["imports"] = imports
	manifest["exports"] = exports

	delete(manifest, "optional")

	text := must(toml.Marshal(manifest))
	artifact := loader.Pack(image, text, bundles)
	identity := strings.TrimSuffix(output, filepath.Ext(output)) + ".id"

	check(os.WriteFile(output, artifact, 0o644))
	check(os.WriteFile(identity, []byte(loader.Pin(text)), 0o644))
}