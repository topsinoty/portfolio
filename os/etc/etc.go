package etc

import _ "embed"

//go:embed profile.toml
var Profile []byte

//go:embed policy.toml
var Policy []byte
