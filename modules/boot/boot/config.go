package boot

import (
	"bytes"
	"encoding/json"
	"io"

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

func parsePolicy(source []byte) (policy, values.Failure) {
	var found policy

	invalid := values.Rejected(values.Invalid)

	decoder := json.NewDecoder(bytes.NewReader(source))
	decoder.DisallowUnknownFields()

	if decoder.Decode(&found) != nil || decoder.Decode(new(json.RawMessage)) != io.EOF {
		return policy{}, invalid
	}

	if input.Validate.Struct(found) != nil {
		return policy{}, invalid
	}

	return found, values.Failure{}
}

func parseCatalog(source []byte, bundles [][]byte) ([]loader.Release, values.Failure) {
	var entries []catalogEntry
	var releases []loader.Release

	invalid := values.Rejected(values.Invalid)

	if json.Unmarshal(source, &entries) != nil || len(bundles) != len(entries) {
		return releases, invalid
	}

	named := map[string]bool{}
	carried := make(map[string][]byte, len(bundles))

	for _, bundle := range bundles {
		carried[loader.Pin(bundle)] = bundle
	}

	for _, entry := range entries {
		if input.Validate.Struct(entry) != nil {
			return releases, invalid
		}

		bundle, held := carried[entry.Pin]

		if !held || named[entry.Interface] {
			return releases, invalid
		}

		named[entry.Interface] = true

		releases = append(releases, loader.Release{
			Contract:  entry.Contract,
			Interface: entry.Interface,
			Bundle:    bundle,
		})
	}

	return releases, values.Failure{}
}
