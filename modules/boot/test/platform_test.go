package boot_test

import (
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

		_, failure := (&boot.Controller{}).Start(desktopSettings(t), emptyPlan(), platform.system())

		if failure.String() != "UNSUPPORTED" || platform.domains != 0 {
			t.Fatal(index, failure.String(), platform.domains)
		}
	}

	other := emptyPlan()
	other.Profile = "another-profile"
	_, failure := (&boot.Controller{}).Start(desktopSettings(t), other, (&fake{}).system())
	test.Expect(t, failure, "UNSUPPORTED")
}

func Test_p02_a_deadline_past_the_last_tick_is_refused_before_any_call_is_scheduled(t *testing.T) {
	controller, platform := &boot.Controller{}, &fake{}
	started(t, controller, desktopSettings(t), desktopPlan(t), platform)
	_, failure := controller.Deliver("Focus", []byte("{}"), platform.system())
	test.Expect(t, failure, "ok")

	platform.clock = 1<<53 - 10
	dispatched := platform.dispatched
	_, failure = controller.Deliver("Focus", []byte("{}"), platform.system())
	test.Expect(t, failure, "INVALID")

	if platform.dispatched != dispatched {
		t.Fatal(platform.dispatched, dispatched)
	}
}
