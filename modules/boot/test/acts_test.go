package boot_test

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"

	"topsinoty.com/modules/boot/boot"
	"topsinoty.com/modules/contracts/test"
	"topsinoty.com/modules/contracts/values"
)

func deliver(t *testing.T, controller *boot.Controller, operation string, given any) string {
	t.Helper()

	output, err := controller.Deliver(operation, values.Encode(given))
	test.Expect(t, err, "ok")

	return begun(t, output)
}

func begun(t *testing.T, output []byte) string {
	t.Helper()

	var found struct {
		Process string `json:"process"`
	}

	if err := json.Unmarshal(output, &found); err != nil {
		t.Fatal(err)
	}

	return found.Process
}

func opened(t *testing.T, controller *boot.Controller) string {
	t.Helper()

	return deliver(t, controller, "Open", map[string]string{"application": "app"})
}

func typed(t *testing.T, controller *boot.Controller, process, text string) {
	t.Helper()
	deliver(t, controller, "Input", map[string]any{"process": process, "text": text, "entered": true})
	advanced(t, controller)
}

func advanced(t *testing.T, controller *boot.Controller) {
	t.Helper()

	for range 5 {
		_, err := controller.Advance(50)
		test.Expect(t, err, "ok")
	}
}

func launching(steps ...string) string {
	return "Launch:" + string(values.Encode(map[string]any{"program": "tool", "arguments": steps}))
}

func (stage *actors) launched(t *testing.T) string {
	t.Helper()

	var answer struct {
		Ok json.RawMessage `json:"ok"`
	}

	if err := json.Unmarshal([]byte(stage.answers[len(stage.answers)-1]), &answer); err != nil {
		t.Fatal(err)
	}

	return begun(t, answer.Ok)
}

func (stage *actors) domain(process string) string {
	epoch, _ := stage.service.Kernel.Epoch()

	return epoch.Processes[process].Domain
}

func (stage *actors) ended(process string) bool {
	return slices.Contains(stage.discarded, stage.domain(process))
}

func (stage *actors) received(process, operation string) []string {
	var payloads []string

	for _, call := range stage.handled {
		if call.domain == stage.domain(process) && call.operation == operation {
			payloads = append(payloads, call.payload)
		}
	}

	return payloads
}

func (stage *actors) finishes() int {
	count := 0

	for _, call := range stage.handled {
		if call.operation == "Finish" {
			count++
		}
	}

	return count
}

func (stage *actors) reports(t *testing.T) []string {
	t.Helper()

	var details []string

	for _, call := range stage.handled {
		var entry struct {
			Category string `json:"category"`
			Detail   string `json:"detail"`
		}

		if call.operation != "Record" {
			continue
		}

		if err := json.Unmarshal([]byte(call.payload), &entry); err != nil {
			t.Fatal(err)
		}

		if entry.Category == "program" {
			module, text, _ := strings.Cut(entry.Detail, " ")
			details = append(details, stage.modules[module]+" "+text)
		}
	}

	return details
}
