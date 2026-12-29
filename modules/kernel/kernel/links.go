package kernel

import (
	"cmp"
	"maps"
	"slices"
	"strings"

	"topsinoty.com/modules/contracts/values"
)

type Route struct {
	Consumer string
	Alias    string
}

type Link struct {
	Provider string
	Contract values.Contract
}

func (epoch *Epoch) Link(
	caller Caller,
	consumer, provider, alias string,
	contract values.Contract,
) error {
	if !caller.trusted() {
		return values.Denied
	}

	if !epoch.isLive(consumer) || !epoch.isLive(provider) && !values.Served(provider) {
		return values.Missing
	}

	route := Route{Consumer: consumer, Alias: alias}

	if _, taken := epoch.Links[route]; taken {
		return values.Conflict
	}

	epoch.Links[route] = &Link{Provider: provider, Contract: contract}

	return nil
}

func (epoch *Epoch) Unlink(caller Caller, consumer, alias string, platform Platform) error {
	if !caller.trusted() {
		return values.Denied
	}

	route := Route{Consumer: consumer, Alias: alias}

	if _, known := epoch.Links[route]; !known {
		return values.Missing
	}

	return epoch.closeLink(route, platform)
}

func (epoch *Epoch) Retarget(caller Caller, from, to string) error {
	if !caller.trusted() {
		return values.Denied
	}

	succeeded := to != values.AbsentProvider

	if !epoch.isLive(from) || succeeded && !epoch.isLive(to) {
		return values.Missing
	}

	if succeeded && epoch.holdsExclusive(from) {
		return values.Busy
	}

	for _, link := range epoch.Links {
		if link.Provider == from {
			link.Provider = to
		}
	}

	epoch.retiring[from] = true

	return nil
}

func (epoch *Epoch) holdsExclusive(process string) bool {
	for _, lease := range epoch.Leases {
		if lease.Process == process && lease.Resource != values.Memory {
			return true
		}
	}

	return false
}

func (epoch *Epoch) closeLink(route Route, platform Platform) error {
	delete(epoch.Links, route)

	return epoch.closeQueuedCalls(func(call *Call) bool {
		return call.Consumer == route.Consumer && call.Alias == route.Alias
	}, platform)
}

func (epoch *Epoch) closeLinksOf(process string) {
	for route, link := range epoch.Links {
		switch process {
		case route.Consumer:
			delete(epoch.Links, route)
		case link.Provider:
			link.Provider = values.AbsentProvider
		}
	}
}

func (epoch *Epoch) routes() []Route {
	return slices.SortedFunc(maps.Keys(epoch.Links), func(first, second Route) int {
		return cmp.Or(
			strings.Compare(first.Consumer, second.Consumer),
			strings.Compare(first.Alias, second.Alias),
		)
	})
}
