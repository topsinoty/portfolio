package loader

import (
	"errors"
	"slices"

	"topsinoty.com/modules/contracts/values"
)

type replacement struct {
	old             string
	candidate       *instance
	call            string
	deadline        uint64
	previousChoices choices
}

type replacements struct {
	waiting []replacement
}

func (replacements *replacements) replaces(id string) bool {
	return slices.ContainsFunc(replacements.waiting, func(made replacement) bool { return made.old == id })
}

func (replacements *replacements) add(made replacement) {
	replacements.waiting = append(replacements.waiting, made)
}

func (replacements *replacements) remove(old string) {
	replacements.waiting = slices.DeleteFunc(replacements.waiting, func(made replacement) bool {
		return made.old == old
	})
}

func (loader *Loader) replace(id string, artifact []byte, call string, now uint64) error {
	old, err := loader.published.find(id)

	if err != nil {
		return err
	}

	if loader.replacements.replaces(id) {
		return values.Busy
	}

	stage, err := loader.staging.Load(artifact)

	if err != nil {
		return err
	}

	if !sameContracts(stage.Manifest.Exports, old.exports) {
		return values.Invalid
	}

	previous := loader.staging.chooseForAll(old.exports, stage.Module)
	candidate, err := loader.start(activating{}, stage.Module)

	if err != nil {
		loader.staging.restore(previous)

		return err
	}

	loader.replacements.add(replacement{
		old:             id,
		candidate:       candidate,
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
	for _, waiting := range slices.Clone(loader.replacements.waiting) {
		_, over := hasEnded(loader.kernel, waiting.candidate.process)

		var (
			successor string
			failure   error
		)

		switch {
		case over:
			failure = values.Failed
		case loader.acceptsCalls(waiting.candidate):
			successor, failure = loader.cutOver(waiting)
		case now > waiting.deadline:
			failure = values.Timeout
		default:
			continue
		}

		concluded = true
		loader.replacements.remove(waiting.old)

		if failure != nil {
			loader.staging.restore(waiting.previousChoices)

			refused = errors.Join(refused, stopRunning(loader.kernel, waiting.candidate.process))
		}

		unanswered := loader.reply(waiting.call, output{"replacement": successor}, failure)
		refused = errors.Join(refused, unanswered)
	}

	return concluded, refused
}

func (loader *Loader) cutOver(waiting replacement) (successor string, err error) {
	if err := loader.withdraw(waiting.old, waiting.candidate.process); err != nil {
		return "", err
	}

	successor = loader.published.publish(waiting.candidate)

	for user := range loader.running() {
		if user != waiting.candidate {
			user.follow(waiting.old, successor)
		}
	}

	return successor, nil
}
