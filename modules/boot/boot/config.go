package boot

import (
	"bytes"
	"encoding/json"
	"slices"

	"github.com/BurntSushi/toml"
	"topsinoty.com/modules/boot/loader"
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
	id              string
	capacity        values.Capacity
	ticksPerSecond  uint64
	transitionTicks uint64
	maxArtifact     int
}

type profileEntry struct {
	ID string `toml:"id"`

	Artifact struct {
		MaxArtifactBytes int `toml:"max-artifact-bytes"`
	} `toml:"artifact"`

	Transport struct {
		QueueCapacity   int `toml:"queue-capacity"`
		MaxPayloadBytes int `toml:"max-payload-bytes"`
	} `toml:"transport"`

	Clock struct {
		TicksPerSecond  uint64 `toml:"ticks-per-second"`
		InterruptTicks  uint64 `toml:"interrupt-ticks"`
		TransitionTicks uint64 `toml:"transition-ticks"`
	} `toml:"clock"`

	Limits struct {
		MemoryBytes      uint64 `toml:"memory-bytes"`
		Threads          int    `toml:"threads"`
		OutstandingCalls int    `toml:"outstanding-calls"`
	} `toml:"limits"`

	Capacity struct {
		MemoryBytes           uint64 `toml:"memory-bytes"`
		Threads               int    `toml:"threads"`
		OutstandingCalls      int    `toml:"outstanding-calls"`
		Leases                int    `toml:"leases"`
		ControlReserveThreads int    `toml:"control-reserve-threads"`
	} `toml:"capacity"`
}

func parseProfile(source []byte) (profile, values.Failure) {
	var entry profileEntry

	unsupported := values.Rejected(values.Unsupported)

	meta, malformed := toml.Decode(string(source), &entry)

	if malformed != nil || len(meta.Undecoded()) > 0 || entry.ID == "" {
		return profile{}, unsupported
	}

	limits := entry.Limits
	capacity := entry.Capacity
	clock := entry.Clock
	transport := entry.Transport

	found := profile{
		id: entry.ID,
		capacity: values.Capacity{
			Limits: values.Limits{
				MemoryBytes:      limits.MemoryBytes,
				Threads:          limits.Threads,
				OutstandingCalls: limits.OutstandingCalls,
			},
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

	if !entry.bounded() {
		return found, unsupported
	}

	return found, values.Failure{}
}

func (entry profileEntry) bounded() bool {
	return !slices.Contains([]bool{
		entry.Limits.MemoryBytes > 0,
		entry.Limits.Threads > 0,
		entry.Limits.OutstandingCalls > 0,
		entry.Capacity.MemoryBytes > 0,
		entry.Capacity.Threads > 0,
		entry.Capacity.OutstandingCalls > 0,
		entry.Capacity.Leases > 0,
		entry.Capacity.ControlReserveThreads > 0,
		entry.Transport.QueueCapacity > 0,
		entry.Transport.MaxPayloadBytes > 0,
		entry.Clock.InterruptTicks > 0,
		entry.Clock.TicksPerSecond > 0,
		entry.Clock.TransitionTicks > 0,
		entry.Artifact.MaxArtifactBytes > 0,
	}, false)
}

func (declared profile) met(bounds values.Bounds) bool {
	limits := declared.capacity.Limits

	return !slices.Contains([]bool{
		bounds.TicksPerSecond == declared.ticksPerSecond,
		bounds.InterruptTicks <= declared.capacity.Budget,
		bounds.TransitionTicks <= declared.transitionTicks,
		bounds.MaxPayloadBytes >= declared.capacity.MaxPayloadBytes,
		bounds.Limits.MemoryBytes >= limits.MemoryBytes,
		bounds.Limits.Threads >= limits.Threads,
		bounds.Limits.OutstandingCalls >= limits.OutstandingCalls,
	}, false)
}

type policy struct {
	id         string
	approved   libauthpol.Policy
	facilities map[loader.Facility]bool
}

type policyEntry struct {
	ID         string             `json:"id"`
	Approve    *[]libauthpol.Rule `json:"approve"`
	Facilities *[]loader.Facility `json:"facilities"`
}

func (entry policyEntry) whole() bool {
	return entry.ID != "" && entry.Approve != nil && entry.Facilities != nil
}

func parsePolicy(source []byte) (policy, values.Failure) {
	var entry policyEntry

	found := policy{approved: libauthpol.Policy{}, facilities: map[loader.Facility]bool{}}
	reading := json.NewDecoder(bytes.NewReader(source))
	reading.DisallowUnknownFields()

	if reading.Decode(&entry) != nil || reading.More() || !entry.whole() {
		return found, values.Rejected(values.Invalid)
	}

	found.id = entry.ID

	approved, whole := libauthpol.New(*entry.Approve)

	if !whole {
		return found, values.Rejected(values.Invalid)
	}

	found.approved = approved

	for _, facility := range *entry.Facilities {
		if facility.Service == "" || facility.Role == "" {
			return found, values.Rejected(values.Invalid)
		}

		found.facilities[facility] = true
	}

	return found, values.Failure{}
}

type catalogEntry struct {
	Service   string `json:"service"`
	Version   string `json:"version"`
	Pin       string `json:"pin"`
	Interface string `json:"interface"`
}

func (entry catalogEntry) whole() bool {
	return entry.Service != "" && entry.Version != "" && entry.Interface != ""
}

func parseCatalog(source []byte, bundles [][]byte) ([]loader.Release, values.Failure) {
	var entries []catalogEntry
	var releases []loader.Release

	named := map[string]bool{}
	carried := map[string][]byte{}

	for _, bundle := range bundles {
		carried[loader.Pin(bundle)] = bundle
	}

	if json.Unmarshal(source, &entries) != nil || len(bundles) != len(entries) {
		return releases, values.Rejected(values.Invalid)
	}

	for _, entry := range entries {
		bundle, held := carried[entry.Pin]

		if !held || !entry.whole() || named[entry.Interface] {
			return releases, values.Rejected(values.Invalid)
		}

		named[entry.Interface] = true

		contract := values.Contract{
			Service: entry.Service,
			Version: entry.Version,
			Pin:     entry.Pin,
		}

		releases = append(releases, loader.Release{
			Contract:  contract,
			Interface: entry.Interface,
			Bundle:    bundle,
		})
	}

	return releases, values.Failure{}
}
