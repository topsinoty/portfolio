package contracts

import "embed"

//go:embed catalog.json
var Catalog []byte

//go:embed bundles
var Bundles embed.FS
