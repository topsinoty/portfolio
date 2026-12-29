package core

import (
	"maps"

	"topsinoty.com/modules/contracts/values"
)

type Right struct {
	Subject string `json:"subject"`
	Target  string `json:"target"`
	Action  string `json:"action"`
}

type rights struct {
	granted map[string]Right
}

func newRights() rights {
	return rights{granted: map[string]Right{}}
}

func (rights *rights) add(grant string, right Right) {
	rights.granted[grant] = right
}

func (rights *rights) find(grant string) (Right, error) {
	right, known := rights.granted[grant]

	if !known {
		return right, values.Missing
	}

	return right, nil
}

func (rights *rights) remove(grant string) (Right, error) {
	right, err := rights.find(grant)
	delete(rights.granted, grant)

	return right, err
}

func (rights *rights) removeAllOf(subject string) {
	maps.DeleteFunc(rights.granted, func(_ string, right Right) bool {
		return right.Subject == subject
	})
}

func (rights *rights) holds(wanted Right) bool {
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
