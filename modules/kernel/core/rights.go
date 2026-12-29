package core

import (
	"maps"

	"topsinoty.com/modules/contracts/values"
)

type rights struct {
	granted map[string]values.Right
}

func newRights() rights {
	return rights{granted: map[string]values.Right{}}
}

func (rights *rights) add(grant string, right values.Right) {
	rights.granted[grant] = right
}

func (rights *rights) find(grant string) (values.Right, error) {
	right, known := rights.granted[grant]

	if !known {
		return right, values.Missing
	}

	return right, nil
}

func (rights *rights) remove(grant string) (values.Right, error) {
	right, err := rights.find(grant)
	delete(rights.granted, grant)

	return right, err
}

func (rights *rights) removeAllOf(subject string) {
	maps.DeleteFunc(rights.granted, func(_ string, right values.Right) bool {
		return right.Subject == subject
	})
}

func (rights *rights) holds(wanted values.Right) bool {
	for _, right := range rights.granted {
		if right == wanted {
			return true
		}
	}

	return false
}

func (rights *rights) reaches(subject, target string) bool {
	for _, right := range rights.granted {
		if right.Subject == subject && right.Target == target {
			return true
		}
	}

	return false
}
