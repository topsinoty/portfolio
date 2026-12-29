package loader

import (
	"errors"
	"slices"

	"github.com/topsinoty/topsi-lib/go/values"
)

type replacement struct {
	old             string
	candidate       *process
	added           bool
	call            string
	deadline        uint64
	previousChoices choices
}

func (waiting replacement) settled(now uint64) (settled bool, failure error) {
	switch {
	case waiting.candidate.ended():
		return true, values.Failed
	case waiting.candidate.acceptsCalls():
		return true, nil
	case now >= waiting.deadline:
		return true, values.Timeout
	}

	return false, nil
}

func (services *services) isReplacing(instance string) bool {
	return slices.ContainsFunc(services.replacements, func(waiting replacement) bool { return waiting.old == instance })
}

func (services *services) waitingReplacements() []replacement {
	return slices.Clone(services.replacements)
}

func (services *services) awaitReplacement(waiting replacement) {
	services.replacements = append(services.replacements, waiting)
}

func (services *services) forgetReplacement(old string) {
	services.replacements = slices.DeleteFunc(services.replacements, func(waiting replacement) bool {
		return waiting.old == old
	})
}

func (loader *Loader) replace(instance string, artifact []byte, call string, now uint64) error {
	old, err := loader.services.find(instance)

	if err != nil {
		return err
	}

	if loader.services.isReplacing(instance) {
		return values.Busy
	}

	stage, added, err := loader.staging.addSuccessor(artifact, old.module)

	if err != nil {
		return err
	}

	if !sameContracts(stage.Manifest.Exports, old.exports) {
		loader.staging.withdraw(stage.Module, added)

		return values.Invalid
	}

	previous := loader.staging.chooseForAll(old.exports, stage.Module)
	candidate, err := loader.start(newActivating(), stage.Module, "")

	if err != nil {
		loader.staging.restore(previous)
		loader.staging.withdraw(stage.Module, added)

		return err
	}

	loader.services.awaitReplacement(replacement{
		old:             instance,
		candidate:       candidate,
		added:           added,
		call:            call,
		deadline:        values.Saturating(now, loader.policy.TransitionTicks),
		previousChoices: previous,
	})

	return nil
}

func sameContracts(first, second []values.Contract) bool {
	return len(first) == len(second) && !slices.ContainsFunc(first, func(exported values.Contract) bool {
		return !slices.Contains(second, exported)
	})
}

func (loader *Loader) concludeReplacements(now uint64) (concluded bool, refused error) {
	for _, waiting := range loader.services.waitingReplacements() {
		settled, failure := waiting.settled(now)

		if !settled {
			continue
		}

		var successor string

		if failure == nil {
			successor, failure = loader.switchTo(waiting)
		}

		concluded = true
		loader.services.forgetReplacement(waiting.old)

		if failure != nil {
			loader.staging.restore(waiting.previousChoices)
			loader.staging.withdraw(waiting.candidate.module, waiting.added)

			refused = errors.Join(refused, waiting.candidate.stop())
		}

		answer := loader.encoding.Replaced(successor, failure)
		refused = errors.Join(refused, loader.kernel.Answer(waiting.call, answer))
	}

	return concluded, refused
}

func (loader *Loader) switchTo(waiting replacement) (successor string, err error) {
	old, err := loader.services.find(waiting.old)

	if err != nil {
		return "", err
	}

	if err := loader.services.withdraw(waiting.old, waiting.candidate.id); err != nil {
		return "", err
	}

	successor = loader.services.publish(waiting.candidate)

	if old.module != waiting.candidate.module {
		loader.superseded = append(loader.superseded, old.module)
	}

	for _, user := range loader.running() {
		if user != waiting.candidate {
			user.follow(waiting.old, successor)
		}
	}

	return successor, nil
}
