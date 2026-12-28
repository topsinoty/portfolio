package main

import (
	"encoding/base64"
	"fmt"
	"os"
	"strings"

	"topsinoty.com/modules/bootloader/loader"
	"topsinoty.com/modules/bootloader/loader/component"
	"topsinoty.com/modules/contracts/values"
)

type imported struct {
	service string
	name    string
}

const trapPolicy = `{"id": "desktop", "approve": [{"role": "os.files#Files", "target": "os.process#Process", "action": "Inspect"}, {"role": "os.files#Files", "target": "os.loader#Loader", "action": "Load"}], "facilities": []}`

func bundle(name, version string) []byte {
	contents, _ := os.ReadFile(root + "/os/share/contracts/bundles/" + name + "@" + version + ".json")
	return contents
}

func contract(service, name string) (string, values.Contract) {
	version, revised := map[string]string{"process": "0.4.2", "loader": "0.4.1"}[name]
	if !revised {
		version = "0.4.0"
	}
	return "os:" + name + "/" + name + "@" + version, values.Contract{Service: service, Version: version, Pin: loader.Pin(bundle(name, version))}
}

func line(found values.Contract) string {
	return fmt.Sprintf("{ service = '%s', version = '%s', pin = '%s' }", found.Service, found.Version, found.Pin)
}

func packedAs(name string, imports []imported, padding int) []byte {
	files, exported := contract("os.files#Files", "files")
	var aliases, entries, needs []string
	var bundles [][]byte
	for _, wanted := range imports {
		alias, found := contract(wanted.service, wanted.name)
		aliases = append(aliases, alias)
		entries = append(entries, fmt.Sprintf("{ alias = '%s', optional = false, contract = %s }", alias, line(found)))
		actions := []string{"Inspect"}
		if wanted.service == "os.loader#Loader" {
			actions = []string{"Load", "Inspect"}
		}
		for _, action := range actions {
			needs = append(needs, fmt.Sprintf("{ target = '%s', action = '%s' }", wanted.service, action))
		}
		bundles = append(bundles, bundle(wanted.name, found.Version))
	}
	image := component.Image(aliases, []string{files}, padding)
	manifest := fmt.Sprintf(
		"name = '%s'\nversion = '1.0.0'\nprofile = 'browser-component'\nimage-pin = '%s'\nimports = [%s]\nexports = [%s]\nneeds = [%s]\n\n[limits]\nmemory-bytes = 100\nthreads = 2\noutstanding-calls = 2\n",
		name, loader.Pin(image), strings.Join(entries, ", "), line(exported), strings.Join(needs, ", "),
	)
	return loader.Pack(image, []byte(manifest), append(bundles, bundle("files", "0.4.0")))
}

func artifact(imports []imported, padding int) []byte {
	return packedAs("files", imports, padding)
}

func filesRole() values.Contract {
	_, role := contract("os.files#Files", "files")
	return role
}

func seeded(seeds ...[]byte) plan {
	requested := emptyPlan()
	requested.roles = []values.Contract{filesRole()}
	requested.seeds = seeds
	return requested
}

func carrying(artifact []byte) string {
	return `{"artifact":"` + base64.StdEncoding.EncodeToString(artifact) + `"}`
}
