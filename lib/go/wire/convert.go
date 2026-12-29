package wire

import (
	"math"

	"go.bytecodealliance.org/cm"

	"topsinoty.com/lib/go/values"
	"topsinoty.com/os/share/contracts/types"
)

func Counted(amount types.Amount) int {
	return int(min(amount, math.MaxInt))
}

func FromContract(given types.Contract) values.Contract {
	return values.Contract{
		Pin:     string(given.Pin),
		Service: string(given.Service),
		Version: string(given.Version),
	}
}

func ToContract(given values.Contract) types.Contract {
	return types.Contract{
		Pin:     types.ID(given.Pin),
		Service: types.ID(given.Service),
		Version: types.ID(given.Version),
	}
}

func Each[A, B any](items []A, convert func(A) B) []B {
	var found []B

	for _, item := range items {
		found = append(found, convert(item))
	}

	return found
}

func Names(ids types.Ids) []string {
	return Each(ids.Slice(), func(id types.ID) string { return string(id) })
}

func Ids(names []string) types.Ids {
	return types.Ids(cm.ToList(Each(names, func(name string) types.ID { return types.ID(name) })))
}

func Optional[T any](found *T) cm.Option[T] {
	if found == nil {
		return cm.None[T]()
	}

	return cm.Some(*found)
}
