package core

import (
	"encoding/json"
	"strconv"

	"topsinoty.com/modules/contracts/values"
)

type Controller struct {
	system      System
	live        *epoch
	attempts    uint64
	quarantined bool
	busy        bool
}

func New(system System) *Controller {
	return &Controller{system: system}
}

func (boot *Controller) Start(settings Settings, plan Plan) (string, error) {
	if err := boot.beginOperation(); err != nil {
		return "", err
	}

	defer boot.endOperation()

	if boot.live != nil {
		return "", values.Conflict
	}

	if boot.quarantined {
		return "", values.Denied
	}

	declared, staging, err := settings.read()

	if err != nil {
		return "", err
	}

	if err := settings.Policy.validate(); err != nil {
		return "", err
	}

	probed, err := boot.system.Probe()

	if err != nil {
		return "", err
	}

	if err := plan.validate(declared, settings.Policy, probed); err != nil {
		return "", err
	}

	id, err := boot.freshEpoch()

	if err != nil {
		return "", err
	}

	if err := boot.system.Initialize(id, settings.Policy.ID, declared.capacity()); err != nil {
		return "", err
	}

	started := newEpoch(id, boot.system, declared, settings.Policy, plan, staging)

	if err := started.start(plan, staging); err != nil {
		boot.quarantined = started.halt() != nil

		return "", err
	}

	boot.live = started

	_ = started.record("boot", "epoch "+id+" operational")

	return id, nil
}

func (boot *Controller) Deliver(operation string, input []byte) ([]byte, error) {
	if err := boot.beginOperation(); err != nil {
		return nil, err
	}

	defer boot.endOperation()

	if boot.live == nil {
		return nil, values.Closed
	}

	var fields map[string]json.RawMessage

	if json.Unmarshal(input, &fields) != nil || fields == nil || operation == openDesktop {
		return nil, values.Invalid
	}

	return boot.live.call(boot.live.desktop, operation, input)
}

func (boot *Controller) Advance(budget uint64) (ready bool, err error) {
	if err := boot.beginOperation(); err != nil {
		return false, err
	}

	defer boot.endOperation()

	if boot.live == nil {
		return false, values.Closed
	}

	return boot.live.advance(budget)
}

func (boot *Controller) Shutdown(id string) error {
	if err := boot.beginOperation(); err != nil {
		return err
	}

	defer boot.endOperation()

	if boot.live == nil || boot.live.id != id {
		return values.Closed
	}

	unconfirmed := boot.live.shutdown()
	boot.live = nil

	if unconfirmed != nil {
		boot.quarantined = true

		return values.Busy
	}

	return nil
}

func (boot *Controller) Derive(source []byte, seeds [][]byte, settings Settings) (Derived, error) {
	if err := boot.beginOperation(); err != nil {
		return Derived{}, err
	}

	defer boot.endOperation()

	return derive(source, seeds, settings)
}

func (boot *Controller) beginOperation() error {
	if boot.busy {
		return values.Busy
	}

	boot.busy = true

	return nil
}

func (boot *Controller) endOperation() {
	boot.busy = false
}

func (boot *Controller) freshEpoch() (string, error) {
	boot.attempts++

	now, err := boot.system.Now()

	return "epoch-" + strconv.FormatUint(now, 10) + "-" + strconv.FormatUint(boot.attempts, 10), err
}
