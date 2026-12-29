package core

import (
	"slices"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/libauthpol"
)

type Policy struct {
	ID         string            `validate:"required"`
	Approve    []libauthpol.Rule `validate:"dive"`
	Facilities []loader.Facility `validate:"dive"`
}

type Settings struct {
	Profile  []byte
	Policy   Policy
	Releases []loader.Release
}

type clock struct {
	TicksPerSecond  uint64 `toml:"ticks-per-second" validate:"gt=0"`
	InterruptTicks  uint64 `toml:"interrupt-ticks"  validate:"gt=0"`
	TransitionTicks uint64 `toml:"transition-ticks" validate:"gt=0"`
}

type profile struct {
	ID string `toml:"id" validate:"required"`

	Artifact struct {
		MaxArtifactBytes int `toml:"max-artifact-bytes" validate:"gt=0"`
	} `toml:"artifact"`

	Transport struct {
		QueueCapacity   int `toml:"queue-capacity"    validate:"gt=0"`
		MaxPayloadBytes int `toml:"max-payload-bytes" validate:"gt=0"`
	} `toml:"transport"`

	Clock  clock         `toml:"clock"`
	Limits values.Limits `toml:"limits"`

	Capacity struct {
		MemoryBytes           uint64 `toml:"memory-bytes"            validate:"gt=0"`
		Threads               int    `toml:"threads"                 validate:"gt=0"`
		OutstandingCalls      int    `toml:"outstanding-calls"       validate:"gt=0"`
		Leases                int    `toml:"leases"                  validate:"gt=0"`
		ControlReserveThreads int    `toml:"control-reserve-threads" validate:"gt=0"`
	} `toml:"capacity"`
}

func (settings Settings) read() (profile, *loader.Staging, error) {
	declared, err := input.TOML[profile](settings.Profile, values.Unsupported)

	if err != nil {
		return declared, nil, err
	}

	altered := func(release loader.Release) bool {
		return values.Pin(release.Bundle) != release.Contract.Pin
	}

	if input.Validate.Var(settings.Releases, "unique=Interface,dive") != nil ||
		slices.ContainsFunc(settings.Releases, altered) {
		return declared, nil, values.Invalid
	}

	return declared, loader.NewStaging(declared.ID, settings.Releases, declared.Artifact.MaxArtifactBytes), nil
}

func (policy Policy) validate() error {
	if input.Validate.Struct(policy) != nil {
		return values.Invalid
	}

	return nil
}

func (declared profile) metBy(bounds values.Bounds) bool {
	clock := declared.Clock
	limits := declared.Limits

	return bounds.TicksPerSecond == clock.TicksPerSecond &&
		bounds.InterruptTicks <= clock.InterruptTicks &&
		bounds.TransitionTicks <= clock.TransitionTicks &&
		bounds.MaxPayloadBytes >= declared.Transport.MaxPayloadBytes &&
		bounds.Limits.MemoryBytes >= limits.MemoryBytes &&
		bounds.Limits.Threads >= limits.Threads &&
		bounds.Limits.OutstandingCalls >= limits.OutstandingCalls
}

func (declared profile) capacity() values.Capacity {
	return values.Capacity{
		Limits:           declared.Limits,
		MemoryBytes:      declared.Capacity.MemoryBytes,
		Threads:          declared.Capacity.Threads,
		OutstandingCalls: declared.Capacity.OutstandingCalls,
		Leases:           declared.Capacity.Leases,
		ControlThreads:   declared.Capacity.ControlReserveThreads,
		Queue:            declared.Transport.QueueCapacity,
		MaxPayloadBytes:  declared.Transport.MaxPayloadBytes,
		Budget:           declared.Clock.InterruptTicks,
	}
}
