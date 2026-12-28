package main

import (
	"encoding/json"
	"log"
	"os"
	"path"
	"strings"

	"github.com/BurntSushi/toml"
	"topsinoty.com/modules/bootloader/loader"
)

type release struct {
	Service   string `json:"service"`
	Version   string `json:"version"`
	Interface string `json:"interface"`
}

func check(failure error) {
	if failure != nil {
		log.Fatal(failure)
	}
}

func read(name string) []byte {
	contents, failure := os.ReadFile(name)
	check(failure)
	return contents
}

type declared struct {
	Imports  []string `toml:"imports"`
	Optional []string `toml:"optional"`
	Exports  []string `toml:"exports"`
}

func pinned(reference string, catalog []release) (map[string]any, string, []byte) {
	at := strings.LastIndex(reference, "@")
	if at < 0 {
		log.Fatal("no version in contract " + reference)
	}
	for _, entry := range catalog {
		if entry.Service == reference[:at] && entry.Version == reference[at+1:] {
			bundle := read("os/share/contracts/bundles/" + path.Base(entry.Interface) + ".json")
			return map[string]any{"service": entry.Service, "version": entry.Version, "pin": loader.Pin(bundle)}, entry.Interface, bundle
		}
	}
	log.Fatal("no contract " + reference)
	return map[string]any{}, "", []byte{}
}

func main() {
	if len(os.Args) != 4 {
		log.Fatal("usage: pack <component> <manifest.toml> <artifact>")
	}
	image, source, output := read(os.Args[1]), read(os.Args[2]), os.Args[3]
	var manifest map[string]any
	var references declared
	var profile struct {
		ID string `toml:"id"`
	}
	check(toml.Unmarshal(source, &manifest))
	check(toml.Unmarshal(source, &references))
	check(toml.Unmarshal(read("os/etc/profile.toml"), &profile))
	var catalog []release
	check(json.Unmarshal(read("os/share/contracts/catalog.json"), &catalog))
	var bundles [][]byte
	imports, exports := []any{}, []any{}
	for optional, listed := range [][]string{references.Imports, references.Optional} {
		for _, reference := range listed {
			contract, alias, bundle := pinned(reference, catalog)
			imports = append(imports, map[string]any{"alias": alias, "optional": optional == 1, "contract": contract})
			bundles = append(bundles, bundle)
		}
	}
	for _, reference := range references.Exports {
		contract, _, bundle := pinned(reference, catalog)
		exports = append(exports, contract)
		bundles = append(bundles, bundle)
	}
	manifest["profile"] = profile.ID
	manifest["image-pin"] = loader.Pin(image)
	delete(manifest, "optional")
	manifest["imports"], manifest["exports"] = imports, exports
	text, failure := toml.Marshal(manifest)
	check(failure)
	check(os.WriteFile(output, loader.Pack(image, text, bundles), 0o644))
	check(os.WriteFile(strings.TrimSuffix(output, path.Ext(output))+".id", []byte(loader.Pin(text)), 0o644))
}
