package boot

import (
	"bytes"
	"encoding/json"
	"io"

	"github.com/BurntSushi/toml"
	"github.com/go-playground/validator/v10"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/libauthpol"
)

var validate = validator.New()

type Settings struct {
	Profile []byte
	Policy  []byte
	Catalog []byte
	Bundles [][]byte
}

type profile struct {
	id              string
	capacity        values.Capacity
	ticksPerSecond  uint64
	transitionTicks uint64
	maxArtifact     int
}

type profileEntry struct {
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
	id         string
	approved   libauthpol.Policy
	facilities map[loader.Facility]bool
}

type policyEntry struct {
	ID         string             `json:"id"         validate:"required"`
	Approve    *[]libauthpol.Rule `json:"approve"    validate:"required"`
	Facilities *[]loader.Facility `json:"facilities" validate:"required,dive"`
}

type catalogEntry struct {
	values.Contract

	Interface string `json:"interface" validate:"required"`
}

func (declared profile) met(bounds values.Bounds) bool {
	limits := declared.capacity.Limits

	return bounds.TicksPerSecond == declared.ticksPerSecond &&
		bounds.InterruptTicks <= declared.capacity.Budget &&
		bounds.TransitionTicks <= declared.transitionTicks &&
		bounds.MaxPayloadBytes >= declared.capacity.MaxPayloadBytes &&
		bounds.Limits.MemoryBytes >= limits.MemoryBytes &&
		bounds.Limits.Threads >= limits.Threads &&
		bounds.Limits.OutstandingCalls >= limits.OutstandingCalls
}

func parseProfile(source []byte) (profile, values.Failure) {
	var entry profileEntry

	unsupported := values.Rejected(values.Unsupported)

	meta, err := toml.Decode(string(source), &entry)

	if err != nil || len(meta.Undecoded()) > 0 || entry.ID == "" {
		return profile{}, unsupported
	}

	capacity := entry.Capacity
	clock := entry.Clock
	transport := entry.Transport

	found := profile{
		id: entry.ID,
		capacity: values.Capacity{
			Limits:           entry.Limits,
			MemoryBytes:      capacity.MemoryBytes,
			Threads:          capacity.Threads,
			OutstandingCalls: capacity.OutstandingCalls,
			Leases:           capacity.Leases,
			ControlThreads:   capacity.ControlReserveThreads,
			Queue:            transport.QueueCapacity,
			MaxPayloadBytes:  transport.MaxPayloadBytes,
			Budget:           clock.InterruptTicks,
		},
		ticksPerSecond:  clock.TicksPerSecond,
		transitionTicks: clock.TransitionTicks,
		maxArtifact:     entry.Artifact.MaxArtifactBytes,
	}

	if validate.Struct(entry) != nil {
		return found, unsupported
	}

	return found, values.Failure{}
}

func parsePolicy(source []byte) (policy, values.Failure) {
	var entry policyEntry

	invalid := values.Rejected(values.Invalid)

	found := policy{
		approved:   libauthpol.Policy{},
		facilities: map[loader.Facility]bool{},
	}

	decoder := json.NewDecoder(bytes.NewReader(source))
	decoder.DisallowUnknownFields()

	if decoder.Decode(&entry) != nil {
		return found, invalid
	}

	if decoder.Decode(new(json.RawMessage)) != io.EOF {
		return found, invalid
	}

	if validate.Struct(entry) != nil {
		return found, invalid
	}

	found.id = entry.ID

	approved, whole := libauthpol.New(*entry.Approve)

	if !whole {
		return found, invalid
	}

	found.approved = approved

	for _, facility := range *entry.Facilities {
		found.facilities[facility] = true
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
		if validate.Struct(entry) != nil {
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
