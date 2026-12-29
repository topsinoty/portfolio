package boot_test

import (
	"errors"
	"testing"

	"github.com/topsinoty/topsi-lib/go/test"
	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/core"
)

func Test_p01_every_weaker_advertised_guarantee_prevents_startup(t *testing.T) {
	weakenings := []func(*core.Bounds){
		func(bounds *core.Bounds) { bounds.TicksPerSecond = 999 },
		func(bounds *core.Bounds) { bounds.InterruptTicks = 51 },
		func(bounds *core.Bounds) { bounds.TransitionTicks = 5001 },
		func(bounds *core.Bounds) { bounds.MaxPayloadBytes-- },
		func(bounds *core.Bounds) { bounds.Limits.MemoryBytes-- },
		func(bounds *core.Bounds) { bounds.Limits.Threads-- },
		func(bounds *core.Bounds) { bounds.Limits.OutstandingCalls-- },
	}

	for index, weaken := range weakenings {
		controller, system := powered()
		system.weaken = weaken

		_, err := controller.Start(desktopSettings(t), emptyPlan())

		if !errors.Is(err, values.Unsupported) || len(system.Spawned) > 0 {
			t.Fatal(index, err, system.Spawned)
		}
	}

	controller, _ := powered()
	other := emptyPlan()
	other.Profile = "another-profile"
	_, err := controller.Start(desktopSettings(t), other)
	test.Expect(t, err, "UNSUPPORTED")
}

func Test_p02_a_deadline_past_the_last_tick_is_refused_before_any_call_is_scheduled(t *testing.T) {
	controller, system := powered()
	started(t, controller, desktopSettings(t), desktopPlan(t))
	_, err := controller.Deliver("Focus", []byte("{}"))
	test.Expect(t, err, "ok")

	system.Clock = 1<<53 - 10
	entered := len(system.Entered)
	_, err = controller.Deliver("Focus", []byte("{}"))
	test.Expect(t, err, "INVALID")

	if len(system.Entered) != entered {
		t.Fatal(system.Entered[entered:])
	}
}
