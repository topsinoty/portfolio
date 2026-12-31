package core

import (
	"fmt"

	"github.com/topsinoty/topsi-lib/go/artifact"
	"github.com/topsinoty/topsi-lib/go/input"
	"github.com/topsinoty/topsi-lib/go/values"
)

type Capacity struct {
	Limits           artifact.Limits
	MemoryBytes      uint64
	Threads          uint64
	OutstandingCalls uint64
	Leases           uint64
	ControlThreads   uint64
	Queue            uint64
	MaxPayloadBytes  uint64
	Budget           uint64
}

type profile struct {
	ID string `toml:"id"`

	Artifact struct {
		MaxArtifactBytes uint64 `toml:"max-artifact-bytes"`
	} `toml:"artifact"`

	Transport struct {
		QueueCapacity   uint64 `toml:"queue-capacity"    validate:"gt=0"`
		MaxPayloadBytes uint64 `toml:"max-payload-bytes" validate:"gt=0"`
	} `toml:"transport"`

	Clock struct {
		TicksPerSecond  uint64 `toml:"ticks-per-second"`
		InterruptTicks  uint64 `toml:"interrupt-ticks"  validate:"gt=0"`
		TransitionTicks uint64 `toml:"transition-ticks"`
	} `toml:"clock"`

	Limits artifact.Limits `toml:"limits"`

	Capacity struct {
		MemoryBytes           uint64 `toml:"memory-bytes"            validate:"gt=0"`
		Threads               uint64 `toml:"threads"                 validate:"gt=0"`
		OutstandingCalls      uint64 `toml:"outstanding-calls"       validate:"gt=0"`
		Leases                uint64 `toml:"leases"                  validate:"gt=0"`
		ControlReserveThreads uint64 `toml:"control-reserve-threads" validate:"gt=0"`
	} `toml:"capacity"`

	Types struct {
		Version string `toml:"version"`
		Pin     string `toml:"pin"`
	} `toml:"types"`
}

func (boot Bootloader) readProfile(address string) (profile, error) {
	contents, err := boot.Network.Read(address)

	if err != nil {
		return profile{}, fmt.Errorf("%s: %w", address, err)
	}

	declared, err := input.TOML[profile](contents, values.Unsupported)

	if err != nil {
		return profile{}, fmt.Errorf("%s: %w", address, err)
	}

	return declared, nil
}

func (declared profile) capacity() Capacity {
	return Capacity{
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
