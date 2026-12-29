package boot_test

import (
	"testing"

	"github.com/topsinoty/topsi-lib/go/test"
	"topsinoty.com/modules/boot/adapters"
	"topsinoty.com/modules/boot/core"
)

type reentering struct {
	*machine
	enter func()
}

func (system *reentering) Probe() (core.Probed, error) {
	system.enter()

	return system.machine.Probe()
}

func Test_every_operation_is_busy_while_another_one_runs(t *testing.T) {
	_, inner := powered()
	system := &reentering{machine: inner}
	controller := core.New(system, adapters.Encoding{})
	entered := false

	system.enter = func() {
		entered = true

		_, err := controller.Start(desktopSettings(t), emptyPlan())
		test.Expect(t, err, "BUSY")
		test.Expect(t, controller.Shutdown("epoch"), "BUSY")
		_, err = controller.Deliver("Focus", []byte("{}"))
		test.Expect(t, err, "BUSY")
		_, err = controller.Advance(1)
		test.Expect(t, err, "BUSY")
		_, err = controller.Derive(nil, nil, desktopSettings(t))
		test.Expect(t, err, "BUSY")
	}

	epoch := started(t, controller, desktopSettings(t), emptyPlan())

	if !entered {
		t.Fatal("never entered")
	}

	test.Expect(t, controller.Shutdown(epoch), "ok")
}
