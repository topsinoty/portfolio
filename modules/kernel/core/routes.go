package core

import (
	"maps"

	"topsinoty.com/modules/contracts/values"
)

const (
	AbsentProvider   = "absent"
	KernelProvider   = "kernel"
	LoaderProvider   = "loader"
	PlatformProvider = "platform"
	Programs         = "programs"
)

func served(provider string) bool {
	switch provider {
	case AbsentProvider, KernelProvider, LoaderProvider, PlatformProvider, Programs:
		return true
	}

	return false
}

type route struct {
	consumer string
	alias    string
}

type link struct {
	provider string
	service  string
}

type routes struct {
	links map[route]link
}

func newRoutes() routes {
	return routes{links: map[route]link{}}
}

func (routes *routes) add(opened route, linked link) error {
	if _, taken := routes.links[opened]; taken {
		return values.Conflict
	}

	routes.links[opened] = linked

	return nil
}

func (routes *routes) find(wanted route) (link, error) {
	found, known := routes.links[wanted]

	if !known {
		return found, values.Missing
	}

	return found, nil
}

func (routes *routes) remove(closed route) error {
	_, err := routes.find(closed)
	delete(routes.links, closed)

	return err
}

func (routes *routes) removeAllTo(consumer, service string) {
	maps.DeleteFunc(routes.links, func(route route, link link) bool {
		return route.consumer == consumer && link.service == service
	})
}

func (routes *routes) removeAllOf(consumer string) {
	maps.DeleteFunc(routes.links, func(route route, _ link) bool {
		return route.consumer == consumer
	})
}

func (routes *routes) redirect(from, to string) {
	for route, link := range routes.links {
		if link.provider == from {
			link.provider = to
			routes.links[route] = link
		}
	}
}
