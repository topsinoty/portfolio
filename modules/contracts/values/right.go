package values

type Right struct {
	Subject string `json:"subject"`
	Target  string `json:"target"`
	Action  string `json:"action"`
}

type Need struct {
	Target string `json:"target" toml:"target" validate:"required"`
	Action string `json:"action" toml:"action" validate:"required"`
}
