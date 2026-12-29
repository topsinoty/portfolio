package values

type Contract struct {
	Service string `json:"service" toml:"service" validate:"required"`
	Version string `json:"version" toml:"version" validate:"required"`
	Pin     string `json:"pin" toml:"pin" validate:"required"`
}

type Request struct {
	Service   string
	Operation string
	Payload   []byte
}

type Asked struct {
	Call   string
	Caller string
	Request
}

const (
	AbsentProvider   = "absent"
	KernelProvider   = "kernel"
	LoaderProvider   = "loader"
	PlatformProvider = "platform"
	Programs         = "programs"
)

func Served(provider string) bool {
	switch provider {
	case AbsentProvider, KernelProvider, LoaderProvider, PlatformProvider, Programs:
		return true
	}

	return false
}
