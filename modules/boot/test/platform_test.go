package boot_test

import (
	"errors"
	"testing"

	"topsinoty.com/modules/boot/boot"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
)

func Test_p01_every_weaker_advertised_guarantee_prevents_startup(t *testing.T) {
	weakenings := []func(*values.Bounds){
		func(bounds *values.Bounds) { bounds.TicksPerSecond = 999 },
		func(bounds *values.Bounds) { bounds.InterruptTicks = 51 },
		func(bounds *values.Bounds) { bounds.TransitionTicks = 5001 },
		func(bounds *values.Bounds) { bounds.MaxPayloadBytes-- },
		func(bounds *values.Bounds) { bounds.Limits.MemoryBytes-- },
		func(bounds *values.Bounds) { bounds.Limits.Threads-- },
		func(bounds *values.Bounds) { bounds.Limits.OutstandingCalls-- },
	}

	for index, weaken := range weakenings {
		platform := &fake{weaken: weaken}

		_, err := boot.New(platform.system()).Start(desktopSettings(t), emptyPlan())

		if !errors.Is(err, values.Unsupported) || platform.domains != 0 {
			t.Fatal(index, err, platform.domains)
		}
	}

	other := emptyPlan()
	other.Profile = "another-profile"
	_, err := boot.New((&fake{}).system()).Start(desktopSettings(t), other)
	test.Expect(t, err, "UNSUPPORTED")
}

func Test_p02_a_deadline_past_the_last_tick_is_refused_before_any_call_is_scheduled(t *testing.T) {
	controller, platform := powered()
	started(t, controller, desktopSettings(t), desktopPlan(t))
	_, err := controller.Deliver("Focus", []byte("{}"))
	test.Expect(t, err, "ok")

	platform.clock = 1<<53 - 10
	dispatched := platform.dispatched
	_, err = controller.Deliver("Focus", []byte("{}"))
	test.Expect(t, err, "INVALID")

	if platform.dispatched != dispatched {
		t.Fatal(platform.dispatched, dispatched)
	}
}
