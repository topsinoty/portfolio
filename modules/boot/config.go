package main

import (
	_ "embed"
	"encoding/json"

	"github.com/BurntSushi/toml"
	"topsinoty.com/modules/boot/kernel"
	"topsinoty.com/modules/boot/loader"
)

//go:embed build/config/profile.toml
var profileSource []byte

//go:embed build/config/policy.toml
var policySource []byte

//go:embed build/config/catalog.json
var catalogSource []byte

type profile struct {
	id              string
	capacity        kernel.Capacity
	ticksPerSecond  uint64
	transitionTicks uint64
	maxArtifact     int
}

type section struct{}

type profileEntry struct {
	ID        string `toml:"id"`
	Execution *struct {
		Lanes uint64 `toml:"lanes"`
	} `toml:"execution"`
	Artifact *struct {
		MaxArtifactBytes int `toml:"max-artifact-bytes"`
	} `toml:"artifact"`
	Transport *struct {
		QueueCapacity   int `toml:"queue-capacity"`
		MaxPayloadBytes int `toml:"max-payload-bytes"`
	} `toml:"transport"`
	Clock *struct {
		TicksPerSecond  uint64 `toml:"ticks-per-second"`
		InterruptTicks  uint64 `toml:"interrupt-ticks"`
		TransitionTicks uint64 `toml:"transition-ticks"`
	} `toml:"clock"`
	Limits *struct {
		MemoryBytes      uint64 `toml:"memory-bytes"`
		Threads          int    `toml:"threads"`
		OutstandingCalls int    `toml:"outstanding-calls"`
	} `toml:"limits"`
	Capacity *struct {
		MemoryBytes           uint64 `toml:"memory-bytes"`
		Threads               int    `toml:"threads"`
		OutstandingCalls      int    `toml:"outstanding-calls"`
		Leases                int    `toml:"leases"`
		ControlReserveThreads int    `toml:"control-reserve-threads"`
	} `toml:"capacity"`
	Security *section `toml:"security"`
	Failure  *section `toml:"failure"`
}

func parseProfile(source []byte) (profile, kernel.Failure) {
	var entry profileEntry
	unsupported := kernel.Rejected(kernel.Unsupported)
	if toml.Unmarshal(source, &entry) != nil || entry.ID == "" || entry.Execution == nil || entry.Artifact == nil || entry.Transport == nil ||
		entry.Clock == nil || entry.Limits == nil || entry.Capacity == nil || entry.Security == nil || entry.Failure == nil {
		return profile{}, unsupported
	}
	limits, capacity, clock, transport := entry.Limits, entry.Capacity, entry.Clock, entry.Transport
	found := profile{
		id: entry.ID,
		capacity: kernel.Capacity{
			Limits:           kernel.Limits{MemoryBytes: limits.MemoryBytes, Threads: limits.Threads, OutstandingCalls: limits.OutstandingCalls},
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
	positive := []bool{
		limits.MemoryBytes > 0, limits.Threads > 0, limits.OutstandingCalls > 0, capacity.MemoryBytes > 0, capacity.Threads > 0,
		capacity.OutstandingCalls > 0, capacity.Leases > 0, capacity.ControlReserveThreads > 0, transport.QueueCapacity > 0,
		transport.MaxPayloadBytes > 0, clock.InterruptTicks > 0, clock.TicksPerSecond > 0, clock.TransitionTicks > 0,
		entry.Execution.Lanes > 0, entry.Artifact.MaxArtifactBytes > 0,
	}
	for _, held := range positive {
		if !held {
			return found, unsupported
		}
	}
	return found, kernel.Failure{}
}

type policy struct {
	id         string
	approved   map[loader.Approval]bool
	facilities map[loader.Facility]bool
}

type policyEntry struct {
	ID      string `toml:"id"`
	Approve *[]struct {
		Role   string `toml:"role"`
		Target string `toml:"target"`
		Action string `toml:"action"`
	} `toml:"approve"`
	Facilities *[]struct {
		Service string `toml:"service"`
		Role    string `toml:"role"`
	} `toml:"facilities"`
}

func parsePolicy(source []byte) (policy, kernel.Failure) {
	var entry policyEntry
	found := policy{approved: map[loader.Approval]bool{}, facilities: map[loader.Facility]bool{}}
	if toml.Unmarshal(source, &entry) != nil || entry.ID == "" || entry.Approve == nil || entry.Facilities == nil {
		return found, kernel.Rejected(kernel.Invalid)
	}
	found.id = entry.ID
	for _, approval := range *entry.Approve {
		if approval.Role == "" || approval.Target == "" || approval.Action == "" {
			return found, kernel.Rejected(kernel.Invalid)
		}
		found.approved[loader.Approval{Role: approval.Role, Target: approval.Target, Action: approval.Action}] = true
	}
	for _, facility := range *entry.Facilities {
		if facility.Service == "" || facility.Role == "" {
			return found, kernel.Rejected(kernel.Invalid)
		}
		found.facilities[loader.Facility{Service: facility.Service, Role: facility.Role}] = true
	}
	return found, kernel.Failure{}
}

func parseCatalog(source []byte) ([]loader.Release, kernel.Failure) {
	var entries []struct {
		Service   string `json:"service"`
		Version   string `json:"version"`
		Pin       string `json:"pin"`
		Interface string `json:"interface"`
	}
	var releases []loader.Release
	if json.Unmarshal(source, &entries) != nil {
		return releases, kernel.Rejected(kernel.Invalid)
	}
	for _, entry := range entries {
		if entry.Service == "" || entry.Version == "" || entry.Pin == "" || entry.Interface == "" {
			return releases, kernel.Rejected(kernel.Invalid)
		}
		contract := kernel.Contract{Service: entry.Service, Version: entry.Version, Pin: entry.Pin}
		releases = append(releases, loader.Release{Contract: contract, Interface: entry.Interface})
	}
	return releases, kernel.Failure{}
}
