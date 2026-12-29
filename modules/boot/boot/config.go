package boot

import (
	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/libauthpol"
)

type Settings struct {
	Profile []byte
	Policy  []byte
	Catalog []byte
	Bundles [][]byte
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

	Clock struct {
		TicksPerSecond  uint64 `toml:"ticks-per-second"  validate:"gt=0"`
		InterruptTicks  uint64 `toml:"interrupt-ticks"   validate:"gt=0"`
		TransitionTicks uint64 `toml:"transition-ticks"  validate:"gt=0"`
	} `toml:"clock"`

	Limits values.Limits `toml:"limits"`

	Capacity struct {
		MemoryBytes           uint64 `toml:"memory-bytes"            validate:"gt=0"`
		Threads               int    `toml:"threads"                 validate:"gt=0"`
		OutstandingCalls      int    `toml:"outstanding-calls"       validate:"gt=0"`
		Leases                int    `toml:"leases"                  validate:"gt=0"`
		ControlReserveThreads int    `toml:"control-reserve-threads" validate:"gt=0"`
	} `toml:"capacity"`
}

type policy struct {
	ID         string            `json:"id"         validate:"required"`
	Approve    []libauthpol.Rule `json:"approve"    validate:"required,dive"`
	Facilities []loader.Facility `json:"facilities" validate:"required,dive"`
}

type catalogEntry struct {
	values.Contract

	Interface string `json:"interface" validate:"required"`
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

func (declared profile) met(bounds values.Bounds) bool {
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

func open(given Settings) (profile, *loader.Loader, values.Failure) {
	declared, failure := input.TOML[profile](given.Profile, values.Unsupported)

	if failure.Failed {
		return declared, nil, failure
	}

	catalog, failure := parseCatalog(given.Catalog, given.Bundles)

	return declared, loader.New(declared.ID, catalog, declared.Artifact.MaxArtifactBytes), failure
}

func parseCatalog(source []byte, bundles [][]byte) ([]loader.Release, values.Failure) {
	var releases []loader.Release

	entries, failure := input.JSON[[]catalogEntry](source, "unique=Interface,dive")

	if failure.Failed || len(bundles) != len(entries) {
		return releases, values.Rejected(values.Invalid)
	}

	carried := make(map[string][]byte, len(bundles))

	for _, bundle := range bundles {
		carried[values.Pin(bundle)] = bundle
	}

	for _, entry := range entries {
		bundle, held := carried[entry.Pin]

		if !held {
			return releases, values.Rejected(values.Invalid)
		}

		releases = append(releases, loader.Release{
			Contract:  entry.Contract,
			Interface: entry.Interface,
			Bundle:    bundle,
		})
	}

	return releases, values.Failure{}
}
