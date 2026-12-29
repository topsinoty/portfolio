package values

type Contract struct {
	Service string `json:"service" toml:"service" validate:"required"`
	Version string `json:"version" toml:"version" validate:"required"`
	Pin     string `json:"pin" toml:"pin" validate:"required"`
}
