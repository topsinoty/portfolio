package boot_test

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/topsinoty/topsi-lib/go/test"
	"github.com/topsinoty/topsi-lib/go/values"
	"topsinoty.com/modules/boot/core"
)

func deliver(t *testing.T, controller *core.Controller, operation string, given any) string {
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

func opened(t *testing.T, controller *core.Controller) string {
	t.Helper()

	return deliver(t, controller, "Open", map[string]string{"application": "app"})
}

func typed(t *testing.T, controller *core.Controller, process, text string) {
	t.Helper()
	deliver(t, controller, "Input", map[string]any{"process": process, "text": text, "entered": true})
	advanced(t, controller)
}

func advanced(t *testing.T, controller *core.Controller) {
	t.Helper()

	for range 5 {
		_, err := controller.Advance(50)
		test.Expect(t, err, "ok")
	}
}

func launching(steps ...string) string {
	return asking(loaderRole, "Launch", program(steps...))
}

func running(steps ...string) string {
	return asking(programRole, "Run", program(steps...))
}

func program(steps ...string) string {
	return string(values.Encode(map[string]any{"program": "tool", "arguments": steps}))
}

func (system *machine) launched(t *testing.T) string {
	t.Helper()

	var answer struct {
		Ok json.RawMessage `json:"ok"`
	}

	if err := json.Unmarshal([]byte(system.Answers[len(system.Answers)-1]), &answer); err != nil {
		t.Fatal(err)
	}

	return begun(t, answer.Ok)
}

func (system *machine) received(process, operation string) []string {
	var payloads []string

	for _, call := range system.Entered {
		if call.Process == process && call.Operation == operation {
			payloads = append(payloads, call.Payload)
		}
	}

	return payloads
}

func (system *machine) finishes() int {
	count := 0

	for _, call := range system.Entered {
		if call.Operation == "Finish" {
			count++
		}
	}

	return count
}

func (system *machine) reports(t *testing.T) []string {
	t.Helper()

	var details []string

	for _, call := range system.Entered {
		var entry struct {
			Category string `json:"category"`
			Detail   string `json:"detail"`
		}

		if call.Operation != "Record" {
			continue
		}

		if err := json.Unmarshal([]byte(call.Payload), &entry); err != nil {
			t.Fatal(err)
		}

		if entry.Category == "program" {
			module, text, _ := strings.Cut(entry.Detail, " ")
			details = append(details, system.names[module]+" "+text)
		}
	}

	return details
}
