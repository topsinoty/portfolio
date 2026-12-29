package boot

import (
	"encoding/json"
	"slices"
	"strconv"

	"topsinoty.com/modules/boot/loader"
	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/libauthpol"
)

type Choice struct {
	Role   values.Contract
	Module string
}

type Plan struct {
	Profile string
	Policy  string
	Roles   []values.Contract
	Choices []Choice
	Seeds   [][]byte
}

type Controller struct {
	system      System
	live        *epoch
	attempts    uint64
	quarantined bool
}

func New(system System) *Controller {
	return &Controller{system: system}
}

func (boot *Controller) Start(given Settings, requested Plan) (string, error) {
	if boot.live != nil {
		return "", values.Conflict
	}

	if boot.quarantined {
		return "", values.Denied
	}

	declared, staging, err := readSettings(given)

	if err != nil {
		return "", err
	}

	if input.Validate.Struct(given.Policy) != nil {
		return "", values.Invalid
	}

	if err := boot.validate(requested, declared, given.Policy); err != nil {
		return "", err
	}

	id, err := boot.initialize(declared, given.Policy.ID)

	if err != nil {
		return "", err
	}

	allowed := loader.Policy{
		Ceiling:    declared.Limits,
		Approved:   libauthpol.New(given.Policy.Approve),
		Facilities: given.Policy.Facilities,
	}

	live := &epoch{
		id:         id,
		system:     boot.system,
		loader:     loader.New(id, staging, allowed, boot.system),
		clock:      declared.Clock,
		desktop:    role(requested, displayManager),
		supervisor: role(requested, supervisorRole),
		journal:    role(requested, journalRole),
	}

	if err := live.bringUp(requested); err != nil {
		boot.end(live)

		return "", err
	}

	boot.live = live

	_ = live.observe("boot", "epoch "+id+" operational")

	return id, nil
}

func (boot *Controller) validate(requested Plan, declared profile, decided Policy) error {
	probed, err := boot.system.Probe()

	if err != nil {
		return err
	}

	for _, facility := range decided.Facilities {
		if !slices.Contains(probed.Facilities, facility.Service) {
			return values.Unsupported
		}
	}

	offered := slices.Contains(probed.Profiles, requested.Profile)

	if requested.Profile != declared.ID || !offered || !declared.met(probed.Bounds) {
		return values.Unsupported
	}

	if requested.Policy != decided.ID {
		return values.Invalid
	}

	roles := map[values.Contract]bool{}

	for _, chosen := range requested.Choices {
		roles[chosen.Role] = true
	}

	if len(roles) != len(requested.Choices) {
		return values.Conflict
	}

	return nil
}

func (boot *Controller) initialize(declared profile, policy string) (string, error) {
	boot.attempts++

	now, err := boot.system.Now()

	if err != nil {
		return "", err
	}

	id := "epoch-" + strconv.FormatUint(now, 10) + "-" + strconv.FormatUint(boot.attempts, 10)

	return id, boot.system.Initialize(id, policy, declared.capacity())
}

func (boot *Controller) Deliver(operation string, given []byte) ([]byte, error) {
	if boot.live == nil {
		return []byte{}, values.Closed
	}

	var fields map[string]json.RawMessage

	if json.Unmarshal(given, &fields) != nil || fields == nil || operation == "OpenDesktop" {
		return []byte{}, values.Invalid
	}

	return boot.live.call(boot.live.desktop, operation, given)
}

func (boot *Controller) Advance(budget uint64) (bool, error) {
	if boot.live == nil {
		return false, values.Closed
	}

	return boot.live.advance(budget)
}

func (boot *Controller) Shutdown(id string) error {
	if boot.live == nil || boot.live.id != id {
		return values.Closed
	}

	refused := boot.live.drain()

	boot.end(boot.live)
	boot.live = nil
	boot.quarantined = boot.quarantined || refused != nil

	if boot.quarantined {
		return values.Busy
	}

	return nil
}

func (boot *Controller) end(live *epoch) {
	drained := live.loader.Drain()
	halted := boot.system.Halt(live.id)
	boot.quarantined = drained != nil || halted != nil
}
